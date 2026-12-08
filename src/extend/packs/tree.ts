import { formatCount } from '../../factory/words'
import { counted, LEFT_SAYS, was } from './leftSays'
import { PACK_FILE, PACK_LIMITS } from './manifest'
import { BYTES_MOST, onADisk, readPackPath } from './packPath'
import type { PackFileKind, PackPath, PathLeft } from './packPath'
import { isHex } from './source'

/**
 * What of a repository's listing is a pack: which files the app would write, under which names, and what it
 * leaves and why. The listing is the text that `git ls-tree -r -z` prints, with or without `-l`:
 *
 *     <mode> <kind> <object>[ <bytes>]<tab><path><nul>
 *
 * Pure: no program is started and nothing is written here. Whoever has a listing hands it in as text.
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
 * A repository with no small file is taken as a folder of icons, as a folder copied by hand is: the pictures
 * at its top, and nothing of the folders inside.
 */

export const TREE_LIMITS = {
  /** Entries of a listing that are read: what is past them is not looked at. */
  entries: PACK_LIMITS.names,
  /** Bytes of one entry: its mode, its kind, its object's name and its path. */
  entryBytes: 4_096,
} as const

/** A file the app would write. */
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
  | 'stray'
  | 'heavy'
  | 'many-pictures'
  | 'many-shapes'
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

/** Each reason in a sentence, for so many entries: where the reader of a pack's folder leaves the same thing, in its words. */
const TREE_SAYS: Record<TreeLeft, (many: number) => string> = {
  links: LEFT_SAYS.links,
  submodules: (many) => `${counted(many, 'submodule')} ${was(many)} passed over: a pack brings its own files, and a submodule is another repository.`,
  unknown: (many) => `${counted(many, 'name')} of a kind that is no file ${was(many)} passed over.`,
  elsewhere: (many) => `${counted(many, 'file')} that ${many === 1 ? 'is' : 'are'} no part of a pack ${was(many)} passed over: a pack is ${PACK_FILE}, the pictures in "icons" and the shapes in "shapes".`,
  deeper: (many) => `${counted(many, 'file')} in a folder inside "icons" or "shapes" ${was(many)} passed over: a pack's files are taken from those two folders themselves.`,
  long: (many) => `${counted(many, 'file')} with a name of more than ${PACK_LIMITS.fileName} characters ${was(many)} left.`,
  unseen: (many) => `${counted(many, 'file')} ${was(many)} left: a name may not hold a character that is not seen or that breaks a line.`,
  signs: (many) => `${counted(many, 'file')} ${was(many)} left: a name may not hold < > : " / \\ | ? or *, which not every disk can keep.`,
  ending: (many) => `${counted(many, 'file')} ${was(many)} left: a name may not end in a dot or a blank.`,
  device: (many) => `${counted(many, 'file')} ${was(many)} left: Windows keeps the name for a device.`,
  'shape-id': (many) => `${counted(many, 'shape')} ${was(many)} left: a shape's file is named by its id, in lower-case letters, digits and hyphens.`,
  twins: (many) => `${counted(many, 'file')} ${was(many)} left: another file of the pack has the same name, or the same but for its capitals.`,
  loose: LEFT_SAYS.loose,
  folders: (many) => `${counted(many, 'file')} in "icons" or "shapes" ${was(many)} passed over: with no ${PACK_FILE} this is a folder of icons, and its pictures are the .svg files at its top.`,
  stray: LEFT_SAYS.stray,
  heavy: (many) => `${counted(many, 'file')} ${was(many)} left: a picture may be ${formatCount(PACK_LIMITS.svgBytes)} bytes and a shape's file ${formatCount(PACK_LIMITS.shapeBytes)}.`,
  'many-pictures': LEFT_SAYS.manyPictures,
  'many-shapes': LEFT_SAYS.manyShapes,
  full: LEFT_SAYS.full,
  past: () => `The repository holds more than ${formatCount(TREE_LIMITS.entries)} files: what is past them was not looked at.`,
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

/** Why an entry is no plain file, by its kind; null where it is one. */
function notAFile({ mode, kind }: Entry): TreeLeft | null {
  if (mode === LINK) return 'links'
  if (mode === SUBMODULE || kind === 'commit') return 'submodules'
  return kind === 'blob' && PLAIN.includes(mode) ? null : 'unknown'
}

const isPicture = (kind: PackFileKind): boolean => kind === 'icon' || kind === 'loosePicture'

/**
 * Of the files that could be written, the ones that are, in the listing's order and within a pack's bounds. A
 * shape's own picture is judged after the shapes, whatever the order: it goes with a shape that was taken.
 */
function taken(found: readonly TreeFile[], left: TreeCounts): TreeFile[] {
  const small = found.some((file) => file.kind === 'manifest')
  const files: TreeFile[] = []
  const held = new Set<string>()
  const shapes = new Set<string>()
  const bytes = { pictures: 0, shapePictures: 0 }
  let pictures = 0

  /** Why a file is left for its weight or for a twin; null where it is taken. */
  const take = (file: TreeFile, among: keyof typeof bytes | null): TreeLeft | null => {
    if (file.bytes !== null && file.bytes > BYTES_MOST[file.kind]) return 'heavy'
    if (held.has(onADisk(file.as))) return 'twins'
    if (among && bytes[among] + (file.bytes ?? 0) > PACK_LIMITS.packBytes) return 'full'
    if (among) bytes[among] += file.bytes ?? 0
    held.add(onADisk(file.as))
    files.push(file)
    return null
  }

  const judge = (file: TreeFile): TreeLeft | null => {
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

/** What of a listing would be written, and what is left; or why nothing of it is read. */
export function readTree(listing: string): TreeRead {
  const cut = endsOf(listing)
  if ('fault' in cut) return { ok: false, fault: cut.fault }
  const left: TreeCounts = {}
  const found: TreeFile[] = []
  let start = 0
  for (const end of cut.ends) {
    const entry = entryOf(listing, start, end)
    start = end + 1
    if (!entry) return { ok: false, fault: NOT_A_LISTING }
    const file = notAFile(entry) ?? readPackPath(entry.path)
    if (typeof file === 'string') oneMore(left, file)
    else if ('left' in file) oneMore(left, LEFT_AS[file.left])
    else found.push({ ...file, object: entry.object, bytes: entry.bytes })
  }
  const small = found.find((file) => file.kind === 'manifest')
  if (small && small.bytes !== null && small.bytes > BYTES_MOST.manifest) {
    return { ok: false, fault: `${PACK_FILE} is ${formatCount(small.bytes)} bytes; ${formatCount(BYTES_MOST.manifest)} is the most the small file may be.` }
  }
  const files = taken(found, left)
  if (cut.past) left.past = 1
  return { ok: true, files, left }
}
