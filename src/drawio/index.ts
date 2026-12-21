/**
 * WHAT A draw.io FILE BECOMES: a diagram of the boxes and arrows of each of its pages, whether a page is saved plain
 * or in the compressed form, each with what was left out counted by its kind, or the reason why the file is not
 * read. Pure: the same answer in a browser and in Node. The file is read and never written or kept; of its words a
 * diagram keeps the labels, the names of the layers, the name of its page and the file's name without its ending.
 */
import { sankeyOfFile } from '../import/mermaid/sankey'
import type { ArchDocument } from '../model/types'
import { XmlWalk } from '../solid/model/xml'
import { connectorsOf, leftOutFree } from './connectors'
import type { Connectors } from './connectors'
import { documentOf, namedAsFile, pageNameOf, sankeyDocumentOf } from './draw'
import { emptyTally, leftOutOf } from './kinds'
import type { LeftOut } from './kinds'
import { DRAWIO_LIMITS } from './limits'
import { soFar, stepOf, teller } from './progress'
import type { DrawioListener } from './progress'
import { Reading } from './read'
import type { Cell, Waiting } from './read'
import { flowOf, ofLoosePieces, sankeyOf } from './sankey'
import type { DrawnBand, TurnedDown } from './sankey'
import { shapesOf } from './shapes'
import type { Placed } from './shapes'
import { unpack, unpackingRoom } from './unpack'
import type { UnpackingRoom } from './unpack'
import type { PageNotOpened, Refused, SankeyPage } from './words'

export type { LeftOut } from './kinds'
export type { DrawioListener, DrawioProgress } from './progress'
export { convertingSays, openedOtherSays, openedSays, refusedSays } from './words'
export type { PageNotOpened, SankeyPage } from './words'
export type { TurnedDown } from './sankey'
export type { Refused } from './words'

/**
 * A page of a file as a diagram: its number in the file, from 1, the diagram under the name of its page, how many
 * shapes and connectors were made, and what was left out. `sankey`: the page is one Sankey with so many bands; its
 * bars are its shapes and its bands its connectors. It is made of the table that a cell of the page keeps as
 * Mermaid text; or, with `barsMade`, of the wide connectors of the page, so many of its bars made at ends that
 * lie free. `asShapes`: the page is drawn as a Sankey, by its wide connectors or by its table, and is made as any
 * other page, since whoever read the file asked for shapes. `turnedDown`: its wide connectors bear the marks of a
 * Sankey and it is made as any other page, for this reason; whoever asks for a Sankey gets one of it. `nearly`:
 * and it is nearly a Sankey (`Flow.nearly`): only of such a page is the reason said in a sentence, and the Sankey offered.
 * `noSankey`: a Sankey was asked for and the page is made as any other: it bears no marks of one (`'noBands'`),
 * or no Sankey could be laid of its bands (`'notLaid'`). `loosePieces`: with nothing asked, the page draws a Sankey
 * of loose pieces (`ofLoosePieces`) and is made as any other page.
 */
export interface DrawioPage {
  number: number
  doc: ArchDocument
  counts: { shapes: number; connectors: number }
  sankey?: { bands: number; barsMade?: number }
  /** A cell of the page keeps the table of a Sankey, and the page is drawn as any other: the bars and bands of the table would take the pages of the file together past the most that they may hold. */
  tableNotUsed?: true
  asShapes?: true
  turnedDown?: TurnedDown
  nearly?: true
  noSankey?: NoSankey
  loosePieces?: true
  leftOut: LeftOut[]
}

/**
 * What was read of a file: a diagram for each page that is one, in the order of the file; how many pages the
 * file has, of which the first `DRAWIO_LIMITS.pages` are read; and the pages among those that are no diagram,
 * each with its reason. Or why the file is not read: also where none of its pages is a diagram, by its first page.
 */
export type DrawioRead = { refused: Refused } | { pages: DrawioPage[]; inFile: number; notOpened: PageNotOpened[] }

/** Why a page of which a Sankey was asked is made as any other. */
export type NoSankey = 'noBands' | 'notLaid'

/** What a reader of a file may ask of every page: its shapes and connectors whatever it is drawn as, or a Sankey wherever its wide connectors bear the marks of one. */
export type DrawioAsked = 'shapes' | 'sankey'

