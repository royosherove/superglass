/**
 * A PLY FILE, text or binary in either byte order, read by slices of the file so that it is never held whole.
 *
 * A PLY names its corners once, as the rows of its element `vertex` (`x`, `y`, `z`, and a colour where it has
 * `red`, `green` and `blue`), and its faces as lists of those rows' numbers (`vertex_indices`). A face of N
 * corners is a fan of N - 2 triangles. Every other property and element is passed over by its size.
 *
 * BEFORE A ROW IS READ the header's counts are held against the file's own length (the fewest bytes its rows
 * can take), the vertices against the bound of reading, and the file against the bound of bytes. THEN EACH
 * ELEMENT IS WALKED TWICE, as an STL is. The first walk goes through the file in its order: it finds the box of
 * the vertices, holds every corner of every face against the count of vertices, counts the triangles as they
 * come and marks the vertices that a triangle names. The second lays those vertices on the lattice of the stored
 * form and then copies each triangle's corners from them. Where a vertex is named by no triangle, the vertices
 * are walked once more for the box of the named ones, so that the model stands on its lowest corner.
 *
 * WHAT IS HELD of the vertices is six bytes each, three more where they have colours, and one bit: never their
 * floats. A triangle's colour is its face's own where the face has one, else the mean of its corners'.
 */
import { MODEL_LIMITS } from './limits'
import { beginsAsPly, BLUE, GREEN, hasColours, HEADER_BYTES, headerEnd, headerOf, leastBytesOf, RED, shareOf, X, Y, Z } from './plyHeader'
import type { Element, Header } from './plyHeader'
import { emptyRow, InHand, passedOver, rowsOf } from './plyRows'
import type { Row, Stopped } from './plyRows'
import { standOf } from './stand'
import type { Stand, Triple } from './stand'
import { HEAD as STL_HEAD } from './stl'
import { packedColour } from './stored'
import type { FileRead, Reading, StoodModel } from './stored'

/** The vertices of a file that is read: three to each triangle that is read, where no two triangles share one. */
const MOST_VERTICES = 3 * MODEL_LIMITS.trianglesRead
/** The bytes that tell a PLY file: the word `ply` and the end of its line. */
const HEAD = 4
const COLOUR = [RED, GREEN, BLUE]

/** Why a file gave no model. */
type Refusal = Stopped | 'empty' | 'no-faces'

/** The box of the corners met, and whether each of them was a finite number. */
class Box {
  low: Triple = [Infinity, Infinity, Infinity]
  high: Triple = [-Infinity, -Infinity, -Infinity]
  finite = true

  widen(numbers: Float64Array): null {
    for (let axis = X; axis <= Z; axis++) {
      const value = numbers[axis]
      if (value < this.low[axis]) this.low[axis] = value
      if (value > this.high[axis]) this.high[axis] = value
      if (!Number.isFinite(value)) this.finite = false
    }
    return null
  }
}

/** What the first walk finds. */
interface Counted {
  /** Where the rows of each element begin, in the header's order. */
  starts: number[]
  triangles: number
  /** One bit a vertex: a triangle names it. */
  named: Uint8Array
  /** The vertices that no triangle names. */
  strays: number
  /** The box of every vertex. */
  box: Box
}

const isNamed = (named: Uint8Array, vertex: number): boolean => (named[vertex >> 3] & (1 << (vertex & 7))) !== 0

/** A colour as a whole number from 0 to 255, of a number of the file and what its type's share is worth (`shareOf`). */
const shade = (value: number, share: number): number => Math.round(Math.min(255, Math.max(0, share * value))) || 0

/** Whether a file begins as a PLY file does. */
export async function beginsPly(file: Blob): Promise<boolean> {
  return beginsAsPly(new Uint8Array(await file.slice(0, HEAD).arrayBuffer()))
}

/** The first walk, through the whole file in its own order. */
async function counted(hand: InHand, header: Header, row: Row): Promise<Counted | Stopped> {
  const vertices = header.vertex?.count ?? 0
  const found: Counted = { starts: [], triangles: 0, named: new Uint8Array(Math.ceil(vertices / 8)), strays: vertices, box: new Box() }
  const face = (): Stopped | null => {
    const { corners, cornerCount } = row
    for (let corner = 0; corner < cornerCount; corner++) if (corners[corner] >= vertices) return 'not-ply'
    if (cornerCount < 3) return null
    for (let corner = 0; corner < cornerCount; corner++) {
      const vertex = corners[corner]
      if (isNamed(found.named, vertex)) continue
      found.named[vertex >> 3] |= 1 << (vertex & 7)
      found.strays--
    }
    found.triangles += cornerCount - 2
    return found.triangles > MODEL_LIMITS.trianglesRead ? 'too-many' : null
  }
  let at = header.body
  for (const element of header.elements) {
    found.starts.push(at)
    const walked =
      element === header.vertex
        ? await rowsOf(hand, header, element, at, row, () => found.box.widen(row.numbers))
        : element === header.face
          ? await rowsOf(hand, header, element, at, row, face)
          : await passedOver(hand, header, element, at, row)
    if (typeof walked === 'string') return walked
    at = walked
  }
  return found
}

/** The vertices that a triangle names, on the lattice, and their colours where they have them. */
interface Laid {
  places: Uint16Array
  tints: Uint8Array | null
}

