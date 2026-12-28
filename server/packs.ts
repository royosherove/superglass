import { createHash } from 'node:crypto'
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, opendirSync, openSync, readSync } from 'node:fs'
import { isUtf8 } from 'node:buffer'
import type { Dirent, Stats } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { packageRoot } from '../cli/paths'
import { saysPastFormat } from '../src/art/hidesItself'
import type { SaysPastFormat } from '../src/art/hidesItself'
import type { ArtTag } from '../src/art/parse'
import { BOUND_BROKEN, brokenBound } from '../src/art/textCount'
import { breaksALine, capProblems, describe, inMarks } from '../src/extend/format'
import { iconsKind } from '../src/extend/icons/kind'
import { takePackSetsHere } from '../src/extend/icons/packSetsHere'
import type { PackSetHanded } from '../src/extend/icons/packSetsHere'
import type { InstalledPack } from '../src/api/copiedPackPage'
import { byNumber, CARD_SAYS, packCard, passedOver, refusedByFolder, refusedByName } from '../src/extend/packs/card'
import { counted, LEFT_SAYS, SET_LEFT, was } from '../src/extend/packs/leftSays'
import { COPIED_SHAPE_LISTS } from '../src/extend/packs/lists'
import { FOLDER_KINDS, nameOf, NO_MANIFEST, PACK_FILES_READ, PACK_LIMITS, PACK_ROWS_MOST, readManifest, seenLine } from '../src/extend/packs/manifest'
import type { PackIcons, PackIconSet, PackListing, PackRow, PackSaid, PackShapes } from '../src/extend/packs/manifest'
import { ORIGIN_FOLDER, ORIGIN_LIMITS, originFile, partsOf, readOrigin } from '../src/extend/packs/origin'
import type { OriginFile, PackOrigin } from '../src/extend/packs/origin'
import { packOfSetId, packSetId, setChecked, setFileMost, setLeftSaid, setListed, setNameTaken } from '../src/extend/packs/packIconSet'
import type { SetChecked, SetLeft, WordsLaid } from '../src/extend/packs/packIconSet'
import { EXTENSIONS, ICON_SET, ICONS, SHAPES } from '../src/extend/packs/packPath'
import { extensionFilesCounted, leftSaid, namesAnExtensionFile } from '../src/extend/packs/tree'
import { artworkOf, wordedOf } from '../src/extend/packs/pictureReadOnce'
import { laidSaid, wordsOfBoth } from '../src/extend/packs/wordedPictures'
import type { ExtensionName, TreeCounts } from '../src/extend/packs/tree'
import { boundedTo } from '../src/extend/packs/sentence'
import { formatCount } from '../src/factory/words'
import { jsonOf } from '../src/model/line'
import { NAME } from '../src/name.mjs'
import { readCopiedShape } from '../src/packs/copied'
import { ownPictureSays } from '../src/packs/shape'
import { canNameShapes } from '../src/packs/id'
import { keepShapesOfWorkspace } from '../src/packs/shapesHere'
import type { PackHanded, PackShape, PictureRead } from '../src/packs/shapesHere'
import { noRouteSaid } from './addressWritten'
import { sha256Of } from './linkedCopies'
import { fromOwnPage } from './ownPage'
import { EXTENSIONS_FOLDER, shelfHoldsAs } from './shelfFiles'

/**
 * Packs: the folders a person copies into `<workspace>/packs/`, and the five routes under `/api/packs` that say
 * what each brings and hand its pictures, its shapes and its icon set to the page (docs/api.md, "Packs").
 *
 * What is read here is a stranger's folder, so:
 * - THE SERVER LISTS THE FOLDER ITSELF and takes plain files only. A link is never followed (`packs`, a pack's
 *   folder, its `icons`, a picture, the small file); a folder inside is passed over; a name that begins with a
 *   dot is passed over without a word (`.DS_Store`).
 * - A REQUEST NEVER NAMES A PATH. A pack's id and a picture's name are looked up among the names this server
 *   listed, and the file that is opened is the one the listing found.
 * - NOTHING IS WRITTEN AND NO PROGRAM IS STARTED: the routes only read (`agent.json` in the workspace starts
 *   programs; nothing of a pack goes near it). The one thing made is the empty folder `packs` itself, when the
 *   server starts (`makePacksFolder`), so that a pack is one copy from the first minute.
 * - A PICTURE LEAVES AS TEXT INSIDE JSON, with `nosniff`: never as a file a browser opens or draws. Whether it
 *   draws is the page's to find, which rebuilds a picture from its numbers and colours (src/art/importSvg.ts).
 * - A SHAPE'S FILE IS READ BY THE APP'S OWN READER BEFORE IT COUNTS (`readCopiedShape`, with the model's closed
 *   lists and the bounds a drawing holds a shape to): a file the reader refuses is left and said. A shape is
 *   kept under its pack's folder (src/packs/id.ts), so its file may have any name that the reader takes, also
 *   the id of a shape of the app's own. What is handed is the text that was read, inside JSON; a shape's own
 *   picture leaves as an icon's does, and only to a request that asks for it: a page's start reads none.
 * - AN ICON SET IS WHOLE OR LEFT (`setIn`): its folder holds plain files of a set and nothing else, every bound
 *   is held on what the listing says before a file is opened, and the set passes the one check of an icon set
 *   (src/art/check.ts). What is handed is a set that passed, as the app writes it out: no text of a file itself.
 *   The reading of a set is kept while the listing says that none of its files moved.
 * - TWO ICON SETS NEVER SHARE AN ID. The set of a pack goes by `x-` and its folder's name, which an icon set
 *   among the workspace's extensions can have too. Of a pack that stands in a workspace the set is left, with
 *   what to do, where that shelf holds the id as an icon set in any state (`shelfHoldsAs`): asked at every
 *   reading, before the set's folder is looked at. The shelf holds the other half: it keeps no icon set under
 *   the id of a set that stands (`packWithSet`).
 * - EVERYTHING HAS A BOUND (`PACK_LIMITS`), held while the folder is listed: what is over it is left and said,
 *   and a folder is not listed past `PACK_LIMITS.names` names, so that a question has an end whatever it holds.
 *   A sentence has one too, where a row is made: a file can make it long, never longer than that; and the
 *   reader writes thirteen sentences of a kind of one file and reads no further, however much the file holds.
 * - A FILE'S OWN WORDS STAND IN QUOTATION MARKS THEY CANNOT CLOSE (`describe`: a mark of quotation inside
 *   them, of any kind, is said as an apostrophe): a file's name too, so that no name reads as a sentence of
 *   the app's.
 * - THE ANSWERS ARE FOR PROGRAMS AND FOR THIS SERVER'S OWN PAGE: they name a folder of the person's home and
 *   what lies in it, and the list names where the app is installed, so a page of another site or of another
 *   local port is refused before the folder is looked at (`fromOwnPage`).
 *
 * The folder is looked at again at every question, so a pack copied in is there at the next one, with no restart.
 * What this process holds of a pack is its icon set, as a shape theme, for as long as the reading of the pack
 * carries it, and its shapes as the last look read them (`holdPackSetsOf`).
 */

/** The folder of a workspace that holds its packs. */
export const PACKS_FOLDER = 'packs'
/** The folder of an installation that holds the packs and icon sets the app comes with. */
const SHIPPED_FOLDER = 'builtin'
const SVG = /\.svg$/i
const SHAPE_FILE = /\.json$/i

/**
 * Makes the folder `packs` of a workspace where nothing stands under that name. One name is made, inside the
 * workspace's own folder and nowhere else: the workspace is not made for it, and what stands under the name
 * already (a folder, a file, a link wherever it points) is left as it is, so nothing is ever made through a link.
 */
export function makePacksFolder(dir: string): void {
  try {
    mkdirSync(path.join(dir, PACKS_FOLDER))
  } catch {
    // The name is taken, or the workspace cannot be written: the list says where a pack goes either way.
  }
}

/** What a pack's reader keeps of one picture: the file as the folder listed it. */
interface PictureFile {
  file: string
  bytes: number
  changed: number
  /** All that the listing of a folder said of the file, so that a later reading opens that file alone (`bytesOf`); absent where the picture was not listed in a folder. */
  seen?: Stats
}

/**
 * What a pack's reader keeps of its icon set: its files as the app writes them out (each picture as the check of
 * an icon set read it, the grammar with every field), what the listing said of each file, and what the set
 * holds, in a sentence. Nothing of a file's own text is kept but numbers, path letters and colours.
 */
interface SetKept extends SetChecked {
  seen: PictureFile[]
}

/** A file of a set as its listing saw it. */
interface SetFile {
  file: string
  info: Stats
}

/** What a pack's reader keeps of one shape: the text of its file as the app's reader took it, the shape that the reader made of it, and its own picture where it has one. */
interface ShapeFiles {
  text: string
  shape: PackShape
  picture: PictureFile | null
}

/** A shape's file as the app's reader takes it, with the shape it makes of it and what it passed over; or why the file is left. */
type ShapeTaken = (Pick<ShapeFiles, 'text' | 'shape'> & { notes: string[] }) | { fault: string }

export interface ReadPack {
  row: PackRow
  /** What its small file says of the pack; of a pack with a fault, or with no small file, no more than its row says. */
  said: Omit<PackSaid, 'brings'>
  /** Whether something stands in its folder under a name of a pack's small file. */
  small: boolean
  /** Where its pictures lie, each by its name: what a request's name is looked up in. */
  folder: string
  pictures: Map<string, PictureFile>
  /** Its shapes that were taken, each by its id, and the folder their pictures lie in. */
  shapes: { folder: string; files: Map<string, ShapeFiles> }
  /** Its icon set, where it brings one that passed the check of an icon set. */
  iconSet?: SetKept
  /** What is said of an icon set that was left: why, then the sentences of its check, a line each. */
  setLeft?: string[]
  /** True where its small file was read and says that the pack brings extensions: a check then reads the files of its folder of them. */
  bringsExtensions?: true
}

