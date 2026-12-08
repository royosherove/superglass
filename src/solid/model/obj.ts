/**
 * AN OBJ FILE, read a line at a time by slices of the file, so that it is never held whole.
 *
 * Its lines: `v x y z` is a vertex (a colour after the three numbers is not read); `f` is a face of three corners
 * or more, each `v`, `v/vt`, `v//vn` or `v/vt/vn`, of which the first number alone is used: the vertex, counted
 * from 1, or from the end of the vertices read so far where it is negative. A face of N corners is a fan of N - 2
 * triangles, and has 255 corners at the most. `usemtl <name>` chooses the colour of the faces after it, and
 * `mtllib <name>` names the file of the materials, which is looked for among the files that came beside this one
 * and nowhere else. Every other line is passed over: objects and groups make one model. A vertex or a face that
 * ends in a backslash goes on in the next line.
 *
 * A face may name a vertex that comes after it, so the vertices are held: on the lattice of the stored form, 6
 * bytes a vertex. THE FILE IS WALKED TWICE: once for its counts, its box and its faults, and once to lay the
 * vertices and copy each face's corners from them. Two kinds of file take a walk more each: where a vertex is
 * named by no face, one for the box of those that are, by which the model stands; and where a face names a later
 * vertex, the laying walk lays the vertices alone and one more copies the faces.
 *
 * An OBJ is taken with Y up, as it is written.
 */
import { walked, wordOf } from './bytes'
import { endsIn } from './beside'
import type { Companions } from './beside'
import { Decimal } from './decimal'
import { MODEL_LIMITS } from './limits'
import { isWord, Lines, pastBlanks, threeAt, wordEnd } from './lines'
import type { GoesOn, TakeLine } from './lines'
import { GREY, MTL_BYTES, nameNumber, readMtl } from './mtl'
import type { Materials } from './mtl'
import { standOf } from './stand'
import type { Stand, Triple } from './stand'
import type { FileRead, StoodModel } from './stored'

/** The bytes that tell an OBJ: those of one head, and how far a file is read, a head at a time, while it has said nothing. */
const HEAD_BYTES = 1024
const HEAD_MOST = 65_536
const MOST_VERTICES = 3 * MODEL_LIMITS.trianglesRead
/** The corners of one face. */
const CORNERS = 255
/** The `mtllib` lines whose names are looked for. */
const NAMES = 8
/** The digits of a corner's number. */
const DIGITS = 10

const V = wordOf('v')
const F = wordOf('f')
const USEMTL = wordOf('usemtl')
const MTLLIB = wordOf('mtllib')
/** The words of the form that make nothing here: its other elements and its groups, its curves and surfaces, and how it is shown. */
const OTHER_WORDS = [
  ...['vt', 'vn', 'vp', 'l', 'p', 'o', 'g', 's', 'mg'],
  ...['cstype', 'deg', 'bmat', 'step', 'curv', 'curv2', 'surf', 'parm', 'trim', 'hole', 'scrv', 'sp', 'end', 'con'],
  ...['usemap', 'maplib', 'bevel', 'c_interp', 'd_interp', 'lod', 'shadow_obj', 'trace_obj', 'ctech', 'stech', 'call', 'csh'],
]
/** The words that a line of an OBJ begins with. */
const WORDS = [V, F, USEMTL, MTLLIB, ...OTHER_WORDS.map(wordOf)]
/** The ending of the name of a file of materials. */
const MTL_ENDING = wordOf('.mtl')
const REMARK = 0x23
const MINUS = 0x2d
const SLASH = 0x2f
const NOUGHT = 0x30

/** A vertex or a face goes on after a backslash. No other line does: the name of a group, or a remark, may end in the name of a folder. */
const goesOn: GoesOn = (bytes, from, to) => {
  const end = wordEnd(bytes, from, to)
  return isWord(bytes, from, end, V) || isWord(bytes, from, end, F)
}
/** The lines of an OBJ, joined alike in every walk of it. */
const linesOf = <Why>(line: TakeLine<Why>): Lines<Why> => new Lines(line, goesOn)

/** Whether a line begins with one of an OBJ's words. */
const beginsWithWord: GoesOn = (bytes, from, to) => {
  const end = wordEnd(bytes, from, to)
  return WORDS.some((word) => isWord(bytes, from, end, word))
}

