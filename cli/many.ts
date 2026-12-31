import { idToCopy, LONGEST_FOUND_ID, LONGEST_SHOWN, showBare, showSome } from '../src/api/fields'
import { cutTo, oneLine } from '../src/model/line'
import { NAME } from '../src/name.mjs'
import { flag } from './args'
import type { Parsed } from './args'
import type { Context, Outcome } from './command'
import { CliError, EXIT, toCliError, UsageError } from './errors'
import type { ExitCode } from './errors'
import { keptSaid } from './format'
import { commandName } from './host/installed'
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

/** The diagrams that a command line asks for, each once: those of `--all` in the order of `list`, else as they were named. `known`: the workspace, where the command has found it already. */
export async function diagramsAsked(ctx: Context, args: Parsed, known?: Where): Promise<DiagramAsked[]> {
  if (flag(args, 'all') !== true) return namedOnes(ctx, args.positionals, known)
  if (args.positionals.length > 0) throw new UsageError('Give diagrams or --all, not both.')
  const where = known ?? (await resolveWhere(ctx.globals, ctx.io))
  const listed = where.kind === 'server' ? await where.client.list() : await where.workspace.list()
  if (listed.length === 0) throw new CliError(`There are no diagrams ${where.kind === 'server' ? 'on' : 'in'} ${describeWhere(where)}.`, EXIT.notFound)
  return listed.map(({ id }) => ({ label: idToCopy(id), named: { id }, open: async () => inWorkspace(where, exactId(id), ctx.io.cwd) }))
}

/** An id as it was typed, whole for a script to match; of a text longer than any id no more than a refusal says. */
const idAsked = (typed: string): string => (typed.length <= LONGEST_FOUND_ID ? typed : showBare(typed))

function namedOnes({ globals, io }: Context, written: readonly string[], known?: Where): DiagramAsked[] {
  // The workspace is looked for when the first id is opened, and once: files alone ask no server.
  let found: Promise<Where> | undefined = known && Promise.resolve(known)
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
  /** What was left when the run ended before its last item. */
  notTried: number
  /** Whether the command was stopped from outside before it had ended. */
  stopped: boolean
}

/** How a run goes, where it is not one item after the other to the last. */
export interface Pace {
  /** How many items are worked on at a time: one where it is not said. */
  atOnce?: number
  /** Ends the run as it stands: no item is begun any more, and none that is being worked on is waited for. */
  stop?: AbortSignal
  /** A clock in thousandths of a second. With it, a run whose rest will take more than a minute says so after its third item. */
  clock?: () => number
}

/** A text of several lines as one entry of a run: the lines under its first are set in, so that each line at the edge is the command's own. */
export const setIn = (text: string): string => text.replace(/\r\n?|\n/g, '\n  ')

/** Labels for the last line: the first of them, each short, since the line of each has named it whole. */
export const labelsSaid = (labels: readonly string[]): string => showSome(labels, (label) => (label.length > LONGEST_SHOWN ? `${cutTo(label, LONGEST_SHOWN)}…` : label))

/** What is said of one item that needs a look, in an answer that passes the others by. */
export interface ToLookAt {
  label: string
  said: string
}

/** The most lines of such an answer, and the longest text of one: `--json` has all of it, and a tool says the rest when it is asked for that one. */
export const MOST_LINES = 40
const LONGEST_SAID = 400

/** One line for each that needs a look: those of which the same is said share one, and past `MOST_LINES` they are counted. */
export function linesToLookAt(all: readonly ToLookAt[]): string[] {
  const same = new Map<string, string[]>()
  for (const { label, said } of all) {
    const line = oneLine(said)
    const short = line.length > LONGEST_SAID ? `${cutTo(line, LONGEST_SAID).trimEnd()}…` : line
    same.set(short, [...(same.get(short) ?? []), label])
  }
  const lines = [...same]
  const rest = lines.slice(MOST_LINES).flatMap(([, labels]) => labels)
  return [...lines.slice(0, MOST_LINES).map(([said, labels]) => `${labelsSaid(labels)}: ${said}`), ...(rest.length > 0 ? [`${rest.length} more need a look: ${labelsSaid(rest)}.`] : [])]
}

/** A refusal that the next would meet too: nothing answers, something the command needs is not there, or the command line is wrong. */
export const failsForAll = ({ exit }: { exit?: number }): boolean => exit === EXIT.unavailable || exit === EXIT.usage

/** An item that has ended: with its answer, or refused. */
type Ended = { answer: Outcome } | { failure: CliError }

const ended = (item: Item): Promise<Ended> =>
  item.run().then(
    (answer) => ({ answer }),
    (error: unknown) => ({ failure: toCliError(error) }),
  )

