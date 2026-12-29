import type { Stats } from 'node:fs'
import path from 'node:path'
import { describe } from '../../src/extend/format'
import { byNumber, CARD_SAYS, notWrittenAs, packCard, passedOver } from '../../src/extend/packs/card'
import type { ArchiveEntry } from '../../src/extend/packs/archive'
import type { CardShape, PackCard } from '../../src/extend/packs/card'
import { foldersPassedSaid, LEFT_SAYS, SET_LEFT } from '../../src/extend/packs/leftSays'
import { COPIED_SHAPE_LISTS } from '../../src/extend/packs/lists'
import { atOnce } from '../../src/extend/packs/inSteps'
import type { InSteps } from '../../src/extend/packs/inSteps'
import { FOLDER_KINDS, nameOf, NO_MANIFEST, PACK_LIMITS, readManifest, SERVED_KINDS } from '../../src/extend/packs/manifest'
import type { PackRow, PackSaid } from '../../src/extend/packs/manifest'
import { setCheckedInSteps, setLeftSaid, setListed } from '../../src/extend/packs/packIconSet'
import { BYTES_MOST, EXTENSIONS, ICON_SET, onADisk, readPackPath, SHAPES } from '../../src/extend/packs/packPath'
import { judgeEntries, leftSaid, namesAnExtensionFile, smallFileOf, withoutExtensionFiles } from '../../src/extend/packs/tree'
import type { JudgedFile, TreeCounts } from '../../src/extend/packs/tree'
import { laidSaid, wordsOfBoth } from '../../src/extend/packs/wordedPictures'
import { pictureToWrite } from '../../src/extend/packs/writtenByInstall'
import type { PictureLeft } from '../../src/extend/packs/writtenByInstall'
import { formatCount } from '../../src/factory/words'
import { readCopiedShape } from '../../src/packs/copied'
import { canNameShapes } from '../../src/packs/id'
import { sha256Of } from '../linkedCopies'
import { bytesOf, heldFolder, KIND_FOLDER_SAYS, leftWhole, ownPictureLine, packOf, setGoesBy, shapeIn, textIn } from '../packs'
import type { FolderNotHeld, HeldFolder, ReadPack } from '../packs'
import { enteredAsListed, entriesOfFolder, extensionsAsHeld, extensionsOfFolder, listedOf } from './folder'
import type { ExtensionsHeld, FolderEntry, FolderHeld } from './folder'
import { memberAgain } from './memberAgain'
import type { ExtensionsHeld as Holding, MemberRead, MembersRead } from './packMembers'

/**
 * A look at a folder of this computer: the packs it holds, each with its row as the app's list would say it once
 * the pack stands in a workspace, its card, and the files that would be written for it.
 *
 * - A LOOK WRITES NOTHING, starts no program and asks no network. It follows no link and waits on no file: what
 *   a name is comes from `lstat` (`entriesOfFolder`), and a file is opened only where that said a plain file
 *   within its bound (`bytesOf` looks again at what it opened).
 * - ONE PLACE SAYS WHERE THE BYTES OF A FILE COME FROM (`bytesOfEntry`): of a folder of this computer the file,
 *   of a pack that was unpacked into memory the bytes in hand. The look and the writer of packs ask it alone.
 * - ONE LOOK FOR A DISK AND FOR MEMORY (`lookIn`): what is one pack and what a folder of packs, which folders
 *   are entered, the judge, the card, the bytes of one install and every sentence are the same lines for a
 *   folder of this computer (`lookAt`) and for the folders of a repository zip (`lookAtZip`). A pack of memory
 *   has no folder: its type says so, and no path is made for it.
 * - EVERY FILE THAT WOULD BE WRITTEN IS READ ONCE, and the SHA-256 of those bytes is kept with it: what the card
 *   says is made from the very bytes that the writer holds a file to. A picture is read only as the listing said
 *   it, so no more of it than was counted; one that cannot be read so is left out and said.
 * - A PICTURE IS WRITTEN AS THE APP KEEPS IT, NEVER AS A TEXT OF ITS FILE THAT IS NO PART OF A DRAWING: the
 *   look says what an install writes of each picture (`pictureToWrite`) and of each file of an icon set (the
 *   set as its check keeps it). A picture of which there is no such form is left out and said.
 * - ONE JUDGE: which files are a pack's is the judge's word (`judgeEntries`), and what a file says is read by
 *   the reader of a pack that stands (`readManifest`, `shapeOf`, `packOf`). So a pack that is written as it was
 *   looked at is listed by the app as the look said.
 * - THE FOLDER THAT WAS ASKED FOR IS THE ONLY PATH FROM OUTSIDE. A pack inside it is one of the names that its
 *   listing gave, and a pack's id is such a name, never a part of a path.
 * - AN ID IS ONE LINE OF PLAIN TEXT, AND A NAME THAT EVERY DISK KEEPS. A folder whose name a list of packs
 *   passes over has no row here either. One that has no name, whose name holds a sign that a disk refuses or
 *   ends in a dot or a blank, is a row with that fault (`notWrittenAs`), and no file of it is read. So no pack
 *   is written under such a name, whether its folder was typed or found in a folder of packs.
 * - AN ICON SET IS WHOLE OR LEFT, BY THE JUDGE AND THE CHECK OF A PACK THAT STANDS. The names of its folder are
 *   held to the bounds of a set by their listing (`setListed`) before a file of the set is read, and the files
 *   pass the one check of an icon set (`setChecked`). A set that is left hands no file to the writer, and the
 *   pack's row says why in the sentence of the list of packs.
 * - EVERY BOUND IS ASKED BEFORE THE WORK: the names of a folder before they are kept, the packs of a look
 *   before one is entered, the bytes of a file and of the whole look before a file is read. A folder with more
 *   names at its top than are looked at is refused whole, as one pack: the order in which a disk lists its
 *   names never decides what is found.
 * - THE WORK COMES IN STEPS (src/extend/packs/inSteps.ts): a file read and checked, an icon set checked, a
 *   pack. The look of a folder of this computer does them in one go. The look of a zip, which the server does
 *   while a person waits, gives the turn back between them (./lookSlices.ts).
 */

