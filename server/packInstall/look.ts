import path from 'node:path'
import { describe } from '../../src/extend/format'
import { notWrittenAs, packCard, passedOver } from '../../src/extend/packs/card'
import type { CardShape, PackCard } from '../../src/extend/packs/card'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { COPIED_SHAPE_LISTS } from '../../src/extend/packs/lists'
import { NO_MANIFEST, PACK_LIMITS, readManifest, SERVED_KINDS } from '../../src/extend/packs/manifest'
import type { PackRow, PackSaid } from '../../src/extend/packs/manifest'
import { BYTES_MOST, onADisk, SHAPES } from '../../src/extend/packs/packPath'
import { judgeEntries, leftSaid, smallFileOf } from '../../src/extend/packs/tree'
import type { JudgedFile } from '../../src/extend/packs/tree'
import { formatCount } from '../../src/factory/words'
import { readCopiedShape } from '../../src/packs/copied'
import { canNameShapes } from '../../src/packs/id'
import { sha256Of } from '../linkedCopies'
import { bytesOf, leftWhole, packOf, shapeIn, standingAt, textIn } from '../packs'
import type { ReadPack } from '../packs'
import { entriesOfFolder } from './folder'
import type { FolderEntry, FolderHeld } from './folder'

/**
 * A look at a folder of this computer: the packs it holds, each with its row as the app's list would say it once
 * the pack stands in a workspace, its card, and the files that would be written for it.
 *
 * - A LOOK WRITES NOTHING, starts no program and asks no network. It follows no link and waits on no file: what
 *   a name is comes from `lstat` (`entriesOfFolder`), and a file is opened only where that said a plain file
 *   within its bound (`bytesOf` looks again at what it opened).
 * - EVERY FILE THAT WOULD BE WRITTEN IS READ ONCE, and the SHA-256 of those bytes is kept with it: what the card
 *   says is made from the very bytes that the writer holds a file to. A picture is read only as the listing said
 *   it, so no more of it than was counted; one that cannot be read so is left out and said.
 * - ONE JUDGE: which files are a pack's is the judge's word (`judgeEntries`), and what a file says is read by
 *   the reader of a pack that stands (`readManifest`, `shapeOf`, `packOf`). So a pack that is written as it was
 *   looked at is listed by the app as the look said.
 * - THE FOLDER THAT WAS ASKED FOR IS THE ONLY PATH FROM OUTSIDE. A pack inside it is one of the names that its
 *   listing gave, and a pack's id is such a name, never a part of a path.
 * - AN ID IS ONE LINE OF PLAIN TEXT, AND A NAME THAT EVERY DISK KEEPS. A folder whose name a list of packs
 *   passes over has no row here either. One that has no name, whose name holds a sign that a disk refuses or
 *   ends in a dot or a blank, is a row with that fault (`notWrittenAs`), and no file of it is read. So no pack
 *   is written under such a name, whether its folder was typed or found in a folder of packs.
 * - EVERY BOUND IS ASKED BEFORE THE WORK: the names of a folder before they are kept, the packs of a look
 *   before one is entered, the bytes of a file and of the whole look before a file is read. A folder with more
 *   names at its top than are looked at is refused whole, as one pack: the order in which a disk lists its
 *   names never decides what is found.
 */

export const LOOK_LIMITS = {
  /** Packs one look takes of a folder of packs. */
  packs: 12,
  /** Bytes of the files one look takes, in all: what the packs it shows would bring. */
  bytes: PACK_LIMITS.packBytes,
} as const

/** A file that would be written, with where it was listed and the SHA-256 of the bytes that the look read of it. */
export type LookedFile = JudgedFile<FolderEntry> & { sha256: string }

/** The bytes of a file as its listing said it; null where it is another file now, or was written or changed since. */
export const listedBytes = ({ kind, entry }: JudgedFile<FolderEntry>): Buffer | null => (entry.info ? bytesOf(entry.file, BYTES_MOST[kind], entry.info) : null)

export interface LookedPack {
  /** The pack as the app's list says it once these files stand in a workspace under this id. */
  row: PackRow
  card: PackCard
  /** The folder that was listed for it: where its files lie. */
  folder: string
  /** True where its folder holds a small file. */
  small: boolean
  /** The files that would be written; none where the pack has a fault. */
  files: LookedFile[]
}

export interface Looked {
  /** True where the folder holds packs in folders of its own; false where the folder itself is the one pack. */
  several: boolean
  packs: LookedPack[]
  /** Folders that may hold a pack and were not looked at: past the packs of one look, or past its bytes. */
  notLookedAt: number
  /** Folders whose names no pack can have: they were passed over. */
  passed: number
  /** What the look has no pack for, a sentence each. */
  said: string[]
}

/** Why a folder is not looked at: nothing stands there, or what stands there is no folder of its own. */
export type Look = Looked | { refused: 'missing' | 'link' | 'file' }

const MB = 1024 * 1024

