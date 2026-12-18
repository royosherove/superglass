import { saidAlone } from '../drop/words'
import { NAME } from '../name.mjs'
import { FORMAT } from './firstElement'
import { convertingBegins } from './firstWords'
import type { LeftOut, LeftOutKind } from './kinds'
import { DRAWIO_LIMITS } from './limits'

/** Why a file is not read into a diagram. Of one that holds too many, `shapes` counts every cell that is no connector, the first layer aside. */
export type Refused = { kind: 'tooLarge' | 'unpacksTooLarge' | 'noUnpacking' | 'nothingDrawn' | 'damaged' | 'notDrawio' } | { kind: 'tooMany'; shapes: number; connectors: number }

/** A page of a file that was read and is no diagram, by its number from 1, and why. */
export interface PageNotOpened {
  number: number
  refused: Refused
}

const count = (n: number): string => n.toLocaleString('en-US')

/** What a message says of each kind that was left out: of one thing, and of several. */
const LEFT_OUT: Record<LeftOutKind, { one: string; several: (n: string) => string }> = {
  icons: { one: '1 icon, now a plain box', several: (n) => `${n} icons, now plain boxes` },
  pictures: { one: '1 picture, now a plain box', several: (n) => `${n} pictures, now plain boxes` },
  otherShapes: { one: '1 other shape, now a plain box', several: (n) => `${n} other shapes, now plain boxes` },
  nowZones: { one: '1 picture, icon or other shape with shapes on it, now a zone', several: (n) => `${n} pictures, icons and other shapes with shapes on them, now zones` },
  styles: { one: 'styles of 1 shape or label', several: (n) => `styles of ${n} shapes and labels` },
  looseConnectors: { one: '1 connector that ends on no shape', several: (n) => `${n} connectors that end on no shape` },
  links: { one: 'links and details of 1 shape', several: (n) => `links and details of ${n} shapes` },
  merged: { one: '1 layer or group, merged', several: (n) => `${n} layers or groups, merged` },
  notRead: { one: '1 other thing that was not read', several: (n) => `${n} other things that were not read` },
}

/** One kind that was left out, as a message counts it. */
export const leftOutSays = ({ kind, count: n }: LeftOut): string => (n === 1 ? LEFT_OUT[kind].one : LEFT_OUT[kind].several(count(n)))

/**
 * A page that keeps the table of a Sankey in a cell, by its number, from 1. With `bands` it is that Sankey, of so
 * many bands. `notUsed`: it is drawn as any other page, since the bars and bands of the table would take the pages
 * of the file together past the most that they may hold.
 */
export type SankeyPage = { number: number; bands: number } | { number: number; notUsed: true }

/** The pages of a file as a door opened them: how many the file has, how many were opened, the pages that were read and are no diagram, and those among the opened that keep the table of a Sankey. */
export interface PagesOpened {
  inFile: number
  opened: number
  notOpened: readonly PageNotOpened[]
  asSankey?: readonly SankeyPage[]
}

/** What a page, or a table, that is not taken would do to the pages of a file together. */
const PAST_THE_MOST = `would take the file past ${count(DRAWIO_LIMITS.ofEach)} shapes or connectors`

/** Why a page that was read is not opened, after "page 3, which". */
function whyNoPage(refused: Refused): string {
  switch (refused.kind) {
    case 'nothingDrawn':
      return 'has nothing drawn'
    case 'tooMany':
      return PAST_THE_MOST
    case 'unpacksTooLarge':
      return `would take the file past ${megabytes(DRAWIO_LIMITS.unpackedBytes)} unpacked`
    case 'noUnpacking':
      return 'is in the compressed form, which this browser cannot unpack'
    default:
      return 'is damaged'
  }
}