/** Why a walk stopped before the file's end. */
type Stopped = 'not-finite' | 'not-obj' | 'too-many' | 'too-large' | 'failed'

/**
 * Whether a file begins as an OBJ does: its first bytes hold a line that says something, and every such line
 * begins with one of an OBJ's words. Remarks and blank lines say nothing, and neither does a line that has not
 * ended: where the first bytes hold nothing else, the next are read, up to 65,536 bytes of the file.
 */
export async function beginsObj(file: Blob): Promise<boolean> {
  let said = 0
  // A line of any of an OBJ's words may go on after a backslash, and what follows it begins with no word of its own: here the two are
  // one line. No other line goes on: a backslash alone, or after what is no word, is a line of its own, and says that the file is no OBJ.
  const lines = new Lines<'other'>((bytes, from, to) => {
    if (bytes[from] === REMARK) return null
    said++
    return beginsWithWord(bytes, from, to) ? null : 'other'
  }, beginsWithWord)
  // The heads are counted, not the bytes that came: a file that hands out fewer than it says is asked no oftener.
  let read = 0
  for (; said === 0 && read < Math.min(file.size, HEAD_MOST); read += HEAD_BYTES) {
    const head = new Uint8Array(await file.slice(read, read + HEAD_BYTES).arrayBuffer())
    // No byte of a text is nought, and a binary STL that can be read has one in its count of triangles.
    if (head.includes(0) || lines.take(head) !== null) return false
  }
  // The last line of bytes that were cut from a longer file may be half a line: it is not asked.
  return (read >= file.size ? lines.end() : null) === null && said > 0
}

/** The whole number that a corner of a face begins with, up to its first slash; not a number where it does not begin with one. */
function vertexNamed(bytes: Uint8Array, from: number, to: number): number {
  const negative = bytes[from] === MINUS
  let named = 0
  let digits = 0
  for (let at = negative ? from + 1 : from; at < to && bytes[at] !== SLASH; at++) {
    const digit = bytes[at] - NOUGHT
    if (digit < 0 || digit > 9 || ++digits > DIGITS) return Number.NaN
    named = 10 * named + digit
  }
  return digits === 0 ? Number.NaN : negative ? -named : named
}

/** Hands on the corners of a face's line from `from`, each as the number it names; says why where one refuses the file. */
function eachCorner(bytes: Uint8Array, from: number, to: number, corner: (named: number, nth: number) => Stopped | null): Stopped | null {
  let nth = 0
  for (let at = from; at < to; ) {
    const end = wordEnd(bytes, at, to)
    // A remark may follow a face on its line.
    if (bytes[at] === REMARK) break
    const named = vertexNamed(bytes, at, end)
    // A corner that names no vertex, or the vertex nought, and a face of more corners than a face may have.
    if (Number.isNaN(named) || named === 0 || nth === CORNERS) return 'not-obj'
    const stopped = corner(named, nth++)
    if (stopped !== null) return stopped
    at = pastBlanks(bytes, end, to)
  }
  return null
}

/** What the first walk finds: the counts, the box of the vertices, the names of the files of materials, which vertices a face names, and whether a face names one that comes after it. */
class Counted {
  vertices = 0
  triangles = 0
  /** The largest vertex that a face names by its number from the first. */
  farthest = 0
  later = false
  /** The vertices that a face names, and one bit for each vertex that says so. */
  named = 0
  private readonly names = new Uint8Array(MOST_VERTICES / 8)
  readonly low: Triple = [Infinity, Infinity, Infinity]
  readonly high: Triple = [-Infinity, -Infinity, -Infinity]
  readonly materials: Uint8Array[] = []
  private readonly number = new Decimal()
  private readonly vertex: Triple = [0, 0, 0]
  /** The vertices met by the walk for the box of the named ones. */
  again = 0
  /** The first two corners of the face in hand: they are named once a third comes, for less than a triangle draws nothing. */
  private readonly pair = [0, 0]

  readonly line: TakeLine<Stopped> = (bytes, from, to, cut) => {
    const end = wordEnd(bytes, from, to)
    const rest = pastBlanks(bytes, end, to)
    const [vertex, face] = [isWord(bytes, from, end, V), isWord(bytes, from, end, F)]
    // A vertex or a face that was not seen whole is not passed over: the model would be another than the file's.
    if (cut) return vertex || face ? 'not-obj' : null
    if (vertex) return this.vertexLine(bytes, rest, to)
    if (face) return this.faceLine(bytes, rest, to)
    if (isWord(bytes, from, end, MTLLIB) && this.materials.length < NAMES && rest < to) this.materials.push(bytes.slice(rest, to))
    return null
  }