const SAYS = {
  more: (count: number): string => `${formatCount(count)} more ${count === 1 ? 'folder was' : 'folders were'} not read: one install takes ${LOOK_LIMITS.packs} packs. Install ${count === 1 ? 'it from its own folder' : 'them from their own folders'}.`,
  cutAtTop: `This folder holds more than ${formatCount(PACK_LIMITS.names)} names at its top, so it was not looked at.`,
  twin: (first: string): string => `Another pack of this folder, ${describe(first)}, has the same name on a disk that does not tell capitals or two forms of a letter apart, so this pack is not taken.`,
  stopped: (count: number): string => `One install reads ${LOOK_LIMITS.bytes / MB} MB: ${formatCount(count)} ${count === 1 ? 'folder was' : 'folders were'} not read.`,
} as const

/** The bytes a look has taken so far. */
interface Spent {
  bytes: number
}

/** Whether `more` bytes are still within one look; they are counted where they are. */
function within(spent: Spent, more: number): boolean {
  if (spent.bytes + more > LOOK_LIMITS.bytes) return false
  spent.bytes += more
  return true
}

/** The SHA-256 of the bytes that were read of a file; of no file at all where none were: such a file is never written. */
const hashOf = (bytes: Buffer | null): string => (bytes === null ? '' : sha256Of(bytes))

/** By name, as the reader of a folder sorts what it lists: the order a written pack is read in. */
const byWrittenName = (a: Pick<LookedFile, 'as'>, b: Pick<LookedFile, 'as'>): number => (a.as < b.as ? -1 : a.as > b.as ? 1 : 0)

/** The card of a pack that was read, with the names of its shapes as their files give them: of a pack that stands, and of one that a look shows. */
export function cardOf({ row, said, shapes }: Pick<ReadPack, 'row' | 'said' | 'shapes'>): PackCard {
  const taken: CardShape[] = [...shapes.files].flatMap(([id, { text }]) => {
    const read = readCopiedShape(id, text, COPIED_SHAPE_LISTS)
    return read.ok ? [{ id, name: read.shape.name, ...(read.order !== undefined && { order: read.order }) }] : []
  })
  return packCard(row, said, taken)
}

/** A pack of which nothing is taken, with why; `small` is what stands where its small file should, where its folder was listed. */
function refusedPack(id: string, folder: string, small: FolderEntry | null, ...faults: string[]): LookedPack {
  const read = leftWhole(id, folder, small?.info ?? null, ...faults)
  return { row: read.row, card: cardOf(read), folder, small: small !== null, files: [] }
}

/**
 * The pack in a folder that was listed, under `id`; null where it would take the look past its bytes, asked
 * before a file of the pack is read. A pack with a fault brings nothing, as in the app's list.
 */
function packIn(folder: string, id: string, held: FolderHeld, spent: Spent): LookedPack | null {
  const small = smallFileOf(held.entries)
  const made = (read: ReadPack, files: LookedFile[]): LookedPack => ({ row: read.row, card: cardOf(read), folder, small: small !== null, files: read.row.faults.length > 0 ? [] : files })
  const refused = (...faults: string[]): LookedPack => refusedPack(id, folder, small, ...faults)
  const unwritable = notWrittenAs(id)
  if (unwritable !== null) return refused(unwritable)
  if (held.cutAtTop) return refused(SAYS.cutAtTop)

  let said: Omit<PackSaid, 'brings'> = { name: '', about: NO_MANIFEST, release: '', left: [] }
  let brings = SERVED_KINDS
  let smallSha256 = hashOf(null)
  if (small && small.kind === 'file' && small.bytes !== null && small.bytes <= PACK_LIMITS.manifestBytes) {
    if (!within(spent, small.bytes)) return null
    const bytes = bytesOf(small.file, PACK_LIMITS.manifestBytes)
    if (bytes === null) return refused(LEFT_SAYS.unread(small.name))
    smallSha256 = hashOf(bytes)
    const read = readManifest(textIn(bytes), SERVED_KINDS, small.name)
    if (!read.ok) return refused(...read.faults)
    ;({ brings, ...said } = read.said)
  }
  const judged = judgeEntries(held.entries, brings)
  if (!judged.ok) return refused(judged.fault)
  // A drawing keeps a shape under its pack's id: where the id cannot stand in one, no shape is read, as in the app's list.
  const nameless = brings.includes('shapes') && !canNameShapes(id)
  const files = judged.files.filter((file) => file.kind !== 'manifest' && !(nameless && (file.kind === 'shape' || file.kind === 'shapePicture'))).sort(byWrittenName)
  if (!within(spent, files.reduce((sum, file) => sum + (file.entry.bytes ?? 0), 0))) return null

  const pictures = new Map<string, { file: string; bytes: number; changed: number }>()
  const shapes = new Map<string, { text: string; picture: { file: string; bytes: number; changed: number } | null }>()
  const notes: string[] = nameless ? [LEFT_SAYS.nameKeepsNoShape] : []
  const written: LookedFile[] = judged.files.filter((file) => file.kind === 'manifest').map((file) => ({ ...file, sha256: smallSha256 }))
  const pictureOf = ({ entry }: JudgedFile<FolderEntry>): { file: string; bytes: number; changed: number } => ({ file: entry.name, bytes: entry.bytes ?? 0, changed: entry.info?.mtimeMs ?? 0 })
  for (const file of files.filter(({ kind }) => kind === 'shape')) {
    const where = describe(`${SHAPES}/${file.name}.json`)
    const bytes = bytesOf(file.entry.file, PACK_LIMITS.shapeBytes)
    const shape = shapeIn(file.name, bytes)
    if ('fault' in shape) notes.push(LEFT_SAYS.shapeLeft(where, shape.fault))
    else {
      shapes.set(file.name, { text: shape.text, picture: null })
      notes.push(...shape.notes.map((note) => LEFT_SAYS.shapeNote(where, note)))
      written.push({ ...file, sha256: hashOf(bytes) })
    }
  }
  let stray = 0
  for (const file of files.filter(({ kind }) => kind !== 'shape')) {
    const shape = file.kind === 'shapePicture' ? shapes.get(file.name) : undefined
    if (file.kind === 'shapePicture' && !shape) {
      stray += 1
      continue
    }
    const bytes = listedBytes(file)
    if (bytes === null) {
      notes.push(LEFT_SAYS.unread(describe(file.as)))
      continue
    }
    if (shape) shape.picture = pictureOf(file)
    else pictures.set(file.name, pictureOf(file))
    written.push({ ...file, sha256: hashOf(bytes) })
  }
  const left = { ...judged.left, ...(stray > 0 && { stray: (judged.left.stray ?? 0) + stray }) }
  const about = [...said.left, ...(held.unlisted ? [LEFT_SAYS.unlisted] : []), ...(held.cut ? [LEFT_SAYS.cut] : []), ...notes, ...leftSaid(left)]
  return made(packOf(id, { ...said, left: about }, small?.info ?? null, { folder, pictures, shapes: { folder, files: shapes } }), written)
}

