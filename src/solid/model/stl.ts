/**
 * AN STL FILE, binary or text, read by slices of the file so that it is never held whole.
 *
 * A BINARY STL is 80 bytes of anything, the count of its triangles in four bytes, then 50 bytes a triangle (a
 * normal that is not read, nine floats, two bytes that are not read). It is 84 + 50 x count bytes long, and some
 * programs write more bytes after the last triangle. So the count is held against the file's own length, and
 * against the bound of reading, before anything is made. The file is then walked twice: once for its box, once
 * for its corners, which go straight onto the lattice of the stored form. What is held is 18 bytes a triangle,
 * never the 50 of the file nor the 36 of its floats.
 *
 * WHICH OF THE TWO A FILE IS, is told by its bytes, the length first: many a binary STL begins with the word
 * `solid`, as every text one does. A file exactly as long as its count says is binary. Any other that begins
 * `solid` and names a `facet` in its first 1,024 bytes is text. Any other that is longer than its count says, by
 * no more than a block that a program may have filled up, is binary, read up to its count: so is one with such a
 * tail whose own first bytes are `solid` and name a `facet`, once its walk as text has found no triangle in it. A
 * longer tail is some other file whose bytes 80 to 83 happen to count few triangles.
 */
import { holdsWord, isBlank, isLineEnd } from './bytes'
import type { ModelRefusal } from './index'
import { MODEL_LIMITS, SLICE_BYTES } from './limits'
import { standOf } from './stand'
import type { Triple } from './stand'
import { readTextStl } from './stlText'
import type { FileRead } from './stored'

export const HEAD = 84
const TRIANGLE = 50
/** Where the nine floats of a triangle begin, after its normal. */
const CORNERS = 12
/** Triangles a slice. */
const SLICE = SLICE_BYTES / TRIANGLE
/** The words `solid`, with which a text STL begins, and `facet`, with which each of its triangles does. */
const SOLID = [0x73, 0x6f, 0x6c, 0x69, 0x64]
const FACET = [0x66, 0x61, 0x63, 0x65, 0x74]
/** A text STL names its first triangle within this many bytes. */
const TEXT_HEAD = 1024
/** The three bytes that some programs write before a text, to mark its encoding. */
const TEXT_MARK = [0xef, 0xbb, 0xbf]
/** The bytes that may follow a binary STL's last triangle. */
const BYTES_AFTER = 65_536

export type StlRead = FileRead

/** Hands on the file's triangles a slice at a time: the slice's bytes, how many triangles it holds and which is its first. */
async function eachSlice(file: Blob, count: number, take: (bytes: DataView, triangles: number, first: number) => void): Promise<void> {
  for (let first = 0; first < count; first += SLICE) {
    const triangles = Math.min(SLICE, count - first)
    const from = HEAD + TRIANGLE * first
    take(new DataView(await file.slice(from, from + TRIANGLE * triangles).arrayBuffer()), triangles, first)
  }
}

/** Whether a file begins with the word `solid`, after the mark of a text and any blanks and line ends. */
function beginsSolid(head: Uint8Array): boolean {
  let at = TEXT_MARK.every((byte, n) => head[n] === byte) ? TEXT_MARK.length : 0
  while (at < head.length && (isBlank(head[at]) || isLineEnd(head[at]))) at++
  return holdsWord(head, at, SOLID)
}

function namesFacet(head: Uint8Array): boolean {
  for (let at = 0; at + FACET.length <= head.length; at++) if (holdsWord(head, at, FACET)) return true
  return false
}

const bytesOf = async (file: Blob, to: number): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await file.slice(0, to).arrayBuffer())

/** Reads an STL file, whichever of the two it is; a file that is neither says so. */
export async function readStl(file: Blob): Promise<StlRead> {
  const head = await bytesOf(file, HEAD)
  // A file shorter than a binary STL's head counts nothing, and no length bears that out.
  const count = head.length < HEAD ? Number.NaN : new DataView(head.buffer).getUint32(80, true)
  const counted = HEAD + TRIANGLE * count
  if (counted === file.size) return readBinary(file, count)
  const solid = beginsSolid(head)
  const padded = counted < file.size && file.size - counted <= BYTES_AFTER
  if (solid && namesFacet(await bytesOf(file, TEXT_HEAD))) {
    const text = await readTextStl(file)
    if (!padded || text.ok || text.why !== 'empty') return text
  }
  if (padded) return readBinary(file, count)
  // A count beyond the file's end is a binary STL cut short, unless the file begins as text does. Whatever is left is neither.
  const why: ModelRefusal = counted > file.size && !solid ? 'cut-short' : 'not-binary-stl'
  return { ok: false, why }
}

/** A binary STL of `count` triangles, which the file is known to hold. */
async function readBinary(file: Blob, count: number): Promise<StlRead> {
  if (count === 0) return { ok: false, why: 'empty' }
  if (count > MODEL_LIMITS.trianglesRead) return { ok: false, why: 'too-many', had: count }

  const low: Triple = [Infinity, Infinity, Infinity]
  const high: Triple = [-Infinity, -Infinity, -Infinity]
  let finite = true
  await eachSlice(file, count, (bytes, triangles) => {
    for (let triangle = 0; triangle < triangles; triangle++) {
      for (let number = 0; number < 9; number++) {
        const value = bytes.getFloat32(TRIANGLE * triangle + CORNERS + 4 * number, true)
        const axis = number % 3
        if (value < low[axis]) low[axis] = value
        if (value > high[axis]) high[axis] = value
        if (!Number.isFinite(value)) finite = false
      }
    }
  })
  if (!finite) return { ok: false, why: 'not-finite' }
  const stand = standOf(low, high, 'z')
  if (!stand) return { ok: false, why: 'empty' }

  const corners = new Uint16Array(9 * count)
  await eachSlice(file, count, (bytes, triangles, first) => {
    for (let triangle = 0; triangle < triangles; triangle++) {
      for (let corner = 0; corner < 3; corner++) {
        const at = TRIANGLE * triangle + CORNERS + 12 * corner
        stand.lay(bytes.getFloat32(at, true), bytes.getFloat32(at + 4, true), bytes.getFloat32(at + 8, true), corners, 9 * (first + triangle) + 3 * corner)
      }
    }
  })
  return { ok: true, model: { corners, box: stand.box, had: count } }
}
