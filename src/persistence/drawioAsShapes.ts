import type { DrawioAsked, DrawioPage } from '../drawio'
import type { ArchDocument, ID } from '../model/types'
import { parseDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { showMade } from './documents'

/**
 * THE OTHER READING OF A draw.io PAGE. Whether wide connectors are a flow is not in a file: a page that opened as
 * a Sankey can be had as its shapes and connectors, and a page whose wide connectors were turned down as a Sankey
 * can be had as one. The message about such a file offers one command, and that command opens a page the other
 * way. The file is read again while it is opened, once for each of the two readings that a page of it can be had
 * as, so the command needs nothing of the file later: no byte of it is kept.
 */

/** What the message about a file offers to open: one reading, of the pages of that file that have it, each by the id of the diagram that it opened as. */
export interface MessageOpens {
  reading: DrawioAsked
  pages: readonly ID[]
}

/**
 * Whoever has the commands of the other readings. `lay`: the command of the list, which opens a reading of the
 * diagram in front, is laid while there is such a reading to open and taken away when there is none, so that the
 * list holds it only then. `ofMessage`: the command of the message about the file that was opened last, which
 * opens what that message names whatever is in front, is laid, and that of the message before it is taken away;
 * it answers the id of the command, for the message to offer: none where the message offers nothing.
 */
export interface OtherReadingsOffer {
  lay: (reading: DrawioAsked, offered: boolean) => void
  ofMessage: (opens: MessageOpens | null) => string | undefined
}

/** None until the commands of the app are registered: a message then offers nothing. */
let offer: OtherReadingsOffer | null = null

/** The commands of the app say which command opens each other reading. */
export function offersOtherReadings(by: OtherReadingsOffer): void {
  offer = by
}

/** A page read the other way, with what a door says where it opens so. */
interface Other {
  reading: DrawioAsked
  doc: ArchDocument
  says: { message: string; tone: 'success' | 'info' }
}

/** The other reading of each page of a draw.io file that has one, by the id of the diagram that the page opened as. */
export type OtherReadings = ReadonlyMap<ID, Other>

/** Those of the draw.io file that was opened last, of the pages that stand open. */
let kept = new Map<ID, Other>()

const READINGS: readonly DrawioAsked[] = ['shapes', 'sankey']

/** What of the reader of draw.io files is asked here: it is loaded with the first such file, and handed in. */
type Reader = Pick<typeof import('../drawio'), 'readDrawio' | 'openedOtherSays' | 'sankeysAmong'>

/** The reading that the app offers of a page: its shapes where it opened as a Sankey, a Sankey where it was turned down as one and is nearly one. */
const otherOf = ({ sankey, nearly }: DrawioPage): DrawioAsked | undefined => (sankey ? 'shapes' : nearly ? 'sankey' : undefined)

/**
 * Reads the other reading of each page of a file that has one. `pages`: the pages as they opened, and `ids`: the
 * id of the diagram of each. Nothing is kept yet: `keepOthers` keeps those of the pages that are shown.
 */
export async function otherReadings(reader: Reader, bytes: Uint8Array, fileName: string, pages: readonly DrawioPage[], ids: readonly ID[]): Promise<OtherReadings> {
  const others = new Map<ID, Other>()
  for (const reading of READINGS) {
    const wanted = new Map(pages.flatMap((page, at) => (otherOf(page) === reading ? [[page.number, ids[at]] as const] : [])))
    if (wanted.size > 0) await readAs(reader, bytes, fileName, reading, wanted, others)
  }
  return others
}

/** The pages of the file that are wanted in this reading, read so, into `others`: each by the id of the diagram that it opened as. A page of which the reading is not made is left out. */
async function readAs({ readDrawio, openedOtherSays, sankeysAmong }: Reader, bytes: Uint8Array, fileName: string, reading: DrawioAsked, wanted: ReadonlyMap<number, ID>, others: Map<ID, Other>): Promise<void> {
  const read = await readDrawio(bytes, fileName, { asked: reading })
  if ('refused' in read) return
  for (const page of read.pages) {
    const id = wanted.get(page.number)
    if (id === undefined || (reading === 'sankey') !== (page.sankey !== undefined)) continue
    const message = openedOtherSays(fileName, { inFile: read.inFile, number: page.number }, page.leftOut, reading === 'sankey' ? sankeysAmong([page]) : [])
    others.set(id, { reading, doc: parseDocument(page.doc).doc, says: { message, tone: page.leftOut.length === 0 ? 'success' : 'info' } })
  }
}

/** Each command is laid while a reading of its kind is kept, and taken away while none is. */
function layOffers(): void {
  for (const reading of READINGS) offer?.lay(reading, [...kept.values()].some((other) => other.reading === reading))
}

/**
 * Keeps the other readings of a file for the pages of it that are shown, and of no file before it: a page that
 * got no tab can never be in front, so its reading is let go at once.
 *
 * @returns the command for the message to offer, which opens the other reading of the first shown page that has
 *   one: none where there is nothing to open
 */
export function keepOthers(others: OtherReadings, shown: readonly ID[]): string | undefined {
  kept = new Map(shown.flatMap((id) => (others.has(id) ? [[id, others.get(id)!] as const] : [])))
  layOffers()
  const [first] = kept.values()
  return offer?.ofMessage(first ? { reading: first.reading, pages: shown.filter((id) => kept.get(id)?.reading === first.reading) } : null)
}

/** Lets go of the other reading of each diagram that is no longer open: a reading is kept for as long as a tab holds the diagram that its page opened as. */
export function keepsOthersOf(open: (diagram: ID) => boolean): void {
  const before = kept.size
  for (const id of [...kept.keys()]) if (!open(id)) kept.delete(id)
  if (kept.size < before) layOffers()
}

/**
 * The diagram whose other reading of this kind is opened, which has not been opened yet. With none `named`: the
 * diagram in front. With the pages that a message names: the one in front where it is one of them, else the
 * first of them, whatever is in front.
 */
function pageToOpen(reading: DrawioAsked, named?: readonly ID[]): ID | undefined {
  const front = useDoc.getState().doc.id
  return [front, ...(named ?? [])].find((id) => kept.get(id)?.reading === reading && (named === undefined || named.includes(id)))
}

/** There is a draw.io page that can be had in this other reading: the diagram in front, or one of the pages that a message names. */
export const canOpenOther = (reading: DrawioAsked, named?: readonly ID[]): boolean => pageToOpen(reading, named) !== undefined

/** Opens that page in its other reading, as any diagram that is made of a file opens. Once: its tab then stands beside the first. */
export function openOther(reading: DrawioAsked, named?: readonly ID[]): void {
  const first = pageToOpen(reading, named)
  const page = first === undefined ? undefined : kept.get(first)
  if (first === undefined || !page) return
  kept.delete(first)
  layOffers()
  showMade([page.doc], () => page.says)
}
