/**
 * THE STORED FORM of a model ("A3DS", version 1): what a drawing keeps in place of the file a person brought.
 * Fixed records, little-endian, read in one pass:
 *
 *   bytes 0-3   the mark `A3DS`           4      the version (1)         5  flags (bit 0: painted)    6-7  nothing
 *   bytes 8-11  the triangles kept         12-23  the box as three floats: width, depth, height (the longest is 1,
 *                                                 none is under a thousandth)
 *   bytes 24-27 the triangles the file had 28-31  nothing
 *   then nine numbers of 16 bits a triangle: x, y and z of its three corners, counted from the box's left, bottom
 *   and back, 65,535 to the longest side;
 *   then, where painted, two bytes a triangle: its colour as 5, 6 and 5 bits of red, green and blue.
 *
 * So a form is EXACTLY 32 + 18 x T bytes, or 32 + 20 x T where painted, and no count in it is believed that its
 * length does not bear out. Corners of 16 bits cannot be "not a number" and are laid inside the box, so whoever
 * draws a form that passed its test needs no second check.
 */
import type { ModelBody, ModelBox, ModelRefusal } from './index'
import { MODEL_LIMITS } from './limits'

/** The steps of a corner along the longest side. */
export const LATTICE = 65_535

/** The least a side of the box is, as a share of the longest: a model with no thickness is given it, so that nothing divides by nothing. */
export const THINNEST = 1 / 1000

const HEAD = 32
const MARK = [0x41, 0x33, 0x44, 0x53]
const VERSION = 1
const PAINTED = 1
const PLAIN_TRIANGLE = 18
const PAINTED_TRIANGLE = 20
/** The normal of a triangle that has no area, so that every number handed on is finite. */
const NO_AREA = [0, 1, 0]

/** A model as it stands on the form's lattice, ready to be written. */
export interface StoodModel {
  /** x, y and z of three corners a triangle, each from 0 at the box's left, bottom and back, `LATTICE` to the longest side. */
  corners: Uint16Array
  /** One colour a triangle, as `packedColour` gives it, where the file has colours of its own; a plain model has none. */
  colours?: Uint16Array
  box: ModelBox
  /** The triangles the file had. */
  had: number
}

/** What the reader of any form of file answers: the model as it stands, or why the file gave none. */
export type FileRead = { ok: true; model: StoodModel } | { ok: false; why: ModelRefusal; had?: number }

/**
 * How far the reader of a form that is told by a mark has come. Each such reader says here that it is past the
 * file's head: from there on the file is of its form, and what it refuses is that file, damaged, and no other
 * form's. Before that, the mark may be no more than the free first bytes of a binary STL.
 */
export interface Reading {
  pastHead: boolean
}

interface Head {
  triangles: number
  had: number
  box: ModelBox
  plain: boolean
}

/** Writes a model's form: painted where the model has colours, else plain. */
export function writeStored(model: StoodModel): Uint8Array {
  const { corners, colours } = model
  const bytes = new Uint8Array(HEAD + 2 * corners.length + 2 * (colours?.length ?? 0))
  const view = new DataView(bytes.buffer)
  bytes.set(MARK)
  view.setUint8(4, VERSION)
  if (colours) view.setUint8(5, PAINTED)
  view.setUint32(8, corners.length / 9, true)
  model.box.forEach((side, at) => view.setFloat32(12 + 4 * at, side, true))
  view.setUint32(24, model.had, true)
  for (let at = 0; at < corners.length; at++) view.setUint16(HEAD + 2 * at, corners[at], true)
  colours?.forEach((colour, triangle) => view.setUint16(HEAD + 2 * corners.length + 2 * triangle, colour, true))
  return bytes
}

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

const kept = (triangles: number): boolean => Number.isInteger(triangles) && triangles >= 1 && triangles <= MODEL_LIMITS.trianglesKept