export const LOOK_LIMITS = {
  /** Packs one look takes of a folder of packs. */
  packs: 12,
  /** Bytes of the files one look takes, in all: what the packs it shows would bring. */
  bytes: PACK_LIMITS.packBytes,
} as const

/** One name of a pack that is looked at: of a folder of this computer, or of memory as the reader of a repository zip hands it. */
export type LookEntry = FolderEntry | ArchiveEntry

/** A file that would be written, with where it was listed and the SHA-256 of the bytes that the look read of it. */
export type LookedFile<E extends LookEntry = FolderEntry> = JudgedFile<E> & {
  sha256: string
  /** The text that an install writes of the file: of a picture, and of a file of an icon set, the form that the app keeps of it. Not there for a file that is written as the look read it. */
  writes?: string
  /** Of a picture: the words of its `<text>` elements were laid as paths, so `writes` holds no word and is what a sample of it shows. */
  worded?: true
}

/**
 * The bytes of one name of a look, no more of them than `most`; null where there are none to take.
 * - Of a folder of this computer: the file, opened as the reader of a pack opens one, through its folder as a
 *   look holds it, and by its names once that folder is let go; `asListed` holds it to what its listing said,
 *   so that another file under its name, or one written since, is not read.
 * - Of memory: a copy of the bytes in hand. A file that was not unpacked, or is past its bound, has none.
 */
export function bytesOfEntry(entry: LookEntry, most: number, asListed = false): Buffer | null {
  if ('data' in entry) return entry.data !== null && entry.data.length <= most ? Buffer.from(entry.data) : null
  const file = entry.through?.() ?? entry.file
  if (!asListed) return bytesOf(file, most)
  return entry.info ? bytesOf(file, most, entry.info) : null
}

/** The bytes of a file as its listing said it; null where it is another file now, or was written or changed since. */
export const listedBytes = ({ kind, entry }: JudgedFile<LookEntry>): Buffer | null => bytesOfEntry(entry, BYTES_MOST[kind], true)

/** A picture that an install does not write: of the pack's pictures or of its shapes, by its name there, with its file in quotation marks and why. */
export interface PictureNotWritten {
  of: 'icons' | 'shapes'
  name: string
  file: string
  why: PictureLeft
}

/** A pack as a look shows it. `E` is where its files lie, and `F` the folder that was listed for it. */
interface LookedOf<E extends LookEntry, F extends string | null> {
  /** The pack as the app's list says it once these files stand in a workspace under this id. */
  row: PackRow
  card: PackCard
  /** The folder that was listed for it: where its files lie. Null for a pack of memory: it has no path. */
  folder: F
  /** True where its folder holds a small file. */
  small: boolean
  /** The files that would be written; none where the pack has a fault. */
  files: LookedFile<E>[]
  /** The pictures that are not written, in their order; not there where every picture is. The row says them in one line. */
  notWritten?: PictureNotWritten[]
  /**
   * The views and rules of its folder of extensions, each with the SHA-256 of the bytes that were read: beside
   * the files, never among them, since nothing of them is written. Only of a pack that is taken and says that
   * it brings extensions, in a folder of this computer or in memory; what was left of them stands first in what
   * its card left out.
   */
  members?: MemberRead[]
  /** Of a pack with members whose folder a look holds, or whose files are in memory: the member of an id read again through that folder (`memberAgain`) or from those bytes, for whoever adds it once the pack stands. */
  memberAgain?: (id: string) => MemberRead | null
  /**
   * Of a pack whose icon set is taken: its row, its card and its files where the set is left because the shelf
   * of a workspace's extensions holds the id of the set (`inWorkspace`). A look knows no workspace.
   */
  ifSetHeld?: Pick<LookedOf<E, F>, 'row' | 'card' | 'files'>
  /**
   * Of a pack whose folder a look reaches by its names: whether that folder and the folders of it that were
   * read are still the folders that the look first saw. The writer asks it before it writes the pack. True
   * once the look let them go.
   */
  stayed?: () => boolean
}

/** A pack of a folder of this computer. */
export type LookedPack = LookedOf<FolderEntry, string>

/** A pack whose files are in memory. It has no folder, so no path is made from one. */
export type MemoryPack = LookedOf<ArchiveEntry, null>

export interface Looked<P = LookedPack> {
  /** True where the folder holds packs in folders of its own; false where the folder itself is the one pack. */
  several: boolean
  packs: P[]
  /** Folders that may hold a pack and were not looked at: past the packs of one look, or past its bytes. */
  notLookedAt: number
  /** Folders whose names no pack can have: they were passed over. */
  passed: number
  /** Of the folders inside that were passed over, those whose names cannot be shown on a line: nobody was shown which they are. */
  unseen: number
  /** What the look has no pack for, a sentence each. */
  said: string[]
}

