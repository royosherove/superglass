import { LIVE_MOST_EVENTS, LIVE_MOST_LENGTH, LIVE_POSTS_A_SECOND, parseFeedMessage, passedOn } from '../../src/api/liveMessage'
import type { LivePassed } from '../../src/api/liveMessage'
import { showId } from '../../src/api/fields'
import { NAME } from '../../src/name.mjs'
import { ServerError } from '../client'
import type { ArchClient } from '../client'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP } from '../command'
import type { Command, Context } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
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

/** The events of standard input, gathered into messages: each holds as many as one message may. */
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
  input.split(/\r?\n/).forEach((line, index) => {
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

async function run(ctx: Context, diagram: string): ReturnType<Command['run']> {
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
  const { messages, broken } = messagesOf(await ctx.io.readStdin(), said)
  if (messages.length === 0) {
    throw new UsageError(`No event came on standard input. Pipe one JSON event a line, such as: echo '{"from":"Planner","to":"Orders"}' | ${commandName()} live <diagram>`, 'live')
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
${GLOBAL_HELP}
                         (with --json: { id, events, tabs, dropped, warnings })

Exit status: 0 when a tab got events, 5 when none did: nobody has the diagram open in the app, or
the server refused every message.

Examples
  echo '{"from":"Planner","to":"Orders"}' | ${NAME.command} live checkout
  ${NAME.command} live checkout < events.jsonl`,
  options: {},
  positionals: [1, 1],
  run: (ctx, args) => run(ctx, args.positionals[0]),
}
