import { idToCopy, LONGEST_FOUND_ID, LONGEST_SHOWN, showBare, showSome } from '../src/api/fields'
import { cutTo } from '../src/model/line'
import { NAME } from '../src/name.mjs'
import { flag } from './args'
import type { Parsed } from './args'
import type { Context, Outcome } from './command'
import { CliError, EXIT, toCliError, UsageError } from './errors'
import type { ExitCode } from './errors'
import { keptSaid } from './format'
import { LONGEST_PATH, pathSaid } from './pathSaid'
import { toCopy } from './toCopy'
import { describeWhere, exactId, forgivingId, inWorkspace, listsThem, openDiagram, parseDiagramRef, resolveWhere, shown } from './where'
import type { DiagramHandle, Where } from './where'

/**
 * One command over several diagrams: which ones, in which order, and what one that fails does to the rest.
 *
 * `diagramsAsked` reads the command line: the diagrams that were named, or with `--all` every one of the
 * workspace. `oneByOne` does the work: `check` hands it a diagram for each item. A command that writes files
 * hands it an item for each FILE, so that `of` and the last line count files, and `named` holds what tells two
 * files of one diagram apart (`{ id, level, name }`). An item answers as the command answers for one; the last
 * line is the command's own. What must be refused before anything is done (two files of one name, too many of
 * them) is refused while the items are made.
 */

/** The options of a command that takes several diagrams. */
export const SEVERAL_OPTIONS = { all: { type: 'boolean' } } as const

/** The most diagrams that are named one by one. `--all` has no bound. */
export const MOST_NAMED = 1000

/** One of the things a command works on. */
export interface Item {
  /** What it is called in a line of the answer. */
  label: string
  /** What names it under `--json`: `{ id }` or `{ file }`; what an answer says of itself holds over it. */
  named: Readonly<Record<string, string>>
  run: () => Promise<Outcome>
}

/** A diagram as it was asked for. It is looked for when it is opened, so that one that is missing fails alone. */
export interface DiagramAsked extends Omit<Item, 'run'> {
  open: () => Promise<DiagramHandle>
}

/** Whether a command line asks for several: more than one diagram, or `--all`. One diagram has the answer it always had. */
export const asksSeveral = (args: Parsed): boolean => args.positionals.length > 1 || flag(args, 'all') === true

/** The one diagram of a command line that does not ask for several. */
export function oneAsked(args: Parsed): string {
  const [one] = args.positionals
  if (one === undefined) throw new UsageError('Name a diagram, or several, or give --all.')
  return one
}

/** The diagrams that a command line asks for, each once: those of `--all` in the order of `list`, else as they were named. */
export async function diagramsAsked(ctx: Context, args: Parsed): Promise<DiagramAsked[]> {
  if (flag(args, 'all') !== true) return namedOnes(ctx, args.positionals)
  if (args.positionals.length > 0) throw new UsageError('Give diagrams or --all, not both.')
  const where = await resolveWhere(ctx.globals, ctx.io)
  const listed = where.kind === 'server' ? await where.client.list() : await where.workspace.list()
  if (listed.length === 0) throw new CliError(`There are no diagrams ${where.kind === 'server' ? 'on' : 'in'} ${describeWhere(where)}.`, EXIT.notFound)
  return listed.map(({ id }) => ({ label: idToCopy(id), named: { id }, open: async () => inWorkspace(where, exactId(id), ctx.io.cwd) }))
}

/** An id as it was typed, whole for a script to match; of a text longer than any id no more than a refusal says. */
const idAsked = (typed: string): string => (typed.length <= LONGEST_FOUND_ID ? typed : showBare(typed))