/** Why a folder is not looked at: nothing stands there, or what stands there is no folder of its own. */
export type Look = Looked | { refused: 'missing' | 'link' | 'file' }

const MB = 1024 * 1024
/** How many of the folders that one look has no room for are named. */
const NAMED_OF_STOPPED = 3

const SAYS = {
  more: (count: number): string => `${formatCount(count)} more ${count === 1 ? 'folder was' : 'folders were'} not read: one install takes ${LOOK_LIMITS.packs} packs. Install ${count === 1 ? 'it from its own folder' : 'them from their own folders'}.`,
  cutAtTop: `This folder holds more than ${formatCount(PACK_LIMITS.names)} names at its top, so it was not looked at.`,
  twin: (first: string): string => `Another pack of this folder, ${describe(first)}, has the same name on a disk that does not tell capitals or two forms of a letter apart, so this pack is not taken.`,
  twinInRepository: (first: string): string => `This repository holds another pack ${describe(first)}, which a disk keeps under the same name, so this pack is not taken.`,
  twinElsewhere: (first: string): string => `Another folder that was named holds a pack ${describe(first)}, which a disk keeps under the same name, so this pack is not taken.`,
  /** Of the folder that was asked for, or one that was named among others. */
  stopped: `One install reads ${LOOK_LIMITS.bytes / MB} MB: 1 folder was not read.`,
  /** Of folders inside, by their names: the ones after them were read where they fit. */
  stoppedInside: (names: readonly string[]): string => {
    const more = names.length - NAMED_OF_STOPPED
    return `One install reads ${LOOK_LIMITS.bytes / MB} MB: ${formatCount(names.length)} ${names.length === 1 ? 'folder was' : 'folders were'} not read: ${names.slice(0, NAMED_OF_STOPPED).map((name) => byNumber(describe(name))).join(', ')}${more > 0 ? ` and ${formatCount(more)} more` : ''}.`
  },
  /** Of memory a file past its bound is handed as one byte over, whatever it weighs: the sentence names the bound alone. */
  smallHeavy: (file: string): string => `${file} is more than ${formatCount(PACK_LIMITS.manifestBytes)} bytes; that is the most the small file may be.`,
} as const

/** What one install has taken so far, over every folder that it looks at: its bytes, and each pack without a fault by the name that a disk holds it under. */
export interface Taken {
  bytes: number
  names: Map<string, string>
}

export const nothingTaken = (): Taken => ({ bytes: 0, names: new Map() })

/** What a look says of the folders that it did not read: those that it had no room for, by their names, and how many are past the packs of one look. */
const notReadSaid = (stopped: readonly string[], past: number): string[] => [...(stopped.length > 0 ? [SAYS.stoppedInside(stopped)] : []), ...(past > 0 ? [SAYS.more(past)] : [])]

/** Whether `more` bytes are still within one look; they are counted where they are. */
function within(taken: Taken, more: number): boolean {
  if (taken.bytes + more > LOOK_LIMITS.bytes) return false
  taken.bytes += more
  return true
}

/**
 * What a look is handed of one folder: its names for the judge, and whether its listing was whole. `extensions`
 * lists the folder of extensions of a pack that lies there, of a folder of this computer or of memory: it is
 * asked only once the small file says that the pack brings them. Which kinds are read of a pack follows from
 * the road it came by: where a road hands none, the key is a kind that is not known there.
 */
type Handed<E extends LookEntry> = Pick<FolderHeld, 'unlisted' | 'cut' | 'cutAtTop' | 'moved' | 'notAsListed'> & { entries: E[]; extensions?: () => Omit<ExtensionsHeld, 'entries'> & { entries: E[] } }

const NO_EXTENSIONS: ExtensionsHeld & { entries: never[] } = { entries: [], cut: false }

/** A folder that a look enters, on a disk or in memory. */
export interface Entered<E extends LookEntry, F extends string | null> extends Handed<E> {
  /** Where it lies; null in memory. */
  folder: F
  /** The folders at its top that may hold a pack: each by its name, with where it lies and what a look is handed of it once it enters it. */
  inside: { name: string; folder: F; enter: () => Handed<E> }[]
}

/** What a listing said of a name; nothing of a name of memory, which has no listing. */
const infoOf = (entry: LookEntry | null): FolderEntry['info'] => (entry && 'info' in entry ? entry.info : null)

/** What the reader of a pack is told of the folder of a pack of memory: a text that no disk takes for a path. That reading is let go once the row and the card are made of it. */
const NO_FOLDER = '\0'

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
function refusedPack<E extends LookEntry, F extends string | null>(id: string, folder: F, small: E | null, ...faults: string[]): LookedOf<E, F> {
  const read = leftWhole(id, folder ?? NO_FOLDER, infoOf(small), ...faults)
  return { row: read.row, card: cardOf(read), folder, small: small !== null, files: [] }
}

/**
 * The pack in a folder that was listed, under `id`; null where it would take the look past its bytes, asked
 * before a file of the pack is read. A pack with a fault brings nothing, as in the app's list. A step is one
 * file of the pack, or one of its icon set's.
 */
function* packIn<E extends LookEntry, F extends string | null>(folder: F, id: string, held: Handed<E>, taken: Taken): InSteps<LookedOf<E, F> | null> {
  // The pack's folder of extensions is held from its listing to the last file that is read of it, and let go on every road out of the pack.
  let holding: ReturnType<NonNullable<Handed<E>['extensions']>> | undefined
  const { extensions } = held
  try {
    return yield* packRead(folder, id, extensions ? { ...held, extensions: () => (holding = extensions()) } : held, taken)
  } finally {
    holding?.held?.close()
  }
}

