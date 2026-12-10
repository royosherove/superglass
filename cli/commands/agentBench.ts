import { access, constants, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { show } from '../../src/api/fields'
import { NAME } from '../../src/name.mjs'
import { asTyped, flag, number, oneOf, text } from '../args'
import type { Parsed } from '../args'
import { ableAgent, forgetChat, lookAtAgents } from '../bench/agent'
import type { Agent } from '../bench/agent'
import { readAsks, USUAL_ASKS } from '../bench/asks'
import type { Ask } from '../bench/asks'
import { confirmed } from '../bench/confirm'
import { EXAMPLES } from '../bench/examples'
import { measure } from '../bench/measure'
import type { How, Made } from '../bench/measure'
import { readResult } from '../bench/result'
import type { BenchResult, BenchRow } from '../bench/result'
import { compareText, resultText } from '../bench/table'
import { ServerUnreachable } from '../client'
import type { ArchClient } from '../client'
import { GLOBAL_HELP } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { pathSaid } from '../pathSaid'
import { expandHome, resolveWhere } from '../where'

/**
 * `superglass agent bench`: how quick the agent of the app's chat is, as figures. It asks a few everyday things,
 * each on a fresh copy of an example, and reads from the document what came of each: the agent is never asked
 * to check its work, so what a quick agent leaves behind is a figure too.
 */

const CARES = ['quick', 'thorough'] as const

async function serverOf(ctx: Context): Promise<ArchClient> {
  const where = await resolveWhere(ctx.globals, ctx.io)
  if (where.kind !== 'server') throw new CliError(`No ${NAME.display} server answers, and the agent of the chat is the server's. Start ${NAME.display} first, or name a server with --server <url>.`, EXIT.unavailable)
  return where.client
}

/** "This asks {name} {n} questions on copies of {examples}." */
function question(agent: Agent, asks: readonly Ask[], times: number): string {
  const examples = [...new Set(asks.map((ask) => (ask.example === null ? 'an empty diagram' : `"${EXAMPLES[ask.example]().name}"`)))]
  const count = asks.length * times
  return `This asks ${agent.name} ${count} ${count === 1 ? 'question' : 'questions'} on copies of ${examples.join(', ')}.`
}

/** Takes away what the bench put on the server, and answers whether the server let it: a thing that is already gone is none of the bench's trouble, a server that no longer answers is. */
async function clear(client: ArchClient, made: Made): Promise<boolean> {
  let reached = true
  const unless = (error: unknown): void => {
    if (error instanceof ServerUnreachable) reached = false
  }
  for (const chat of made.chats) await forgetChat(client, chat).catch(unless)
  for (const diagram of made.diagrams) await client.remove(diagram).catch(unless)
  return reached
}

/** Refuses, before anybody is asked, a file `--out` could not write: a mistyped folder must not cost a whole run. */
async function mustTake(file: string): Promise<void> {
  const refuse = (why: string): never => {
    throw new UsageError(`--out cannot keep the figures in ${pathSaid(file)}: ${why}. Nothing was asked.`)
  }
  const folder = path.dirname(file)
  await access(folder, constants.W_OK).catch(() => refuse(`the folder ${pathSaid(folder)} is not there or cannot be written to`))
  const there = await stat(file).catch(() => null)
  if (there?.isDirectory()) refuse('it is a folder')
  if (there) await access(file, constants.W_OK).catch(() => refuse('the file cannot be written to'))
}

/** Ctrl+C, or a signal to end, while a run is under way: `act` runs once, and a signal after it ends the program at once, as it does anywhere. Answers how to stop listening. */
export function onInterrupt(act: () => void): () => void {
  const signals = ['SIGINT', 'SIGTERM'] as const
  const unheard = (): void => {
    for (const signal of signals) process.off(signal, heard)
  }
  function heard(): void {
    unheard()
    act()
  }
  for (const signal of signals) process.on(signal, heard)
  return unheard
}

/** What the bench made on the server, as it is said where it is left there. */
const copies = ({ diagrams }: Made): string => (diagrams.length === 1 ? '1 diagram named "Bench: …" and its chat' : `${diagrams.length} diagrams named "Bench: …" and their chats`)

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))

