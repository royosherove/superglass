/**
 * A REPOSITORY AS GITHUB PACKS ONE INTO A ZIP, READ FOR THE FOLDERS THAT WERE NAMED: the commit it was made of
 * and, for each folder, what the judge of a pack (`judgeEntries`) is handed of a folder of this computer: its own
 * names and the names of its folders `icons`, `shapes` and `iconSet`, in the order of the names. Beside them,
 * of a pack whose small file says that it brings files of extensions: the names of its folder `extensions`,
 * one deep.
 *
 * The zip is a stranger's, so:
 * - EVERY BOUND IS ASKED BEFORE THE WORK IT BOUNDS: the bytes of the zip before one of them is read, its entries
 *   and their names by the reader of zips, each file as it is unpacked, and all that is unpacked together.
 * - ONLY A FILE THAT A PACK CAN HOLD IS UNPACKED, and no further than one such file may be long. A link, a
 *   folder, a file of another kind and everything deeper are handed by their names or not at all: nothing of
 *   them is opened, and no entry is ever read as a zip.
 * - THE FOLDER `extensions` IS READ ONLY OF A PACK THAT SAYS THAT IT BRINGS ITS FILES (`saysExtensions`): of
 *   every other pack none of its names is handed and no byte of it is asked for. Of such a pack only the files that
 *   count are unpacked (`extensionFilesCounted`, asked with the size that the directory says), each to the
 *   bytes of one such file. They are unpacked last, while the
 *   reading has room for that size: one that it has no room for is handed without its bytes, and the zip is
 *   read all the same. One that holds more than the reading has left ends the reading, as every file does.
 * - A ZIP THAT GITHUB WOULD NOT WRITE IS REFUSED WHOLE, and so is one whose directory says another thing of a
 *   file than the file's own bytes do.
 * - NO NAME OF THE ZIP IS JOINED TO A PATH. A folder is found by comparing its parts with the parts that were
 *   asked for; the name of the top folder is compared with itself and never read.
 */
import { formatCount } from '../../factory/words'
import { directoryOf, namedInHead, unpack, ZIP_LIMITS } from '../../solid/model/zip'
import type { ZipListed, ZipRefusal } from '../../solid/model/zip'
import { FOLDER_KINDS, PACK_FILES_READ, PACK_LIMITS, readManifest } from './manifest'
import { BYTES_MOST, EXTENSIONS, ICON_SET, ICONS, readPackPath, SHAPES } from './packPath'
import { extensionFilesCounted, namesAnExtensionFile, smallFileOf } from './tree'
import type { EntryKind, PackEntry } from './tree'

const MB = 1024 * 1024

/** What one install reads of a zip. */
export const ARCHIVE_LIMITS = {
  /** Bytes of the zip itself: what one answer of another computer may be long. */
  zipBytes: 10 * MB,
  /** Bytes unpacked of one zip in all, of files that are taken and of files that are left: what one install reads. */
  unpackedBytes: PACK_LIMITS.packBytes,
} as const

/**
 * Why nothing of a zip was read.
 * - `too-large`, `too-many-files`, `long-name`, `too-much`: it is past a bound of one install.
 * - `not-a-zip`: it is no zip, or one of a kind that is not read.
 * - `cut-short`: its directory says more than its bytes hold.
 * - `not-as-made`: GitHub does not write such a zip of a repository.
 * - `lies`: its directory says one thing of a file and the file's bytes another.
 * - `no-commit`: it does not end with the commit it was made of.
 */
export type ArchiveRefusal = 'too-large' | 'too-many-files' | 'long-name' | 'too-much' | 'not-a-zip' | 'cut-short' | 'not-as-made' | 'lies' | 'no-commit'

const NO_MORE = 'One install reads no more than that.'