function* packRead<E extends LookEntry, F extends string | null>(folder: F, id: string, held: Handed<E>, taken: Taken): InSteps<LookedOf<E, F> | null> {
  const small = smallFileOf(held.entries)
  // The files of extensions that count, once the judge has said them, and what was read of them: each is opened once, whichever card of the pack is made first. Null where their folder did not stay the one that is held.
  let counted: string[] = []
  let members: MembersRead | null | undefined
  const made = (packed: (counts: boolean) => ReadPack, files: LookedFile<E>[]): LookedOf<E, F> => {
    const read = packed(true)
    const card = cardOf(read)
    if (read.row.faults.length > 0) return { row: read.row, card, folder, small: small !== null, files: [] }
    if (!beside.held) return { row: read.row, card, folder, small: small !== null, files }
    // With no file that counts nothing is opened: what the folder holds instead is said by the judge's own lines.
    if (members === undefined) members = beside.held.not === 'moved' ? null : counted.length > 0 ? beside.held.read(counted) : { members: [], left: [] }
    if (members !== null) return { row: read.row, card: { ...card, left: [...members.left, ...card.left] }, folder, small: small !== null, files, members: members.members, ...(beside.held.again && members.members.length > 0 && { memberAgain: beside.held.again }) }
    // The folder did not stay: neither a member nor the count of its files is said.
    const bare = packed(false)
    const bareCard = cardOf(bare)
    return { row: bare.row, card: { ...bareCard, left: [KIND_FOLDER_SAYS.moved(EXTENSIONS), ...bareCard.left] }, folder, small: small !== null, files, members: [] }
  }
  const refused = (...faults: string[]): LookedOf<E, F> => refusedPack(id, folder, small, ...faults)
  const unwritable = notWrittenAs(id)
  if (unwritable !== null) return refused(unwritable)
  if (held.notAsListed) return refused(KIND_FOLDER_SAYS.packMoved)
  if (held.cutAtTop) return refused(SAYS.cutAtTop)
  if (small && 'data' in small && small.bytes !== null && small.bytes > PACK_LIMITS.manifestBytes) return refused(SAYS.smallHeavy(small.path))

  let said: Omit<PackSaid, 'brings'> = { name: '', about: NO_MANIFEST, release: '', left: [] }
  let brings = SERVED_KINDS
  let smallSha256 = hashOf(null)
  if (small && small.kind === 'file' && small.bytes !== null && small.bytes <= PACK_LIMITS.manifestBytes) {
    if (!within(taken, small.bytes)) return null
    const bytes = bytesOfEntry(small, PACK_LIMITS.manifestBytes)
    if (bytes === null) return refused(LEFT_SAYS.unread(small.name))
    smallSha256 = hashOf(bytes)
    const kinds = held.extensions ? FOLDER_KINDS : SERVED_KINDS
    const read = readManifest(textIn(bytes), kinds, small.name)
    if (!read.ok) return refused(...read.faults)
    ;({ brings, ...said } = read.said)
  }
  const beside = held.extensions && brings.includes('extensions') ? held.extensions() : NO_EXTENSIONS
  const judged = judgeEntries([...held.entries, ...beside.entries], brings)
  if (!judged.ok) return refused(judged.fault)
  // A drawing keeps a shape under its pack's id: where the id cannot stand in one, no shape is read, as in the app's list.
  const nameless = brings.includes('shapes') && !canNameShapes(id)
  const files = judged.files.filter((file) => file.kind !== 'manifest' && !(nameless && (file.kind === 'shape' || file.kind === 'shapePicture'))).sort(byWrittenName)
  // A folder with no small file says nothing of a set: it is a folder of icons.
  const set = small !== null && brings.includes('iconSet') ? setListedOf(id, nameOf(said, id), judged.set, held.cut) : null
  const read = [...files.map(({ entry }) => entry), ...(set && 'files' in set ? set.files.map(({ entry }) => entry) : []), ...judged.extensionEntries]
  if (!within(taken, read.reduce((sum, entry) => sum + (entry.bytes ?? 0), 0))) return null
  counted = judged.extensionEntries.map(({ path: inPack }) => inPack.slice(EXTENSIONS.length + 1))

  const lies = folder ?? NO_FOLDER
  const pictures = new Map<string, { file: string; bytes: number; changed: number }>()
  const shapes: ReadPack['shapes']['files'] = new Map()
  const notes: string[] = nameless ? [LEFT_SAYS.nameKeepsNoShape] : []
  const written: LookedFile<E>[] = judged.files.filter((file) => file.kind === 'manifest').map((file) => ({ ...file, sha256: smallSha256 }))
  const pictureOf = ({ entry }: JudgedFile<E>): { file: string; bytes: number; changed: number } => ({ file: entry.name, bytes: entry.bytes ?? 0, changed: infoOf(entry)?.mtimeMs ?? 0 })
  for (const file of files.filter(({ kind }) => kind === 'shape')) {
    yield
    const where = describe(`${SHAPES}/${file.name}.json`)
    const bytes = bytesOfEntry(file.entry, PACK_LIMITS.shapeBytes)
    const shape = shapeIn(file.name, bytes)
    if ('fault' in shape) notes.push(LEFT_SAYS.shapeLeft(where, shape.fault))
    else {
      shapes.set(file.name, { text: shape.text, shape: shape.shape, picture: null })
      notes.push(...shape.notes.map((note) => LEFT_SAYS.shapeNote(where, note)))
      written.push({ ...file, sha256: hashOf(bytes) })
    }
  }
  let stray = 0
  const ownPictures: string[] = []
  const unwritten: PictureNotWritten[] = []
  let laid: ReturnType<typeof wordsOfBoth> | undefined
  for (const file of files.filter(({ kind }) => kind !== 'shape')) {
    yield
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
    const form = pictureToWrite(textIn(bytes), BYTES_MOST[file.kind])
    if ('left' in form) {
      unwritten.push({ of: shape ? 'shapes' : 'icons', name: file.name, file: describe(file.as), why: form.left })
      continue
    }
    if (!shape) pictures.set(file.name, pictureOf(file))
    else {
      shape.picture = pictureOf(file)
      ownPictures.push(...ownPictureLine(file.name, shape.shape))
    }
    if (form.laid) laid = wordsOfBoth(laid, form.laid)
    written.push({ ...file, sha256: hashOf(bytes), writes: form.writes, ...(form.laid && { worded: true as const }) })
  }
  if (unwritten.length > 0) notes.push(LEFT_SAYS.notWritten(unwritten))
  notes.push(...ownPictures)
  const left = { ...judged.left, ...(stray > 0 && { stray: (judged.left.stray ?? 0) + stray }) }
  const aboutWith = (counts: TreeCounts): string[] => [...said.left, ...(held.moved ?? []).map((name) => KIND_FOLDER_SAYS.moved(name)), ...(held.unlisted ? [LEFT_SAYS.unlisted] : []), ...(held.cut || beside.cut ? [LEFT_SAYS.cut] : []), ...notes, ...leftSaid(counts)]
  // The files of extensions that the pack says it brings stand first in what was left, as the reader of a standing pack says them.
  const notAdded = judged.extensionsOfPack > 0 ? [LEFT_SAYS.extensionsNotAdded(judged.extensionsOfPack)] : []
  const extensionFiles = small === null ? { count: judged.extensionFiles, left: aboutWith(withoutExtensionFiles(left, judged.extensionFiles)) } : { count: judged.extensionsOfPack, left: aboutWith(left) }
  // A folder with a picture that was left as not written is told that fault and not where its files of extensions go: the reader of a standing pack takes that picture.
  const forFault = unwritten.length > 0 ? undefined : extensionFiles
  const taking = { folder: lies, pictures, shapes: { folder: lies, files: shapes } }
  // The look opened every picture, so its card says what became of their words: of a pack that is taken alone.
  const worded = (pack: LookedOf<E, F>): LookedOf<E, F> => (laid && pack.row.faults.length === 0 ? { ...pack, card: { ...pack.card, picturesWords: laidSaid(laid) } } : pack)
  const packWith = (ofSet: Pick<ReadPack, 'iconSet' | 'setLeft'>, files: LookedFile<E>[]): LookedOf<E, F> =>
    ({ ...worded(made((counts) => packOf(id, { ...said, left: [...(counts ? notAdded : []), ...aboutWith(left)] }, infoOf(small), { ...taking, ...ofSet }, [], forFault), files)), ...(unwritten.length > 0 && { notWritten: unwritten }) })
  if (set === null) return packWith({}, written)
  if ('left' in set) return packWith({ setLeft: set.left }, written)
  const kept = yield* setReadOf(set.files)
  if ('left' in kept) return packWith({ setLeft: kept.left }, written)
  // The id of a set that is taken is made of the pack's folder's name: the shelf of a workspace may hold it.
  const { row, card, files: withoutSet } = packWith({ setLeft: setLeftSaid({ why: SET_LEFT.shared(set.id) }) }, written)
  return { ...packWith({ iconSet: kept.set }, [...written, ...kept.files]), ifSetHeld: { row, card, files: withoutSet } }
}