/** What was left out of several pages together, as `leftOutOf` orders the kinds. */
export function leftOutInAll(pages: readonly DrawioPage[]): LeftOut[] {
  const tally = emptyTally()
  for (const page of pages) for (const { kind, count } of page.leftOut) tally[kind] += count
  return leftOutOf(tally)
}

/** How many connectors of a page were left out because an end of theirs stands on no shape. */
const looseIn = ({ leftOut }: DrawioPage): number => leftOut.find(({ kind }) => kind === 'looseConnectors')?.count ?? 0

/**
 * The pages among these that are a Sankey or are drawn as one, as a sentence says each: those that are a Sankey,
 * by their table or by their wide connectors; those whose table was not used; those that were asked for as
 * shapes, with the connectors that were left out of them at free ends; those that were turned down and are nearly
 * a Sankey; those that draw one of loose pieces; and those of which a Sankey was asked in vain.
 */
export const sankeysAmong = (pages: readonly DrawioPage[]): SankeyPage[] =>
  pages.flatMap<SankeyPage>((page) => {
    const { number, sankey, tableNotUsed, asShapes, turnedDown, nearly, noSankey, loosePieces } = page
    if (sankey) return [{ number, ...sankey }]
    if (tableNotUsed) return [{ number, notUsed: true }]
    if (asShapes) return [{ number, asShapes: true, loose: looseIn(page) }]
    if (turnedDown && nearly) return [{ number, turnedDown }]
    if (loosePieces) return [{ number, loosePieces }]
    return noSankey ? [{ number, noSankey }] : []
  })

/** What a walk of a draw.io file is asked: as many bytes of a value as a label or a style is read of, and numbered references. */
const ASKS = { valueBytes: Math.max(DRAWIO_LIMITS.labelBytes, DRAWIO_LIMITS.styleBytes), numbered: true }

/** A page as it was made, with the name that the file writes of it: how the diagram is named waits for the number of pages. */
interface Made extends DrawioPage {
  written: string
}

/** Said of a table whose bars and bands are more than the pages of the file may still hold together. */
const PAST_THE_MOST = 'pastTheMost'

/**
 * The page in hand as the one Sankey of a table that a cell of it keeps: the text goes to the maker of the Sankey
 * of a Mermaid file, which reads its rows once and within its own bounds; its diagram is named as that of any page
 * of a draw.io file. The picture that draw.io drew of the text is not drawn, and neither is anything else of the
 * page: `others` counts that, and it is left out with the rows that were. Nothing where the maker makes no Sankey
 * of the text, and `PAST_THE_MOST` where its bars and bands are more than the pages of the file may still hold
 * together: the page is then drawn as any other.
 */
function sankeyPage(reading: Reading, fileName: string, text: string, others: number): Made | typeof PAST_THE_MOST | null {
  const made = sankeyOfFile(fileName, text)
  if ('refused' in made) return null
  const { shapes, connectors } = made.counts
  if (!reading.takenAs(shapes, connectors)) return PAST_THE_MOST
  const notRead = made.leftOut.reduce((all, { count }) => all + count, others)
  const doc = { ...made.doc, name: namedAsFile(fileName).name }
  return { number: reading.number, written: reading.name, doc, counts: { shapes, connectors }, sankey: { bands: connectors }, leftOut: leftOutOf({ ...emptyTally(), notRead }) }
}

/**
 * The page in hand as the one Sankey of its bands, which are a flow (`flowOf`). Its layers are one, so each after
 * the first is counted as merged; a Sankey shows the names of its bars and no label of a band, so the label of a
 * band that joins two shapes, which names no bar, is counted as not read; what else was counted of the page as
 * it was read stays as it is, and none of its connectors is left out. Nothing where no Sankey is made of the
 * bands, or its bars and bands are more than the pages of the file may still hold together: the page is then
 * drawn as any other.
 */
function bandsPage(reading: Reading, fileName: string, bands: readonly DrawnBand[], { layers }: Placed): Made | null {
  const made = sankeyDocumentOf(fileName, bands, layers[0])
  if (!made || !reading.takenAs(made.counts.shapes, made.counts.connectors)) return null
  const { doc, counts, barsMade } = made
  reading.tally.merged += layers.length - 1
  reading.tally.notRead += bands.filter(({ connector, source, target }) => connector.label !== '' && 'shape' in source && 'shape' in target).length
  return { number: reading.number, written: reading.name, doc, counts, sankey: { bands: counts.connectors, barsMade }, leftOut: leftOutOf(reading.tally) }
}