export const ARCHIVE_SAYS: Record<ArchiveRefusal, string> = {
  'too-large': `GitHub's file is larger than ${ARCHIVE_LIMITS.zipBytes / MB} MB. ${NO_MORE}`,
  'too-many-files': `This repository holds more than ${formatCount(ZIP_LIMITS.entries)} files and folders. ${NO_MORE}`,
  'long-name': `A file of this repository has a path longer than ${ZIP_LIMITS.nameBytes} bytes. One install reads no path longer than that.`,
  'too-much': `What you named unpacks to more than ${ARCHIVE_LIMITS.unpackedBytes / MB} MB. ${NO_MORE}`,
  'not-a-zip': 'What GitHub sent is not a zip file that can be read.',
  'cut-short': "GitHub's file ended early. Try again.",
  'not-as-made': 'This file is not a zip as GitHub makes one of a repository, so nothing of it was read.',
  lies: 'This zip says one thing about a file and holds another, so nothing of it was read.',
  'no-commit': "GitHub's file did not say which commit it is.",
}

/** One name of a named folder, with its bytes where it was unpacked. */
export interface ArchiveEntry extends PackEntry {
  /** Its name in the folder that holds it. */
  name: string
  /** Its bytes; null for what is never unpacked, and for a file that is longer than a file of its kind may be. */
  data: Uint8Array | null
}

export interface ArchiveFolder {
  /** The folder as it was asked for: its parts with "/" between them, and no part for the top of the repository. */
  folder: string
  /** False where the zip has no such folder: then nothing is handed of it. */
  held: boolean
  entries: ArchiveEntry[]
  /** The folders at its top that were not entered, by their names: a pack may lie in one. */
  folders: string[]
  /**
   * The names of its folder `extensions`, one deep and in their order, each under `extensions/`: beside the
   * entries and never among them. None where the small file of the folder does not say that the pack brings
   * files of extensions (`saysExtensions`). A file that
   * counts (`extensionFilesCounted`) holds its bytes where the reading had room for them, and says its size
   * without them where it had none; a file past the bytes of one such file is one byte over without them; every
   * other name is handed by its name and its kind.
   */
  extensions: ArchiveEntry[]
}

export type ArchiveRead = { ok: true; /** The commit the zip was made of, in small letters. */ commit: string; folders: ArchiveFolder[] } | { ok: false; why: ArchiveRefusal }

/** The longest name a zip can say: this reader has a word of its own for a name past the bound. */
const ANY_NAME = 0xffff

const WHY_UNLISTED: Record<ZipRefusal, ArchiveRefusal> = {
  'not-read': 'not-a-zip',
  'no-unpacker': 'not-a-zip',
  'cut-short': 'cut-short',
  'too-large': 'too-many-files',
  broken: 'lies',
}

/** The folders of a pack that are entered. */
const ENTERED = [ICONS, SHAPES, ICON_SET]

/** The name of a commit: 40 digits, or 64 where the repository counts by SHA-256. */
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i
const COMMIT_BYTES = [40, 64]

function commitOf(comment: Uint8Array): string | null {
  if (!COMMIT_BYTES.includes(comment.length)) return null
  const said = String.fromCharCode(...comment)
  return COMMIT.test(said) ? said.toLowerCase() : null
}

/** A name that is not strict UTF-8 is none; a mark of byte order at its head stays a part of it, so that two names never read as one. */
const NAMES = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

function textOf(name: Uint8Array): string | null {
  try {
    return NAMES.decode(name)
  } catch {
    return null
  }
}

/** One entry by the parts of its name; a folder is an entry whose name ends with a slash. */
interface Named {
  entry: ZipListed
  parts: string[]
  folder: boolean
}

/** The parts of a name as GitHub writes one; null for a name with a backslash or a NUL, or with a part that is empty, a dot or two dots. */
function partsOf(name: string): Pick<Named, 'parts' | 'folder'> | null {
  if (name.includes('\\') || name.includes('\0')) return null
  const folder = name.endsWith('/')
  const parts = (folder ? name.slice(0, -1) : name).split('/')
  return parts.some((part) => part === '' || part === '.' || part === '..') ? null : { parts, folder }
}