/** The form's own test, passed before anything is made of it: null where these bytes are no form. */
export function headOfStored(bytes: Uint8Array): Head | null {
  if (bytes.byteLength < HEAD) return null
  const view = viewOf(bytes)
  if (MARK.some((letter, at) => bytes[at] !== letter) || bytes[4] !== VERSION) return null
  const plain = (bytes[5] & PAINTED) === 0
  const triangles = view.getUint32(8, true)
  if (!kept(triangles) || bytes.byteLength !== HEAD + (plain ? PLAIN_TRIANGLE : PAINTED_TRIANGLE) * triangles) return null
  const box: ModelBox = [view.getFloat32(12, true), view.getFloat32(16, true), view.getFloat32(20, true)]
  // The longest side is 1 and none is under the thinnest: whoever divides by a side stays far inside 32 bits. A side that is not a number fails the comparisons.
  if (!box.every((side) => side >= THINNEST && side <= 1) || !box.includes(1)) return null
  return { triangles, had: Math.max(triangles, view.getUint32(24, true)), box, plain }
}

/** The most triangles a form of this length can hold, by its length alone; null where no form has that length. */
export function trianglesOfStored(byteLength: number): number | null {
  const plain = (byteLength - HEAD) / PLAIN_TRIANGLE
  if (kept(plain)) return plain
  const painted = (byteLength - HEAD) / PAINTED_TRIANGLE
  return kept(painted) ? painted : null
}

/** The page's own reading of a form: one pass, bound by the form's exact length; null where it fails its own test. */
export function bodyOfStored(bytes: Uint8Array): ModelBody | null {
  const head = headOfStored(bytes)
  if (!head) return null
  const { triangles, had, plain } = head
  const [width, depth, height] = head.box
  const view = viewOf(bytes)
  const positions = new Float32Array(9 * triangles)
  const normals = new Float32Array(9 * triangles)
  const [halfWidth, halfDepth] = [width / 2, depth / 2]
  for (let at = 0; at < positions.length; at += 3) {
    const from = HEAD + 2 * at
    positions[at] = Math.min(view.getUint16(from, true) / LATTICE, width) - halfWidth
    positions[at + 1] = Math.min(view.getUint16(from + 2, true) / LATTICE, height)
    positions[at + 2] = Math.min(view.getUint16(from + 4, true) / LATTICE, depth) - halfDepth
  }
  for (let at = 0; at < positions.length; at += 9) layNormal(positions, normals, at)
  const colours = new Uint8Array(9 * triangles)
  if (!plain) for (let triangle = 0; triangle < triangles; triangle++) layColour(colours, triangle, view.getUint16(HEAD + PLAIN_TRIANGLE * triangles + 2 * triangle, true))
  return { positions, normals, colours, unpainted: plain ? [[0, 3 * triangles]] : [], width, height, depth, triangles, had, plain }
}

/** One normal a triangle, of length 1, at each of its three corners. Written out number by number: it runs 100,000 times on the page's own thread. */
function layNormal(positions: Float32Array, normals: Float32Array, at: number): void {
  const ax = positions[at + 3] - positions[at]
  const ay = positions[at + 4] - positions[at + 1]
  const az = positions[at + 5] - positions[at + 2]
  const bx = positions[at + 6] - positions[at]
  const by = positions[at + 7] - positions[at + 1]
  const bz = positions[at + 8] - positions[at + 2]
  let x = ay * bz - az * by
  let y = az * bx - ax * bz
  let z = ax * by - ay * bx
  const length = Math.sqrt(x * x + y * y + z * z)
  if (length > 0) {
    x /= length
    y /= length
    z /= length
  } else [x, y, z] = NO_AREA
  for (let corner = at; corner < at + 9; corner += 3) {
    normals[corner] = x
    normals[corner + 1] = y
    normals[corner + 2] = z
  }
}

/** A colour as the form keeps it: red, green and blue, each from 0 to 255, in 5, 6 and 5 bits. */
export function packedColour(red: number, green: number, blue: number): number {
  return (Math.round((red * 31) / 255) << 11) | (Math.round((green * 63) / 255) << 5) | Math.round((blue * 31) / 255)
}

/** A triangle's colour of 5, 6 and 5 bits, as red, green and blue from 0 to 255 at each of its three corners. Written out number by number, as the normals are. */
function layColour(colours: Uint8Array, triangle: number, packed: number): void {
  const red = Math.round(((packed >> 11) * 255) / 31)
  const green = Math.round((((packed >> 5) & 63) * 255) / 63)
  const blue = Math.round(((packed & 31) * 255) / 31)
  for (let corner = 9 * triangle; corner < 9 * triangle + 9; corner += 3) {
    colours[corner] = red
    colours[corner + 1] = green
    colours[corner + 2] = blue
  }
}
