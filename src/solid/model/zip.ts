/**
 * A ZIP, READ BY ITS DIRECTORY: where its entries lie is read from the end of the file, and an entry is then
 * unpacked as a stream, its bytes counted as they come. The file is asked for by slices and never whole.
 *
 * Nothing a zip says of itself is believed before it is held against the file's real length: the count of its
 * entries against the bytes of its directory, the directory against the place of the record that names it, an
 * entry's bytes against the directory that follows them. What an entry says of its unpacked size is handed on
 * as it is said and never believed here: an entry is unpacked up to a bound and no further.
 *
 * NOT READ, and refused: zip64, a zip in several parts, an encrypted entry, and any packing but "stored" and
 * "deflate".
 */
import { small } from './bytes'

export const ZIP_LIMITS = {
  /** Entries of a directory. */
  entries: 4096,
  /** Bytes of a directory: every entry of it with 512 bytes. */
  directoryBytes: 2_097_152,
  /** Bytes of an entry's name. */
  nameBytes: 255,
  /** Bytes unpacked: 160 MB, of one entry and, where a reader unpacks several entries of a file, of all of them together. */
  unpackedBytes: 167_772_160,
} as const

/**
 * Why a zip gave nothing.
 * - `not-read`: it is no zip, or one of a kind that is not read.
 * - `cut-short`: it says more than its bytes hold.
 * - `too-large`: it has more entries, or an entry unpacks to more bytes, than are read.
 * - `no-unpacker`: the entry is deflated, and this browser has nothing to unpack deflate with.
 * - `broken`: the packed bytes could not be unpacked.
 */
export type ZipRefusal = 'not-read' | 'cut-short' | 'too-large' | 'no-unpacker' | 'broken'

export interface ZipEntry {
  /** The name, as the bytes the directory holds: folders are parted by `/`. */
  name: Uint8Array
  /** Where the entry begins in the file. */
  at: number
  /** How many bytes it takes in the file, packed. */
  packed: number
  /** How it is packed: 0 as it is, 8 deflated. */
  packing: number
  encrypted: boolean
}

/** An entry with what the directory says of it beside where it lies: none of it is held against the entry's bytes here. */
export interface ZipListed extends ZipEntry {
  /** What made it: the high byte is the system (3 is Unix), the low byte the version of the format. */
  madeBy: number
  /** The attributes that system gave it: on Unix its mode is their high half. */
  attributes: number
  /** How many bytes it says it unpacks to. */
  says: number
}

export type ZipDirectory =
  | { ok: true; entries: ZipListed[]; /** Where the directory begins: every entry's bytes end before it. */ at: number; /** The comment the zip ends with. */ comment: Uint8Array }
  | { ok: false; why: ZipRefusal }

/** How an entry's unpacking ended: `whole`, `stopped` by whoever took its bytes, or why it gave up. */
export type Unpacked = 'whole' | 'stopped' | ZipRefusal

/** The record at a zip's end, and the most it can be followed by: a comment of 65,535 bytes. */
const END = 22
const END_FROM = END + 0xffff
const END_MARK = [0x50, 0x4b, 0x05, 0x06]
/** The mark of the record that says where a zip64's own end record lies; it stands just before the end record. */
const ZIP64_MARK = [0x50, 0x4b, 0x06, 0x07]
const ZIP64_BEFORE = 20
/** One entry of the directory before its name, and one entry's own head in the file before its name. */
const LISTED = 46
const LISTED_MARK = [0x50, 0x4b, 0x01, 0x02]
const HEAD = 30
const BEGINS = [0x50, 0x4b, 0x03, 0x04]
const STORED = 0
const DEFLATED = 8
/** Bytes of the file that are in hand at a time while a stored entry is handed on. */
const SLICE = 65_536
/** Bytes that are written into the unpacker at a time: deflate can pack a thousand to one, and what one slice unpacks to may all come out before it is counted. */
const PACKED_SLICE = 16_384

const marked = (bytes: Uint8Array, at: number, mark: readonly number[]): boolean => mark.every((byte, n) => bytes[at + n] === byte)

const bytesOf = async (file: Blob, from: number, to: number): Promise<Uint8Array> => new Uint8Array(await file.slice(from, to).arrayBuffer())

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

/** Where the end record begins in the file's last bytes: the last place that bears its mark and whose comment fits what follows; -1 where there is none. */
function endRecordIn(tail: Uint8Array): number {
  const view = viewOf(tail)
  for (let at = tail.length - END; at >= 0; at--) {
    if (marked(tail, at, END_MARK) && at + END + view.getUint16(at + 20, true) <= tail.length) return at
  }
  return -1
}