const aborted = (stop: AbortSignal | undefined): Promise<void> =>
  new Promise((resolve) => {
    if (stop?.aborted) resolve()
    else stop?.addEventListener('abort', () => resolve(), { once: true })
  })

/** How long the rest of a run will take, for one that has more than a minute to go. */
function restSaid(left: number, thousandths: number): string | undefined {
  const minutes = Math.round(thousandths / 60_000)
  return thousandths <= 60_000 ? undefined : `Note: ${left} more, about ${minutes} minute${minutes === 1 ? '' : 's'} at this pace.`
}

/**
 * Works on each item, in their order: one after the other, or `atOnce` at a time. The line of each is written when
 * it is done and those before it are, so a run that is cut off has said how far it came. One that is refused is
 * said in its place and the run goes on; a refusal that all would meet ends it. The last line, `end`, counts.
 * Under `--json` the answer is one object, also where one was refused. The exit code is that of the first
 * refusal, else the first that an answer has.
 */
export async function oneByOne({ io, json }: Context, items: readonly Item[], end: (ran: Ran) => string, { atOnce = 1, stop, clock }: Pace = {}): Promise<Outcome> {
  const all: Array<Ended | undefined> = items.map(() => undefined)
  const results: Array<Record<string, unknown>> = []
  const failed: string[] = []
  let begun = 0
  let said = 0
  /** Set once an item met what the next would meet too: nothing is begun after it. */
  let over = false
  let endedBy: string | undefined
  let refusal: ExitCode | undefined
  let found: ExitCode = EXIT.ok

  const sayRefused = (label: string, failure: CliError, last: boolean): void => {
    // Those that were being worked on beside it met the same: the last line names them.
    if (failure.message === endedBy) return
    if (last || !failsForAll(failure)) {
      if (!json) io.out(`${label}: not done: ${setIn(failure.message)}`)
      return
    }
    endedBy ??= failure.message
    const left = items.length - begun
    if (!json) io.err(`${NAME.failure}${setIn(failure.message)}\nStopped at ${label}${left > 0 ? `: ${left} not tried` : ''}.`)
  }
  const say = (at: number, one: Ended): void => {
    const { label, named } = items[at]
    if ('answer' in one) {
      results.push({ ...named, ok: true, ...(one.answer.json as Record<string, unknown>) })
      if (found === EXIT.ok) found = one.answer.exit ?? EXIT.ok
      if (!json) sayOne(io, label, one.answer)
      return
    }
    const { failure } = one
    failed.push(label)
    refusal ??= failure.exit
    results.push({ ...named, ok: false, error: failure.message, exit: failure.exit, ...failure.details })
    sayRefused(label, failure, at === items.length - 1)
  }

  const from = clock?.() ?? 0
  let count = 0
  const work = async (): Promise<void> => {
    while (begun < items.length && !over && stop?.aborted !== true) {
      const at = begun++
      const one = await ended(items[at])
      if (stop?.aborted) return
      all[at] = one
      if ('failure' in one && failsForAll(one.failure)) over = true
      for (let next = all[said]; next !== undefined; next = all[said]) say(said++, next)
      count += 1
      if (count === 3 && clock && !over) {
        const left = items.length - count
        const note = restSaid(left, ((clock() - from) / count) * left)
        if (note !== undefined) io.err(note)
      }
    }
  }
  await Promise.race([Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, work)), aborted(stop)])
  const stopped = stop?.aborted === true
  // Of a run that was stopped, what had ended behind an item that had not.
  for (const [at, one] of all.entries()) if (at >= said && one !== undefined) say(at, one)

  const notTried = items.length - results.length
  const ran: Ran = { of: items.length, done: results.length - failed.length, failed, notTried, stopped }
  return {
    json: { of: ran.of, done: ran.done, failed: failed.length, ...(notTried > 0 ? { notTried } : {}), ...(stopped ? { stopped } : {}), results },
    text: end(ran),
    exit: refusal ?? (stopped ? EXIT.failed : found),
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
  return dir === undefined ? '' : folderTyped(dir)
}

/** The place for a line about this drawing: a file is found by its path, wherever the workspace is. */
export const placeOf = (handle: Pick<DiagramHandle, 'id'>, globals: Context['globals']): string => (handle.id() === null ? '' : placeTyped(globals))

/** A folder as the place of a line to copy. */
export const folderTyped = (folder: string): string => ` --dir ${toCopy(folder, '<the folder>', LONGEST_PATH)}`

/** The command that serves a folder of diagrams, for a person to copy. With no folder it serves the one that every command falls back to. */
export const serveItWith = (folder?: string): string => `${commandName()} serve${folder === undefined ? '' : folderTyped(folder)} --background`
