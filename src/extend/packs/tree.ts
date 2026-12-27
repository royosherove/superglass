import { formatCount } from '../../factory/words'
import { fileNameParts } from '../../model/fileEnds'
import { counted, LEFT_SAYS, was } from './leftSays'
import { PACK_FILE, PACK_FILES_READ, PACK_LIMITS, SERVED_KINDS } from './manifest'
import type { PackKind } from './manifest'
import { BYTES_MOST, EXTENSIONS, ICON_SET, ICONS, nameLeft, onADisk, readPackPath, SHAPES } from './packPath'
import type { PackFileKind, PackPath, PathLeft } from './packPath'
import { isHex } from './source'

/**
 * What of a repository's listing is a pack: which files the app would write, under which names, and what it
 * leaves and why. The listing is the text that `git ls-tree -r -z` prints, with or without `-l`:
 *
 *     <mode> <kind> <object>[ <bytes>]<tab><path><nul>
 *
 * Pure: no program is started and nothing is written here. Whoever has a listing hands it in as text.
 * Whoever has walked a folder hands in its entries (`judgeEntries`): one judge, however the files came.
 *
 * The listing is a stranger's text, so:
 * - ITS ENTRIES AND THEIR BYTES ARE COUNTED BEFORE ONE IS CUT OUT, by one walk that stops at the bounds: no
 *   more than `TREE_LIMITS.entries` entries are read, and an entry past `TREE_LIMITS.entryBytes` refuses the
 *   listing whole. No pattern is asked of the listing, and it is never split.
 * - AN ENTRY IS JUDGED BY ITS KIND FIRST: a link and a submodule are counted and never made; a program is a
 *   plain file, written as one.
 * - A PATH IS TAKEN ONLY IN ONE OF THE FORMS THE APP WRITES (`readPackPath`), in the bounds of a pack
 *   (`PACK_LIMITS`), and no two files are taken that a disk would hold as one.
 * - WHAT IS LEFT IS COUNTED BY ITS REASON and said in a sentence a reason: no name of a stranger's file stands
 *   in a sentence.
 *
 * A repository with no small file is taken as a folder of pictures, as a folder copied by hand is: the pictures
 * at its top, and nothing of the folders inside.
 */

export const TREE_LIMITS = {
  /** Entries of a listing that are read: what is past them is not looked at. */
  entries: PACK_LIMITS.names,
  /** Bytes of one entry: its mode, its kind, its object's name and its path. */
  entryBytes: 4_096,
} as const

/** What stands under a name, itself: a link is a link, whatever it points at. */
export type EntryKind = 'file' | 'link' | 'submodule' | 'other'

/** One name of a pack's folder, as its judge is handed it. */
export interface PackEntry {
  /** Its path inside the pack's folder, with "/" between its parts. */
  path: string
  kind: EntryKind
  /** Its bytes, where they are known before it is read; null where they are not. */
  bytes: number | null
}

/** A file the app would write, with the entry it was judged by. */
export type JudgedFile<E extends PackEntry = PackEntry> = PackPath & { entry: E }

/**
 * `set`: the names of the folder of the pack's icon set as they were handed, where the pack says that it brings one. A set is whole or left, so they are judged together, by the judge of a set (`setListed`), and none of them is counted here.
 * `extensionFiles`: how many plain files at the top of a folder with no small file bear the name of an extension's
 * file (`namesAnExtensionFile`). Each is also counted in `left`, as one more file elsewhere.
 * `extensionsOfPack`: how many files of the folder of extensions of a pack that says that it brings them were
 * counted (`extensionFilesCounted`), and `extensionEntries`: those files as they were handed, in their order.
 * None of them is among `files`: a look asks their bytes of its bound, and nothing of them is written.
 */
export type Judged<E extends PackEntry = PackEntry> = { ok: true; files: JudgedFile<E>[]; set: E[]; left: TreeCounts; extensionFiles: number; extensionsOfPack: number; extensionEntries: E[] } | { ok: false; fault: string }