/** Whether one of these names, which stand in their order, begins with these letters. */
function oneBeginsWith(inOrder: readonly string[], letters: string): boolean {
  let [low, high] = [0, inOrder.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (inOrder[middle] < letters) low = middle + 1
    else high = middle
  }
  return low < inOrder.length && inOrder[low].startsWith(letters)
}

/**
 * The entries by their names, where they are named as GitHub names those of a repository: each name once, all
 * of them inside the one top folder that the first entry names, and no file where another name has a folder.
 * Null otherwise.
 */
function namedAsGitHubDoes(entries: readonly ZipListed[]): Named[] | null {
  const named: Named[] = []
  const names = new Set<string>()
  for (const entry of entries) {
    const name = textOf(entry.name)
    const read = name === null ? null : partsOf(name)
    if (name === null || !read || names.has(name)) return null
    names.add(name)
    named.push({ entry, ...read })
  }
  const top = named[0]?.parts[0]
  const inTop = ({ parts, folder }: Named): boolean => parts[0] === top && (folder || parts.length > 1)
  if (named.length === 0 || !named.every(inTop)) return null
  const inOrder = [...names].sort()
  // A folder is named with a slash at its end, and what lies in one with a slash after the folder's name.
  return [...names].some((name) => !name.endsWith('/') && oneBeginsWith(inOrder, `${name}/`)) ? null : named
}

const UNIX = 3
/** Of a mode of Unix: the bits that say what a name is, a link and a plain file. */
const WHAT = 0o170000
const LINK = 0o120000
const PLAIN = 0o100000
/** The attribute by which every other system marks a folder. */
const FOLDER = 0x10

/** What an entry that is named as a file is, by what made it: on Unix its mode says; elsewhere there are plain files and folders alone. */
function kindOf({ madeBy, attributes }: ZipListed): EntryKind {
  if (madeBy >>> 8 !== UNIX) return attributes & FOLDER ? 'other' : 'file'
  const what = (attributes >>> 16) & WHAT
  if (what === LINK) return 'link'
  return what === PLAIN || what === 0 ? 'file' : 'other'
}

/** The names of one folder: each with its entry, or with null where it is a folder. */
type Names = Map<string, ZipListed | null>

const inOrder = (names: Names): [string, ZipListed | null][] => [...names].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))

/** What a zip holds of one folder: the names at its top, the names of its folders that are entered, and the names of its folder `extensions`. */
interface Found {
  held: boolean
  top: Names
  inside: Map<string, Names>
  extensions: Names
}

/** Finds a folder by its parts: the names under it, one deep and, inside the folders that are entered, two deep. Nothing deeper is kept. */
function foundIn(named: readonly Named[], folder: string): Found {
  const asked = folder === '' ? [] : folder.split('/')
  const found: Found = { held: false, top: new Map(), inside: new Map(), extensions: new Map() }
  for (const { entry, parts, folder: isFolder } of named) {
    const under = parts.slice(1 + asked.length)
    if (parts.length <= asked.length || asked.some((part, at) => parts[at + 1] !== part)) continue
    if (under.length === 0) {
      found.held ||= isFolder
      continue
    }
    found.held = true
    const [first, second] = under
    found.top.set(first, under.length === 1 && !isFolder ? entry : null)
    if (under.length === 1) continue
    const below = under.length === 2 && !isFolder ? entry : null
    if (first === EXTENSIONS) found.extensions.set(second, below)
    if (!ENTERED.includes(first)) continue
    const inside = found.inside.get(first) ?? new Map<string, ZipListed | null>()
    found.inside.set(first, inside.set(second, below))
  }
  return found
}

/** What was unpacked of one file: its bytes, or one byte over its bound without them. */
interface Unpacked {
  bytes: number
  data: Uint8Array | null
}

/**
 * One reading of a zip: the zip, where its directory begins, and the bytes that were unpacked of it so far.
 * `packed` counts the packed bytes that its unpacker was fed, and `done` keeps what each file unpacked to, by
 * the bound it was unpacked to: a file is unpacked once, however often its folder is asked for.
 */