/**
 * The files of the icon set that a pack says it brings, by what the set goes by and by the listing of its folder
 * alone: no file is read. Or what the pack's row says of a set that is left, as the reader of a standing pack
 * says it. A file of a set is written under the name that the judge of a path makes of it (`readPackPath`).
 */
function setListedOf<E extends LookEntry>(id: string, name: string, names: readonly E[], cut: boolean): { id: string; files: JudgedFile<E>[] } | { left: string[] } {
  const goesBy = setGoesBy(id, name, undefined)
  if ('why' in goesBy) return { left: setLeftSaid(goesBy) }
  if (names.length === 0) return { left: [LEFT_SAYS.noFolder(ICON_SET, SET_LEFT.holds)] }
  const listed = setListed(names, { cut, unlisted: false }, ({ bytes }) => bytes)
  if ('why' in listed) return { left: setLeftSaid(listed) }
  const files = listed.flatMap((entry) => {
    const file = readPackPath(entry.path)
    return 'left' in file ? [] : [{ ...file, entry }]
  })
  return files.length === listed.length ? { id: goesBy.id, files } : { left: setLeftSaid({ why: SET_LEFT.others(listed.length - files.length) }) }
}

/**
 * The set of the files that their listing found good, each read once as it was listed and all of them through
 * the one check of an icon set: what the reader of a pack keeps of the set, and its files with the SHA-256 of
 * the bytes that were checked and the text that the check keeps of it, which is what an install writes. Or what
 * the pack's row says of a set that the check leaves.
 */