/** The entries of a directory's bytes, held one by one against where those bytes end. */
function listed(bytes: Uint8Array, count: number, nameBytes: number): ZipListed[] | ZipRefusal {
  const view = viewOf(bytes)
  const entries: ZipListed[] = []
  let at = 0
  for (let n = 0; n < count; n++) {
    if (at + LISTED > bytes.length) return 'cut-short'
    if (!marked(bytes, at, LISTED_MARK)) return 'not-read'
    const [named, extra, comment] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)]
    if (named > nameBytes) return 'not-read'
    const next = at + LISTED + named + extra + comment
    if (next > bytes.length) return 'cut-short'
    entries.push({
      // A copy, so that the directory's bytes are let go once it is listed.
      name: bytes.slice(at + LISTED, at + LISTED + named),
      at: view.getUint32(at + 42, true),
      packed: view.getUint32(at + 20, true),
      packing: view.getUint16(at + 10, true),
      encrypted: (view.getUint16(at + 8, true) & 1) === 1,
      madeBy: view.getUint16(at + 4, true),
      attributes: view.getUint32(at + 38, true),
      says: view.getUint32(at + 24, true),
    })
    at = next
  }
  return entries
}

/**
 * Reads a zip's directory: the last 65,557 bytes of the file for its end record, then the directory's own bytes, each of them once.
 * A reader that has words of its own for a name that is too long asks for longer names and holds the bound itself.
 */
export async function directoryOf(file: Blob, nameBytes: number = ZIP_LIMITS.nameBytes): Promise<ZipDirectory> {
  if (file.size < END) return { ok: false, why: 'not-read' }
  const tailAt = Math.max(0, file.size - END_FROM)
  const tail = await bytesOf(file, tailAt, file.size)
  const end = endRecordIn(tail)
  if (end < 0) return { ok: false, why: 'not-read' }
  const view = viewOf(tail)
  const [disk, count, bytes, at] = [view.getUint16(end + 4, true), view.getUint16(end + 10, true), view.getUint32(end + 12, true), view.getUint32(end + 16, true)]
  const zip64 = (end >= ZIP64_BEFORE && marked(tail, end - ZIP64_BEFORE, ZIP64_MARK)) || count === 0xffff || bytes === 0xffffffff || at === 0xffffffff
  if (zip64 || disk !== 0 || count !== view.getUint16(end + 8, true)) return { ok: false, why: 'not-read' }
  if (LISTED * count > bytes || at + bytes > tailAt + end) return { ok: false, why: 'cut-short' }
  if (count > ZIP_LIMITS.entries || bytes > ZIP_LIMITS.directoryBytes) return { ok: false, why: 'too-large' }
  const entries = listed(await bytesOf(file, at, at + bytes), count, nameBytes)
  if (typeof entries === 'string') return { ok: false, why: entries }
  return { ok: true, entries, at, comment: tail.slice(end + END, end + END + view.getUint16(end + 20, true)) }
}

/** The entry of this name, whichever case its letters came in. */
export function entryNamed(entries: readonly ZipEntry[], name: Uint8Array): ZipEntry | undefined {
  const isLetter = (byte: number): boolean => small(byte) >= 0x61 && small(byte) <= 0x7a
  const same = (byte: number, at: number): boolean => byte === name[at] || (isLetter(byte) && small(byte) === small(name[at]))
  return entries.find((entry) => entry.name.length === name.length && entry.name.every(same))
}

/** Which of two names comes first: the shorter, and of two of one length the one whose first byte that differs is the smaller. */
function order(one: Uint8Array, other: Uint8Array): number {
  if (one.length !== other.length) return one.length - other.length
  for (let at = 0; at < one.length; at++) if (one[at] !== other[at]) return one[at] - other[at]
  return 0
}

/**
 * A zip's entries in the order of their names, for a file that names its own entries: the entry of a name is
 * found in a dozen comparisons however many entries there are, so a file that asks for one sixty thousand times
 * is answered sixty thousand times, never by a walk of the whole directory each time.
 */
export class EntriesByName {
  private readonly inOrder: ZipEntry[]

  constructor(entries: readonly ZipEntry[]) {
    this.inOrder = [...entries].sort((one, other) => order(one.name, other.name))
  }

  /** The entry whose name is exactly these bytes, in the case they are written in: of two that bear it, the one the directory lists first. */
  named(name: Uint8Array): ZipEntry | undefined {
    let [low, high] = [0, this.inOrder.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (order(this.inOrder[middle].name, name) < 0) low = middle + 1
      else high = middle
    }
    return low < this.inOrder.length && order(this.inOrder[low].name, name) === 0 ? this.inOrder[low] : undefined
  }
}