interface Reading {
  zip: Blob
  directory: number
  unpacked: number
  packed: number
  done: Map<ZipListed, Map<number, Unpacked>>
  /** What each counted file of a folder `extensions` unpacked to: such a file is asked of the unpacker once. */
  beside: Map<ZipListed, Unpacked>
}

const joined = (parts: readonly Uint8Array[], bytes: number): Uint8Array => {
  const whole = new Uint8Array(bytes)
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/**
 * Unpacks a file to `most` bytes and no further. A file of more bytes is said as one byte over, without its
 * bytes: the judge leaves it as too heavy. What the directory says of its size is held against the count.
 *
 * An archiver writes the packed bytes of each file once, so all of them together are fewer than the zip is long:
 * a zip whose files say more shares packed bytes between names, and is refused before they are unpacked again.
 */
async function unpackedOf(reading: Reading, entry: ZipListed, most: number): Promise<Unpacked | ArchiveRefusal> {
  const before = reading.done.get(entry)?.get(most)
  if (before) {
    if (reading.unpacked + before.bytes > ARCHIVE_LIMITS.unpackedBytes) return 'too-much'
    reading.unpacked += before.bytes
    return before
  }
  const kept = (unpacked: Unpacked): Unpacked => {
    reading.done.set(entry, (reading.done.get(entry) ?? new Map<number, Unpacked>()).set(most, unpacked))
    return unpacked
  }
  if (!(await namedInHead(reading.zip, entry))) return 'lies'
  reading.packed += entry.packed
  if (reading.packed > reading.zip.size) return 'lies'
  const left = ARCHIVE_LIMITS.unpackedBytes - reading.unpacked
  const parts: Uint8Array[] = []
  let bytes = 0
  const take = (part: Uint8Array): boolean => {
    parts.push(part)
    bytes += part.length
    return true
  }
  const ended = await unpack(reading.zip, reading.directory, entry, take, Math.min(most, left))
  if (ended === 'too-large' && left > most) {
    reading.unpacked += most + 1
    return kept({ bytes: most + 1, data: null })
  }
  if (ended === 'too-large') return 'too-much'
  if (ended === 'no-unpacker') return 'not-a-zip'
  if (ended === 'not-read') return 'not-as-made'
  if (ended !== 'whole' || bytes !== entry.says) return 'lies'
  reading.unpacked += bytes
  return kept({ bytes, data: joined(parts, bytes) })
}

/** One name as the judge is handed it. Only a plain file that a pack can hold is unpacked. */
async function entryOf(reading: Reading, name: string, inside: string, entry: ZipListed | null): Promise<ArchiveEntry | ArchiveRefusal> {
  const path = `${inside}${name}`
  const unread = (kind: EntryKind): ArchiveEntry => ({ path, kind, bytes: null, name, data: null })
  if (entry === null) return unread('other')
  const kind = kindOf(entry)
  if (kind !== 'file') return unread(kind)
  const file = readPackPath(path)
  if ('left' in file) return unread(kind)
  const unpacked = await unpackedOf(reading, entry, BYTES_MOST[file.kind])
  return typeof unpacked === 'string' ? unpacked : { path, kind, name, ...unpacked }
}

/** A named folder as the reader of a folder of this computer hands one: its top by name, then `icons`, `shapes` and `iconSet`. */
async function folderOf(reading: Reading, found: Found, folder: string): Promise<ArchiveFolder | ArchiveRefusal> {
  const held: ArchiveFolder = { folder, held: found.held, entries: [], folders: [], extensions: [] }
  const entered: string[] = []
  const add = async (name: string, inside: string, entry: ZipListed | null): Promise<ArchiveRefusal | null> => {
    const read = await entryOf(reading, name, inside, entry)
    if (typeof read === 'string') return read
    held.entries.push(read)
    return null
  }
  for (const [name, entry] of inOrder(found.top)) {
    // A folder under a name of the small file stands where the small file should, and is handed as that.
    if (entry !== null || PACK_FILES_READ.includes(name)) {
      const refused = await add(name, '', entry)
      if (refused) return refused
    } else if (ENTERED.includes(name)) entered.push(name)
    else held.folders.push(name)
  }
  for (const name of entered) {
    for (const [inner, entry] of inOrder(found.inside.get(name) ?? new Map())) {
      const refused = await add(inner, `${name}/`, entry)
      if (refused) return refused
    }
  }
  return held
}

/** One name of a folder `extensions`: what stands under it, and how it is handed. */
interface Beside {
  name: string
  kind: EntryKind
  entry: ZipListed | null
  /** `counted`: unpacked while the reading has room. `heavy`: past the bytes of one such file. `name`: by its name and its kind alone. */
  as: 'counted' | 'heavy' | 'name'
}

/**
 * The names of a folder `extensions` in their order, with which of them count: the one counter of such files is
 * asked with the kind of each name and the size that the directory says of it, before a byte is unpacked.
 */
function besideOf(found: Found): Beside[] {
  const names = inOrder(found.extensions).map(([name, entry]): Beside => ({ name, entry, kind: entry === null ? 'other' : kindOf(entry), as: 'name' }))
  const sized: Beside[] = []
  const { counted } = extensionFilesCounted(names, (one) => {
    sized.push(one)
    return one.entry?.says ?? null
  })
  // A file that was asked its size and does not count is past the bytes of one such file.
  for (const one of sized) one.as = 'heavy'
  for (const one of counted) one.as = 'counted'
  return names
}

/**
 * One name of a folder `extensions` as it is handed. A counted file is unpacked once a reading, to the bytes of
 * one such file, where the reading has room for the size that the directory says; without room it is handed
 * with that size and no bytes. Where it holds more than the reading has left, the reading ends in its bound.
 */
async function extensionOf(reading: Reading, { name, kind, entry, as }: Beside): Promise<ArchiveEntry | ArchiveRefusal> {
  const named = { path: `${EXTENSIONS}/${name}`, kind, name }
  if (as === 'name' || entry === null) return { ...named, bytes: null, data: null }
  if (as === 'heavy') return { ...named, bytes: PACK_LIMITS.extensionBytes + 1, data: null }
  const before = reading.beside.get(entry)
  if (before) return { ...named, ...before }
  const unpacked = reading.unpacked + entry.says > ARCHIVE_LIMITS.unpackedBytes ? { bytes: entry.says, data: null } : await unpackedOf(reading, entry, PACK_LIMITS.extensionBytes)
  if (typeof unpacked === 'string') return unpacked
  reading.beside.set(entry, unpacked)
  return { ...named, ...unpacked }
}

const ANY_BYTES = new TextDecoder('utf-8', { ignoreBOM: true })
const BYTE_ORDER_MARK = 0xfeff

/** The text of the bytes of a small file, as the reader of a pack's folder makes it: UTF-8 that refuses nothing, and a mark of byte order at its head taken off. */
function smallFileText(bytes: Uint8Array): string {
  const text = ANY_BYTES.decode(bytes)
  return text.charCodeAt(0) === BYTE_ORDER_MARK ? text.slice(1) : text
}

/**
 * Whether the pack of these entries says that it brings files of extensions, as the look before an install
 * reads it: its small file (`smallFileOf`) is a plain file that was unpacked within the bytes of one, and reads
 * as a small file that brings them (`readManifest` with `FOLDER_KINDS`).
 */
function saysExtensions(entries: readonly ArchiveEntry[]): boolean {
  const small = smallFileOf(entries)
  if (small === null || small.kind !== 'file' || small.data === null) return false
  const read = readManifest(smallFileText(small.data), FOLDER_KINDS, small.name)
  return read.ok && read.said.brings.includes('extensions')
}

/** A zip that can be read: its names as GitHub writes them, the commit it was made of, and where its directory begins. */
async function listed(zip: Blob): Promise<{ named: Named[]; commit: string; directory: number } | ArchiveRefusal> {
  if (zip.size > ARCHIVE_LIMITS.zipBytes) return 'too-large'
  const directory = await directoryOf(zip, ANY_NAME)
  if (!directory.ok) return WHY_UNLISTED[directory.why]
  if (directory.entries.some((entry) => entry.name.length > ZIP_LIMITS.nameBytes)) return 'long-name'
  const named = namedAsGitHubDoes(directory.entries)
  if (!named) return 'not-as-made'
  const commit = commitOf(directory.comment)
  return commit === null ? 'no-commit' : { named, commit, directory: directory.at }
}

/**
 * Reads the zip of a repository for the folders named (`''` is the top of the repository). Each folder is a
 * list of parts that the reader of an address passed; a folder that the zip does not hold is said for that
 * folder alone. The folder `extensions` is read of a pack whose small file says that it brings its files
 * (`saysExtensions`); the counted files of those folders are unpacked after every folder was read, in the
 * order of the folders.
 */
export async function readArchive(zip: Blob, folders: readonly string[]): Promise<ArchiveRead> {
  const list = await listed(zip)
  if (typeof list === 'string') return { ok: false, why: list }
  const reading: Reading = { zip, directory: list.directory, unpacked: 0, packed: 0, done: new Map(), beside: new Map() }
  const read: ArchiveFolder[] = []
  const beside: Beside[][] = []
  for (const folder of folders) {
    const found = foundIn(list.named, folder)
    const held = await folderOf(reading, found, folder)
    if (typeof held === 'string') return { ok: false, why: held }
    read.push(held)
    beside.push(saysExtensions(held.entries) ? besideOf(found) : [])
  }
  for (const [at, names] of beside.entries()) {
    for (const one of names) {
      const handed = await extensionOf(reading, one)
      if (typeof handed === 'string') return { ok: false, why: handed }
      read[at].extensions.push(handed)
    }
  }
  return { ok: true, commit: list.commit, folders: read }
}

/** The folder at the top of a repository whose folders are looked at for packs as the folders of the top are. */
export const PACKS_OF_TOP = 'packs'

export type ArchiveTop =
  | {
      ok: true
      commit: string
      /** True where a name of a pack file stands at the top: the repository is one pack. */
      own: boolean
      /** The folders that hold one, as `readArchive` is asked for each. */
      folders: string[]
      /** How many plain files at the top bear the name of the file of an extension (`namesAnExtensionFile`). */
      extensionFiles: number
    }
  | { ok: false; why: ArchiveRefusal }

/**
 * Reads the top of a repository by the names of its zip alone; nothing is unpacked. It says whether a name of
 * a pack file stands at the top, and which folders have one at their own top: the folders of the top and the
 * folders of its folder `packs`, in the order of their names. What a name stands for is the word of the
 * reading that follows. The files of extensions at the top are counted by their names and their kind.
 */
export async function readArchiveTop(zip: Blob): Promise<ArchiveTop> {
  const list = await listed(zip)
  if (typeof list === 'string') return { ok: false, why: list }
  const names = list.named.map(({ parts }) => parts.slice(1))
  const isPackFile = (name: string | undefined): boolean => name !== undefined && PACK_FILES_READ.includes(name)
  const folders = new Set<string>()
  for (const [first, second, third] of names) {
    if (isPackFile(second)) folders.add(first)
    if (first === PACKS_OF_TOP && isPackFile(third)) folders.add(`${first}/${second}`)
  }
  const extensionFiles = list.named.filter(({ entry, parts, folder }) => parts.length === 2 && !folder && kindOf(entry) === 'file' && namesAnExtensionFile(parts[1])).length
  return { ok: true, commit: list.commit, own: names.some(([first]) => isPackFile(first)), folders: [...folders].sort(), extensionFiles }
}
