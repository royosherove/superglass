import { stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Exporter } from '../../server'
import type { ExportFormat, ExportRequestOptions } from '../../server'
import { PAGES_AT_MOST } from '../../server/pagesAtOnce'
import { idToCopy } from '../../src/api/fields'
import { levelsOf } from '../../src/api/levels'
import type { ArchDocument } from '../../src/model/types'
import { flag, text } from '../args'
import type { Parsed } from '../args'
import { ServerUnreachable } from '../client'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { fileNameOf, inFolderOf, namesTaken, refuseTooMany } from '../filesOfMany'
import type { Inside } from '../filesOfMany'
import { plural } from '../format'
import { asksSeveral, diagramsAsked, failsForAll, labelsSaid, oneByOne, setIn, SEVERAL_OPTIONS } from '../many'
import type { DiagramAsked, Item, Ran } from '../many'
import { isPath, pathInMarks, pathSaid } from '../pathSaid'
import { localExports } from '../render'
import type { LocalExports } from '../render'
import { expandHome, fileStem } from '../where'
import type { DiagramHandle } from '../where'

/**
 * `export` and `screenshot` over several diagrams, and over every level of one: a file for each in one folder. The
 * drawings are read first, to know the levels and the names of the files; then the files are made in the order of
 * the list, pictures up to four at a time. Where no server is running, one is started for the whole list. It ends
 * with the command, also where the command is stopped.
 */

export const MANY_OPTIONS = { ...SEVERAL_OPTIONS, 'every-level': { type: 'boolean' } } as const

/** Whether a command line asks for a file for each of several: several diagrams, or every level. */
export const asksForMany = (args: Parsed): boolean => asksSeveral(args) || flag(args, 'every-level') === true

/** What the files of one run share: the server that draws them, and a last look before one is written. */
export interface RunOfMany {
  by: LocalExports
  /** Asked when the bytes of a file are there and nothing is written yet. */
  mayWrite: () => Promise<void>
  /** Asked after work that held the thread: it never answers where a stop came meanwhile. */
  stopHeard: () => Promise<void>
}

/** What each file of the run is, and how one is made. */
export interface FilesAsked {
  format: ExportFormat
  options: ExportRequestOptions
  command: string
  /** Makes one file at `out`. */
  make: (handle: DiagramHandle, out: string, options: ExportRequestOptions, run: RunOfMany) => Promise<Outcome | null>
}

/** The formats of one picture: a server makes several of them at a time. */
export const PICTURES: readonly ExportFormat[] = ['png', 'jpeg', 'webp']

/** The formats of a text, which a person may have written by hand under such a name: a run says how many it replaced. */
const TEXTS: readonly ExportFormat[] = ['md', 'yaml', 'svg']

/**
 * From how many connectors on a drawing is given to the system while the command lays it out itself. Below it
 * that takes about a second, and a stop is heard after it.
 */
export const LAID_OUT_LONG = 200

/** The options that put a run, a story or a movie into a file: those are of the main diagram. */
export const OF_THE_MAIN_DIAGRAM = ['scenario', 'part', 'whatIf', 'lens', 'work', 'beat', 'time', 'movie', 'second'] as const

function refuseWhatIsOfOne(args: Parsed, { format, options }: FilesAsked): void {
  if (flag(args, 'every-level') !== true) {
    if (options.diagram !== undefined) throw new UsageError('--in is a diagram inside one drawing: name one drawing with it, or give --every-level for every diagram inside each.')
    return
  }
  if (options.diagram !== undefined) throw new UsageError('--every-level takes every diagram of a drawing: leave --in out.')
  if (format === 'pdf' || format === 'pptx') throw new UsageError(`A ${format} holds every level already, each in a section of its own: leave --every-level out.`)
  if ((options.what ?? 'diagram') !== 'diagram' || OF_THE_MAIN_DIAGRAM.some((key) => options[key] !== undefined)) {
    throw new UsageError('A scenario, a story and a movie are of the main diagram: leave --every-level out.')
  }
}

/** The folder that `--out` names for the files. */
async function folderAsked({ io }: Context, args: Parsed, command: string): Promise<string> {
  const out = text(args, 'out')
  if (out === undefined || out.trim() === '') throw new UsageError('Say where the files go: --out <folder>.')
  if (out === '-') throw new UsageError('--out - writes one file to standard output. For several name a folder: --out <folder>.')
  if (!isPath(out)) throw new UsageError(`--out names a folder where several files are written; ${pathInMarks(out)} cannot be the path of one.`)
  const folder = path.resolve(io.cwd, expandHome(out, io.home))
  const there = await stat(folder).catch(() => undefined)
  if (there?.isDirectory()) return folder
  if (there !== undefined || /\.(png|jpe?g|webp|svg|pdf|pptx|gif|mp4|webm|glb|md|ya?ml|json)$/i.test(out)) {
    throw new UsageError(`--out names a folder where several files are written; got ${there === undefined ? '' : 'the file '}${pathInMarks(out)}.${command === 'screenshot' ? ' For one picture of them all add --sheet.' : ''}`)
  }
  return folder
}