function namedOnes({ globals, io }: Context, written: readonly string[]): DiagramAsked[] {
  // The workspace is looked for when the first id is opened, and once: files alone ask no server.
  let found: Promise<Where> | undefined
  const refs = new Map(written.map((one) => {
    const ref = parseDiagramRef(one, io.cwd, io.home)
    return [ref.kind === 'file' ? ref.path : `id ${ref.id}`, { one, ref }]
  }))
  return [...refs.values()].map(({ one, ref }): DiagramAsked => {
    if (ref.kind === 'file') return { label: shown(ref.path, io.cwd), named: { file: pathSaid(ref.path) }, open: () => openDiagram(one, globals, io) }
    return { label: idToCopy(ref.id), named: { id: idAsked(ref.id) }, open: async () => inWorkspace(await (found ??= resolveWhere(globals, io)), forgivingId(ref.id, listsThem(globals)), io.cwd) }
  })
}

/** How a run over several went. `failed`: the labels of what was not done. */
export interface Ran {
  of: number
  done: number
  failed: readonly string[]
  /** What was left when the run stopped. */
  notTried: number
}

/** Labels for the last line: the first of them, each short, since the line of each has named it whole. */
export const labelsSaid = (labels: readonly string[]): string => showSome(labels, (label) => (label.length > LONGEST_SHOWN ? `${cutTo(label, LONGEST_SHOWN)}…` : label))

/** A refusal that the next would meet too: nothing answers, something the command needs is not there, or the command line is wrong. */
export const failsForAll = ({ exit }: CliError): boolean => exit === EXIT.unavailable || exit === EXIT.usage

/**
 * Works on each item, one after the other. The line of each is written when it is done, so a run that is cut off
 * has said how far it came. One that is refused is said in its place and the run goes on; a refusal that all
 * would meet ends it. The last line, `end`, counts. Under `--json` the answer is one object, also where one was
 * refused. The exit code is that of the first refusal, else the first that an answer has.
 */
export async function oneByOne({ io, json }: Context, items: readonly Item[], end: (ran: Ran) => string): Promise<Outcome> {
  const results: Array<Record<string, unknown>> = []
  const failed: string[] = []
  let refusal: ExitCode | undefined
  let found: ExitCode = EXIT.ok
  let notTried = 0
  for (const [at, { label, named, run }] of items.entries()) {
    try {
      const answer = await run()
      results.push({ ...named, ok: true, ...(answer.json as Record<string, unknown>) })
      if (found === EXIT.ok) found = answer.exit ?? EXIT.ok
      if (!json) sayOne(io, label, answer)
    } catch (error) {
      const failure = toCliError(error)
      const left = items.length - at - 1
      failed.push(label)
      refusal ??= failure.exit
      results.push({ ...named, ok: false, error: failure.message, exit: failure.exit, ...failure.details })
      if (left > 0 && failsForAll(failure)) {
        notTried = left
        if (!json) io.err(`${NAME.failure}${failure.message}\nStopped at ${label}: ${left} not tried.`)
        break
      }
      if (!json) io.out(`${label}: not done: ${failure.message}`)
    }
  }
  const ran: Ran = { of: items.length, done: results.length - failed.length, failed, notTried }
  return {
    json: { of: ran.of, done: ran.done, failed: failed.length, ...(notTried > 0 ? { notTried } : {}), results },
    text: end(ran),
    exit: refusal ?? found,
  }
}

function sayOne(io: Context['io'], label: string, { text, warnings, kept }: Outcome): void {
  io.out(`${label}: ${text}`)
  for (const warning of warnings ?? []) io.err(`Warning: ${label}: ${warning}`)
  const said = keptSaid(kept)
  if (said !== undefined) io.err(`${label}: ${said}`)
}

/** The place as it was typed, for a line to copy that is to reach the same diagram: nothing where none was. */
export function placeTyped({ server, dir }: Context['globals']): string {
  if (server !== undefined) return ` --server ${toCopy(server, '<the address>', LONGEST_PATH)}`
  return dir === undefined ? '' : ` --dir ${toCopy(dir, '<the folder>', LONGEST_PATH)}`
}
