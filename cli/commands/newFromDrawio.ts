import { realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type { ApplyResult } from '../../src/api'
import { slugify } from '../../server/workspace'
import { LONGEST_SHOWN } from '../../src/api/fields'
import { pageFailed, pageRefused } from '../../src/api/pagesInPlace'
import { leftOutInAll, readDrawio } from '../../src/drawio'
import type { DrawioAsked, DrawioPage, LeftOut } from '../../src/drawio'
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
import { heldUnread, notMadeSays } from '../../src/import/door'
import type { ArchDocument } from '../../src/model/types'
import { USAGE } from '../../src/openFactory'
import { flag, list, text } from '../args'
import type { Parsed } from '../args'
import type { Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { bytesOf, noFileAt, PIPE_WITHIN, refuseNoFile, sameFolder } from '../files'
import { expandHome } from '../where'

/** A name that is typed as the argument of `new` and ends so is the file of the diagram, as --file names one. */
export const NAMES_A_FILE = /\.json$/i

/** With --dry-run nothing is made, so nothing that names or places a diagram goes with it. */
export function refuseWhatMakes(args: Parsed): void {
  for (const option of ['file', 'force', 'replace', 'if-revision', 'id', 'name']) if (args.values[option] !== undefined) throw new UsageError(USAGE.makesNothing(`--${option}`), 'new')
  if (args.positionals.length > 0) throw new UsageError(USAGE.makesNothing("A diagram's name"), 'new')
}

/** One page of a file as it was read: the diagram that was made of it, and what the answer says of it, a sentence a line. */
export interface DrawioPageRead {
  doc: ArchDocument
  /** Its place among the pages of the file, from 1, as --page takes it. */
  number: number
  /** What was read of the page, then each kind that was left out. */
  lines: string[]
}

/** A file of another diagram tool as it was read: the pages of which a diagram is made, and what the answer says of the file, in lines and under --json. */
export interface DrawioFileRead {
  /** In the order of the file: each page that is a diagram, or the one that --page names. Of a format of which one diagram is read: that one. */
  pages: DrawioPageRead[]
  /** What is said before the lines of the pages, and after them of the pages that were not read and of the way to shapes where a page opened as a Sankey. */
  before: string[]
  after: string[]
  /** That the file was not changed: the last line where a diagram was made. */
  notChanged: string
  json: Record<string, unknown>
}

/** Each kind that was left out as --json says it: with the line that says it. */
const leftOutSaid = (leftOut: readonly LeftOut[]): unknown[] => leftOut.map((one) => ({ ...one, says: leftOutSays(one) }))

/** What was made of a page as --json says it: its shapes and connectors; where it opened as a Sankey, that with its bands; that its table was not used, where it keeps one and is drawn as any other page; that it is drawn as a Sankey and was asked for as shapes; why its wide connectors were turned down as a Sankey; and why a Sankey that was asked for was not made of it. */
const madeSaid = ({ counts, sankey, tableNotUsed, asShapes, turnedDown, nearly, noSankey }: DrawioPage): Record<string, unknown> => ({
  ...counts,
  ...(sankey && { sankey }),
  ...(tableNotUsed && { tableNotUsed }),
  ...(asShapes && { asShapes }),
  ...(turnedDown && { turnedDown }),
  ...(nearly && { nearly }),
  ...(noSankey && { noSankey }),
})

/** An option of `new` that reads a file of another diagram tool: its name, and its two sentences. */
export interface ReadsAFile {
  option: 'from-drawio' | 'from'
  /** Said where nothing follows the option. */
  noFile: string
  /** Said where the command line names the file that is read as the file of the diagram. */
  writesTheFileRead: string
}

const FROM_DRAWIO: ReadsAFile = { option: 'from-drawio', noFile: USAGE.noDrawioFile, writesTheFileRead: WRITES_THE_FILE_READ }

/** Every option that names what a new diagram is made from: one of them in a command line. */
const SOURCES = ['from-ops', 'from-open-factory', 'from-drawio', 'from']

/** The file that an option of `new` reads, as it was typed: where it is, its own name, the name of the file that it leads to where it is a link, and its name as a sentence shows it. */
export interface FileToConvert {
  file: string
  name: string
  real: string
  said: string
}

/**
 * The name of the file that a path leads to: a link is held by it as by its own name. Where something that is no
 * folder stands at the path and the system does not say its real path, the path is refused as one where no file
 * is, as the agent's tool refuses it, and nothing is opened.
 */
async function realNameOf(file: string): Promise<string> {
  const real = await realpath(file).catch(() => null)
  if (real !== null) return path.basename(real)
  const found = await stat(file).catch(() => null)
  if (found !== null && !found.isDirectory()) throw noFileAt(file)
  return path.basename(file)
}

/**
 * What a command line that reads a file of another diagram tool is held to before a byte is read: one source,
 * nothing that names a diagram beside --dry-run, and no word that names the file read as the file of the
 * diagram, since nothing is ever written into it.
 */
export async function fileToConvert(ctx: Context, args: Parsed, written: string, by: ReadsAFile): Promise<FileToConvert> {
  for (const other of SOURCES) if (other !== by.option && text(args, other) !== undefined) throw new UsageError(USAGE.twoSources(`--${other}`, `--${by.option}`), 'new')
  if (list(args, 'leave-out').length > 0) throw new UsageError(USAGE.leaveOutAlone, 'new')
  if (written.trim() === '') throw new UsageError(by.noFile, 'new')
  if (flag(args, 'dry-run')) refuseWhatMakes(args)

  const typed = (one: string): string => path.resolve(ctx.io.cwd, expandHome(one, ctx.io.home))
  const file = typed(written)
  const diagramFile = text(args, 'file') ?? args.positionals.find((name) => NAMES_A_FILE.test(name))
  if (diagramFile !== undefined && (await sameFolder(file, typed(diagramFile)))) throw new CliError(by.writesTheFileRead, EXIT.usage)

  const name = path.basename(file)
  // Whoever runs the command typed the name: a sentence says as much of it as the command line says back of any text that it was handed.
  return { file, name, real: await realNameOf(file), said: cutName(name, LONGEST_SHOWN) }
}

/** The flag that opens every page of a draw.io file as shapes and connectors, as a sentence writes it. */
export const AS_SHAPES = '--as-shapes'

/** The flag that opens as a Sankey every page of a draw.io file whose wide connectors bear the marks of one, as a sentence writes it. */
export const AS_SANKEY = '--as-sankey'

/** The flag of the reading that was asked for with the file: none where neither was given. Both together are refused before a file is looked at. */
export const readingFlag = (args: Parsed): typeof AS_SHAPES | typeof AS_SANKEY | undefined => (flag(args, 'as-shapes') ? AS_SHAPES : flag(args, 'as-sankey') ? AS_SANKEY : undefined)

/** What each flag asks of the reader. */
const ASKED: Record<typeof AS_SHAPES | typeof AS_SANKEY, DrawioAsked> = { [AS_SHAPES]: 'shapes', [AS_SANKEY]: 'sankey' }

/** The bytes of a draw.io file as its reader reads them: the pages of which a diagram is made, or the one that --page names; with --as-shapes none of them as a Sankey, and with --as-sankey also those as one that were turned down. Nothing in the file is run or fetched. */
export async function drawioRead({ file, name, said }: FileToConvert, bytes: Uint8Array, args: Parsed): Promise<DrawioFileRead> {
  const reading = readingFlag(args)
  const read = await readDrawio(bytes, name, { ...(reading && { asked: ASKED[reading] }) })
  if ('refused' in read) throw new CliError(refusedSays(said, read.refused, 'made'), EXIT.refused)
  const wanted = text(args, 'page')
  const chosen = wanted === undefined ? undefined : pageWanted(read, wanted, said, '--page')
  if (chosen !== undefined && 'refused' in chosen) throw new CliError(chosen.refused, EXIT.refused)
  const { pages, before, after } = answerOf(read, said, { shapes: `add ${AS_SHAPES}`, sankey: `add ${AS_SANKEY}` }, chosen)
  const several = read.inFile > 1
  return {
    pages: pages.map(({ page, lines }) => ({ doc: page.doc, number: page.number, lines })),
    before,
    after,
    notChanged: notChangedSays(said),
    json: {
      from: file,
      pages: pages.map(({ page }) => (several ? { number: page.number, ...madeSaid(page), ...(chosen ? {} : { leftOut: leftOutSaid(page.leftOut) }) } : madeSaid(page))),
      pagesNotRead: read.inFile - pages.length,
      leftOut: leftOutSaid(leftOutInAll(pages.map((one) => one.page))),
    },
  }
}

/**
 * `new --from-drawio <file>`: the file is looked at, read within its bound and converted by the reader that File,
 * Open diagram asks. Nothing in it is run or fetched and nothing is written into it: a command line that names it
 * as the file of the diagram is refused before a byte is read.
 */
export async function readDrawioFileOf(ctx: Context, args: Parsed, written: string): Promise<DrawioFileRead> {
  const typed = await fileToConvert(ctx, args, written, FROM_DRAWIO)
  // A name that ends as a file that is told and never read ends is no draw.io file, whatever the file holds: it is looked at and no byte of it is read.
  if (heldUnread([typed.name, typed.real])) {
    await refuseNoFile(typed.file, { what: 'a file' })
    throw new CliError(notMadeSays({ to: 'nowhere' }, { name: typed.said, bytes: 0 }), EXIT.refused)
  }
  const bytes = await bytesOf(typed.file, { most: DRAWIO_LIMITS.fileBytes, what: 'a file', tooLargeFor: 'to open as a diagram', tooLarge: () => refusedSays(typed.said, { kind: 'tooLarge' }, 'made'), pipeWithin: ctx.io.pipeWithin ?? PIPE_WITHIN })
  return drawioRead(typed, bytes, args)
}

/** Refused where an option or an argument that names one diagram comes with a file of which several diagrams are made. */
export function refuseOneNameForSeveral(args: Parsed, read: DrawioFileRead): void {
  if (read.pages.length < 2) return
  for (const option of ['file', 'id', 'if-revision', 'name']) if (args.values[option] !== undefined) throw new UsageError(namesOneOfSeveral(`--${option}`, read.pages.length), 'new')
  if (args.positionals.length > 0) throw new UsageError(namesOneOfSeveral("A diagram's name", read.pages.length), 'new')
}

/** Refused where --replace comes with a file two of whose diagrams would have one id: the second would go in the place of the first. */
export function refuseReplacingItself(args: Parsed, read: DrawioFileRead): void {
  if (!flag(args, 'replace')) return
  const ids = read.pages.map((page) => slugify(page.doc.name))
  const id = ids.find((one, at) => ids.indexOf(one) !== at)
  if (id !== undefined) throw new CliError(`Two diagrams of this file would have the id "${id}", so nothing was made: the second would replace the first. Make one page at a time: --page <number> --id <id> --replace.`, EXIT.refused)
}

/** Asks of every page what `ask` says before the first is written, so that a page that is refused leaves the others as they are too. */
export async function askEachPage(read: DrawioFileRead, ask: (page: DrawioPageRead) => Promise<unknown>): Promise<void> {
  for (const page of read.pages)
    await ask(page).catch((error: unknown) => {
      const { message, exit, details } = toCliError(error)
      // Only a refusal says that nothing was written: what a server of an earlier version did is in its own sentence.
      throw exit === EXIT.refused ? new CliError(pageRefused({ number: page.number, name: page.doc.name }, message), exit, details) : error
    })
}

/** What became of one page: the answer of `new`, and its lines about the diagram alone, with the way back of one that was replaced. */
export type PageAnswer = Outcome & { done: string[] }

/**
 * Makes the diagram of each page, one after the other. Where one fails the refusal says what was written before
 * it, under --json as `diagrams` and, by their ids alone, as `madeBefore`. `again`: what the person types once more, where that leaves those as they are.
 */
export async function makeEachPage(read: DrawioFileRead, make: (page: DrawioPageRead) => Promise<PageAnswer>, again?: string): Promise<PageAnswer[]> {
  const made: PageAnswer[] = []
  for (const [at, page] of read.pages.entries())
    made.push(
      await make(page).catch((error: unknown) => {
        if (made.length === 0) throw error
        const { message, exit, details: { made: _none, ...details } } = toCliError(error)
        const after = exit === EXIT.refused ? read.pages.length - at - 1 : undefined
        const diagrams = made.map(keysOf)
        throw new CliError(pageFailed({ number: page.number, name: page.doc.name }, message, made.flatMap((one) => one.done), { after, again }), exit, { ...details, madeBefore: diagrams.map(({ id }) => id), diagrams })
      }),
    )
  return made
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