/** The pages of a file that were not opened, each kind once: those that are no diagram by their numbers, those that found no free tab, and those after the most that are read. */
function notOpenedSays({ inFile, opened, notOpened }: PagesOpened): string {
  const read = Math.min(inFile, DRAWIO_LIMITS.pages)
  const noTab = read - notOpened.length - opened
  const said = [
    ...notOpened.map(({ number, refused }) => `page ${count(number)}, which ${whyNoPage(refused)}`),
    ...(noTab > 0 ? [`${some(noTab, 'page')} that no tab was free for`] : []),
    ...(inFile > read ? [`${some(inFile - read, 'page')} after the first ${count(read)}`] : []),
  ]
  return said.length > 0 ? ` Not opened: ${said.join('; ')}.` : ''
}

/**
 * THE ONE SENTENCE of a file that was opened: as a new diagram where it has one page, and else how many of its
 * pages were opened as tabs and which were not; what was left out of all that were opened; and that the file stays.
 */
export function openedSays(fileName: string, pages: PagesOpened, leftOut: readonly LeftOut[]): string {
  const file = saidAlone(fileName, `a ${FORMAT} file`)
  const { inFile, opened, asSankey = [] } = pages
  const as = inFile === 1 ? `${file} as a new diagram` : `${opened < inFile ? `${count(opened)} of the` : 'the'} ${count(inFile)} pages of ${file} as ${opened === 1 ? 'a tab' : 'tabs'}`
  const left = leftOut.length > 0 ? ` Left out${opened > 1 ? ' in all' : ''}: ${leftOut.map(leftOutSays).join('; ')}.` : ''
  const sankeys = sankeysSay(asSankey).map((sentence) => ` ${sentence}`).join('')
  return `Opened ${as}.${sankeys}${notOpenedSays(pages)}${left} The ${FORMAT} file stays as it is.`
}

/** One kind as the bar counts it: nothing where there is none of it. */
const soFar = (n: number, one: string): string[] => (n === 0 ? [] : [`${count(n)} ${one}${n === 1 ? '' : 's'}`])

/**
 * THE WORDS OF THE BAR while a file is converted: the file and, while it is read, the shapes and the connectors
 * that were read so far. `'drawing'`: the file is read and its diagram is being drawn, which is said with no
 * counts, since the diagram may hold fewer than were read.
 */
export function convertingSays(fileName: string, at: { shapes: number; connectors: number } | 'drawing' = { shapes: 0, connectors: 0 }): string {
  if (at === 'drawing') return `Drawing the diagram of ${saidAlone(fileName, `a ${FORMAT} file`)}`
  const read = [...soFar(at.shapes, 'shape'), ...soFar(at.connectors, 'connector')].join(', ')
  return `${convertingBegins(fileName)}${read && `: ${read}`}`
}

/** How the one sentence of a refusal ends, by where it is said: where a file is opened, and where a diagram is made of one. */
const NOTHING = { opened: 'so nothing was opened', made: 'so nothing was made' }

/** The most pages that a sentence names by their numbers: of more it says how many more there are. */
const MOST_NAMED = 3

/** Pages as a sentence names them after the word for them: "2", "2 and 3", "1, 2 and 3", "1, 2, 3 and 9 more". */
function numbersNamed(numbers: readonly number[]): string {
  const named = numbers.slice(0, MOST_NAMED).map(count)
  const more = numbers.length - named.length
  const last = more > 0 ? `${count(more)} more` : named.pop()
  return named.length > 0 ? `${named.join(', ')} and ${last}` : `${last}`
}

/** The pages that are a Sankey by the table in the file, with their bands together: nothing where no page is one. */
function madeSay(bandsOf: ReadonlyMap<number, number>): string[] {
  if (bandsOf.size === 0) return []
  const one = bandsOf.size === 1
  const bands = some([...bandsOf.values()].reduce((all, of) => all + of, 0), 'band')
  return [`${one ? 'Page' : 'Pages'} ${numbersNamed([...bandsOf.keys()])} ${one ? 'is a Sankey from the table' : 'are Sankeys from the tables'} in the file: ${bands}${one ? '' : ' in all'}.`]
}