async function bench(ctx: Context, args: Parsed): Promise<Outcome> {
  // Only what the person gave is sent, so that a server from before a field was known is measured as it is.
  const given = Object.fromEntries(Object.entries({ model: text(args, 'model'), effort: text(args, 'effort'), care: oneOf(text(args, 'care'), '--care', CARES) }).filter(([, value]) => value !== undefined))
  const times = number(text(args, 'times'), '--times', { min: 1, max: 20, integer: true }) ?? 1
  const { table, asks } = await readAsks(text(args, 'asks') ?? USUAL_ASKS, ctx.io)
  const file = (written: string): string => path.resolve(ctx.io.cwd, expandHome(written, ctx.io.home))
  const compare = text(args, 'compare')
  const before = compare === undefined ? null : readResult(await readFile(file(compare), 'utf8').catch(() => ''))
  if (compare !== undefined && before === null) throw new UsageError(`--compare takes a file that --out wrote: ${pathSaid(file(compare))} is not one.`)
  const out = text(args, 'out')
  if (out !== undefined) await mustTake(file(out))
  const keep = flag(args, 'keep') === true

  const client = await serverOf(ctx)
  const agent = ableAgent(await lookAtAgents(client), text(args, 'agent'))
  if (flag(args, 'yes') !== true && !(await confirmed(question(agent, asks, times), ctx.io))) return { json: { asked: 0 }, text: 'Nothing was asked.' }

  const sent: How = { harness: agent.id, ...given }
  const result: BenchResult = { bench: 1, at: new Date().toISOString(), server: client.url, agent: { id: agent.id, name: agent.name, ...(agent.version === undefined ? {} : { version: agent.version }) }, asked: given, asks: table, times, page: false, rows: [], looks: [] }
  const made: Made = { diagrams: [], chats: [] }
  const stop = new AbortController()
  const unheard = onInterrupt(() => {
    ctx.io.err(`Interrupted: stopping the turn in hand${keep ? '' : ' and taking away what the bench made'}. Interrupt once more to end at once${keep ? '' : ' and leave it on the server'}.`)
    stop.abort()
  })
  try {
    for (const [index, ask] of asks.entries()) {
      if (stop.signal.aborted) break
      ctx.io.err(`${index + 1} of ${asks.length}: ${ask.name}${ask.message === ask.name ? '' : `: ${show(ask.message)}`}`)
      const row: BenchRow = { ask: ask.name, example: ask.example, message: ask.message, runs: [] }
      result.rows.push(row)
      for (let time = 0; time < times && !stop.signal.aborted; time += 1) {
        // A fresh look at the program before every ask: the turn then never pays one, in this run and in the one it is compared with.
        const look = await lookAtAgents(client)
        ableAgent(look, agent.id)
        result.looks.push(look.seconds)
        row.runs.push(await measure(client, ask, sent, made, stop.signal))
      }
    }
  } finally {
    if (!keep && !(await clear(client, made))) ctx.io.err(`${client.url} no longer answers, so what the bench made may be left on it: ${copies(made)}.`)
    unheard()
  }

  // The figures are printed whatever becomes of the file: a run is not lost to it.
  const interrupted = stop.signal.aborted
  const notKept = out === undefined ? null : interrupted ? 'the run was interrupted' : await writeFile(file(out), `${JSON.stringify(result, null, 2)}\n`).then(() => null, reason)
  const cut = interrupted ? ['', `Interrupted at ask ${result.rows.length} of ${asks.length}.`] : []
  const kept = out === undefined ? [] : ['', notKept === null ? `Kept in ${file(out)}: compare a later run with it by --compare.` : `NOT kept in ${file(out)}: ${notKept}.`]
  const left = keep ? ['', `Left on the server: ${copies(made)}.`] : []
  return {
    json: { ...result, ...(before === null ? {} : { before }), ...(interrupted ? { interrupted } : {}), ...(notKept === null ? {} : { notKept }) },
    text: [before === null ? resultText(result) : compareText(before, result, file(compare ?? '')), ...cut, ...kept, ...left].join('\n'),
    exit: interrupted || notKept !== null || result.rows.some((row) => row.runs.some((run) => run.refusal !== undefined)) ? EXIT.failed : EXIT.ok,
  }
}
/** The one thing the command does: the word after its name. */
const BENCH = 'bench'
/** What "agent" does, by the word after its name. */
const VERBS: readonly string[] = [BENCH]