/**
 * How many things a page holds beside the table that makes it a Sankey: its shapes and its connectors, of which
 * none is drawn. The cell that keeps the table is not one more where it is one of them, as the picture that
 * draw.io drew of the text is; a layer, or a cell of which no shape and no connector was made, never counted.
 */
function besideTheTable(table: Cell | undefined, { shapes }: Placed, { joined, free }: Connectors): number {
  const made = [shapes, joined, free]
  const all = shapes.length + joined.length + free.length
  return made.some((list) => list.some(({ cell }) => cell === table)) ? all - 1 : all
}

/**
 * The diagram of the page in hand, named as the file; or why the page is none. With shapes asked the page is made
 * as any other page whatever it is drawn as, and says so where it would have been made a Sankey. With a Sankey
 * asked a page that was turned down is made one, and a page that is made as any other says why. With nothing
 * asked a page that was turned down says so, where a Sankey can be laid of it, and says whether it is nearly one;
 * and a page that draws a Sankey of loose pieces says so.
 */
function pageOf(reading: Reading, fileName: string, asked: DrawioAsked | undefined): Made | Refused {
  if (Math.max(reading.others, reading.connectors) > DRAWIO_LIMITS.ofEach) return { kind: 'tooMany', shapes: reading.others, connectors: reading.connectors }
  const placed = shapesOf(reading)
  if (placed.shapes.length === 0) return { kind: 'nothingDrawn' }
  const found = connectorsOf(reading, placed)
  const { joined: connectors, free } = found
  const kept = reading.mermaidTexts()
  const told = sankeyOf(found, placed.shapes, kept.map(({ text }) => text))
  const asShapes = asked === 'shapes'
  const ofTable = told.sankey === 'table' && !asShapes ? sankeyPage(reading, fileName, told.text, besideTheTable(kept.find(({ text }) => text === told.text)?.cell, placed, found)) : null
  if (ofTable !== null && ofTable !== PAST_THE_MOST) return ofTable
  // A page with a hidden layer is drawn as any other: a Sankey stands on one layer, and would show what the file hides.
  const flow = placed.layers.some(({ hidden }) => hidden) ? null : flowOf(told, found, placed.shapes)
  const opens = flow !== null && !asShapes && (asked === 'sankey' || !flow.turnedDown)
  const ofBands = opens && bandsPage(reading, fileName, flow.bands, placed)
  if (ofBands) return ofBands
  // What a page that is made as any other says of the Sankey that it is not: the first of these that holds.
  const laid = (): boolean => flow !== null && sankeyDocumentOf(fileName, flow.bands, placed.layers[0]) !== null
  /** A cell stands on a shape: the cell that it names as its parent made one. */
  const onShape = ({ parent }: Cell): boolean => {
    const above = parent ? reading.byId.get(parent) : undefined
    return above !== undefined && placed.made.has(above)
  }
  const said =
    ofTable !== null
      ? { tableNotUsed: true as const }
      : asShapes
        ? (told.sankey === 'table' || (!flow?.turnedDown && laid())) && { asShapes: true as const }
        : asked === 'sankey'
          ? { noSankey: flow === null ? ('noBands' as const) : ('notLaid' as const) }
          : flow?.turnedDown && laid()
            ? { turnedDown: flow.turnedDown, ...(flow.nearly && { nearly: flow.nearly }) }
            : ofLoosePieces(told, found, placed.shapes, onShape) && { loosePieces: true as const }
  leftOutFree(free, reading, placed)
  const counts = { shapes: placed.shapes.length, connectors: connectors.length }
  return { number: reading.number, written: reading.name, doc: documentOf(fileName, placed, connectors), counts, ...said, leftOut: leftOutOf(reading.tally) }
}

/**
 * Reads a page that waited in the compressed form: what its words unpack to goes, a slice at a time, to a walk of
 * its own that the same reading listens to, so that it is read as a plain page is and within the same bounds.
 * The refusal of a page that is not read so; else nothing, and the page is in hand.
 */
