import { LIVE_MOST_EVENTS, LIVE_MOST_LENGTH, LIVE_POSTS_A_SECOND, parseFeedMessage, passedOn } from '../../src/api/liveMessage'
import type { LivePassed } from '../../src/api/liveMessage'
import { showId } from '../../src/api/fields'
import { NAME } from '../../src/name.mjs'
import { ServerError } from '../client'
import type { ArchClient } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP } from '../command'
import type { Command, Context } from '../command'
import type { Parsed } from '../args'
import { CliError, EXIT, UsageError } from '../errors'
import { readSource } from '../files'
import { commandName } from '../host/installed'
import { forgivingId, resolveWhere } from '../where'
import { openItWith } from './view'

/**
 * `superglass live <diagram>`: live events from standard input, one JSON value a line, passed on through the server
 * to every tab that has the diagram open (docs/live-feed.md). An agent with a shell and nothing else streams
 * with it. The diagram is never changed: an event lights or travels the drawing for a moment.
 *
 * The command reads nothing of an event: the tab's one reader does, and the app says what it ignored and why.
 */

/** The least time between one message's answer and the next message, so that a file stays under the server's bound. */
const GAP_MS = 1000 / LIVE_POSTS_A_SECOND

/** The mark that some editors of Windows begin a file with: it is no part of the first line. */
const BYTE_ORDER_MARK = '\ufeff'

/** The events of standard input or of a file, gathered into messages: each holds as many as one message may. */
function messagesOf(input: string, said: (text: string) => void): { messages: unknown[][]; broken: number } {
  const messages: unknown[][] = []
  let events: unknown[] = []
  let length = 0
  let broken = 0
  const close = (): void => {
    if (events.length > 0) messages.push(events)
    events = []
    length = 0
  }
  const lines = input.startsWith(BYTE_ORDER_MARK) ? input.slice(BYTE_ORDER_MARK.length) : input
  lines.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === '') return
    const read = parseFeedMessage(line)
    if (read === null) {
      broken++
      said(`Line ${index + 1} is not JSON: it was passed over.`)
      return
    }
    // A line's bytes and one for the comma or the bracket it stands behind in the message.
    const size = Buffer.byteLength(line) + 1
    if (events.length + read.length > LIVE_MOST_EVENTS || length + size >= LIVE_MOST_LENGTH) close()
    length += size
    for (const event of read) {
      // A line whose list alone is longer than one message takes goes on in the next message, which is
      // counted at the line's whole size: never under.
      if (events.length === LIVE_MOST_EVENTS) {
        close()
        length = size
      }
      events.push(event)
    }
  })
  close()
  return { messages, broken }
}

/** An event handed on by `printf`, which reads no backslash of it as the `echo` of some shells does: what the help and a refusal teach. */
const PIPED_EVENT = `printf '%s\\n' '{"from":"Planner","to":"Orders"}'`

/**
 * The file that `--events` names; undefined where the option was not given.
 * @throws UsageError where it is given more than once, or with no path after it
 */