/** A file of the run: what it is of, and how it is made or why it is not. */
interface Planned extends Omit<Item, 'run'> {
  file: { handle: DiagramHandle; out: string; inside: string | null; long: boolean } | CliError
}

/** The levels of a drawing that are asked for: the main diagram alone, or each diagram inside too. */
function levelsAsked(document: ArchDocument, everyLevel: boolean): Array<Inside | null> {
  return everyLevel ? levelsOf(document).map(({ diagram, name }) => (diagram === null ? null : { id: diagram, name: name ?? '' })) : [null]
}

/** How many connectors a drawing holds, with every diagram inside. */
const connectorsIn = ({ edges, diagrams }: ArchDocument): number =>
  [edges, ...Object.values(diagrams ?? {}).map((diagram) => diagram?.edges)].reduce((count, of) => count + Object.keys(of ?? {}).length, 0)

/** One diagram of a run: the main one of a drawing (`inside` null) or one inside a shape, or why the drawing cannot be read. */
export interface DiagramOfRun extends Omit<Item, 'run'> {
  /** The label of its drawing. */
  drawing: string
  of: { handle: DiagramHandle; inside: Inside | null; long: boolean } | CliError
}

/**
 * Every diagram of a run, in its order. A drawing that cannot be read is one that fails.
 * @throws CliError where no drawing can be reached
 */
export async function diagramsOfRun(asked: readonly DiagramAsked[], everyLevel: boolean): Promise<DiagramOfRun[]> {
  const diagrams: DiagramOfRun[] = []
  const drawings = new Set<string>()
  for (const { label, named, open } of asked) {
    try {
      const handle = await open()
      const { document } = await handle.read()
      const levels = levelsAsked(document, everyLevel)
      const long = connectorsIn(document) > LAID_OUT_LONG
      const id = handle.id()
      // One drawing that was named in two ways is one drawing.
      const known = id === null ? `file ${handle.file() ?? ''}` : `id ${id}`
      if (drawings.has(known)) continue
      drawings.add(known)
      for (const inside of levels) {
        diagrams.push({
          drawing: label,
          label: inside === null ? label : `${label} [${idToCopy(inside.id)}]`,
          named: { ...named, ...(inside === null ? {} : { level: inside.id, name: inside.name }) },
          of: { handle, inside, long },
        })
      }
    } catch (error) {
      const failure = toCliError(error)
      if (failsForAll(failure)) throw failure
      diagrams.push({ drawing: label, label, named, of: failure })
    }
  }
  return diagrams
}

/**
 * Every file of the run, in its order. A drawing that cannot be read is one file that is not made; so is a file
 * whose name an earlier one of the run has.
 * @throws CliError where no drawing can be reached, and (exit 4) for more files than one run makes
 */
async function planned(asked: readonly DiagramAsked[], folder: string, extension: string, everyLevel: boolean): Promise<Planned[]> {
  refuseTooMany(asked.length)
  const names = namesTaken()
  const files = (await diagramsOfRun(asked, everyLevel)).map(({ label, named, of }): Planned => {
    if (of instanceof CliError) return { label, named, file: of }
    const { handle, inside, long } = of
    const name = fileNameOf(handle.id() ?? fileStem(handle.file() ?? ''), inside, extension)
    const other = names.take(name, label)
    const file = other === undefined ? { handle, out: inFolderOf(folder, name), inside: inside?.id ?? null, long } : new CliError(`its file would be ${pathInMarks(name)}, which is the file of ${other}. Make it by itself, with --out <file>.`, EXIT.refused)
    return { label, named, file }
  })
  refuseTooMany(files.length)
  return files
}

/** The ways a person or a program stops the command. */
const STOPS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const

/** For what is not to go on once the command was stopped. */
const never = <Nothing>(): Promise<Nothing> => new Promise(() => undefined)

/**
 * A stop of the command while its files are made. Nothing is begun after it; a file that is being written is
 * written to its end; then `signal` tells the run to end as it stands, and the command ends with the number of
 * that stop.
 *
 * Work that holds the thread is told of no stop before it is over. So one is asked for after each such piece; and
 * for an item that takes long in one go (`long`) the stops are the system's until its writing begins: it ends the
 * command at once, as it ends one that makes a single file.
 */