/** The pages that keep the table of a Sankey and are drawn as any other: nothing where there is none. */
function notUsedSay(numbers: readonly number[]): string[] {
  if (numbers.length === 0) return []
  const one = numbers.length === 1
  return [`The Sankey ${one ? 'table of page' : 'tables of pages'} ${numbersNamed(numbers)} ${one ? 'was' : 'were'} not used: ${one ? 'it' : 'they'} ${PAST_THE_MOST}.`]
}

/**
 * WHAT IS SAID of the pages that keep the table of a Sankey, the same at every door: a door of the app says it
 * of all the pages that it opened, and a command of the page of a line. ONE SENTENCE of those that are that
 * Sankey, then one of those whose table was not used; nothing where no page keeps one.
 */
export function sankeysSay(pages: readonly SankeyPage[]): string[] {
  const made = new Map(pages.flatMap((page) => ('bands' in page ? [[page.number, page.bands] as const] : [])))
  return [...madeSay(made), ...notUsedSay(pages.flatMap((page) => ('notUsed' in page ? [page.number] : [])))]
}

/**
 * What a file holds too many of: the count that is over the most, or both where both are. The cells that are no
 * connectors are one count: the shapes, the groups and every layer after the first.
 */
function tooMany(others: number, connectors: number): string {
  const most = DRAWIO_LIMITS.ofEach
  const ofOthers = `${count(others)} shapes, groups and extra layers together`
  const ofConnectors = `${count(connectors)} connectors`
  const both = others > most && connectors > most
  const held = both ? `${ofOthers} and ${ofConnectors}` : others > most ? ofOthers : ofConnectors
  return `holds ${held}, and ${count(most)}${both ? ' of either' : ''} is the most that is opened`
}

/** So many bytes as a sentence says a bound. */
const megabytes = (bytes: number): string => `${count(bytes / DRAWIO_LIMITS.megabyte)} MB`

function why(refused: Refused): string {
  switch (refused.kind) {
    case 'tooLarge':
      return `is too large to open as a diagram (over ${megabytes(DRAWIO_LIMITS.fileBytes)})`
    case 'tooMany':
      return tooMany(refused.shapes, refused.connectors)
    case 'unpacksTooLarge':
      return `is saved in ${FORMAT}'s compressed form and unpacks to over ${megabytes(DRAWIO_LIMITS.unpackedBytes)}, too large to open as a diagram`
    case 'noUnpacking':
      return `is saved in ${FORMAT}'s compressed form, which this browser cannot unpack`
    case 'nothingDrawn':
      return `has nothing drawn on it that ${NAME.display} can open`
    case 'damaged':
      return `is a ${FORMAT} diagram, but the file is damaged or incomplete`
    case 'notDrawio':
      return `is not a ${FORMAT} diagram`
  }
}

/** THE ONE SENTENCE of a file that is not read into a diagram. */
export const refusedSays = (fileName: string, refused: Refused, nothing: keyof typeof NOTHING): string => `${saidAlone(fileName, 'This file')} ${why(refused)}, ${NOTHING[nothing]}.`