/** Where an entry's packed bytes begin, read from its own head; null where they would not end before the directory. */
async function packedFrom(file: Blob, directory: number, entry: ZipEntry): Promise<number | null> {
  if (entry.at + HEAD > directory) return null
  const head = await bytesOf(file, entry.at, entry.at + HEAD)
  if (!marked(head, 0, BEGINS)) return null
  const view = viewOf(head)
  const from = entry.at + HEAD + view.getUint16(26, true) + view.getUint16(28, true)
  return from + entry.packed <= directory ? from : null
}

/** Whether an entry's own head bears the name the directory lists it by. */
export async function namedInHead(file: Blob, entry: ZipEntry): Promise<boolean> {
  const head = await bytesOf(file, entry.at, entry.at + HEAD + entry.name.length)
  if (head.length < HEAD + entry.name.length || !marked(head, 0, BEGINS)) return false
  return viewOf(head).getUint16(26, true) === entry.name.length && entry.name.every((byte, at) => head[HEAD + at] === byte)
}

/** Hands on the file's bytes from `from` to `to`, a slice of so many bytes at a time, until `take` has enough. */
async function eachSlice(file: Blob, from: number, to: number, slice: number, take: (bytes: Uint8Array) => Promise<boolean>): Promise<boolean> {
  for (let at = from; at < to; at += slice) if (!(await take(await bytesOf(file, at, Math.min(at + slice, to))))) return false
  return true
}

/**
 * Unpacks deflated bytes through the browser's own unpacker, which a worker and Node have too. The packed bytes
 * are written into it a slice at a time by one loop, while another reads what comes out: so neither side ever
 * holds more than it has been asked for.
 */
async function inflated(file: Blob, from: number, to: number, take: (bytes: Uint8Array) => Unpacked | null): Promise<Unpacked> {
  if (typeof DecompressionStream === 'undefined') return 'no-unpacker'
  const unpacker = new DecompressionStream('deflate-raw')
  const writer = unpacker.writable.getWriter()
  const reader = unpacker.readable.getReader()
  // Bytes that cannot be had, or that the unpacker will not take, end the reading below with an error.
  const written = eachSlice(file, from, to, PACKED_SLICE, (bytes) => writer.write(bytes as Uint8Array<ArrayBuffer>).then(() => true))
    .then(() => writer.close())
    .catch((reason: unknown) => writer.abort(reason).catch(() => undefined))
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return 'whole'
      const ended = take(value)
      if (ended) return ended
    }
  } catch {
    return 'broken'
  } finally {
    await reader.cancel().catch(() => undefined)
    await written
  }
}

/**
 * Unpacks one entry and hands its bytes on as they come. `take` answers false to stop. However the entry is
 * packed and whatever it says of its size, no more than `most` bytes are ever unpacked: a reader of several
 * entries gives each what the ones before it left of `ZIP_LIMITS.unpackedBytes`, so the bound is one for the file.
 */
export async function unpack(file: Blob, directory: number, entry: ZipEntry, take: (bytes: Uint8Array) => boolean, most: number = ZIP_LIMITS.unpackedBytes): Promise<Unpacked> {
  if (entry.encrypted || (entry.packing !== STORED && entry.packing !== DEFLATED)) return 'not-read'
  const from = await packedFrom(file, directory, entry)
  if (from === null) return 'cut-short'
  let unpacked = 0
  const counted = (bytes: Uint8Array): Unpacked | null => {
    unpacked += bytes.length
    if (unpacked > most) return 'too-large'
    return take(bytes) ? null : 'stopped'
  }
  if (entry.packing === DEFLATED) return inflated(file, from, from + entry.packed, counted)
  let ended: Unpacked | null = null
  await eachSlice(file, from, from + entry.packed, SLICE, (bytes) => Promise.resolve((ended = counted(bytes)) === null))
  return ended ?? 'whole'
}

/** The name of the entry that a file begins with, where it begins as a zip does: read from that entry's own head, and no longer than a name may be. Null where the file begins otherwise. */
export async function firstNameOf(file: Blob): Promise<Uint8Array | null> {
  const head = await bytesOf(file, 0, HEAD + ZIP_LIMITS.nameBytes)
  if (head.length < HEAD || !marked(head, 0, BEGINS)) return null
  return head.subarray(HEAD, HEAD + viewOf(head).getUint16(26, true))
}

/** Whether a file begins as a zip does. */
export async function beginsAsZip(file: Blob): Promise<boolean> {
  return marked(await bytesOf(file, 0, BEGINS.length), 0, BEGINS)
}