export function heardStop() {
  const halt = new AbortController()
  const writes = new Set<Promise<void>>()
  let heard = false
  let listening = false
  const listen = (): void => {
    if (listening || heard) return
    listening = true
    STOPS.forEach((stop) => process.on(stop, onStop))
  }
  const noLonger = (): void => {
    listening = false
    STOPS.forEach((stop) => process.off(stop, onStop))
  }
  /** Lets a stop that waits be told: it is read in the turn after this one. */
  const stopHeard = async (): Promise<void> => {
    for (let turn = 0; turn < 2; turn++) await new Promise((next) => setImmediate(next))
    if (heard) return never()
  }
  function onStop(stop: NodeJS.Signals): void {
    heard = true
    noLonger()
    process.once('exit', () => {
      process.exitCode = 128 + os.constants.signals[stop]
    })
    void Promise.all(writes).then(() => setImmediate(() => halt.abort()))
  }
  listen()
  return {
    signal: halt.signal,
    heard: () => heard,
    /** Runs one item. `mayWrite` stands before its writing, and never answers once a stop was heard; nor does `stopHeard`. */
    during: async <Done>(work: (at: Pick<RunOfMany, 'mayWrite' | 'stopHeard'>) => Promise<Done>, { long = false } = {}): Promise<Done> => {
      await stopHeard()
      if (long) noLonger()
      let written = (): void => undefined
      try {
        return await work({
          stopHeard,
          mayWrite: async () => {
            listen()
            if (heard) return never()
            const write = new Promise<void>((resolve) => (written = resolve))
            writes.add(write)
            void write.then(() => writes.delete(write))
          },
        })
      } finally {
        written()
        listen()
      }
    },
    noLonger,
  }
}

/** The last line of a run. `replaced`: how many files that stood were replaced, asked when the run has ended. */
const endSaid = (folder: string, replaced: () => number) => ({ of, done, failed, notTried, stopped }: Ran): string =>
  [
    `Wrote ${done} of ${plural(of, 'file')} into ${pathSaid(folder)}.`,
    ...(replaced() > 0 ? [`${replaced()} of them replaced a file that was there.`] : []),
    ...(failed.length > 0 ? [`Not done: ${labelsSaid(failed)}.`] : []),
    ...(notTried > 0 ? [stopped ? `Stopped with ${notTried} left.` : `${notTried} not tried.`] : []),
  ].join(' ')

export async function outputOfMany(ctx: Context, args: Parsed, extension: string, asked: FilesAsked): Promise<Outcome> {
  const { format, options, command, make } = asked
  refuseWhatIsOfOne(args, asked)
  const folder = await folderAsked(ctx, args, command)
  const files = await planned(await diagramsAsked(ctx, args), folder, extension, flag(args, 'every-level') === true)
  const by = localExports({ stopsHeard: true })
  const stop = heardStop()
  /** Whether a file of this run was made: what it needs is then there. */
  let made = false
  let replaced = 0
  const items = files.map(({ label, named, file }): Item => ({
    label,
    named,
    run: () => stop.during(async (at) => {
      if (file instanceof CliError) throw file
      try {
        const outcome = await make(file.handle, file.out, file.inside === null ? options : { ...options, diagram: file.inside }, { by, ...at })
        if (outcome === null) throw new CliError(`${command} wrote no file.`)
        made = true
        if (TEXTS.includes(format) && (outcome.json as { replaced?: boolean }).replaced) replaced += 1
        return { ...outcome, text: setIn(outcome.text) }
      } catch (error) {
        const failure = toCliError(error)
        // A browser that did not start for this one, where it did for another, says nothing of the rest.
        if (made && failure.exit === EXIT.unavailable && !(error instanceof ServerUnreachable)) throw new CliError(failure.message, EXIT.failed, failure.details)
        throw failure
      }
    }, { long: !(file instanceof CliError) && file.long && file.handle.kind !== 'server' && !Exporter.needsBrowser(format, options) }),
  }))
  try {
    return await oneByOne(ctx, items, endSaid(folder, () => replaced), {
      atOnce: PICTURES.includes(format) ? PAGES_AT_MOST : 1,
      stop: stop.signal,
      clock: () => performance.now(),
    })
  } finally {
    stop.noLonger()
    // After a stop nobody waits: the browsers and the folder of the server go as the process ends.
    if (stop.heard()) void by.close()
    else await by.close()
  }
}
