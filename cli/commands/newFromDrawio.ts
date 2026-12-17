import path from 'node:path'
import type { ApplyResult } from '../../src/api'
import { LONGEST_SHOWN } from '../../src/api/fields'
import { leftOutInAll, readDrawio } from '../../src/drawio'
import type { LeftOut } from '../../src/drawio'
import { answerOf, pageWanted } from '../../src/drawio/answer'
import { DRAWIO_LIMITS } from '../../src/drawio/limits'
import { cutName } from '../../src/drop/words'
import {
  DRY_RUN_MADE_NOTHING,
  leftOutSays,
  namesOneOfSeveral,
  notChangedSays,
  refusedSays,
  WRITES_THE_FILE_READ,
} from '../../src/drawio/words'
import type { ArchDocument } from '../../src/model/types'
import { USAGE } from '../../src/openFactory'
import { flag, list, text } from '../args'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, UsageError } from '../errors'
import { bytesOf, PIPE_WITHIN, sameFolder } from '../files'
import { expandHome } from '../where'

/** A name that is typed as the argument of `new` and ends so is the file of the diagram, as --file names one. */
export const NAMES_A_FILE = /\.json$/i

/** With --dry-run nothing is made, so nothing that names or places a diagram goes with it. */
export function refuseWhatMakes(args: Parsed): void {
  for (const option of ['file', 'force', 'id', 'name']) if (args.values[option] !== undefined) throw new UsageError(USAGE.makesNothing(`--${option}`), 'new')
  if (args.positionals.length > 0) throw new UsageError(USAGE.makesNothing("A diagram's name"), 'new')
}

/** One page of a draw.io file as it was read: the diagram that was made of it, and what the answer says of it, a sentence a line. */
export interface DrawioPageRead {
  doc: ArchDocument
  /** What was read of the page, then each kind that was left out. */
  lines: string[]
}

/** A draw.io file as it was read: the pages of which a diagram is made, and what the answer says of the file, in lines and under --json. */
export interface DrawioFileRead {
  /** In the order of the file: each page that is a diagram, or the one that --page names. */
  pages: DrawioPageRead[]
  /** What is said before the lines of the pages, and after them of the pages that were not read: nothing where one page is read. */
  before: string[]
  after: string[]
  /** That the file was not changed: the last line where a diagram was made. */
  notChanged: string
  json: Record<string, unknown>
}

/** Each kind that was left out as --json says it: with the line that says it. */
const leftOutSaid = (leftOut: readonly LeftOut[]): unknown[] => leftOut.map((one) => ({ ...one, says: leftOutSays(one) }))

/**
 * `new --from-drawio <file>`: the file is looked at, read within its bound and converted by the reader that File,
 * Open diagram asks. Nothing in it is run or fetched and nothing is written into it: a command line that names it
 * as the file of the diagram is refused before a byte is read.
 */
export async function readDrawioFileOf(ctx: Context, args: Parsed, written: string): Promise<DrawioFileRead> {
  for (const other of ['from-ops', 'from-open-factory']) if (text(args, other) !== undefined) throw new UsageError(USAGE.twoSources(`--${other}`, '--from-drawio'), 'new')
  if (list(args, 'leave-out').length > 0) throw new UsageError(USAGE.leaveOutAlone, 'new')
  if (written.trim() === '') throw new UsageError(USAGE.noDrawioFile, 'new')
  if (flag(args, 'dry-run')) refuseWhatMakes(args)

  const typed = (one: string): string => path.resolve(ctx.io.cwd, expandHome(one, ctx.io.home))
  const file = typed(written)
  const diagramFile = text(args, 'file') ?? args.positionals.find((name) => NAMES_A_FILE.test(name))
  if (diagramFile !== undefined && (await sameFolder(file, typed(diagramFile)))) throw new CliError(WRITES_THE_FILE_READ, EXIT.usage)

  const name = path.basename(file)
  // Whoever runs the command typed the name: a sentence says as much of it as the command line says back of any text that it was handed.
  const said = cutName(name, LONGEST_SHOWN)
  const bytes = await bytesOf(file, { most: DRAWIO_LIMITS.fileBytes, what: 'a file', tooLargeFor: 'to open as a diagram', tooLarge: () => refusedSays(said, { kind: 'tooLarge' }, 'made'), pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })
  const read = await readDrawio(bytes, name)
  if ('refused' in read) throw new CliError(refusedSays(said, read.refused, 'made'), EXIT.refused)
  const wanted = text(args, 'page')
  const chosen = wanted === undefined ? undefined : pageWanted(read, wanted, said, '--page')
  if (chosen !== undefined && 'refused' in chosen) throw new CliError(chosen.refused, EXIT.refused)
  const { pages, before, after } = answerOf(read, said, chosen)
  const several = read.inFile > 1
  return {
    pages: pages.map(({ page, lines }) => ({ doc: page.doc, lines })),
    before,
    after,
    notChanged: notChangedSays(said),
    json: {
      from: file,
      pages: pages.map(({ page: { number, counts, leftOut } }) => (several ? { number, ...counts, ...(chosen ? {} : { leftOut: leftOutSaid(leftOut) }) } : counts)),
      pagesNotRead: read.inFile - pages.length,
      leftOut: leftOutSaid(leftOutInAll(pages.map((one) => one.page))),
    },
  }
}

/** Refused where an option or an argument that names one diagram comes with a file of which several diagrams are made. */
export function refuseOneNameForSeveral(args: Parsed, read: DrawioFileRead): void {
  if (read.pages.length < 2) return
  for (const option of ['file', 'id', 'name']) if (args.values[option] !== undefined) throw new UsageError(namesOneOfSeveral(`--${option}`, read.pages.length), 'new')
  if (args.positionals.length > 0) throw new UsageError(namesOneOfSeveral("A diagram's name", read.pages.length), 'new')
}

/** The diagram of a page of a draw.io file under the name that its command line gave it: the whole drawing, which each door of `new` is handed. */
export const drawnOf = (page: DrawioPageRead, name: string): ApplyResult => ({ doc: { ...page.doc, name }, results: [], warnings: [] })

/** Every line of the answer about a file: `ofPage` says what follows the lines of each page. */
const linesOf = (read: DrawioFileRead, ofPage: (at: number) => string[]): string[] => [...read.before, ...read.pages.flatMap((page, at) => [...page.lines, ...ofPage(at)]), ...read.after]

/** The answer about a file that was only looked at: what each page holds and what would be left out. */
export const lookedAt = (read: DrawioFileRead): Outcome => ({ json: { ...read.json, made: false }, text: [...linesOf(read, () => []), DRY_RUN_MADE_NOTHING].join('\n') })

/** The keys of an answer of `new` about one diagram that it made. */
const keysOf = ({ json }: Outcome): Record<string, unknown> => (typeof json === 'object' && json !== null ? { ...json } : {})

/**
 * The answer about a file of which diagrams were made: what was read, after each page the answer of `new` about
 * its diagram, and that the file was not changed. Under --json the keys of the first diagram stand where those
 * of the one diagram stood, and `diagrams` holds the keys of each where there are several.
 */
export function madeOf(read: DrawioFileRead, made: readonly Outcome[]): Outcome {
  return {
    json: { ...read.json, made: true, ...keysOf(made[0]), ...(made.length > 1 ? { diagrams: made.map(keysOf) } : {}) },
    text: [...linesOf(read, (at) => [made[at].text]), read.notChanged].join('\n'),
    warnings: made.flatMap((one) => one.warnings ?? []),
  }
}