/** A file of a listing that the app would write. */
export interface TreeFile extends PackPath {
  /** The name git knows its bytes by: what is asked for when the file is read. */
  object: string
  /** Its bytes, where the listing says them (`-l`); null where it does not. */
  bytes: number | null
}

/** Why entries were left, in the order they are said. */
export type TreeLeft =
  | 'links'
  | 'submodules'
  | 'unknown'
  | 'elsewhere'
  | 'deeper'
  | 'long'
  | 'unseen'
  | 'signs'
  | 'ending'
  | 'device'
  | 'shape-id'
  | 'twins'
  | 'loose'
  | 'folders'
  | 'not-brought'
  | 'stray'
  | 'heavy'
  | 'many-pictures'
  | 'many-shapes'
  | 'many-extensions'
  | 'heavy-extensions'
  | 'unasked-extensions'
  | 'full'
  | 'past'

/** How many entries were left for each reason; a reason that left none is not there. */
export type TreeCounts = Partial<Record<TreeLeft, number>>

export type TreeRead = { ok: true; files: TreeFile[]; left: TreeCounts } | { ok: false; fault: string }

const NUL = 0
const TAB = 9
/** The longest head of an entry: a mode, a kind, an object's name of 64 digits and a size, with the blanks between them. */
const HEAD_MOST = 120
const OBJECT_DIGITS = [40, 64]
const LINK = '120000'
const SUBMODULE = '160000'
/** A plain file as git lists one: a program too, and a file of an older git that its group may write. */
const PLAIN = ['100644', '100755', '100664']

const NOT_A_LISTING = 'This is not a list of files as git writes one, so nothing of it was read.'

/** The folders of a pack that hold its files, as a sentence names them. */
const KIND_FOLDERS = `"${ICONS}", "${SHAPES}" or "${ICON_SET}"`

/** Each reason in a sentence, for so many entries: where the reader of a pack's folder leaves the same thing, in its words. */
const TREE_SAYS: Record<TreeLeft, (many: number) => string> = {
  links: LEFT_SAYS.links,
  submodules: (many) => `${counted(many, 'submodule')} ${was(many)} passed over: a pack brings its own files, and a submodule is another repository.`,
  unknown: (many) => `${counted(many, 'name')} of a kind that is no file ${was(many)} passed over.`,
  elsewhere: (many) => `${counted(many, 'file')} that ${many === 1 ? 'is' : 'are'} no part of a pack ${was(many)} passed over: a pack is ${PACK_FILE}, the pictures in "${ICONS}", the shapes in "${SHAPES}" and an icon set in "${ICON_SET}".`,
  deeper: (many) => `${counted(many, 'file')} in a folder inside ${KIND_FOLDERS} ${was(many)} passed over: a pack's files are taken from those folders themselves.`,
  long: (many) => `${counted(many, 'file')} with a name of more than ${PACK_LIMITS.fileName} characters ${was(many)} left.`,
  unseen: (many) => `${counted(many, 'file')} ${was(many)} left: a name may not hold a character that is not seen or that breaks a line.`,
  signs: (many) => `${counted(many, 'file')} ${was(many)} left: a name may not hold < > : " / \\ | ? or *, which not every disk can keep.`,
  ending: (many) => `${counted(many, 'file')} ${was(many)} left: a name may not end in a dot or a blank.`,
  device: (many) => `${counted(many, 'file')} ${was(many)} left: Windows keeps the name for a device.`,
  'shape-id': (many) => `${counted(many, 'shape')} ${was(many)} left: a shape's file is named by its id, in lower-case letters, digits and hyphens.`,
  twins: (many) => `${counted(many, 'file')} ${was(many)} left: another file of the pack has the same name, or the same but for its capitals.`,
  loose: LEFT_SAYS.loose,
  folders: (many) => `${counted(many, 'file')} in ${KIND_FOLDERS} ${was(many)} passed over: with no ${PACK_FILE} this is a folder of pictures, and only the .svg files at its top are taken.`,
  'not-brought': (many) => `${counted(many, 'file')} in ${KIND_FOLDERS} ${was(many)} passed over: the pack does not say that it brings ${many === 1 ? 'it' : 'them'}.`,
  stray: LEFT_SAYS.stray,
  heavy: (many) => `${counted(many, 'file')} ${was(many)} left: a picture may be ${formatCount(PACK_LIMITS.svgBytes)} bytes and a shape's file ${formatCount(PACK_LIMITS.shapeBytes)}.`,
  'many-pictures': LEFT_SAYS.manyPictures,
  'many-shapes': LEFT_SAYS.manyShapes,
  'many-extensions': LEFT_SAYS.manyExtensions,
  'heavy-extensions': LEFT_SAYS.heavyExtensions,
  'unasked-extensions': LEFT_SAYS.unaskedExtensions,
  full: LEFT_SAYS.full,
  past: () => `The repository holds more than ${formatCount(TREE_LIMITS.entries)} files: what is past them was not looked at.`,
}