  /**
   * A walk of the vertices alone, for a file in which some vertex is named by no face: the box of those that are.
   * A model stands by what is drawn of it, not by a point that is left over.
   */
  readonly namedAlone: TakeLine<Stopped> = (bytes, from, to) => {
    const end = wordEnd(bytes, from, to)
    if (!isWord(bytes, from, end, V)) return null
    if (this.again === 0) {
      this.low.fill(Infinity)
      this.high.fill(-Infinity)
    }
    if (!threeAt(bytes, pastBlanks(bytes, end, to), to, this.number, this.vertex)) return 'failed'
    if (this.isNamed(this.again++)) this.widen()
    return null
  }

  private isNamed(vertex: number): boolean {
    return (this.names[vertex >> 3] & (1 << (vertex & 7))) !== 0
  }

  private widen(): void {
    for (let axis = 0; axis < 3; axis++) {
      if (this.vertex[axis] < this.low[axis]) this.low[axis] = this.vertex[axis]
      if (this.vertex[axis] > this.high[axis]) this.high[axis] = this.vertex[axis]
    }
  }

  private vertexLine(bytes: Uint8Array, from: number, to: number): Stopped | null {
    if (!threeAt(bytes, from, to, this.number, this.vertex)) return 'not-finite'
    // More vertices than are held: it is not its triangles that are too many.
    if (this.vertices === MOST_VERTICES) return 'too-large'
    this.vertices++
    this.widen()
    return null
  }

  private faceLine(bytes: Uint8Array, from: number, to: number): Stopped | null {
    let corners = 0
    const stopped = eachCorner(bytes, from, to, (named, nth) => {
      corners++
      // A number from the end is held against the vertices read so far; one from the first against all of them, once the walk is over.
      // One that names more than a file may have of vertices is refused where it stands: it is past every table.
      if (named > MOST_VERTICES || -named > this.vertices) return 'not-obj'
      if (named > this.vertices) this.later = true
      if (named > this.farthest) this.farthest = named
      const vertex = named < 0 ? this.vertices + named : named - 1
      if (nth < 2) this.pair[nth] = vertex
      else {
        if (nth === 2) this.pair.forEach((first) => this.name(first))
        this.name(vertex)
      }
      return null
    })
    if (stopped !== null) return stopped
    this.triangles += Math.max(0, corners - 2)
    return this.triangles > MODEL_LIMITS.trianglesRead ? 'too-many' : null
  }

  /** Marks a vertex as one that a face names. */
  private name(vertex: number): void {
    if (this.isNamed(vertex)) return
    this.names[vertex >> 3] |= 1 << (vertex & 7)
    this.named++
  }
}

/**
 * A walk that lays: the vertices on the lattice, and each face's corners copied from them as a fan of triangles.
 * It lays no more than the first walk counted, for an array drops what is written past its end; whoever walks
 * holds its counts against the first walk's afterwards.
 */
class Laid {
  /** The vertices met so far in this walk, and the triangles made. */
  vertices = 0
  triangles = 0
  /** A face took the colour of a material that the file of materials has. */
  painted = false
  private colour = GREY
  private readonly number = new Decimal()
  private readonly vertex: Triple = [0, 0, 0]
  private readonly stand: Stand
  private readonly table: Uint16Array
  private readonly model: Required<Pick<StoodModel, 'corners' | 'colours'>>
  private readonly materials: Materials | null
  private readonly lays: { vertices: boolean; faces: boolean }

  constructor(stand: Stand, table: Uint16Array, model: Required<Pick<StoodModel, 'corners' | 'colours'>>, materials: Materials | null, lays: { vertices: boolean; faces: boolean }) {
    this.stand = stand
    this.table = table
    this.model = model
    this.materials = materials
    this.lays = lays
  }

  readonly line: TakeLine<Stopped> = (bytes, from, to) => {
    const end = wordEnd(bytes, from, to)
    const rest = pastBlanks(bytes, end, to)
    if (isWord(bytes, from, end, V)) return this.vertexLine(bytes, rest, to)
    if (!this.lays.faces) return null
    if (isWord(bytes, from, end, F)) return this.faceLine(bytes, rest, to)
    if (isWord(bytes, from, end, USEMTL)) {
      const colour = this.materials?.colourOf(nameNumber(bytes, rest, to)) ?? null
      if (colour !== null) this.painted = true
      this.colour = colour ?? GREY
    }
    return null
  }