const isLoosePicture = ({ path: inPack, kind }: FolderEntry): boolean => kind === 'file' && !inPack.includes('/') && !inPack.startsWith('.') && /\.svg$/i.test(inPack)

/**
 * The packs in the folders of a folder that was listed, by name, as many as one look takes. Two of them that a
 * disk would hold as one folder (`onADisk`) are never both taken: the first by name that has no fault is, and
 * the other is refused before a file of it is read.
 */
function packsInside(held: FolderHeld): Omit<Looked, 'several'> {
  const named = held.folders.filter(({ name }) => passedOver(name) === null)
  const entered = named.slice(0, LOOK_LIMITS.packs)
  const spent: Spent = { bytes: 0 }
  const packs: LookedPack[] = []
  const taken = new Map<string, string>()
  for (const { name, file } of entered) {
    const first = taken.get(onADisk(name))
    const pack = first === undefined ? packIn(file, name, entriesOfFolder(file), spent) : refusedPack(name, file, null, SAYS.twin(first))
    if (!pack) break
    if (pack.row.faults.length === 0) taken.set(onADisk(name), name)
    packs.push(pack)
  }
  const links = held.entries.filter(({ kind }) => kind === 'link').length
  const stopped = entered.length - packs.length
  const more = named.length - entered.length
  const said = [...(links > 0 ? [LEFT_SAYS.links(links)] : []), ...(stopped > 0 ? [SAYS.stopped(stopped)] : []), ...(more > 0 ? [SAYS.more(more)] : [])]
  return { packs, notLookedAt: stopped + more, passed: held.folders.length - named.length, said }
}

/**
 * What a folder holds for an install. A folder with a small file is one pack. Without one it is a folder of
 * packs where a folder inside holds a small file, or brings a picture while no picture lies at the top; in every
 * other case it is one pack, as the app reads a folder in packs/.
 */
export function lookAt(typed: string): Look {
  // The folder by its own name: asked with a slash at its end a link answers as the folder it points at, and "." is no folder's name.
  const folder = path.resolve(typed)
  const there = standingAt(folder)
  if (!there) return { refused: 'missing' }
  if (!there.isDirectory()) return { refused: there.isSymbolicLink() ? 'link' : 'file' }
  const held = entriesOfFolder(folder)
  if (smallFileOf(held.entries) === null) {
    const inside = packsInside(held)
    const loose = held.entries.some(isLoosePicture)
    if (inside.packs.some((pack) => pack.small || (!loose && pack.row.icons.length > 0))) return { several: true, ...inside }
  }
  const id = path.basename(folder)
  const passed = passedOver(id)
  if (passed !== null) return { several: false, packs: [], notLookedAt: 0, passed: 1, said: [passed] }
  const own = packIn(folder, id, held, { bytes: 0 })
  return own ? { several: false, packs: [own], notLookedAt: 0, passed: 0, said: [] } : { several: false, packs: [], notLookedAt: 1, passed: 0, said: [SAYS.stopped(1)] }
}