/**
 * Whether a name at the top of a folder is the name of the file of an extension: it ends as such a file does, to
 * the letter, and no dot stands in front. The name alone answers: nothing of the file is asked.
 */
export const namesAnExtensionFile = (name: string): boolean => !name.startsWith('.') && fileNameParts('extension', name) !== undefined

/** One name of the folder of extensions of a pack, with what stands under it, as the folder's listing says it. */
export interface ExtensionName {
  name: string
  kind: EntryKind
}

/** What every path in the folder of a pack's extensions begins with. */
const IN_EXTENSIONS = `${EXTENSIONS}/`

/**
 * The files of extensions of a pack that says that it brings them, by the names of its folder of them alone: how
 * many are counted, and how many names were left for each reason. A name counts where a plain file stands under
 * it, it names the file of an extension (`namesAnExtensionFile`), every disk can keep it and no name before it is
 * the same file on a disk. Such a name is asked its bytes through `bytesOf` before it takes one of the
 * `PACK_LIMITS.extensionFiles` places: one that has no size to say is a name of a kind that is no file, takes no
 * place and is no twin of a later name; one past `PACK_LIMITS.extensionBytes` is left, in its place. Once the
 * places are taken no name is asked. No more names that have no size to say are asked than there are places:
 * the names behind them that would have been asked are left as not asked, by their count. `counted` are the names that count, as they were handed and in their order:
 * who reads the files of a pack's extensions reads these and no other. Whoever counts the files of such a folder
 * asks here, so no two readers count apart.
 */
export function extensionFilesCounted<N extends ExtensionName>(names: readonly N[], bytesOf: (name: N) => number | null): { count: number; left: TreeCounts; counted: N[] } {
  const left: TreeCounts = {}
  const held = new Set<string>()
  const counted: N[] = []
  let placed = 0
  let withoutSize = 0
  for (const entry of names) {
    const { name, kind } = entry
    const stem = kind === 'file' && !name.includes('/') && namesAnExtensionFile(name) ? fileNameParts('extension', name)?.stem : undefined
    const unkept = stem === undefined ? null : nameLeft(stem)
    if (kind !== 'file') oneMore(left, NOT_A_FILE[kind])
    else if (stem === undefined) oneMore(left, 'elsewhere')
    else if (unkept !== null) oneMore(left, LEFT_AS[unkept])
    else if (held.has(onADisk(name))) oneMore(left, 'twins')
    else if (placed >= PACK_LIMITS.extensionFiles) oneMore(left, 'many-extensions')
    else if (withoutSize >= PACK_LIMITS.extensionFiles) oneMore(left, 'unasked-extensions')
    else {
      const bytes = bytesOf(entry)
      if (bytes === null) {
        oneMore(left, 'unknown')
        withoutSize += 1
        continue
      }
      held.add(onADisk(name))
      placed += 1
      if (bytes > PACK_LIMITS.extensionBytes) oneMore(left, 'heavy-extensions')
      else counted.push(entry)
    }
  }
  return { count: counted.length, left, counted }
}

