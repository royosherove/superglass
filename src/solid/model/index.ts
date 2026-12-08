/**
 * A 3D model file of a person's own, read into Superglass's own small form of it, and that form read back.
 *
 * This file is all that the app sees of this folder: the limits, the reading of a file, the page's own reading of
 * the stored form, and the form's flat picture. A file is read in a worker that the page ends on a clock, and never
 * on the page's own thread; nothing in this folder can ask the network.
 *
 * HOW A MODEL LIES IN EVERYTHING THAT COMES BACK: x to the right, y up, z towards the reader. Its lowest point is on
 * y = 0, the middle of its base is the origin, and its longest side is 1 (a file's own units are not kept). A file is
 * taken with Z up and turned, never mirrored: what faced the front of a printer's bed faces the reader. An OBJ is
 * taken with Y up, as it is written.
 */
import { askForPicture, askToRead } from './client'
import { MODEL_LIMITS, NAME_CUT } from './limits'
import { bodyOfStored, trianglesOfStored } from './stored'

export { MODEL_LIMITS, NAME_CUT, bodyOfStored, trianglesOfStored }

/** The box a model fills as it stands: its width (x), its depth (z) and its height (y). The longest of them is 1. */
export type ModelBox = [width: number, depth: number, height: number]

/**
 * Why a file gave no model.
 * - `not-binary-stl`: it is no STL at all: neither a binary one (as long as its own count says, or longer) nor a text one.
 * - `cut-short`: it counts more triangles than its bytes hold, or its text ends in the middle of a triangle.
 * - `empty`: it has no triangle, or all its corners are one point.
 * - `not-finite`: one of its corners is not a number.
 * - `not-obj`: it begins as an OBJ, and one of its faces cannot be read: it has more than 255 corners, or names a corner by nought, by no whole number or past the corners there are.
 * - `too-many`: it has more triangles than are read. `had` says how many where they were counted: a text file is not counted past the bound of triangles, and not at all where it is longer than is read.
 * - `too-fine`: it could not be made coarse enough to keep (`had` says how many it has).
 * - `not-3mf`: it is a zip, and no 3MF that is read: it has no model, or its zip or its XML is of a kind that is not read, or it names a part that its zip does not hold.
 * - `too-large`: it holds more than is read of one file: bytes once it is unpacked, objects, corners, colours, places where objects are put, or files beside it.
 * - `no-faces`: it has corners and no triangle: a cloud of points, with nothing to draw.
 * - `not-ply`: it begins as a PLY file and is none that can be read: its header is longer than is read, has no end or says what no PLY says, or a face names a corner that the file does not have.
 * - `packed`: its meshes are packed with Draco or meshopt, which is not read.
 * - `elsewhere`: the bytes of its meshes lie outside it, in a file that did not come in the same drop (a glTF's `.bin`, which `missed` then names) or at an address or a path, which is never followed.
 * - `named-twice`: the bytes of its meshes lie outside it, in a file whose name two files of the same drop have (`twice` names it): neither is read, since nothing says which of them is meant.
 * - `not-amf`: it begins as an AMF file and is none that is read: its XML is of a kind that is not read or ends early, its zip holds more than the one file, or it names an object or a corner that it does not have.
 * - `too-slow`: the clock ran out and the worker was ended.
 * - `no-worker`: this browser gives no worker to read it in, or nothing to unpack a zip with.
 * - `stopped`: the caller's signal let it go.
 * - `failed`: anything else; nothing of the file is kept.
 */
export type ModelRefusal = 'not-binary-stl' | 'cut-short' | 'empty' | 'not-finite' | 'too-many' | 'too-fine' | 'not-3mf' | 'too-large' | 'no-faces' | 'not-ply' | 'packed' | 'elsewhere' | 'named-twice' | 'not-obj' | 'not-amf' | 'too-slow' | 'no-worker' | 'stopped' | 'failed'

/** A file that came in the same drop as the one that is read, under the name the page has for it. */
export interface Beside {
  name: string
  file: Blob
}

/** What a reader made of the files beside the one it read. A field is absent where it would be empty. */
export interface BesideSaid {
  /** The places in `beside` of the files it read as part of the model: such a file is not a thing of its own. */
  took?: number[]
  /** The names the file asked for that no file of `beside` has: a stranger's words, so each is its last part alone, in printed letters of English, its last sixty after “…” where it had more. */
  missed?: string[]
  /** The names the file asked for that two files of `beside` have, each said as a missed one is: neither file is taken. */
  twice?: string[]
}

export type ModelRead = (
  | {
      ok: true
      /** The stored form, whole: what a drawing keeps in place of the file. */
      stored: Uint8Array
      /** The triangles kept, 1 to `MODEL_LIMITS.trianglesKept`. */
      triangles: number
      /** The triangles the file had; more than `triangles` where the model was made coarser. */
      had: number
      box: ModelBox
      /** It has no colours of its own: it is painted in the shape's fill. */
      plain: boolean
    }
  | { ok: false; why: ModelRefusal; had?: number }
) &
  BesideSaid

/**
 * A stored form read out for drawing. Its first eight fields are, name for name, what a figure of parts is drawn
 * from, so it can be handed to whatever draws one.
 */
export interface ModelBody {
  /** x, y, z of every corner, three corners a triangle: nine numbers a triangle. */
  positions: Float32Array
  /** The normal at every corner: its triangle's own, of length 1; nine numbers a triangle. */
  normals: Float32Array
  /** Red, green and blue of every corner, 0 to 255: nine numbers a triangle. A plain model's hold nothing that is read. */
  colours: Uint8Array
  /** The corners with no colour of their own, as stretches [from, to): all of them where the model is plain. */
  unpainted: Array<[number, number]>
  /** The box, as in `ModelBox`: x runs from -width / 2 to width / 2, y from 0 to height, z from -depth / 2 to depth / 2. */
  width: number
  height: number
  depth: number
  triangles: number
  had: number
  plain: boolean
}

/** The flat picture of a model: its front, or its top where it is lower than deep (a part that lies on the bed). */
export interface ModelPicture {
  width: number
  height: number
  /** Red, green, blue and alpha of every pixel, row by row from the top; see-through where the model is not. White, shaded, where the model is plain: multiply it by the shape's fill. */
  rgba: Uint8ClampedArray
  /** From the front the picture is the model's width by its height; from above its width by its depth, the reader's side at the bottom. */
  seen: 'front' | 'above'
}

/** A caller may let an ask go: a waiting one is taken out of the line, one in hand ends the worker. */
export interface Stoppable {
  signal?: AbortSignal
}

/** How a file is read. `beside`: the other files of the drop it came in, the only place where a file that it names is looked for. */
export interface ReadOptions extends Stoppable {
  beside?: readonly Beside[]
}

/** Reads a model file in the worker. It always answers, and never throws: a refusal says why. */
export function readModelFile(file: Blob, opts: ReadOptions = {}): Promise<ModelRead> {
  return askToRead(file, opts.signal, opts.beside)
}

/** The picture of a stored form, painted in the worker within a counted budget; null where none could be painted. A person's file is read before a picture that waits. */
export function pictureOfStored(bytes: Uint8Array, opts: Stoppable = {}): Promise<ModelPicture | null> {
  return askForPicture(bytes, opts.signal)
}