function eventsFile(args: Parsed): string | undefined {
  const given = args.values.events
  if (given === undefined) return undefined
  const files = Array.isArray(given) ? given : [given]
  if (files.length > 1) throw new UsageError(`--events was given ${files.length} times: name one file, and run the command again for the next.`, 'live')
  const [file] = files
  if (typeof file !== 'string' || file === '') throw new UsageError('--events needs the path of a file after it: a file with one JSON event a line.', 'live')
  return file
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** What became of the messages. */
interface Sent {
  /** Messages the server passed on: only such an answer says how many tabs have the diagram open. */
  answered: number
  /** Events of those messages. */
  events: number
  /** The most tabs one of those messages reached. */
  tabs: number
  /** Events of the messages the server refused. */
  dropped: number
}

/** Sends the messages one after another. A message the server refuses is said once in its own sentence and dropped. */
async function sendAll(client: ArchClient, id: ReturnType<typeof forgivingId>, messages: readonly unknown[][], said: (text: string) => void): Promise<Sent> {
  const sent: Sent = { answered: 0, events: 0, tabs: 0, dropped: 0 }
  const refusals = new Set<string>()
  for (const [index, events] of messages.entries()) {
    if (index > 0) await pause(GAP_MS)
    let passed: LivePassed
    try {
      passed = await id.run((name) => client.sendLive(name, events))
    } catch (error) {
      // A diagram that is not there, or a server that is gone, ends the command as it ends every other.
      if (!(error instanceof ServerError) || error.status === 404) throw error
      sent.dropped += events.length
      if (!refusals.has(error.message)) said(error.message)
      refusals.add(error.message)
      continue
    }
    sent.answered++
    sent.events += passed.events
    sent.tabs = Math.max(sent.tabs, passed.tabs)
  }
  return sent
}

async function run(ctx: Context, diagram: string, file: string | undefined): ReturnType<Command['run']> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind !== 'server') {
    throw new CliError(
      `Live events are shown by the app, which is served by the ${NAME.display} server, and none is running. Start one with "${commandName()} serve --background", open the diagram ("${commandName()} open <diagram>"), then try again.`,
      EXIT.unavailable,
    )
  }
  const { client } = where
  const warnings: string[] = []
  const said = (text: string): void => {
    warnings.push(text)
    // With --json the result holds them; otherwise each is said as it happens.
    if (!ctx.json) ctx.io.err(text)
  }
  const source = file === undefined ? undefined : await readSource(ctx.io, file)
  const { messages, broken } = messagesOf(source?.text ?? (await ctx.io.readStdin()), said)
  if (messages.length === 0) {
    if (source !== undefined) throw new UsageError(`${source.label} holds no event. Write one JSON event a line, such as: {"from":"Planner","to":"Orders"}`, 'live')
    throw new UsageError(`No event came on standard input. Pipe one JSON event a line, such as: ${PIPED_EVENT} | ${commandName()} live <diagram>`, 'live')
  }
  const id = forgivingId(diagram)
  const sent = await sendAll(client, id, messages, said)
  const dropped = sent.dropped + broken
  // Where every message was refused nothing is known of the tabs: one may well have the diagram open.
  if (sent.answered > 0 && sent.tabs === 0) said(`Nobody has ${showId(id.current())} open in the app, so nobody sees the events. ${openItWith(id.current())}`)
  return {
    json: { id: id.current(), server: client.url, events: sent.events, tabs: sent.tabs, dropped, warnings },
    text: `${sent.answered > 0 ? passedOn(sent) : 'No event was passed on.'}${dropped > 0 ? ` ${dropped} ${dropped === 1 ? 'was' : 'were'} dropped.` : ''}`,
    exit: sent.tabs === 0 ? EXIT.unavailable : EXIT.ok,
  }
}

export const liveCommand: Command = {
  name: 'live',
  group: 'Drawing',
  summary: 'send live events from standard input: the shapes they name light up in the app',
  usage: `${NAME.command} live <diagram> < events`,
  help: `Reads live events from standard input, one JSON value a line, and passes them on to every tab that has
the diagram open. In the AI factory interface the shapes and the connector an event names light up; in
Basic a packet travels the connector. The diagram itself is never changed, nothing is saved and there
is nothing to undo. Needs the server ("${NAME.command} serve"), because events are shown by the app.

An event has one of two forms
  {"from":"A","to":"B"}      something went from shape A to shape B: their connector and both shapes
  {"node":"A"}               something happened at shape A
  Shapes go by the name written on them (any capitalisation) or by their id.
  "count": 1 to 200          with either form, in Basic: this many packets (default 1)
  "color": "#ff8800"         with either form, in Basic: tint them (a hex colour, or a palette name such as "red")

A line may also hold a list of events. An empty line is passed over; a line that is not JSON is named on
standard error and passed over. Up to ${LIVE_MOST_EVENTS} events go in one message, at the most ${LIVE_POSTS_A_SECOND} messages a second for
one diagram; a message the server refuses is said once on standard error and its events are dropped.
The app says how many events it showed and why it ignored any: its status bar, and "Live events".

The events are sent when standard input has ended: a pipe that stays open shows nothing until it
closes. To show events as they happen, run the command once for each event or each handful of them.

Arguments
${DIAGRAM_ARGUMENT}

Options
  --events <file>        read the events from this file, not from standard input: one JSON value a
                         line. For a terminal that takes no "<", and for one that does not hand
                         the quotes of an event on as they are written.
${GLOBAL_HELP}
                         (with --json: { id, events, tabs, dropped, warnings })

Exit status: 0 when a tab got events, 5 when none did: nobody has the diagram open in the app, or
the server refused every message.

Examples
  ${PIPED_EVENT} | ${NAME.command} live checkout
  ${NAME.command} live checkout < events.jsonl
  ${NAME.command} live checkout --events events.jsonl`,
  options: { events: { type: 'string', multiple: true } },
  positionals: [1, 1],
  run: (ctx, args) => run(ctx, args.positionals[0], eventsFile(args)),
}