function* setReadOf<E extends LookEntry>(files: readonly JudgedFile<E>[]): InSteps<{ set: NonNullable<ReadPack['iconSet']>; files: LookedFile<E>[] } | { left: string[] }> {
  const read = files.map((file) => ({ file, bytes: listedBytes(file) }))
  const checked = yield* setCheckedInSteps(read.map(({ file, bytes }) => ({ file: file.entry.name, text: bytes === null ? null : textIn(bytes) })))
  if ('why' in checked) return { left: setLeftSaid(checked) }
  const seen = files.map(({ entry }) => ({ file: entry.name, bytes: entry.bytes ?? 0, changed: infoOf(entry)?.mtimeMs ?? 0 }))
  const kept = new Map(checked.files.pictures.map(({ name, svg }) => [name, svg]))
  // A file of which the check kept nothing would be written empty: the writer then finds another pack than the one that was shown, and stops.
  const writes = ({ kind, name }: JudgedFile<E>): string => (kind === 'setGrammar' ? checked.files.grammar : kept.get(name)) ?? ''
  return { set: { ...checked, seen }, files: read.map(({ file, bytes }) => ({ ...file, sha256: hashOf(bytes), writes: writes(file) })) }
}

/**
 * A pack of a look as it is shown and written in this workspace. Where the shelf of the workspace's extensions
 * holds the id of the pack's icon set as an icon set, the set is left and said in the sentence of the list of
 * packs, and the rest of the pack is taken: two icon sets never share an id.
 */
export function inWorkspace<P extends LookedOf<LookEntry, string | null>>(workspace: string, pack: P): P {
  return pack.ifSetHeld && 'why' in setGoesBy(pack.row.id, pack.row.name, workspace) ? Object.assign({}, pack, pack.ifSetHeld) : pack
}

/**
 * The pack of a folder under `id`, unless this install has taken a pack that a disk would hold under the same
 * name (`onADisk`): then it is refused before a file of it is read. `elsewhere` holds the names that folders
 * looked at before this one took, and `here` says a pack of the same name that lies where this one does. Null
 * where it would take the look past its bytes.
 */
function* packOnce<E extends LookEntry, F extends string | null>(folder: F, id: string, held: () => Handed<E>, taken: Taken, elsewhere: ReadonlySet<string>, here: (first: string) => string = SAYS.twin): InSteps<LookedOf<E, F> | null> {
  const first = taken.names.get(onADisk(id))
  const twin = elsewhere.has(onADisk(id)) ? SAYS.twinElsewhere : here
  const pack = first === undefined ? yield* packIn(folder, id, held(), taken) : refusedPack<E, F>(id, folder, null, twin(first))
  if (pack?.row.faults.length === 0) taken.names.set(onADisk(id), id)
  return pack
}

const isLoosePicture = ({ path: inPack, kind }: LookEntry): boolean => kind === 'file' && !inPack.includes('/') && !inPack.startsWith('.') && /\.svg$/i.test(inPack)

/** Of the folders at the top of a folder: those that a list of packs does not pass over, and the first `most` of them by name, which a look enters. */
export function enteredOf<T extends { name: string }>(folders: readonly T[], most: number): { named: T[]; entered: T[] } {
  const named = folders.filter(({ name }) => passedOver(name) === null)
  return { named, entered: named.slice(0, most) }
}

/**
 * The packs in the folders of a folder that was listed, by name, as many as one look takes. One that would
 * take the look past its bytes is left and named, and the ones after it are read where they fit. Two of them that a
 * disk would hold as one folder (`onADisk`) are never both taken: the first by name that has no fault is, and
 * the other is refused before a file of it is read.
 */
function* packsInside<E extends LookEntry, F extends string | null>(held: Pick<Entered<E, F>, 'entries' | 'inside'>, most: number, taken: Taken, twin?: (first: string) => string): InSteps<Omit<Looked<LookedOf<E, F>>, 'several'> & { stopped: number; twinsOfEarlier: number }> {
  const { named, entered } = enteredOf(held.inside, most)
  const earlier = new Set(taken.names.keys())
  const packs: LookedOf<E, F>[] = []
  const noRoom: string[] = []
  for (const { name, folder, enter } of entered) {
    const before = taken.bytes
    const pack = yield* packOnce(folder, name, enter, taken, earlier, twin)
    if (pack) packs.push(pack)
    else {
      // A pack that is not taken takes no room from the ones after it.
      taken.bytes = before
      noRoom.push(name)
    }
    yield
  }
  const twinsOfEarlier = packs.filter(({ row }) => earlier.has(onADisk(row.id))).length
  const links = held.entries.filter(({ kind }) => kind === 'link').length
  const stopped = noRoom.length
  const more = named.length - entered.length
  const passed = held.inside.length - named.length
  const unseen = held.inside.filter(({ name }) => passedOver(name) === CARD_SAYS.unseen).length
  const said = [...(links > 0 ? [LEFT_SAYS.links(links)] : []), ...notReadSaid(noRoom, more), ...(passed > 0 ? [foldersPassedSaid(passed)] : [])]
  return { packs, notLookedAt: stopped + more, passed, unseen, said, stopped, twinsOfEarlier }
}

/** A look that found no pack and passed nothing over: what every answer for a folder that is not a folder of packs begins as. */
const NO_PACK = { several: false, packs: [], notLookedAt: 0, passed: 0, unseen: 0, said: [] }