/** So many of one thing, as a line counts them: "1 shape", "41 shapes". */
const some = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? '' : 's'}`

/** How many shapes and connectors were made of a page, as a line counts them. */
const madeOf = ({ shapes, connectors }: { shapes: number; connectors: number }): string => `${some(shapes, 'shape')}, ${some(connectors, 'connector')}`

/**
 * THE FIRST LINE of a command's answer about a file of which one page is read: how many shapes and connectors
 * were made of it. Of a file of several pages the line says which page was read, the first unless another is
 * named, and how many were not.
 */
export function readSays(fileName: string, { page = 1, pages, ...made }: { page?: number; pages: number; shapes: number; connectors: number }): string {
  const file = saidAlone(fileName, `a ${FORMAT} file`)
  if (pages <= 1) return `Read ${file}: 1 page, ${madeOf(made)}.`
  return `Read page ${count(page)} of ${count(pages)} of ${file}: ${madeOf(made)}. The other ${pages > 2 ? `${count(pages - 1)} pages were` : 'page was'} not read.`
}

/** THE FIRST LINE of a command's answer about a file of several pages of which each becomes a diagram. */
export const pagesReadSays = (fileName: string, pages: number): string => `Read ${saidAlone(fileName, `a ${FORMAT} file`)}: ${count(pages)} pages.`

/** The line of one page among several: how many shapes and connectors were made of it. */
export const pageReadSays = (number: number, made: { shapes: number; connectors: number }): string => `Page ${count(number)}: ${madeOf(made)}.`

/** The line of a page among several that was read and is no diagram. */
export const pageNotReadSays = ({ number, refused }: PageNotOpened): string => `Page ${count(number)} was not read: it ${whyNoPage(refused)}.`

/** The line of the pages after the most that are read; nothing where the file has none. */
export function pagesPastSays(inFile: number): string[] {
  const past = inFile - DRAWIO_LIMITS.pages
  return past > 0 ? [`${some(past, 'page')} after the first ${count(DRAWIO_LIMITS.pages)} ${past === 1 ? 'was' : 'were'} not read.`] : []
}

/** THE ONE SENTENCE of a page that a caller names by its number and that is no diagram. */
export const pageRefusedSays = (fileName: string, { number, refused }: PageNotOpened): string => `Page ${count(number)} of ${saidAlone(fileName, 'this file')} ${whyNoPage(refused)}, ${NOTHING.made}.`

/** THE ONE SENTENCE of a page that a caller names by its number and that stands after the most that are read. */
export const pagePastSays = (fileName: string, number: number): string =>
  `Page ${count(number)} of ${saidAlone(fileName, 'this file')} stands after the first ${count(DRAWIO_LIMITS.pages)} pages, which are all that is read, ${NOTHING.made}.`

/** THE ONE SENTENCE of a caller that names no page of the file: `typed` is what it gave, as far as it is said back, and `by` what it named the page with. */
export function noPageSays(fileName: string, typed: string, inFile: number, by: string): string {
  const file = saidAlone(fileName, 'This file')
  if (inFile === 1) return `${file} has 1 page, so ${by} can only be 1, ${NOTHING.made}.`
  return `${file} has no page ${saidAlone(typed, 'of that name')}: give ${by} a number from 1 to ${count(inFile)}, or the name of a page. Nothing was made.`
}

/** Said where an option that names one diagram comes with a file of which several are made. */
export const namesOneOfSeveral = (what: string, pages: number): string =>
  `${what} names one diagram, and a diagram is made of each of the ${count(pages)} pages of this ${FORMAT} file: add --page <number or name> to make one page, or leave it out.`

/** Said where --page comes without the file whose page it names. */
export const PAGE_NEEDS_THE_FILE = `--page names a page of a ${FORMAT} file: it goes with --from-drawio <file>.`

/** One kind that was left out, in a line of its own of a command's answer. */
export const leftOutLine = (one: LeftOut): string => `Left out: ${leftOutSays(one)}.`

/** THE LAST LINE of a command's answer about a file of which a diagram was made. */
export const notChangedSays = (fileName: string): string => `${saidAlone(fileName, `The ${FORMAT} file`)} was not changed.`

/** THE LAST LINE of a command's answer about a file that was only looked at. */
export const DRY_RUN_MADE_NOTHING = 'Nothing was made: --dry-run reads the file and writes nothing.'

/** Said where the file that a diagram is to be written to is the file that it is made of. */
export const WRITES_THE_FILE_READ = `--file names the ${FORMAT} file itself. A ${FORMAT} file is read and never written: give another path.`