/** What of a pack is taken. */
type Taken = Omit<ReadPack, 'row' | 'said' | 'small'>

/** Nothing taken of the pack in this folder. */
const nothingOf = (folder: string): Taken => ({ folder, pictures: new Map(), shapes: { folder, files: new Map() } })

/** What of a folder was looked at, in the order of the names; `cut` where the folder holds more than was looked at, `unlisted` where it could not be listed at all. */
interface Held {
  entries: Dirent[]
  cut: boolean
  unlisted: boolean
}

/**
 * What a folder holds, each with what it is itself (a link is a link: nothing is followed); nothing, and
 * `unlisted`, where it cannot be listed. The names are taken one at a time and no more than `PACK_LIMITS.names` of them.
 */
export function entriesOf(folder: string): Held {
  const entries: Dirent[] = []
  let cut = false
  try {
    const opened = opendirSync(folder)
    try {
      for (let entry = opened.readSync(); entry !== null && !cut; entry = opened.readSync()) {
        if (entries.length < PACK_LIMITS.names) entries.push(entry)
        else cut = true
      }
    } finally {
      opened.closeSync()
    }
  } catch {
    return { entries: [], cut: false, unlisted: true }
  }
  return { entries: entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)), cut, unlisted: false }
}

/** What stands under a name, the name itself and not what a link points at; null where nothing can be read of it. */
export function standingAt(file: string): Stats | null {
  try {
    return lstatSync(file)
  } catch {
    return null
  }
}

/** Whether the system says of two looks at a file what it says of one file that was neither written nor changed between them: its two numbers, its size and its two times. */
const sameFile = (a: Stats, b: Stats): boolean => a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs && a.ctimeMs === b.ctimeMs

/**
 * The bytes of a plain file of `most` bytes at the most; null for anything else. With `seen`, what a listing
 * said of the file: null too where what is opened is another file than the one that was listed, or was written
 * or changed since: its size and its two times are held beside its number.
 */
export function bytesOf(file: string, most: number, seen?: Stats): Buffer | null {
  let opened: number | undefined
  try {
    // A link is not followed, and what is no file (a pipe) does not make the server wait. Where a system has
    // neither flag (Windows), each reads as nothing, and the look at what was opened still holds.
    opened = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const info = fstatSync(opened)
    if (!info.isFile() || info.size > most) return null
    if (seen && !sameFile(info, seen)) return null
    const bytes = Buffer.alloc(info.size)
    let read = 0
    while (read < bytes.length) {
      const more = readSync(opened, bytes, read, bytes.length - read, read)
      if (more === 0) break
      read += more
    }
    return bytes.subarray(0, read)
  } catch {
    return null
  } finally {
    if (opened !== undefined) closeSync(opened)
  }
}

/** How the bytes of a file are asked for: `bytesOf`, or a reader that also keeps what it read. `seen` is what a listing said of the file, where only that file may be read. */
type BytesAt = (file: string, most: number, seen?: Stats) => Buffer | null