/** A folder that one install has no place left for: said as the folders past the packs of one look are. */
export function notRead<P>(): Looked<P> {
  return { ...NO_PACK, notLookedAt: 1, said: [SAYS.more(1)] }
}

/**
 * What a folder that was listed holds for an install, on a disk or in memory, under `id`; of its folders inside
 * `most` are entered at the most. A folder with a small file is one pack. Without one it is a folder of packs
 * where a folder inside holds a small file, or brings a picture while no picture lies at the top; in every
 * other case it is one pack, as the app reads a folder in packs/. The steps are those of its packs.
 */
export function* lookIn<E extends LookEntry, F extends string | null>(held: Entered<E, F>, id: string, most: number, taken: Taken): InSteps<Looked<LookedOf<E, F>>> {
  if (smallFileOf(held.entries) === null) {
    const before: Taken = { bytes: taken.bytes, names: new Map(taken.names) }
    const { stopped, twinsOfEarlier, ...inside } = yield* packsInside(held, most, taken)
    const loose = held.entries.some(isLoosePicture)
    // A folder inside that is refused for the name of a pack of a folder looked at before was not read: it is taken for a pack.
    if (twinsOfEarlier > 0 || inside.packs.some((pack) => pack.small || (!loose && pack.row.icons.length > 0))) return { several: true, ...inside }
    // Folders that were looked at before took the bytes of this install, so no folder inside was read: what this folder is cannot be said.
    if (before.bytes > 0 && stopped > 0 && inside.packs.length === 0) return { ...NO_PACK, notLookedAt: 1, said: [SAYS.stopped] }
    // The folder is one pack: what was looked at inside it is not taken.
    Object.assign(taken, before)
  }
  const passed = passedOver(id)
  // The folder that was asked for is said in its own sentence, and is none of the folders inside that were passed over.
  if (passed !== null) return { ...NO_PACK, passed: 1, said: [passed] }
  // The folder is one pack: every name that this install holds was taken by a folder before it.
  const own = yield* packOnce(held.folder, id, () => held, taken, new Set(taken.names.keys()))
  return own ? { ...NO_PACK, packs: [own] } : { ...NO_PACK, notLookedAt: 1, said: [SAYS.stopped] }
}

/**
 * What the top of a repository that is no pack holds for an install: `inside` are its folders that hold a pack
 * file, and each is one pack. They are entered, bound and said as the folders of a folder of packs are.
 */
export function* packsOfTop<E extends LookEntry>(inside: Entered<E, null>['inside'], taken: Taken): InSteps<Looked<LookedOf<E, null>>> {
  const { stopped: _stopped, twinsOfEarlier: _twins, ...packs } = yield* packsInside({ entries: [], inside }, LOOK_LIMITS.packs, taken, SAYS.twinInRepository)
  return { several: true, ...packs }
}

/** A folder that a look holds, or why it holds none there. */
type HeldOrNot = HeldFolder | { not: FolderNotHeld }

/** The folders that one look holds, each by where it lies. */
type Holdings = Map<string, HeldFolder>

/**
 * A folder of this computer as a look enters it: each folder inside that may hold a pack is opened one time, through
 * `held`, when the look enters it, and as the folder that the listing saw under its name (`enteredAsListed`):
 * where another folder was opened, nothing of it is handed and the pack is said as one whose folder did not stay.
 */
function onDisk(folder: string, held: HeldOrNot, holdings: Holdings): Entered<FolderEntry, string> {
  const handed = heldOnDisk(folder, held, holdings)
  const enter = (name: string, file: string, listed: Stats | null | undefined): ReturnType<typeof heldOnDisk> => {
    if ('not' in held || !listed) return heldOnDisk(file, 'not' in held ? held : held.enter(name), holdings)
    const within = enteredAsListed(held, name, listed)
    return 'not' in within && within.not === 'moved' ? { ...NOT_OPENED, unlisted: false, notAsListed: true, extensions: () => NO_EXTENSIONS } : heldOnDisk(file, within, holdings)
  }
  return { ...handed, folder, inside: handed.folders.map((one) => ({ name: one.name, folder: one.file, enter: () => enter(one.name, one.file, listedOf(one)) })) }
}

/** What a look is handed of a folder that it could not open: nothing of it, as of a folder that cannot be listed. */
const NOT_OPENED: FolderHeld = { entries: [], folders: [], unlisted: true, cut: false, cutAtTop: false }

/** What a folder of this computer hands a look, through its one holding: its listing, and the way to list its folder of extensions. */
function heldOnDisk(folder: string, held: HeldOrNot, holdings: Holdings): FolderHeld & Required<Pick<Handed<FolderEntry>, 'extensions'>> {
  if ('not' in held) return { ...NOT_OPENED, extensions: () => NO_EXTENSIONS }
  holdings.set(folder, held)
  const listed = entriesOfFolder(folder, held)
  const beside = listed.folders.find(({ name }) => name === EXTENSIONS)
  return { ...listed, extensions: () => extensionsOfFolder(folder, held, beside && listedOf(beside)) }
}

/**
 * A pack of a look, looked at again once the last file of the look was read: where its folder (`held`) did not
 * stay as it was, nothing of the pack is taken. A folder that is held open is asked whether a name moved inside
 * it, or inside a folder of it that is still held, since it was opened (`untouched`); a folder that is reached
 * by its names, whether it and each folder of it that was read is the folder that was first seen
 * (`wholeStayed`). A pack that stayed carries the way to look once more before it is written.
 */