async function laidVertices(hand: InHand, header: Header, vertex: Element, from: number, named: Uint8Array, stand: Stand, row: Row): Promise<Laid | Stopped> {
  const places = new Uint16Array(3 * vertex.count)
  const tints = hasColours(vertex) ? new Uint8Array(3 * vertex.count) : null
  const shares = COLOUR.map((role) => shareOf(vertex, role))
  const walked = await rowsOf(hand, header, vertex, from, row, (n) => {
    if (!isNamed(named, n)) return null
    const { numbers } = row
    stand.lay(numbers[X], numbers[Y], numbers[Z], places, 3 * n)
    if (tints) for (let part = 0; part < 3; part++) tints[3 * n + part] = shade(numbers[RED + part], shares[part])
    return null
  })
  return typeof walked === 'string' ? walked : { places, tints }
}

/** The triangles of every face's fan: their corners copied from the laid vertices, each with its face's own colour or the mean of its corners'. */
async function laidFaces(hand: InHand, header: Header, face: Element, from: number, { places, tints }: Laid, triangles: number, row: Row): Promise<Pick<StoodModel, 'corners' | 'colours'> | Stopped> {
  const vertices = places.length / 3
  const corners = new Uint16Array(9 * triangles)
  const own = hasColours(face)
  const shares = COLOUR.map((role) => shareOf(face, role))
  const colours = own || tints ? new Uint16Array(triangles) : undefined
  let laid = 0
  const corner = (vertex: number, at: number): void => {
    corners[at] = places[3 * vertex]
    corners[at + 1] = places[3 * vertex + 1]
    corners[at + 2] = places[3 * vertex + 2]
  }
  const mean = (a: number, b: number, c: number, part: number, of: Uint8Array): number => Math.round((of[3 * a + part] + of[3 * b + part] + of[3 * c + part]) / 3)
  const walked = await rowsOf(hand, header, face, from, row, () => {
    const { corners: names, cornerCount, numbers } = row
    // The same bytes give the same faces: a file that is another at its second walk is not a model to keep.
    for (let n = 0; n < cornerCount; n++) if (names[n] >= vertices) return 'failed'
    for (let third = 2; third < cornerCount; third++) {
      if (laid === triangles) return 'failed'
      const a = names[0]
      const b = names[third - 1]
      const c = names[third]
      corner(a, 9 * laid)
      corner(b, 9 * laid + 3)
      corner(c, 9 * laid + 6)
      if (colours && own) colours[laid] = packedColour(shade(numbers[RED], shares[0]), shade(numbers[GREEN], shares[1]), shade(numbers[BLUE], shares[2]))
      else if (colours && tints) colours[laid] = packedColour(mean(a, b, c, 0, tints), mean(a, b, c, 1, tints), mean(a, b, c, 2, tints))
      laid++
    }
    return null
  })
  if (typeof walked === 'string') return walked
  if (laid !== triangles) return 'failed'
  return colours ? { corners, colours } : { corners }
}

async function modelOf(file: Blob, reading: Reading): Promise<StoodModel | Refusal> {
  // A file longer than is read is not walked at all, so its triangles are not counted.
  if (file.size > MODEL_LIMITS.bytesRead) return 'too-many'
  const head = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer())
  const header = headerOf(head)
  // A header that stands whole, to its `end_header`, makes the file a PLY, also where its lines cannot be read: but
  // not where such a header ends inside the first bytes of a binary STL, in which a program may write anything.
  reading.pastHead = header !== null || headerEnd(head) > STL_HEAD
  if (!header) return 'not-ply'
  if (leastBytesOf(header) > file.size - header.body) return 'cut-short'
  const { vertex, face } = header
  if (vertex && vertex.count > MOST_VERTICES) return 'too-many'

  const row = emptyRow()
  const hand = new InHand(file)
  const found = await counted(hand, header, row)
  if (typeof found === 'string') return found
  if (!vertex || vertex.count === 0) return 'empty'
  if (!face || found.triangles === 0) return 'no-faces'
  const from = (element: Element): number => found.starts[header.elements.indexOf(element)]
  let { box } = found
  if (found.strays > 0) {
    box = new Box()
    const again = await rowsOf(hand, header, vertex, from(vertex), row, (n) => (isNamed(found.named, n) ? box.widen(row.numbers) : null))
    if (typeof again === 'string') return again
  }
  if (!box.finite) return 'not-finite'
  const stand = standOf(box.low, box.high, 'z')
  if (!stand) return 'empty'

  const laid = await laidVertices(hand, header, vertex, from(vertex), found.named, stand, row)
  if (typeof laid === 'string') return laid
  const faces = await laidFaces(hand, header, face, from(face), laid, found.triangles, row)
  return typeof faces === 'string' ? faces : { ...faces, box: stand.box, had: found.triangles }
}

/** Reads a PLY file, whichever of its three forms it is; a file that gives no model says why. `reading`: where it says that it is past the file's head; a caller that asks this reader alone hands it none. */
export async function readPly(file: Blob, reading: Reading = { pastHead: false }): Promise<FileRead> {
  const model = await modelOf(file, reading)
  return typeof model === 'string' ? { ok: false, why: model } : { ok: true, model }
}