  private vertexLine(bytes: Uint8Array, from: number, to: number): Stopped | null {
    if (this.lays.vertices) {
      if (!threeAt(bytes, from, to, this.number, this.vertex)) return 'failed'
      this.stand.lay(this.vertex[0], this.vertex[1], this.vertex[2], this.table, 3 * this.vertices)
    }
    this.vertices++
    return null
  }

  private faceLine(bytes: Uint8Array, from: number, to: number): Stopped | null {
    let first = 0
    let before = 0
    return eachCorner(bytes, from, to, (named, nth) => {
      const vertex = named < 0 ? this.vertices + named : named - 1
      // Where this walk lays the vertices too, the first walk found no face that names a vertex after it.
      if (vertex < 0 || 3 * vertex >= this.table.length || (this.lays.vertices && vertex >= this.vertices)) return 'failed'
      if (nth === 0) first = vertex
      else if (nth > 1) {
        this.copy(first, 0)
        this.copy(before, 1)
        this.copy(vertex, 2)
        this.model.colours[this.triangles++] = this.colour
      }
      before = vertex
      return null
    })
  }

  /** Copies a vertex from the table as a corner of the triangle in hand. Written out number by number: it runs for every corner of a file. */
  private copy(vertex: number, corner: number): void {
    const at = 9 * this.triangles + 3 * corner
    this.model.corners[at] = this.table[3 * vertex]
    this.model.corners[at + 1] = this.table[3 * vertex + 1]
    this.model.corners[at + 2] = this.table[3 * vertex + 2]
  }
}

/**
 * The materials of the file that an OBJ names: the first of its names that is among the files beside it, or the
 * one file of materials there. A name that does not end `.mtl` is not asked for: an OBJ can take no file of
 * another kind from its drop.
 */
async function materialsOf(names: readonly Uint8Array[], beside: Companions): Promise<Materials | null> {
  for (const name of names) {
    const file = endsIn(name, MTL_ENDING) ? beside.find(name, MTL_BYTES) : null
    if (file) return readMtl(file)
  }
  const only = beside.findOnly(MTL_ENDING, MTL_BYTES)
  return only && readMtl(only)
}

export async function readObj(file: Blob, beside: Companions): Promise<FileRead> {
  // A file longer than is read is not walked at all, so its triangles are not counted.
  if (file.size > MODEL_LIMITS.bytesRead) return { ok: false, why: 'too-many' }
  const counted = new Counted()
  const stopped = await walked(file, linesOf(counted.line))
  if (stopped !== null) return { ok: false, why: stopped }
  if (counted.farthest > counted.vertices) return { ok: false, why: 'not-obj' }
  if (counted.triangles === 0) return { ok: false, why: 'empty' }
  if (counted.named < counted.vertices && ((await walked(file, linesOf(counted.namedAlone))) !== null || counted.again !== counted.vertices)) return { ok: false, why: 'failed' }
  const stand = standOf(counted.low, counted.high, 'y')
  if (!stand) return { ok: false, why: 'empty' }

  const materials = await materialsOf(counted.materials, beside)
  const table = new Uint16Array(3 * counted.vertices)
  const model = { corners: new Uint16Array(9 * counted.triangles), colours: new Uint16Array(counted.triangles) }
  // The same bytes give the same counts: a file that is another at a later walk is not a model to keep.
  let laid = new Laid(stand, table, model, materials, { vertices: true, faces: !counted.later })
  if ((await walked(file, linesOf(laid.line))) !== null || laid.vertices !== counted.vertices) return { ok: false, why: 'failed' }
  if (counted.later) {
    laid = new Laid(stand, table, model, materials, { vertices: false, faces: true })
    if ((await walked(file, linesOf(laid.line))) !== null || laid.vertices !== counted.vertices) return { ok: false, why: 'failed' }
  }
  if (laid.triangles !== counted.triangles) return { ok: false, why: 'failed' }
  // A model is plain or painted, never half: with no material found for any face it takes the shape's fill.
  return { ok: true, model: { corners: model.corners, box: stand.box, had: counted.triangles, ...(laid.painted ? { colours: model.colours } : {}) } }
}