/** What was left as it reads without the files of extensions at the top: each of them is one file elsewhere. */
export function withoutExtensionFiles(left: TreeCounts, extensionFiles: number): TreeCounts {
  const { elsewhere = 0, ...others } = left
  return elsewhere > extensionFiles ? { ...others, elsewhere: elsewhere - extensionFiles } : others
}

/** What was left, a sentence a reason. */
export function leftSaid(left: TreeCounts): string[] {
  return Object.entries(TREE_SAYS).flatMap(([reason, says]) => {
    const many = left[reason as TreeLeft]
    return many === undefined ? [] : [says(many)]
  })
}

/** The reason of the listing's judge for each reason a path is no file of a pack: a name with a dot in front is one more file elsewhere. */
const LEFT_AS: Record<PathLeft, TreeLeft> = {
  elsewhere: 'elsewhere',
  hidden: 'elsewhere',
  deeper: 'deeper',
  long: 'long',
  unseen: 'unseen',
  signs: 'signs',
  ending: 'ending',
  device: 'device',
  'shape-id': 'shape-id',
}

function oneMore(left: TreeCounts, reason: TreeLeft): void {
  left[reason] = (left[reason] ?? 0) + 1
}

/**
 * Where each entry of a listing ends, by one walk that cuts nothing out. It stops at the bound of entries
 * (`past`: more follows, and is not looked at) and at an entry of more bytes than one may be. A unit past ASCII
 * is counted as the bytes it has at the most, so a sign of two units counts as six: the count errs to the safe
 * side.
 */
function endsOf(listing: string): { ends: number[]; past: boolean } | { fault: string } {
  const ends: number[] = []
  let bytes = 0
  for (let at = 0; at < listing.length; at += 1) {
    if (ends.length === TREE_LIMITS.entries) return { ends, past: true }
    const unit = listing.charCodeAt(at)
    if (unit === NUL) {
      ends.push(at)
      bytes = 0
      continue
    }
    bytes += unit < 0x80 ? 1 : unit < 0x800 ? 2 : 3
    if (bytes > TREE_LIMITS.entryBytes) return { fault: `The list of the repository's files holds an entry of more than ${formatCount(TREE_LIMITS.entryBytes)} bytes, so nothing of it was read.` }
  }
  return bytes > 0 ? { fault: NOT_A_LISTING } : { ends, past: false }
}

interface Entry {
  mode: string
  kind: string
  object: string
  bytes: number | null
  path: string
}

/** Whether a text is decimal digits alone, few enough to be a whole number that is kept exactly. */
function isDigits(text: string): boolean {
  if (text === '' || text.length > 15) return false
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at)
    if (unit < 0x30 || unit > 0x39) return false
  }
  return true
}

/** The entry between two places of a listing, or null where it is not as git writes one. The tab is looked for in the head's own length. */
function entryOf(listing: string, start: number, end: number): Entry | null {
  let tab = start
  const headEnd = Math.min(end, start + HEAD_MOST)
  while (tab < headEnd && listing.charCodeAt(tab) !== TAB) tab += 1
  if (tab === headEnd || tab + 1 === end) return null
  const words = listing.slice(start, tab).split(' ').filter((word) => word !== '')
  if (words.length < 3 || words.length > 4) return null
  const [mode, kind, object] = words
  const size = words.length === 4 && words[3] !== '-' ? words[3] : null
  if (mode.length !== 6 || !isDigits(mode) || !OBJECT_DIGITS.includes(object.length) || !isHex(object) || (size !== null && !isDigits(size))) return null
  return { mode, kind, object, bytes: size === null ? null : Number(size), path: listing.slice(tab + 1, end) }
}

/** What an entry of a listing is, by its mode and its kind. */
function kindOf({ mode, kind }: Entry): EntryKind {
  if (mode === LINK) return 'link'
  if (mode === SUBMODULE || kind === 'commit') return 'submodule'
  return kind === 'blob' && PLAIN.includes(mode) ? 'file' : 'other'
}

/** Why an entry that is no plain file is left. */
const NOT_A_FILE: Record<Exclude<EntryKind, 'file'>, TreeLeft> = { link: 'links', submodule: 'submodules', other: 'unknown' }