/** The text that a file's bytes are. */
export function textIn(bytes: Buffer): string {
  const text = bytes.toString('utf8')
  // A file saved with a byte order mark is the same file.
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/** The text of a plain file of `most` bytes at the most; null for anything else, and with `seen` for any file but the one that a listing saw (`bytesOf`). */
export function textOf(file: string, most: number, bytesAt: BytesAt = bytesOf, seen?: Stats): string | null {
  const bytes = bytesAt(file, most, seen)
  return bytes === null ? null : textIn(bytes)
}

const hidden = (name: string): boolean => name.startsWith('.')

/** The mark that a listing writes where the bytes of a name are no UTF-8 text. */
const NOT_READ_AS_TEXT = String.fromCodePoint(0xfffd)

/**
 * The files of extensions that lie at the top of a folder with no small file, or in the folder of extensions of
 * a pack that says that it brings them: how many there are, and what was left of the folder as it reads without
 * them. `packOf` says them where the folder is no pack.
 */
export interface ExtensionFilesBeside {
  count: number
  left: string[]
}

export const NO_EXTENSION_FILES: ExtensionFilesBeside = { count: 0, left: [] }

/**
 * The pictures a folder brings: its own plain `.svg` files, within the bounds, each under its file's name
 * without ".svg". What is not taken is counted by its reason and said in a sentence a reason, so that no name of
 * a stranger's file stands in a sentence. `atTheTop`: the folder is one with no small file, read as a pack: the
 * files of extensions among the files that are no picture are counted apart as well, by their names alone.
 */
function picturesIn(folder: string, { entries, cut, unlisted }: Held, atTheTop = false): { pictures: Map<string, PictureFile>; left: string[]; extensionFiles: ExtensionFilesBeside } {
  const pictures = new Map<string, PictureFile>()
  const passed = { links: 0, folders: 0, others: 0, long: 0, unseen: 0, unsaid: 0, twice: 0, heavy: 0, many: 0, full: 0 }
  let bytes = 0
  let extensionFiles = 0
  for (const entry of entries) {
    if (hidden(entry.name)) continue
    const name = entry.name.replace(SVG, '')
    if (entry.isSymbolicLink()) passed.links += 1
    else if (entry.isDirectory()) passed.folders += 1
    else if (!entry.isFile() || name === entry.name) {
      passed.others += 1
      // A count of a part of a folder is no count: where the folder holds more names than are looked at, none is made.
      if (atTheTop && !cut && entry.isFile() && namesAnExtensionFile(entry.name)) extensionFiles += 1
    }
    else if (name.length > PACK_LIMITS.fileName) passed.long += 1
    else if (breaksALine(name)) passed.unseen += 1
    else if (pictures.has(name)) passed.twice += 1
    else if (pictures.size >= PACK_LIMITS.icons) passed.many += 1
    else {
      const info = standingAt(path.join(folder, entry.name))
      // A name that is no UTF-8 text is listed with the mark that stands for what could not be read, and no file is found under that.
      if (info === null && entry.name.includes(NOT_READ_AS_TEXT)) passed.unsaid += 1
      else if (!info?.isFile()) passed.others += 1
      else if (info.size > PACK_LIMITS.svgBytes) passed.heavy += 1
      else if (bytes + info.size > PACK_LIMITS.packBytes) passed.full += 1
      else {
        bytes += info.size
        pictures.set(name, { file: entry.name, bytes: info.size, changed: info.mtimeMs, seen: info })
      }
    }
  }
  const { links, folders, long, unseen, unsaid, twice, heavy, many, full } = passed
  const leftWith = (others: number): string[] => [
    unlisted && LEFT_SAYS.unlisted,
    cut && LEFT_SAYS.cut,
    links > 0 && LEFT_SAYS.links(links),
    folders > 0 && `${counted(folders, 'folder')} inside ${was(folders)} passed over: pictures are taken from the folder itself, not from folders inside it.`,
    others > 0 && `${counted(others, 'file')} that ${others === 1 ? 'is' : 'are'} not .svg ${was(others)} passed over: a pack's pictures are SVG.`,
    long > 0 && `${counted(long, 'picture')} with a name of more than ${PACK_LIMITS.fileName} characters ${was(long)} left.`,
    unseen > 0 && `${counted(unseen, 'picture')} ${was(unseen)} left: a name may not hold a character that is not seen or that breaks a line.`,
    unsaid > 0 && `${counted(unsaid, 'picture')} ${was(unsaid)} left: ${unsaid === 1 ? 'its name is' : 'their names are'} not UTF-8 text.`,
    twice > 0 && `${counted(twice, 'picture')} ${was(twice)} left: another picture of the pack has the same name.`,
    heavy > 0 && `${counted(heavy, 'picture')} of more than ${formatCount(PACK_LIMITS.svgBytes)} bytes ${was(heavy)} left: that is the most a picture may be.`,
    many > 0 && LEFT_SAYS.manyPictures(many),
    full > 0 && LEFT_SAYS.full(full),
  ].filter((sentence): sentence is string => sentence !== false)
  const left = leftWith(passed.others)
  return { pictures, left, extensionFiles: { count: extensionFiles, left: extensionFiles === 0 ? left : leftWith(passed.others - extensionFiles) } }
}

/**
 * What a look at the pictures of a pack found. Of those that the app would take and not draw: the names of those
 * to place by themselves, the ids of the shapes whose own picture it is, and a sentence for each. And a sentence
 * for each picture to look at in the app, where no look from here knows what comes of it.
 */
export interface NotDrawn {
  icons: string[]
  shapes: string[]
  left: string[]
  redrawn: string[]
  /** What became of the words of the pictures that are handed with them as paths, in a sentence; not there where none holds a word. */
  words?: string
}

/** The elements that a shape is made of, each by its tag: what the format keeps, and all that the app redraws of any picture. */
const DRAWS: Readonly<Record<ArtTag, true>> = { path: true, rect: true, circle: true, ellipse: true, line: true, polyline: true, polygon: true }
const DRAWN_TAGS = Object.keys(DRAWS)

/** Where a text begins an element that draws: its tag whole, after "<" or after the prefix of a namespace, in letters of either case. */
const BEGINS_WHAT_DRAWS = new RegExp(`[<:](?:${DRAWN_TAGS.join('|')})(?![\\w.:-])`, 'i')

/**
 * What can be known of a picture without a browser. The app keeps a picture that is in the artwork format as it
 * is (null), unless the picture says something past the format: then the answer is which of the three it says.
 * The app redraws a picture whose root sets more; one with an svg element inside or a CDATA section it reads
 * its own way, kept as the format reads it or redrawn. It redraws every picture that is not in the format,
 * through the browser's own parser: of such a picture only this is sure here, and said as why nothing is drawn:
 * it cannot be read, the count that the app holds a text to before any parser is asked refuses it, or it begins
 * no element that draws. Everything else is 'redrawn'.
 *
 * The bytes are read as the text that the app is handed of them, and nothing else is done with them. No word of
 * the picture itself is in a sentence.
 */
function judged(bytes: Buffer | null): { picture: { not: string } | 'redrawn' | SaysPastFormat | null } & Pick<PictureHanded, 'laid' | 'notKept'> {
  if (bytes === null) return { picture: { not: LEFT_SAYS.unread('It') } }
  const { text, bound, laid, notKept } = pictureHanded(textIn(bytes))
  const { artwork, problems } = artworkOf(text)
  const picture = ((): { not: string } | 'redrawn' | SaysPastFormat | null => {
    if (artwork !== null && problems.length === 0) return bound === null ? saysPastFormat(text) : 'redrawn'
    if (bound !== null) return { not: LEFT_SAYS.pastBound(BOUND_BROKEN[bound]) }
    return BEGINS_WHAT_DRAWS.test(text) ? 'redrawn' : { not: LEFT_SAYS.drawsNothing(DRAWN_TAGS) }
  })()
  return { picture, laid, notKept }
}

/** The text of a picture of a pack that stands, as it is handed and judged. */
interface PictureHanded {
  text: string
  /** The bound that the text as it came breaks, of those that the app holds a text to before any parser is asked. */
  bound: ReturnType<typeof brokenBound>
  /** How many words were laid as paths, where `text` holds them so. */
  laid?: WordsLaid
  /** Why the words are not kept, in a fixed sentence: the walk's about a word, or that the picture with its paths is past a bound. `text` is the picture as it came. */
  notKept?: string
}

/**
 * A picture of a pack that stands, as it is handed: with the words of its `<text>` elements as paths of their
 * letters (src/extend/packs/wordedPictures.ts) where every word is kept whole and the picture with its paths is
 * still within the bytes of a picture and the count of a text. Every other picture is handed as it came and
 * drawn without its words. The count of the text as it came is asked first: what it refuses is not walked.
 */
function pictureHanded(came: string): PictureHanded {
  const bound = brokenBound(came)
  const worded = bound === null ? wordedOf(came) : null
  if (worded?.words === 'notKept') return { text: came, bound, notKept: worded.says }
  if (worded?.words !== 'laid') return { text: came, bound }
  const broken = brokenBound(worded.text)
  const past = Buffer.byteLength(worded.text) > PACK_LIMITS.svgBytes ? LEFT_SAYS.pastPictureBytes : broken && BOUND_BROKEN[broken]
  return past === null ? { text: worded.text, bound, laid: worded.laid } : { text: came, bound, notKept: LEFT_SAYS.withThosePaths(past) }
}

/**
 * The pictures with words that this process handed, by the SHA-256 of their text as it came: the text with the
 * words as paths, or null where the picture is handed as it came. To lay the words takes milliseconds a word, and
 * a page asks for the pictures of a pack again and again. `size` is the length of all that is kept: past
 * `HANDED_MOST` the ones that were kept first go.
 */
const handedBefore = { texts: new Map<string, string | null>(), size: 0 }
const HANDED_MOST = PACK_LIMITS.packBytes
const sizeKept = (sum: string, text: string | null): number => sum.length + (text?.length ?? 0)

/** The text of a picture's file as it is handed to a page or to a batch; null where there is none. */
function handedText(came: string | null): string | null {
  // A picture without the word "text" holds no words to lay: it is read faster than it is looked up.
  if (came === null || !came.includes('text')) return came === null ? null : pictureHanded(came).text
  const { texts } = handedBefore
  const sum = sha256Of(came)
  const before = texts.get(sum)
  if (before !== undefined) return before ?? came
  const { text } = pictureHanded(came)
  const kept = text === came ? null : text
  texts.set(sum, kept)
  handedBefore.size += sizeKept(sum, kept)
  for (const [first, old] of texts) {
    if (handedBefore.size <= HANDED_MOST) break
    texts.delete(first)
    handedBefore.size -= sizeKept(first, old)
  }
  return text
}

/**
 * A look at every picture that was taken of a pack: each is opened once, within the bound of a pack's picture.
 * The list of packs does not do this: a check of a folder does. A picture is said by its file's name whole, a
 * mark of it that is drawn as nothing by its number.
 */
export function picturesNotDrawn({ small, folder, pictures, shapes }: Pick<ReadPack, 'small' | 'folder' | 'pictures' | 'shapes'>, bytesAt: BytesAt = bytesOf): NotDrawn {
  const found: NotDrawn = { icons: [], shapes: [], left: [], redrawn: [] }
  let laidOfAll: WordsLaid | undefined
  const look = (kind: 'icons' | 'shapes', name: string, file: string, shown: string): void => {
    const { picture, laid, notKept } = judged(bytesAt(file, PACK_LIMITS.svgBytes))
    if (laid) laidOfAll = wordsOfBoth(laidOfAll, laid)
    if (picture === null) return
    const where = byNumber(inMarks(shown))
    if (typeof picture === 'string') {
      // A picture whose words are not kept is still drawn, as it came: one line says so, with why.
      found.redrawn.push(notKept !== undefined ? LEFT_SAYS.wordsNotKept(where, notKept) : picture === 'redrawn' ? LEFT_SAYS.redrawn(where) : LEFT_SAYS.saysMore(where, picture))
      return
    }
    found[kind].push(name)
    found.left.push(LEFT_SAYS.notDrawn(where, picture.not))
  }
  // A folder with no small file keeps its pictures in itself; a pack with one, in its folder of pictures.
  for (const [name, { file }] of pictures) look('icons', name, path.join(folder, file), small ? `${ICONS}/${file}` : file)
  for (const [id, { picture }] of shapes.files) if (picture) look('shapes', id, path.join(shapes.folder, picture.file), `${SHAPES}/${picture.file}`)
  return laidOfAll ? { ...found, words: laidSaid(laidOfAll) } : found
}

/** Moves when a file of the pack changes: the small file, or a picture, a shape or a file of an icon set that is taken, comes, goes or is written again. */
function markOf(small: Stats | null, { pictures, shapes, iconSet }: Taken): string {
  const seenOf = ({ file, bytes, changed }: PictureFile): unknown[] => [file, bytes, changed]
  const seen: unknown[] = [small && [small.size, small.mtimeMs], [...pictures.values()].map(seenOf)]
  if (shapes.files.size > 0) seen.push([...shapes.files].map(([id, { text, picture }]) => [id, text, picture && seenOf(picture)]))
  if (iconSet) seen.push(iconSet.seen.map(seenOf))
  return createHash('sha256').update(JSON.stringify(seen)).digest('hex').slice(0, 16)
}

/**
 * A sentence of a row, as long as a row's sentence may be. A sentence may say the name of a stranger's file: a
 * mark of it that is drawn as nothing stands by its number, in every answer as on the plain card.
 */
const withAnEnd = (sentence: string): string => boundedTo(byNumber(sentence), PACK_LIMITS.sentence)

/**
 * A pack as it is answered: what it says of itself, and what of it is taken. A pack with a fault brings nothing,
 * and so does one that is refused by its folder's name or by the name it goes by (`refusedByName`). A folder of
 * which no shape, no picture and no icon set is taken is no pack: that is its fault where it has no other. Where
 * such a folder holds files of extensions (`extensionFiles`), the fault says where they go instead, and what was
 * left is said without them. Only here is every fault known, so no reader of a folder decides that.
 */
export function packOf(id: string, said: Omit<PackSaid, 'brings'>, small: Stats | null, read: Taken, readFaults: readonly string[] = [], extensionFiles: ExtensionFilesBeside = NO_EXTENSION_FILES): ReadPack {
  const name = nameOf(said, id)
  const faults = [...readFaults, ...refusedByName(id, name)]
  const noPack = faults.length === 0 && read.pictures.size === 0 && read.shapes.files.size === 0 && !read.iconSet
  const onlyExtensionFiles = noPack && extensionFiles.count > 0
  if (noPack) faults.push(onlyExtensionFiles ? CARD_SAYS.extensionFiles(extensionFiles.count) : CARD_SAYS.nothing)
  if (onlyExtensionFiles) said = { ...said, left: extensionFiles.left }
  const taken = faults.length > readFaults.length ? nothingOf(read.folder) : read
  const row: PackRow = {
    id,
    name,
    about: said.about,
    release: said.release,
    from: null,
    mark: markOf(small, taken),
    icons: [...taken.pictures.keys()],
    shapes: [...taken.shapes.files.keys()],
    ...(taken.iconSet && { iconSet: taken.iconSet.says }),
    ...(taken.iconSet?.words && { iconSetWords: taken.iconSet.words }),
    // The lines of a set that was left have a bound of their own: they stand whole behind the twelve of the rest.
    left: [...capProblems(said.left), ...(read.setLeft ?? [])].map(withAnEnd),
    faults: capProblems(faults).map(withAnEnd),
  }
  return { row, said, small: small !== null, ...taken }
}

/** A pack of which nothing is taken, with why. */
export function leftWhole(id: string, folder: string, small: Stats | null, ...faults: string[]): ReadPack {
  return packOf(id, { name: '', about: '', release: '', left: [] }, small, nothingOf(folder), faults)
}

/** A shape's file as the app's reader takes it, or why it is left. */
export function shapeOf(id: string, file: string, bytesAt: BytesAt = bytesOf): ShapeTaken {
  return shapeIn(id, bytesAt(file, PACK_LIMITS.shapeBytes))
}

/** The texts of a shape that its reader cuts to a length, each by the property that says it. */
const CUT_TEXTS = ['name', 'hint', 'label'] as const

/**
 * What is said of each text that the reader of a shape cut: how long the file's is, and how much of it the
 * shape keeps. The lengths are held against the shape as it was read, so no bound is written a second time here.
 */
function cutsIn(text: string, shape: Readonly<Record<(typeof CUT_TEXTS)[number], string>>): string[] {
  const file = jsonOf(text) as Readonly<Record<string, unknown>>
  return CUT_TEXTS.flatMap((key) => {
    const said = Object.hasOwn(file, key) ? file[key] : undefined
    const whole = typeof said === 'string' ? seenLine(said).trim() : ''
    return whole.length > shape[key].length ? [LEFT_SAYS.textCut(key, whole.length, shape[key].length)] : []
  })
}

/** The same of the bytes that were read of a shape's file; null where it is no plain file within its bound. */
export function shapeIn(id: string, bytes: Buffer | null): ShapeTaken {
  if (bytes === null) return { fault: `a shape's file is a plain file of ${formatCount(PACK_LIMITS.shapeBytes)} bytes at the most.` }
  const text = textIn(bytes)
  const read = readCopiedShape(id, text, COPIED_SHAPE_LISTS)
  // A file may hold a thousand faults: twelve are said, and how many more there were.
  if (!read.ok) return { fault: capProblems(read.faults).join(' ') }
  // A file may hold a thousand properties no shape has: twelve notes are kept of it, and how many more there were.
  return { text, shape: read.shape, notes: capProblems([...cutsIn(text, read.shape), ...read.left]) }
}

/**
 * What is said of the shape `id` once a picture of its own is laid on it: the line under the name of its file
 * for the words of its label that its style says, or nothing where it says none.
 */
export function ownPictureLine(id: string, shape: PackShape): string[] {
  const note = ownPictureSays(shape.style)
  return note === undefined ? [] : [LEFT_SAYS.shapeNote(describe(`${SHAPES}/${id}.json`), note)]
}

/**
 * The shapes a folder `shapes` brings: its own plain `.json` files, `PACK_LIMITS.shapes` of them at the most,
 * each read by the app's own reader before it counts. A file's name without ".json" is the shape's id, and the
 * `.svg` file of the same name is that shape's own picture, within the bounds of a pack's pictures. A file that
 * is left is said by its name, in quotation marks; whatever else is not taken is counted by its reason.
 */
function shapesIn(folder: string, held: Held, bytesAt: BytesAt): { files: Map<string, ShapeFiles>; left: string[] } {
  const seen = held.entries.filter((entry) => !hidden(entry.name))
  const texts = seen.filter((entry) => entry.isFile() && SHAPE_FILE.test(entry.name))
  const drawings = seen.filter((entry) => entry.isFile() && SVG.test(entry.name))
  const files = new Map<string, ShapeFiles>()
  const left: string[] = []
  for (const { name } of texts.slice(0, PACK_LIMITS.shapes)) {
    const id = name.replace(SHAPE_FILE, '')
    const where = describe(`${SHAPES}/${id}.json`)
    const shape = files.has(id) ? { fault: 'another file of this folder has the same name.' } : shapeOf(id, path.join(folder, name), bytesAt)
    if ('fault' in shape) left.push(LEFT_SAYS.shapeLeft(where, shape.fault))
    else {
      files.set(id, { text: shape.text, shape: shape.shape, picture: null })
      left.push(...shape.notes.map((note) => LEFT_SAYS.shapeNote(where, note)))
    }
  }
  const more = texts.length - PACK_LIMITS.shapes
  if (more > 0) left.push(LEFT_SAYS.manyShapes(more))
  const others = seen.length - texts.length - drawings.length
  if (others > 0) left.push(`${counted(others, 'name')} in "${SHAPES}" ${was(others)} passed over: a shape is a plain file <id>.json there, with its picture <id>.svg beside it.`)

  const pictures = picturesIn(folder, { ...held, entries: drawings })
  let stray = 0
  const ownPictures: string[] = []
  for (const [name, picture] of pictures.pictures) {
    const shape = files.get(name)
    if (!shape) stray += 1
    else {
      shape.picture = picture
      ownPictures.push(...ownPictureLine(name, shape.shape))
    }
  }
  if (stray > 0) left.push(LEFT_SAYS.stray(stray))
  return { files, left: [...left, ...pictures.left, ...ownPictures] }
}

/**
 * Where a system names what a program holds open (Linux): a name that is asked through it is asked of the
 * opened folder itself, whatever is laid under the folder's own name meanwhile. Null on a system with no such place.
 */
const HELD_OPEN = existsSync('/proc/self/fd') ? '/proc/self/fd' : null

/**
 * Whether two looks saw one folder that stayed as it was between them: a folder itself, no link to one, of which
 * the system says what it says of one file (`sameFile`). Its times move when the folder is moved, and when a
 * name is laid in it or taken out of it.
 */
const sameFolder = (a: Stats, b: Stats): boolean => a.isDirectory() && b.isDirectory() && sameFile(a, b)

/** A folder opened under its own name, no link followed; null where none can be opened so. */
function folderOpened(folder: string): number | null {
  try {
    return openSync(folder, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW)
  } catch {
    return null
  }
}

/**
 * What `read` makes of a folder that stayed the one that `looked` saw; null where it did not. `read` is handed
 * the name to list the folder by and to look at its files through: where the system has one, the folder as this
 * process opened and holds it, so that neither goes through a link that is laid under the folder's name
 * afterwards. On every system the name is looked at again when `read` is done: on one that reaches a folder by
 * its name alone, a swap that is undone between the two looks is seen by the folder's times alone.
 */
function inFolder<T>(folder: string, looked: Stats, read: (through: string) => T): T | null {
  const opened = HELD_OPEN === null ? undefined : folderOpened(folder)
  if (opened === null) return null
  try {
    if (opened !== undefined && !sameFolder(fstatSync(opened), looked)) return null
    const made = read(opened === undefined ? folder : `${HELD_OPEN}/${opened}`)
    const after = standingAt(folder)
    return after !== null && sameFolder(after, looked) ? made : null
  } finally {
    if (opened !== undefined) closeSync(opened)
  }
}

/** What is said of the folder of a kind that is not read: something else stands under its name, or it did not stay the folder that was held. */
export const KIND_FOLDER_SAYS = {
  notOwn: (kind: string, link: boolean): string => `"${kind}" of this pack is ${link ? 'a link' : 'a file'}, not a folder of its own: it was passed over.`,
  moved: (kind: string): string => `"${kind}" of this pack did not stay the folder that was looked at while it was read: it was passed over.`,
  /** Of a pack that is reached by the names of its folders: its own folder, or a folder of it that was read. */
  packMoved: 'The folder of this pack did not stay the folder that was looked at while it was read: nothing of it is taken. Run the command again.',
} as const

/** A folder inside another, as a reading of several steps holds it. */
export interface HeldInside {
  /** The name to list the folder by and to look at its files through. */
  through: string
  /** Looks at both names again: whether each is still the folder that is held. */
  stayed: () => boolean
  /** Lets both folders go. A second call does nothing. */
  close: () => void
}

/** Why a folder inside another is not held: nothing stands under its name, a link does, something that is no folder does, or the folder around it is not the one that was reached. */
export type NotHeld = 'missing' | 'link' | 'file' | 'moved'

const stays = (folder: string, looked: Stats): boolean => {
  const now = standingAt(folder)
  return now !== null && sameFolder(now, looked)
}

/**
 * The folder `name` of the folder `outer`, held until `close`: `outer` is opened under its own name and `name`
 * through it as this process holds it, no link followed at either, so that nothing is reached by a name joined
 * to the name of `outer`. `stayed` looks at both names again, as `inFolder` does for one. On a system that
 * names nothing that a process holds (`heldOpen` is null) both are reached by their names, and `stayed` is what
 * holds. Nothing is held where the answer says why not.
 */
export function heldInside(outer: string, name: string, heldOpen: string | null = HELD_OPEN): HeldInside | { not: NotHeld } {
  const whyNot = (inside: Stats | null): NotHeld => (inside === null ? 'missing' : inside.isSymbolicLink() ? 'link' : 'file')
  if (heldOpen === null) {
    const inner = path.join(outer, name)
    const [around, inside] = [standingAt(outer), standingAt(inner)]
    if (!around?.isDirectory()) return { not: 'moved' }
    if (!inside?.isDirectory()) return { not: whyNot(inside) }
    return { through: inner, stayed: () => stays(outer, around) && stays(inner, inside), close: () => {} }
  }
  const opened: number[] = []
  const close = (): void => {
    for (const one of opened.splice(0)) closeSync(one)
  }
  const reach = (): HeldInside | { not: NotHeld } => {
    const above = folderOpened(outer)
    if (above === null) return { not: 'moved' }
    opened.push(above)
    const around = fstatSync(above)
    const reached = `${heldOpen}/${above}/${name}`
    const inside = standingAt(reached)
    if (!inside?.isDirectory()) return { not: whyNot(inside) }
    const held = folderOpened(reached)
    if (held === null) return { not: 'moved' }
    opened.push(held)
    if (!sameFolder(fstatSync(held), inside)) return { not: 'moved' }
    return { through: `${heldOpen}/${held}`, stayed: () => stays(outer, around) && stays(reached, inside), close }
  }
  try {
    const held = reach()
    if ('not' in held) close()
    return held
  } catch {
    close()
    return { not: 'moved' }
  }
}

/** Why a folder is not held: as for a folder inside another, or `shut` where a folder of its own stands under the name and this user may not open it. */
export type FolderNotHeld = NotHeld | 'shut'

/** A folder as a reading of several steps holds it, with the folders inside it that the reading enters. */
export interface HeldFolder extends HeldInside {
  /** Whether the folder is still held. `through` is asked only while it is: once it is let go, the system may name another opening so. */
  held: () => boolean
  /** The two numbers by which the system names the folder that is held, as it said them when the folder was opened: whoever listed the name before holds them against what the listing said. */
  saw: { dev: number; ino: number }
  /** The folder `name` inside, held until it or this folder is let go; nothing where this folder is let go already. */
  enter: (name: string) => HeldFolder | { not: FolderNotHeld }
  /** True where the folder is reached by its name: on a system that names nothing that a process holds open. */
  byNames: boolean
  /** Whether this folder, and each folder inside it that is still held, is the folder that was first seen under its name. */
  wholeStayed: () => boolean
  /** Whether no name was laid in, taken out of or exchanged inside this folder, and inside each folder of it that is still held, since it was opened: by the time of change that the system says of the opening itself. True of a folder that is reached by its name. */
  untouched: () => boolean
}

/**
 * The folder under the name `reached`, held until `close`. Where the system names what a process holds
 * (`heldOpen`), the folder is opened one time under that name, a folder alone and no link followed, and
 * `through` is that opening: what is listed and read through it is of the folder that was opened, whatever
 * stands under its name afterwards. A folder inside is reached by a name of this opening, so by no name joined
 * to the folder's own. On a system with no such place both are reached by their names. `stayed` looks at the
 * name again, and at the name of the folder around it (`aroundStayed`), as `heldInside` looks at its two names.
 * `close` lets the folder go with every folder inside; a second call does nothing.
 */
function folderHeldAt(reached: string, heldOpen: string | null, aroundStayed: () => boolean): HeldFolder | { not: FolderNotHeld } {
  const opened = heldOpen === null ? undefined : folderOpened(reached)
  const seen = typeof opened === 'number' ? fstatSync(opened) : standingAt(reached)
  if (opened === null || !seen?.isDirectory()) return { not: seen === null ? 'missing' : seen.isSymbolicLink() ? 'link' : seen.isDirectory() ? 'shut' : 'file' }
  const through = opened === undefined ? reached : `${heldOpen}/${opened}`
  const inside: HeldFolder[] = []
  let open = true
  const itselfStayed = (): boolean => open && stays(reached, seen)
  return {
    through,
    held: () => open,
    saw: { dev: seen.dev, ino: seen.ino },
    stayed: () => itselfStayed() && aroundStayed(),
    byNames: opened === undefined,
    wholeStayed: () => itselfStayed() && inside.every((one) => !one.held() || one.wholeStayed()),
    untouched: () => open && (opened === undefined || fstatSync(opened).mtimeMs === seen.mtimeMs) && inside.every((one) => !one.held() || one.untouched()),
    enter: (name) => {
      if (!open) return { not: 'moved' }
      const held = folderHeldAt(path.join(through, name), heldOpen, itselfStayed)
      if (!('not' in held)) inside.push(held)
      return held
    },
    close: () => {
      if (!open) return
      open = false
      for (const one of inside.splice(0)) one.close()
      if (opened !== undefined) closeSync(opened)
    },
  }
}

/** The folder `folder`, held for a reading of several steps (`folderHeldAt`); why not, where nothing is held. */
export const heldFolder = (folder: string, heldOpen: string | null = HELD_OPEN): HeldFolder | { not: FolderNotHeld } => folderHeldAt(folder, heldOpen, () => true)

/**
 * What `read` makes of the folder of a kind in a pack with the small file: of how it was listed, and of the name
 * to look at its files through (`inFolder`). Null, with the reason in `left`, where the pack has no such folder
 * of its own, or the folder did not stay the one that was looked at. `holds` says what lies in one.
 */
export function kindFolder<T>(folder: string, kind: string, holds: string, left: string[], read: (held: Held, through: string) => T): T | null {
  const inside = standingAt(folder)
  if (!inside?.isDirectory()) {
    left.push(inside ? KIND_FOLDER_SAYS.notOwn(kind, inside.isSymbolicLink()) : LEFT_SAYS.noFolder(kind, holds))
    return null
  }
  const made = inFolder(folder, inside, (through) => read(entriesOf(through), through))
  if (made === null) left.push(KIND_FOLDER_SAYS.moved(kind))
  return made
}

/** A set that was read and taken, or why it is left. */
type SetRead = SetKept | SetLeft

/**
 * The last reading of each set by its folder, with what the listing said of its files then. A pack is read anew
 * at every question, and the check of a set draws every concept: a set whose files neither came, went nor were
 * written since is not opened and checked again. Bytes that change while a file's two numbers, its size and both
 * its times stay are taken for unchanged until the server starts again, as a picture's sum is (`pictureSum`).
 */
const setsRead = new Map<string, { listed: string; read: SetRead }>()

/**
 * The icon set in a pack's folder `iconSet`, or why it is left. A set is whole or left, and that is held on what
 * the listing says, before a file is opened (`setListed`); the files are looked at through `through` (`inFolder`).
 */
function setIn(folder: string, through: string, { entries, cut, unlisted }: Held, bytesAt: BytesAt): SetRead {
  const infos = new Map<string, Stats>()
  const names = entries.map((entry) => ({ name: entry.name, kind: entry.isSymbolicLink() ? ('link' as const) : entry.isFile() ? ('file' as const) : ('other' as const) }))
  const files = setListed(names, { cut, unlisted }, ({ name }) => {
    const info = standingAt(path.join(through, name))
    if (!info?.isFile()) return null
    infos.set(name, info)
    return info.size
  })
  if ('why' in files) return files
  const seen: SetFile[] = files.flatMap(({ name }) => { const info = infos.get(name); return info ? [{ file: name, info }] : [] })

  const listedAs = JSON.stringify(seen.map(({ file, info }) => [file, info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs]))
  const kept = setsRead.get(folder)
  if (kept?.listed === listedAs) return kept.read
  const read = setOpened(folder, seen, bytesAt)
  // No more readings are kept than a workspace has packs: a set that is kept already takes the place it has.
  if (!setsRead.has(folder) && setsRead.size >= PACK_LIMITS.packs) setsRead.clear()
  setsRead.set(folder, { listed: listedAs, read })
  return read
}

/**
 * The set of the files that a listing found good, each opened once within its bound, as the one check of an icon
 * set reads it (`setChecked`). A file is read only where what is opened under its name is the file that the
 * listing saw, not written since.
 */
function setOpened(folder: string, seen: SetFile[], bytesAt: BytesAt): SetRead {
  const read = setChecked(seen.map(({ file, info }) => ({ file, text: textOf(path.join(folder, file), setFileMost(file), bytesAt, info) })))
  return 'why' in read ? read : { ...read, seen: seen.map(({ file, info }) => ({ file, bytes: info.size, changed: info.mtimeMs })) }
}

/** The id that the icon set of a pack goes by, or why the set is left for what it goes by, before its folder is looked at. `workspace` is the one that the pack stands in, or is about to be written into. */
export function setGoesBy(id: string, name: string, workspace: string | undefined): { id: string } | { why: string } {
  const setId = packSetId(id)
  if (setId === null) return { why: SET_LEFT.name }
  if (setNameTaken(name)) return { why: SET_LEFT.nameTaken }
  return workspace !== undefined && shelfHoldsAs(workspace, setId, iconsKind.id) ? { why: SET_LEFT.shared(setId) } : { id: setId }
}

/**
 * The icon set that a pack says it brings, where it is taken; else what is said of it, a line each. What the set
 * goes by is asked before its folder is looked at: its id is made of the folder's name as the ids of a pack's
 * shapes are, a chooser lists it by the pack's own name, and in a workspace no other icon set has its id.
 */
function setOf(folder: string, id: string, name: string, bytesAt: BytesAt, workspace: string | undefined): SetKept | { left: string[] } {
  const goesBy = setGoesBy(id, name, workspace)
  if ('why' in goesBy) return { left: setLeftSaid(goesBy) }
  const setFolder = path.join(folder, ICON_SET)
  const left: string[] = []
  const set = kindFolder(setFolder, ICON_SET, SET_LEFT.holds, left, (held, through) => setIn(setFolder, through, held, bytesAt))
  if (!set) return { left }
  return 'why' in set ? { left: setLeftSaid(set) } : set
}

/** The names of a folder of extensions as its listing says each, with the way to ask one its size and what was seen of each that answered. */
export interface ExtensionNamesAsked {
  names: ExtensionName[]
  /** The bytes of the plain file under a name, itself and not what a link points at; null where none answers. A name that answered is not asked again. */
  sizeOf: (one: { name: string }) => number | null
  seen: ReadonlyMap<string, Stats>
}

/** The names of a folder of extensions that was listed, as the one counter is handed them (`extensionFilesCounted`). `through` is the name that the folder was listed by. No file is opened. */
export function extensionNamesAsked(through: string, entries: readonly Dirent[]): ExtensionNamesAsked {
  const seen = new Map<string, Stats>()
  const names = entries.map((entry) => ({ name: entry.name, kind: entry.isFile() ? ('file' as const) : entry.isSymbolicLink() ? ('link' as const) : ('other' as const) }))
  const sizeOf = ({ name }: { name: string }): number | null => {
    const info = seen.get(name) ?? standingAt(path.join(through, name))
    if (!info?.isFile()) return null
    seen.set(name, info)
    return info.size
  }
  return { names, sizeOf, seen }
}

/** How many files of a folder of extensions are counted, with the sentences of their bounds, as the row of a pack carries them. */
export function extensionFilesSaid(count: number, left: TreeCounts): ExtensionFilesBeside {
  const { 'many-extensions': many, 'heavy-extensions': heavy, 'unasked-extensions': unasked } = left
  return { count, left: leftSaid({ ...(many !== undefined && { 'many-extensions': many }), ...(heavy !== undefined && { 'heavy-extensions': heavy }), ...(unasked !== undefined && { 'unasked-extensions': unasked }) }) }
}

/**
 * The files that count among the names of a folder of extensions that was listed (`extensionFilesCounted`), each
 * with what was seen of it when it was asked its size, and how many names were left for each reason. `through`
 * is the name that the folder was listed by. No file is opened: a name that the listing calls a file is asked
 * its size, itself and not what a link points at, until as many answered as a pack may bring.
 */
export function extensionFilesIn(through: string, entries: readonly Dirent[]): { files: { name: string; seen: Stats }[]; left: TreeCounts } {
  const { names, sizeOf, seen } = extensionNamesAsked(through, entries)
  const { counted, left } = extensionFilesCounted(names, sizeOf)
  return { files: counted.map(({ name }) => ({ name, seen: seen.get(name)! })), left }
}

/**
 * The files of extensions in the folder `extensions` of a pack that says that it brings them: how many are
 * counted, and the sentences of their two bounds. The folder is listed through the folder as it is held
 * (`inFolder`) and no file of it is opened. Nothing where no folder of the pack's own stands under that name,
 * or it did not stay the folder that was looked at. Where the folder holds more names than are looked at, no
 * count is made.
 */
function extensionsIn(folder: string): ExtensionFilesBeside {
  const inside = path.join(folder, EXTENSIONS)
  const looked = standingAt(inside)
  if (!looked?.isDirectory()) return NO_EXTENSION_FILES
  const counted = inFolder(inside, looked, (through): ExtensionFilesBeside => {
    const { entries, cut } = entriesOf(through)
    if (cut) return { count: 0, left: [LEFT_SAYS.cut] }
    const { files, left } = extensionFilesIn(through, entries)
    return extensionFilesSaid(files.length, left)
  })
  return counted ?? NO_EXTENSION_FILES
}

/**
 * Reads one pack: `folder` is `packs/<id>`, a name this server listed. The small file and the folder of a kind
 * are asked for by their own names, so that they are found whatever else the folder holds. The small file is the
 * first of its names under which something stands in the folder, whatever stands there: no later name is asked.
 * The small file and the shapes' files are read through `bytesAt`. `workspace` is the workspace that the pack
 * stands in: a folder that is read by itself (a check, a look before an install) has none, and no shelf is asked.
 * `extensionsAt` counts the files of the folder of extensions of a pack that says that it brings them: a check
 * hands the one holding of that folder, so that its count and the files it reads are of one listing.
 * `asideAt` answers the names of the folders `icons` and `shapes` that are read: a check sets aside there what it
 * says in a sentence of its own.
 */
export function readPack(folder: string, id: string, bytesAt: BytesAt = bytesOf, workspace?: string, extensionsAt: (folder: string) => ExtensionFilesBeside = extensionsIn, asideAt: (held: Held) => Held = (held) => held): ReadPack {
  let small: { name: string; info: Stats } | undefined
  for (const name of PACK_FILES_READ) {
    const info = standingAt(path.join(folder, name))
    if (info) {
      small = { name, info }
      break
    }
  }
  if (!small) {
    const { pictures, left, extensionFiles } = picturesIn(folder, entriesOf(folder), true)
    return packOf(id, { name: '', about: NO_MANIFEST, release: '', left }, null, { ...nothingOf(folder), pictures }, [], extensionFiles)
  }
  const { name, info } = small

  if (!info.isFile()) return leftWhole(id, folder, info, LEFT_SAYS.smallFile(name, info.isSymbolicLink()))
  if (info.size > PACK_LIMITS.manifestBytes) return leftWhole(id, folder, info, LEFT_SAYS.smallHeavy(name, info.size))
  const text = textOf(path.join(folder, name), PACK_LIMITS.manifestBytes, bytesAt)
  if (text === null) return leftWhole(id, folder, info, LEFT_SAYS.unread(name))
  const read = readManifest(text, FOLDER_KINDS, name)
  if (!read.ok) return leftWhole(id, folder, info, ...read.faults)

  const { said } = read
  const extensions = said.brings.includes('extensions') ? extensionsAt(folder) : NO_EXTENSION_FILES
  const left = [...said.left]
  const taken = nothingOf(folder)
  if (said.brings.includes('icons')) {
    taken.folder = path.join(folder, ICONS)
    const icons = kindFolder(taken.folder, ICONS, 'its pictures are the .svg files in that folder', left, (held, through) => picturesIn(through, asideAt(held)))
    if (icons) {
      taken.pictures = icons.pictures
      left.push(...icons.left)
    }
    const beside = entriesOf(folder).entries.filter((entry) => !hidden(entry.name) && entry.isFile() && SVG.test(entry.name)).length
    if (beside > 0) left.push(LEFT_SAYS.loose(beside, name))
  }
  if (said.brings.includes('shapes') && !canNameShapes(id)) {
    // A drawing keeps a shape under its pack's folder's name (src/packs/id.ts): a name that cannot stand in an id brings no shape.
    left.push(LEFT_SAYS.nameKeepsNoShape)
  } else if (said.brings.includes('shapes')) {
    const shapesFolder = path.join(folder, SHAPES)
    // The files of the shapes are opened under the folder's own name: a list sums them by their paths (`asInstalled`).
    const shapes = kindFolder(shapesFolder, SHAPES, 'a shape is a file <id>.json in that folder', left, (held) => shapesIn(shapesFolder, asideAt(held), bytesAt))
    if (shapes) {
      taken.shapes = { folder: shapesFolder, files: shapes.files }
      left.push(...shapes.left)
    }
  }
  if (said.brings.includes('iconSet')) {
    const set = setOf(folder, id, nameOf(said, id), bytesAt, workspace)
    if ('left' in set) taken.setLeft = set.left
    else taken.iconSet = set
  }
  left.push(...extensions.left)
  // The files of extensions that the pack says it brings stand first in what was left, as a look before an install says them.
  const notAdded = extensions.count > 0 ? [LEFT_SAYS.extensionsNotAdded(extensions.count)] : []
  const pack = packOf(id, { ...said, left: [...notAdded, ...left] }, info, taken, [], { count: extensions.count, left })
  return said.brings.includes('extensions') ? { ...pack, bringsExtensions: true } : pack
}

/** What stands in `packs/` as a pack, by its folder's name, with why it is not read where it is not. */
interface Standing {
  id: string
  fault: string | null
  /** True where the only fault is that the folder comes after the packs that are read. */
  past: boolean
}

/**
 * What `packs/` holds: its packs, what of the folder itself is no pack, a sentence each, and why no pack is read
 * where the folder itself is not. And three counts of what has no row: the pictures that lie loose, the folders
 * whose names are passed over, and the folders beyond the rows of one answer.
 */
interface Stands {
  packs: Standing[]
  /** How many of them are read: `PACK_LIMITS.packs` at the most. */
  read: number
  left: string[]
  unread: string | null
  loose: number
  passed: number
  beyond: number
}

/** No pack stands: `packs` is not there, or it is not read, with why. */
const noPacks = (unread: string | null): Stands => ({ packs: [], read: 0, left: [], unread, loose: 0, passed: 0, beyond: 0 })

/** No pack, because `packs` itself is not read: why, and what a person does about it. */
function unreadBecause(why: string, toDo: string): Stands {
  return noPacks(`"${PACKS_FOLDER}" of this workspace ${why}: no pack is read. ${toDo}`)
}

/**
 * The rows of `packs/`, in the order of the names: every folder of its own, and every link where a folder
 * should be. `PACK_LIMITS.packs` folders are read; as many rows again say why they are not; what is past
 * those is not listed, so that an answer has an end. A name that begins with a dot, or that cannot be said on
 * one line, is passed over (`passedOver`); a name that is too long or a device's is refused by the reader, as
 * every name is that it judges, and is not counted among the `PACK_LIMITS.packs`: it brings nothing, so it
 * pushes no pack out of them. A picture laid beside the folders is counted and never opened: a pack is a folder.
 * Where `packs` is no folder of its own or cannot be listed, no pack is read and one sentence says why, with
 * what to do; where it holds more names than are looked at, a sentence says so.
 */
export function standingIn(packsFolder: string): Stands {
  const there = standingAt(packsFolder)
  if (!there) return noPacks(null)
  if (!there.isDirectory()) {
    return unreadBecause(`is ${there.isSymbolicLink() ? 'a link' : 'a file'}, not a folder of its own`, `Give it another name or take it away, then start ${NAME.display} again: it makes the folder.`)
  }
  const { entries, cut, unlisted } = entriesOf(packsFolder)
  if (unlisted) return unreadBecause('cannot be listed', 'Give yourself the right to read that folder, then open this list again.')
  const folders = entries.filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
  const named = folders.filter((entry) => passedOver(entry.name) === null)
  let read = 0
  const packs = named.slice(0, PACK_ROWS_MOST).map((entry): Standing => {
    const { name } = entry
    if (entry.isSymbolicLink()) return { id: name, past: false, fault: `${describe(name)} is a link, and a pack is a folder of its own: copy the folder itself into "${PACKS_FOLDER}".` }
    // A folder that its name alone refuses brings nothing whatever it holds: it is none of the packs that are counted.
    const counts = refusedByFolder(name).length === 0
    if (counts && read >= PACK_LIMITS.packs) {
      return { id: name, past: true, fault: `${NAME.display} reads ${PACK_LIMITS.packs} packs in a workspace, and this folder is past them: take a pack out of "${PACKS_FOLDER}" to have this one read.` }
    }
    if (counts) read += 1
    return { id: name, past: false, fault: null }
  })
  const loose = entries.filter((entry) => !hidden(entry.name) && entry.isFile() && SVG.test(entry.name)).length
  const one = loose === 1
  const left = [
    cut && `"${PACKS_FOLDER}" holds more than ${formatCount(PACK_LIMITS.names)} names: what is past them was not looked at, and a pack among them is not listed.`,
    loose > 0 && `${counted(loose, 'picture')} ${one ? 'lies' : 'lie'} loose in "${PACKS_FOLDER}". Put ${one ? 'it' : 'them'} in a folder of ${one ? 'its' : 'their'} own: the folder's name is the pack's name.`,
  ]
  return { packs, read, left: left.filter((sentence): sentence is string => sentence !== false), unread: null, loose, passed: folders.length - named.length, beyond: named.length - packs.length }
}

/**
 * A pack that stands in a folder of packs, read anew: nothing of it is taken where it stands with a fault.
 * `workspace` is the workspace whose `packs/` the folder is; a folder of packs that lies anywhere else has none.
 */
export function readStanding(packsFolder: string, { id, fault }: Standing, bytesAt: BytesAt = bytesOf, workspace?: string, extensionsAt?: Parameters<typeof readPack>[4], asideAt?: Parameters<typeof readPack>[5]): ReadPack {
  const folder = path.join(packsFolder, id)
  return fault === null ? readPack(folder, id, bytesAt, workspace, extensionsAt, asideAt) : leftWhole(id, folder, null, fault)
}

/**
 * The note beside the packs that is named after this pack, where the reader of notes takes it; null for
 * anything else. A pack with no note costs ONE question, of what stands under the note's name. A note is opened
 * only where it is a plain file within its bound in a folder `.origin` of the workspace's own: nothing is read
 * through a link, and nothing that is no file is waited on. A note is a stranger's text: what its reader
 * refuses says nothing, and no sentence of it is kept.
 */
function noteOf(packsFolder: string, id: string): PackOrigin | null {
  const folder = path.join(packsFolder, ORIGIN_FOLDER)
  const file = path.join(folder, originFile(id))
  const seen = standingAt(file)
  if (!seen?.isFile() || seen.size > ORIGIN_LIMITS.bytes || !standingAt(folder)?.isDirectory()) return null
  const bytes = bytesOf(file, ORIGIN_LIMITS.bytes, seen)
  const read = bytes === null ? null : readOrigin(textIn(bytes))
  return read?.ok ? read.origin : null
}

/** The folders of a pack that hold the files of a kind. */
export const KIND_FOLDERS: readonly string[] = [ICONS, SHAPES, ICON_SET]

/** The names in a pack's folder and in its folders of pictures, of shapes and of its icon set, each as a path of the pack; null where a folder was not listed whole. A name with a dot first is passed over, as a reader of a pack passes it over. */
function namesIn(folder: string): string[] | null {
  const top = entriesOf(folder)
  if (top.cut || top.unlisted) return null
  const names: string[] = []
  for (const entry of top.entries.filter(({ name }) => !hidden(name))) {
    if (!entry.isDirectory() || !KIND_FOLDERS.includes(entry.name)) {
      names.push(entry.name)
      continue
    }
    const inside = entriesOf(path.join(folder, entry.name))
    if (inside.cut || inside.unlisted) return null
    names.push(...inside.entries.filter(({ name }) => !hidden(name)).map(({ name }) => `${entry.name}/${name}`))
  }
  return names
}

/** How many bytes a file has, and their SHA-256. */
interface Sum {
  bytes: number
  sha256: string
}

const sumOf = (bytes: Buffer | null): Sum | null => bytes && { bytes: bytes.length, sha256: sha256Of(bytes) }

/** The sum of a picture, with what the system said of its file when it was read. */
type KeptSum = Sum & { seen: Stats }

/**
 * The sums of the pictures of the packs that a list held against their notes, by the folder of the pack and
 * then by the file: kept in the memory of this process and nowhere else. A pack keeps the files that its note
 * names now, `ORIGIN_LIMITS.rows` at the most, and a list of the server keeps the packs that it reads,
 * `PACK_LIMITS.packs` at the most (`keepSumsOf`).
 */
const pictureSums = new Map<string, Map<string, KeptSum>>()

/** Drops the kept sums of every pack that a list of packs does not read. */
function keepSumsOf(packsFolder: string, packs: readonly Standing[]): void {
  const named = new Set(packs.filter(({ fault }) => fault === null).map(({ id }) => path.join(packsFolder, id)))
  for (const folder of pictureSums.keys()) if (!named.has(folder)) pictureSums.delete(folder)
}

/** The kept sums of one pack: those of the files that its note names now, by the files' paths on the disk. */
function keptSumsOf(folder: string, files: readonly string[]): Map<string, KeptSum> {
  const before = pictureSums.get(folder)
  const kept = new Map(files.flatMap((file) => { const sum = before?.get(file); return sum ? [[file, sum] as const] : [] }))
  pictureSums.set(folder, kept)
  return kept
}

/**
 * The sum of a picture of `most` bytes at the most; null where it cannot be read. The kept sum is taken while a
 * question that follows no link says of the file what it said when the file was read; else the file is read,
 * and its sum is kept where the file is the one that was asked and did not change while it was read.
 */
function pictureSum(file: string, most: number, kept: Map<string, KeptSum>): Sum | null {
  const seen = standingAt(file)
  const before = kept.get(file)
  if (seen && before && sameFile(before.seen, seen)) return before
  kept.delete(file)
  const sum = seen && sumOf(bytesOf(file, most, seen))
  const after = sum && standingAt(file)
  if (seen && sum && after && sameFile(seen, after)) kept.set(file, { ...sum, seen })
  return sum
}

/**
 * Whether a pack is the one that its note says was installed: it has no fault, its folder holds the files of
 * the note's rows and no other name, the app takes as many files of it as there are rows, and each file has
 * the row's count of bytes and their SHA-256. `read` holds the bytes that the reader of the pack read, by
 * their paths: they are summed at every list. A file that the reader did not read, a picture, is read for its
 * sum no further than its row says, the first time and again once its file moved (`pictureSum`): bytes of a
 * picture that change while the two numbers, the size and both times of its file stay are taken for unchanged
 * until the server starts again.
 */
function asInstalled(pack: ReadPack, folder: string, files: readonly OriginFile[], read: ReadonlyMap<string, Buffer | null>): boolean {
  const taken = (pack.small ? 1 : 0) + pack.pictures.size + [...pack.shapes.files.values()].reduce((sum, { picture }) => sum + (picture ? 2 : 1), 0) + (pack.iconSet?.seen.length ?? 0)
  const names = pack.row.faults.length > 0 || taken !== files.length ? null : namesIn(folder)
  const rows = new Set(files.map((file) => file.path))
  const onDisk = (named: string): string => path.join(folder, ...named.split('/'))
  if (names === null || names.length !== rows.size || !names.every((name) => rows.has(name))) return false
  const kept = keptSumsOf(folder, files.map((file) => onDisk(file.path)))
  return files.every(({ path: named, bytes, sha256 }) => {
    const file = onDisk(named)
    const sum = read.has(file) ? sumOf(read.get(file) ?? null) : pictureSum(file, bytes, kept)
    return sum !== null && sum.bytes === bytes && sum.sha256 === sha256
  })
}

/**
 * A pack of a list of packs: read anew, with where it came from. `from` is the parts of the note beside the
 * packs (`packs/.origin/<id>.json`) only while the pack is the one that was installed (`asInstalled`: the note,
 * the names in its folder, the small file and the shapes are asked anew at every list), else null. Only a
 * folder that is read as a pack is asked for its note, and only a list asks: a pack that is asked for its
 * pictures or its shapes, and a folder that is looked at for an install, are read without one. The folder is
 * `packs/` of a workspace, and the pack is read as one that stands in it.
 */
export function readListed(packsFolder: string, standing: Standing): ReadPack {
  const workspace = path.dirname(packsFolder)
  const note = standing.fault === null ? noteOf(packsFolder, standing.id) : null
  if (note === null) return readStanding(packsFolder, standing, bytesOf, workspace)
  const read = new Map<string, Buffer | null>()
  const bytesAt: BytesAt = (file, most, seen) => {
    const bytes = bytesOf(file, most, seen)
    read.set(file, bytes)
    return bytes
  }
  const pack = readStanding(packsFolder, standing, bytesAt, workspace)
  const believed = asInstalled(pack, path.join(packsFolder, standing.id), note.files, read)
  return believed ? { ...pack, row: { ...pack.row, from: partsOf(note) } } : pack
}

/** Where the packs and icon sets that come with the app lie; null where the installation has no such folder of its own. */
function shippedFolder(): string | null {
  const folder = path.join(packageRoot(), SHIPPED_FOLDER)
  return standingAt(folder)?.isDirectory() ? folder : null
}

/** Every pack of a workspace, read anew, with the two other folders that the app's page names: the app's own, and the workspace's extensions. */
export function listPacks(dir: string): PackListing {
  const folder = path.join(dir, PACKS_FOLDER)
  const { packs, left, unread } = standingIn(folder)
  keepSumsOf(folder, packs)
  return { folder, shipped: shippedFolder(), extensions: path.join(dir, EXTENSIONS_FOLDER), packs: packs.map((standing) => readListed(folder, standing).row), left, unread }
}

/** The pack of this id, read anew; null where the workspace has no such pack. The id is looked up among the names this server listed. */
export function packNamed(dir: string, id: string): ReadPack | null {
  const folder = path.join(dir, PACKS_FOLDER)
  const found = standingIn(folder).packs.find((pack) => pack.id === id)
  return found ? readStanding(folder, found, bytesOf, dir) : null
}

/** A pack of the list as a look hands it on: how it stands, and each shape that was taken of it as the reader made it. */
function handedOf({ row, shapes }: ReadPack): PackHanded {
  return {
    folder: row.id,
    name: row.name,
    stands: row.faults.length > 0 ? 'unreadable' : 'read',
    shapes: [...shapes.files].map(([file, { shape, picture }]) => ({ file, shape, picture: picture !== null })),
  }
}

/**
 * The way to read the picture of one shape of these packs, as a look hands it on: the two names of an asking are
 * looked up among the shapes whose picture the reading listed in their folder, and what is opened is the file
 * that the reading joined, within the bound of a picture and only while it is the file that the listing saw. No
 * path of an asker is joined. Bytes that are no UTF-8 text are answered as nothing.
 */
function pictureReadOf(packs: readonly ReadPack[], bytesAt: BytesAt): PictureRead {
  const listed = new Map<string, Map<string, { at: string; seen: Stats }>>()
  for (const { row, shapes } of packs) {
    const pictures = new Map<string, { at: string; seen: Stats }>()
    for (const [file, { picture }] of shapes.files) if (picture?.seen) pictures.set(file, { at: path.join(shapes.folder, picture.file), seen: picture.seen })
    listed.set(row.id, pictures)
  }
  return (folder, file) => {
    const picture = listed.get(folder)?.get(file)
    const bytes = picture ? bytesAt(picture.at, PACK_LIMITS.svgBytes, picture.seen) : null
    return bytes !== null && isUtf8(bytes) ? handedText(textIn(bytes)) : null
  }
}

/**
 * From now on this process holds the icon sets of the packs that stand in this workspace (`takePackSetsHere`):
 * each as the reading of its pack carries it, so a set that the row of a pack does not say is not held. The
 * folder is read once in a turn of the process, however many answers of that turn ask, and anew in the next: a
 * pack that was copied in, changed or taken away is found by the first answer after it.
 *
 * The same reading hands on the shapes of every pack of the list (`keepShapesOfWorkspace`), with no file opened
 * for them: each as the reader made it when the pack was read, and whether a picture stands beside it. With them
 * goes the way to read such a picture later (`pictureReadOf`), through the same reader of bytes: the look opens none.
 */
export function holdPackSetsOf(dir: string, bytesAt: BytesAt = bytesOf): void {
  const folder = path.join(dir, PACKS_FOLDER)
  const handShapes = keepShapesOfWorkspace(dir)
  let looked = false
  takePackSetsHere(() => {
    if (looked) return null
    looked = true
    setImmediate(() => {
      looked = false
    })
    const sets: PackSetHanded[] = []
    const packs = standingIn(folder).packs.map((standing) => readStanding(folder, standing, bytesAt, dir))
    for (const { row, iconSet } of packs) if (iconSet) sets.push({ folder: row.id, name: row.name, about: row.about, files: iconSet.files })
    handShapes(packs.map(handedOf), pictureReadOf(packs, bytesAt))
    return sets
  })
}

/** The folder's name of the pack of a workspace whose icon set stands under this id; null where none does: no such pack, a pack that brings no set, or one whose set was left. */
export function packWithSet(dir: string, setId: string): string | null {
  const folder = packOfSetId(setId)
  return folder !== null && packNamed(dir, folder)?.iconSet ? folder : null
}

/**
 * A pack as its page says it: its shapes that were taken, each with its name, what it is for and whether it has
 * a picture of its own, and the card that is made of them. No text of a picture is among it.
 */
export function pageOf({ row, said, shapes: { files } }: Pick<ReadPack, 'row' | 'said' | 'shapes'>): InstalledPack {
  const shapes = [...files].flatMap(([id, { text, picture }]) => {
    const read = readCopiedShape(id, text, COPIED_SHAPE_LISTS)
    return read.ok ? [{ id, name: read.shape.name, hint: read.shape.hint, picture: picture !== null, ...(read.order !== undefined && { order: read.order }) }] : []
  })
  return { card: packCard(row, said, shapes), shapes }
}

/** The pictures of a pack that are asked for by their names, each once. */
function iconsOf(pack: ReadPack, names: readonly string[]): PackIcons {
  const icons: PackIcons['icons'] = []
  for (const name of names) {
    const picture = pack.pictures.get(name)
    const svg = picture ? handedText(textOf(path.join(pack.folder, picture.file), PACK_LIMITS.svgBytes)) : null
    if (svg !== null) icons.push({ name, svg })
  }
  return { icons }
}

/**
 * The shapes of a pack that are asked for by their ids, each once: the text of the file as the app's reader took
 * it, and whether the shape has a picture of its own. A picture's file is read only for a request that asks for
 * the pictures (`withPictures`): a page lays every shape of a pack and draws the picture of the one a person picks.
 */
function shapesOf(pack: ReadPack, ids: readonly string[], withPictures: boolean): PackShapes {
  const shapes: PackShapes['shapes'] = []
  for (const id of ids) {
    const shape = pack.shapes.files.get(id)
    if (!shape) continue
    const { text, picture } = shape
    if (!picture) shapes.push({ id, text, picture: false, svg: null })
    else if (!withPictures) shapes.push({ id, text, picture: true })
    else shapes.push({ id, text, picture: true, svg: handedText(textOf(path.join(pack.shapes.folder, picture.file), PACK_LIMITS.svgBytes)) })
  }
  return { shapes }
}

export interface PackRouteAsk {
  req: IncomingMessage
  res: ServerResponse
  /** The address after `packs`. */
  parts: string[]
  query: URLSearchParams
  /** The workspace's folder. */
  dir: string
  send: (res: ServerResponse, status: number, body: unknown) => void
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

/** What a browser is told of every answer here: it is JSON and nothing else, whatever a picture's text holds, and no other site's page is handed it. */
export const JSON_AND_NOTHING_ELSE = { 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' }

const NOT_FOR_OTHER_PAGES = `The packs of a workspace are told to programs on this computer and to the ${NAME.display} app this server serves, not to other web pages.`

/** The files of a pack's icon set that passed the check, as the app writes them out; null of a pack that brings none, or whose set was left. */
function setFilesOf(pack: ReadPack): PackIconSet {
  return { iconSet: pack.iconSet?.files ?? null }
}

/** The address of a pack's page, after its id. */
const PAGE = 'page'

/** What a request for a pack's shapes says to be handed their own pictures' text too: `svg=1`. */
const asksForPictures = (query: URLSearchParams): boolean => query.get('svg') === '1'

/** Everything under `/api/packs`: `GET /api/packs`, `GET /api/packs/<id>/icons?name=`, `GET /api/packs/<id>/shapes?name=`, with `&svg=1` for the shapes' own pictures, `GET /api/packs/<id>/iconSet` and `GET /api/packs/<id>/page`. */
export function packRoute(ask: PackRouteAsk): void {
  const { req, res, parts, query, dir, send, fail } = ask
  // Laid before anything is answered, so that a refusal carries them as an answer does: another site's page
  // then learns nothing from which of the two it was sent.
  for (const [name, value] of Object.entries(JSON_AND_NOTHING_ELSE)) res.setHeader(name, value)
  if (!fromOwnPage(req)) return fail(403, NOT_FOR_OTHER_PAGES)
  const method = req.method ?? 'GET'
  const [id, what] = parts
  const there = parts.length === 0 || (parts.length === 2 && (what === ICONS || what === SHAPES || what === ICON_SET || what === PAGE))
  if (!there) return fail(404, noRouteSaid(method, `/api/packs/${parts.join('/')}`))
  if (method !== 'GET') return fail(405, `${method} is not supported here. Use GET.`, { allow: ['GET'] })
  if (parts.length === 0) return send(res, 200, listPacks(dir))

  const names = [...new Set(query.getAll('name'))]
  if ((what === ICONS || what === SHAPES) && names.length > PACK_LIMITS.asked) {
    return fail(400, `One request hands ${PACK_LIMITS.asked} ${what === ICONS ? 'pictures' : 'shapes'} at the most, and this one names ${formatCount(names.length)}: ask for the rest in a request of its own.`)
  }
  const pack = packNamed(dir, id)
  if (!pack) return fail(404, `There is no pack ${describe(id)} in the folder "${PACKS_FOLDER}" of this workspace.`)
  send(res, 200, what === PAGE ? pageOf(pack) : what === ICON_SET ? setFilesOf(pack) : what === ICONS ? iconsOf(pack, names) : shapesOf(pack, names, asksForPictures(query)))
}