function lookedAgain(pack: LookedPack, held: HeldFolder | undefined): LookedPack {
  if (!held || pack.row.faults.length > 0) return pack
  const stayed = (): boolean => !held.held() || (held.byNames ? held.wholeStayed() : held.untouched())
  if (stayed()) return { ...pack, stayed, ...(pack.members && { memberAgain: (id) => memberAgain(held, id) }) }
  const small = pack.files.find(({ kind }) => kind === 'manifest')?.entry ?? null
  return refusedPack(pack.row.id, pack.folder, small, KIND_FOLDER_SAYS.packMoved)
}

/**
 * What a folder of this computer holds for an install, with the folders that the look opened still held: the
 * typed folder is opened one time, and every folder that the look enters one time through the folder around it.
 * `close` lets all of them go. `heldOpen` is where the system names what this process holds open, null on a
 * system with no such place (`heldFolder`): there the folders are reached by their names. Each pack is looked
 * at again when the look is done (`lookedAgain`).
 */
export function lookHeld(typed: string, heldOpen?: string | null): { look: Look; close: () => void } {
  // The folder by its own name: asked with a slash at its end a link answers as the folder it points at, and "." is no folder's name.
  const folder = path.resolve(typed)
  const held = heldFolder(folder, heldOpen)
  if ('not' in held && held.not !== 'shut' && held.not !== 'moved') return { look: { refused: held.not }, close: () => {} }
  const close = 'not' in held ? () => {} : held.close
  const holdings: Holdings = new Map()
  try {
    const look = atOnce(lookIn(onDisk(folder, held, holdings), path.basename(folder), LOOK_LIMITS.packs, nothingTaken()))
    return { look: { ...look, packs: look.packs.map((pack) => lookedAgain(pack, holdings.get(pack.folder))) }, close }
  } catch (error) {
    close()
    throw error
  }
}

/** A folder of a folder of packs, by what a look of it alone took. */
export interface FolderWeighed {
  /** Null where it is not to be named: it has a fault of its own, which is said. */
  name: string | null
  /** The bytes that the look took; `Infinity` where one look has no room for it. */
  reads: number
}

/**
 * What the look of an install of these folders together, in their order, would read, as `packsInside` reads them:
 * whether each is read, and what is said of those that are not. `beyond` is how many folders come after them.
 */
export function readTogether(folders: readonly FolderWeighed[], beyond: number): { read: boolean[]; said: string[] } {
  const taken = nothingTaken()
  const read = folders.map(({ reads }, at) => at < LOOK_LIMITS.packs && within(taken, reads))
  const stopped = folders.slice(0, LOOK_LIMITS.packs).flatMap(({ name }, at) => (name === null || read[at] ? [] : [name]))
  return { read, said: notReadSaid(stopped, Math.max(0, folders.length - LOOK_LIMITS.packs) + beyond) }
}

/** What a look took, as `FolderWeighed` has it. A pack of a folder that a look has no room for takes none from the ones after it. */
const readsOf = (taken: Taken, notLookedAt: number): number => (notLookedAt > 0 ? Infinity : taken.bytes)

/**
 * How many bytes the look of an install of the pack in `folder` counts before it opens a picture or a shape of it:
 * what it takes from the packs after it, also where the pack is not taken. `held` as `lookAtPack` has it.
 */
export function countedAtPack(folder: string, held?: Holding): number {
  const { steps, taken, close } = lookOfOne(folder, held)
  try {
    const first = steps.next()
    return readsOf(taken, first.done === true ? first.value.notLookedAt : 0)
  } finally {
    steps.return({ ...NO_PACK })
    close()
  }
}

/** The look of an install of the pack in `folder` alone, in its steps, with what it takes. The folders that it opened are let go by `close`. */
function lookOfOne(folder: string, held: Holding | undefined): { steps: InSteps<Looked>; taken: Taken; listed: FolderHeld; close: () => void } {
  const pack = heldFolder(folder)
  const listed = 'not' in pack ? NOT_OPENED : entriesOfFolder(folder, pack)
  const taken = nothingTaken()
  const steps = lookIn({ ...listed, folder, inside: [], extensions: () => (held ? extensionsAsHeld(folder, held) : NO_EXTENSIONS) }, path.basename(folder), 0, taken)
  return { steps, taken, listed, close: () => ('not' in pack ? undefined : pack.close()) }
}

/**
 * What an install of the pack in `folder` alone finds there, for whoever read the pack already and holds its folder
 * of extensions (`held`): the names of that folder are counted as that holding says them, and none of its files is
 * opened. Every folder that this look opened is let go. `misplaced` is how many plain files that bear the name of
 * an extension's file its one listing saw beside the small file, among the pictures and among the shapes. `reads`
 * is what it took, as `FolderWeighed` has it.
 */
export function lookAtPack(folder: string, held?: Holding): { look: Looked; misplaced: number; reads: number } {
  const { steps, taken, listed, close } = lookOfOne(folder, held)
  try {
    const look = atOnce(steps)
    return { look, reads: readsOf(taken, look.notLookedAt), misplaced: listed.entries.filter(({ path: inPack, name, kind }) => kind === 'file' && !inPack.startsWith(`${ICON_SET}/`) && namesAnExtensionFile(name)).length }
  } finally {
    close()
  }
}

/** What a folder of this computer holds for an install. Every folder that the look opened is let go: what it hands is read again by its names. */
export function lookAt(typed: string, heldOpen?: string | null): Look {
  const { look, close } = lookHeld(typed, heldOpen)
  close()
  return look
}