/** The kind a pack must say it brings for a file to be taken; null for a file that is taken whatever it says. */
const BROUGHT_AS: Record<PackFileKind, PackKind | null> = { manifest: null, loosePicture: null, icon: 'icons', shape: 'shapes', shapePicture: 'shapes', setPicture: 'iconSet', setGrammar: 'iconSet' }

const isPicture = (kind: PackFileKind): boolean => kind === 'icon' || kind === 'loosePicture'

/**
 * Of the files that could be written, the ones that are, in the listing's order and within a pack's bounds. A
 * shape's own picture is judged after the shapes, whatever the order: it goes with a shape that was taken.
 */
function taken<E extends PackEntry>(found: readonly JudgedFile<E>[], small: boolean, left: TreeCounts): JudgedFile<E>[] {
  const files: JudgedFile<E>[] = []
  const held = new Set<string>()
  const shapes = new Set<string>()
  const bytes = { pictures: 0, shapePictures: 0 }
  let pictures = 0

  /** Why a file is left for its weight or for a twin; null where it is taken. */
  const take = (file: JudgedFile<E>, among: keyof typeof bytes | null): TreeLeft | null => {
    const weighs = file.entry.bytes
    if (weighs !== null && weighs > BYTES_MOST[file.kind]) return 'heavy'
    if (held.has(onADisk(file.as))) return 'twins'
    if (among && bytes[among] + (weighs ?? 0) > PACK_LIMITS.packBytes) return 'full'
    if (among) bytes[among] += weighs ?? 0
    held.add(onADisk(file.as))
    files.push(file)
    return null
  }

  const judge = (file: JudgedFile<E>): TreeLeft | null => {
    if (!small) return file.kind !== 'loosePicture' ? 'folders' : pictures >= PACK_LIMITS.icons ? 'many-pictures' : take(file, 'pictures')
    if (file.kind === 'loosePicture') return 'loose'
    if (file.kind === 'shapePicture') return shapes.has(file.name) ? take(file, 'shapePictures') : 'stray'
    if (file.kind === 'icon' && pictures >= PACK_LIMITS.icons) return 'many-pictures'
    if (file.kind === 'shape' && shapes.size >= PACK_LIMITS.shapes) return 'many-shapes'
    return take(file, file.kind === 'icon' ? 'pictures' : null)
  }

  const inOrder = [...found.filter((file) => file.kind !== 'shapePicture'), ...found.filter((file) => file.kind === 'shapePicture')]
  for (const file of inOrder) {
    const reason = judge(file)
    if (reason) oneMore(left, reason)
    else if (isPicture(file.kind)) pictures += 1
    else if (file.kind === 'shape') shapes.add(file.name)
  }
  return files
}

/**
 * The entry that is the pack's small file: the first of its names that the entries hold, whatever stands under
 * it, as the reader of a pack's folder asks for them. No later name is the small file.
 */
export function smallFileOf<E extends PackEntry>(entries: readonly E[]): E | null {
  for (const name of PACK_FILES_READ) {
    const found = entries.find((entry) => entry.path === name)
    if (found) return found
  }
  return null
}

/** What every path in the folder of a pack's icon set begins with. */
const IN_THE_SET = `${ICON_SET}/`

/** Whether a path names something in the pack's own folder, not in a folder inside it. */
const atTheTop = (path: string): boolean => path.indexOf('/') < 0