async function unpacked(reading: Reading, waiting: Waiting, bytes: Uint8Array, room: UnpackingRoom): Promise<Refused | null> {
  reading.unpacks(waiting)
  if (waiting.packed === 'parted') return { kind: 'damaged' }
  const walk = new XmlWalk(reading, ASKS)
  const how = await unpack(bytes.subarray(waiting.packed.from, waiting.packed.to), (slice) => walk.take(slice), room)
  if (how !== 'whole') return { kind: how }
  return walk.whole() ? null : { kind: 'damaged' }
}

/** The refusal of a file of so many bytes, where they are more than a file may have; else nothing. A door asks it before it reads a file. */
export const tooLargeFor = (bytes: number): Refused | null => (bytes > DRAWIO_LIMITS.fileBytes ? { kind: 'tooLarge' } : null)

const byNumber = (a: { number: number }, b: { number: number }): number => a.number - b.number

/**
 * Reads the bytes of a draw.io file into a diagram for each of its pages. A file of one page makes a diagram named
 * as the file; of several, each is named as its page (`pageNameOf`). It answers for any bytes: a file that it
 * does not read is refused with its reason, and no text of the whole file is ever made. A plain page is made as
 * the walk of the file meets it and a page in the compressed form after that walk, so where a file mixes both
 * the plain pages come first to what the pages may hold together.
 *
 * `progress`: told how far the reading is and waited for (`teller` of progress.ts says when). With none the
 * reading waits only for the pages in the compressed form. `asked`: with `'shapes'` no page is made a Sankey: a
 * page that is drawn as one is made of its shapes and connectors as any other page, and is marked
 * (`DrawioPage.asShapes`). With `'sankey'` a page that bears the marks of bands and was turned down is made a
 * Sankey too, and a page that is made as any other is marked (`DrawioPage.noSankey`).
 */
export async function readDrawio(bytes: Uint8Array, fileName: string, { progress, asked }: { progress?: DrawioListener; asked?: DrawioAsked } = {}): Promise<DrawioRead> {
  const tooLarge = tooLargeFor(bytes.length)
  if (tooLarge) return { refused: tooLarge }
  const made: Made[] = []
  const notOpened: PageNotOpened[] = []
  const waiting: Waiting[] = []
  /** The page in hand is a diagram from here on, or is said with its reason and counts for nothing. */
  const take = (refused: Refused | null = null): void => {
    const page = refused ?? pageOf(reading, fileName, asked)
    if ('doc' in page) return void made.push(page)
    reading.givesBack()
    notOpened.push({ number: reading.number, refused: page })
  }
  const reading: Reading = new Reading(() => (reading.packed === null ? take() : void waiting.push(reading.waits(reading.packed))))
  const walk = new XmlWalk(reading, ASKS)
  const tell = progress ? teller(progress, bytes.length) : null
  const step = tell ? stepOf(bytes.length) : DRAWIO_LIMITS.slice
  if (tell) await tell(0, soFar(0, 0))
  let taken = true
  for (let at = 0; taken && at < bytes.length; at += step) {
    taken = walk.take(bytes.subarray(at, at + step))
    if (tell && taken && at + step < bytes.length) await tell(at + step, soFar(reading.others, reading.connectors))
  }
  if (!reading.began) return { refused: { kind: 'notDrawio' } }
  if (!(taken && walk.whole())) return { refused: { kind: 'damaged' } }
  reading.fileEnds()
  const room = unpackingRoom()
  for (const page of waiting) take(await unpacked(reading, page, bytes, room))
  notOpened.sort(byNumber)
  if (made.length === 0) return { refused: notOpened[0]?.refused ?? { kind: 'nothingDrawn' } }
  const alone = reading.pages === 1
  const pages = made.sort(byNumber).map(({ written, ...page }) => (alone ? page : { ...page, doc: { ...page.doc, name: pageNameOf(written, fileName, page.number) } }))
  if (tell) await tell(bytes.length, soFar(sum(pages, 'shapes'), sum(pages, 'connectors')), true)
  return { pages, inFile: reading.pages, notOpened }
}

/** How many shapes, or connectors, the pages hold together. */
const sum = (pages: readonly DrawioPage[], of: keyof DrawioPage['counts']): number => pages.reduce((all, page) => all + page.counts[of], 0)