export const agentCommand: Command = {
  name: 'agent',
  group: 'Running',
  summary: `measure how quick the agent of the chat is: ${NAME.command} agent bench --agent <id>`,
  usage: `${NAME.command} agent bench --agent <id> [options]`,
  help: `Measures the agent of the app's chat on a running ${NAME.display} (a folder given with --dir has no agent to ask:
start ${NAME.display}, or name a server with --server). It asks five everyday things, one by one, each
on a fresh copy of an example (add a shape after another, rename a shape, move three shapes into a zone, add a
step to a story, make a shape orange), and prints for each:

  Seconds        from sending the message to the turn's end
  First act      seconds to the first thing the agent did
  Calls          how many things it did
  Words          the words of its answer
  Done           whether the drawing now holds what was asked
  Nothing else   whether everything the ask does not name is as it was (else: how many things differ)
  Clean          the findings of the app's own check (overlaps, a connector through a shape) it left, less
                 those of the copy
  Model, Effort  what the turn ran with: said once over the table where every row ran with the same

The bench reads the drawing itself and never asks the agent to check. It asks nobody without being told whom,
says how many questions it will ask, and goes on after "y". The copies and their chats are deleted afterwards, also after Ctrl+C, which stops the turn in hand.
No page is open, so the agent is told of no selection and has no page to select or show on.

Options
  --agent <id>           the agent to ask, as the server lists it (run the command without it for the list)
  --yes                  ask at once, without the question
  --asks <name or file>  the asks: everyday (the five; the usual) or drawing (a whole factory from one
                         sentence, on an empty diagram), or a file: a JSON list of
                         { "message": "…", "example": "review-bottleneck" }
  --times <n>            ask each thing n times (1 to 20; the usual: 1): a row then gives the middle value,
                         with the least and the most
  --model <id>           the model, of the agent's own list; left out: as the program is set up
  --effort <id>          the effort, of the agent's own list; left out: as the program is set up
  --care <quick|thorough>  the choice "Quick" or "Thorough" of the Agent tab, on a server that knows it
  --out <file>           keep the figures in a file
  --compare <file>       print the figures of a file --out wrote beside this run's, as it was and as it is
                         now; the head says where the two runs differ in agent, model, effort or asks
  --keep                 leave the copies and their chats on the server, to look at

${GLOBAL_HELP}

Examples
  ${NAME.command} agent bench --agent claude --out before.json
  ${NAME.command} agent bench --agent claude --compare before.json
  ${NAME.command} agent bench --agent claude --effort low --compare before.json
  ${NAME.command} agent bench --agent claude --asks drawing --times 3`,
  options: {
    agent: { type: 'string' },
    yes: { type: 'boolean' },
    asks: { type: 'string' },
    times: { type: 'string' },
    model: { type: 'string' },
    effort: { type: 'string' },
    care: { type: 'string' },
    out: { type: 'string' },
    compare: { type: 'string' },
    keep: { type: 'boolean' },
  },
  positionals: [1, 1],
  verbs: { at: 0, names: VERBS },
  run: (ctx, args) => {
    if (!VERBS.includes(args.positionals[0])) throw new UsageError(`"agent ${asTyped(args.positionals[0])}" is not something this command does: use "agent bench".`, 'agent')
    return bench(ctx, args)
  },
}