/**
 * What of a pack's entries would be written, and what is left; or why nothing of the pack is read. `brings` is
 * what the small file says the pack brings, where it was read: a file of another kind is left.
 *
 * The entries are judged as they are handed in: who lists them holds the bound of how many there are.
 * - THE SMALL FILE IS ONE (`smallFileOf`): a second name of it is one more file elsewhere. Where it is no plain
 *   file, or is over its bound, nothing of the pack is read.
 * - BESIDE THE SMALL FILE, a file at the pack's top that is no `.svg` is passed without a count: a page about
 *   the pack, a licence, an example.
 * - THE NAMES OF THE FOLDER OF AN ICON SET THAT THE PACK BRINGS ARE HANDED BACK AS THEY CAME (`set`): whatever
 *   stands there decides whether the set is taken, so nothing of it is left or taken one by one.
 * - WITH NO SMALL FILE, the files of extensions at the top are counted apart as well (`extensionFiles`): who
 *   makes the fault of a folder that is no pack says where they go.
 * - THE NAMES OF THE FOLDER OF EXTENSIONS OF A PACK THAT SAYS THAT IT BRINGS THEM ARE SET ASIDE AND COUNTED
 *   (`extensionsOfPack`), with what was left of them by its reason: none is a file that would be written.
 */
export function judgeEntries<E extends PackEntry>(entries: readonly E[], brings: readonly PackKind[] = SERVED_KINDS): Judged<E> {
  const small = smallFileOf(entries)
  if (small && small.kind !== 'file') return { ok: false, fault: LEFT_SAYS.smallFile(small.path, small.kind === 'link') }
  if (small && small.bytes !== null && small.bytes > BYTES_MOST.manifest) return { ok: false, fault: LEFT_SAYS.smallHeavy(small.path, small.bytes) }
  const left: TreeCounts = {}
  const found: JudgedFile<E>[] = []
  const set: E[] = []
  let extensionFiles = 0
  const bringsASet = small !== null && brings.includes('iconSet')
  const bringsExtensions = small !== null && brings.includes('extensions')
  const aside: E[] = []
  for (const entry of entries) {
    if (bringsASet && entry.path.startsWith(IN_THE_SET)) {
      set.push(entry)
      continue
    }
    if (bringsExtensions && entry.path.startsWith(IN_EXTENSIONS)) {
      aside.push(entry)
      continue
    }
    if (entry.kind !== 'file') {
      oneMore(left, NOT_A_FILE[entry.kind])
      continue
    }
    const file = readPackPath(entry.path)
    if ('left' in file) {
      const passed = small !== null && atTheTop(entry.path) && (file.left === 'elsewhere' || file.left === 'hidden')
      if (!passed) oneMore(left, LEFT_AS[file.left])
      if (small === null && atTheTop(entry.path) && namesAnExtensionFile(entry.path)) extensionFiles += 1
      continue
    }
    const needs = BROUGHT_AS[file.kind]
    if (file.kind === 'manifest' && entry !== small) oneMore(left, 'elsewhere')
    else if (small !== null && needs !== null && !brings.includes(needs)) oneMore(left, 'not-brought')
    else found.push({ ...file, entry })
  }
  const extensions = extensionFilesCounted(aside.map((entry) => ({ name: entry.path.slice(IN_EXTENSIONS.length), kind: entry.kind, entry })), ({ entry }) => entry.bytes)
  for (const [reason, many] of Object.entries(extensions.left)) left[reason as TreeLeft] = (left[reason as TreeLeft] ?? 0) + many
  return { ok: true, files: taken(found, small !== null, left), set, left, extensionFiles, extensionsOfPack: extensions.count, extensionEntries: extensions.counted.map(({ entry }) => entry) }
}

/** What of a listing would be written, and what is left; or why nothing of it is read. */
export function readTree(listing: string): TreeRead {
  const cut = endsOf(listing)
  if ('fault' in cut) return { ok: false, fault: cut.fault }
  const entries: (PackEntry & { object: string })[] = []
  let start = 0
  for (const end of cut.ends) {
    const entry = entryOf(listing, start, end)
    start = end + 1
    if (!entry) return { ok: false, fault: NOT_A_LISTING }
    entries.push({ path: entry.path, kind: kindOf(entry), bytes: entry.bytes, object: entry.object })
  }
  const judged = judgeEntries(entries)
  if (!judged.ok) return judged
  if (cut.past) judged.left.past = 1
  return { ok: true, files: judged.files.map(({ entry, ...file }) => ({ ...file, object: entry.object, bytes: entry.bytes })), left: judged.left }
}
