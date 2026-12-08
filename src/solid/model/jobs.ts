/**
 * WHAT THE PAGE ASKS OF THE WORKER AND WHAT COMES BACK, and the one function that answers. The worker's own
 * file is a shell around `answerTo`.
 *
 * Over: a file to read with the files that came beside it (a `Blob` crosses as a name of the file, not as its
 * bytes), or a stored form to paint. Back: the stored form, or why there is none, and what the read made of the
 * files beside; the picture, or none. Nothing else crosses: what the page shows of a model it reads from the form
 * itself.
 */
import { beginsAmf, readAmf } from './amf'
import { Companions } from './beside'
import { coarsen } from './coarsen'
import { readGltf } from './gltf'
import type { Beside, BesideSaid, ModelPicture, ModelRefusal } from './index'
import { MODEL_LIMITS } from './limits'
import { beginsObj, readObj } from './obj'
import { paintBody } from './paint'
import { beginsPly, readPly } from './ply'
import { readStl } from './stl'
import { bodyOfStored, writeStored } from './stored'
import type { FileRead, Reading, StoodModel } from './stored'
import { readThreeMf } from './threemf'
import { beginsAsZip } from './zip'

/** What the page asks, under the number of the ask. */
export type Ask = { n: number; ask: 'read'; file: Blob; beside?: readonly Beside[] } | { n: number; ask: 'picture'; stored: Uint8Array }

/** A file that gave no model: why, and how many triangles it has where that is the reason. */
export interface Refused {
  why: ModelRefusal
  had?: number
}

/** What the worker answers, under the number it was asked. */
export type Answer = ({ n: number; ask: 'read' } & ({ stored: Uint8Array } | Refused) & BesideSaid) | { n: number; ask: 'picture'; picture: ModelPicture | null }

/** What the worker says in place of listening, where it could not close a road out of itself: this browser reads no file here. */
export type NotSealed = 'not-sealed'

/** A model that is read: as it is where it is small enough to keep, else made coarser. */
function keepable(model: StoodModel): StoodModel | Refused {
  if (model.corners.length / 9 <= MODEL_LIMITS.trianglesKept) return model
  const coarse = coarsen(model)
  if (coarse.ok) return coarse.model
  return coarse.why === 'too-fine' ? { why: 'too-fine', had: model.had } : { why: 'empty' }
}

/**
 * What the reader of the form whose mark a file begins with made of it; null where it begins with no mark.
 * `beside`: where a glTF looks for a file of its bytes. `reading`: where the reader says that it is past the
 * file's head.
 */
async function readByMark(file: Blob, beside: Companions, reading: Reading): Promise<FileRead | null> {
  if (await beginsAmf(file)) return readAmf(file, reading)
  if (await beginsAsZip(file)) return readThreeMf(file, reading)
  if (await beginsPly(file)) return readPly(file, reading)
  return readGltf(file, beside, reading)
}

/**
 * The reader a file goes to. The order is the rule, a sentence a form.
 * A file that is XML whose outermost element is `amf`, or a zip whose first entry is named as an AMF is, is an AMF's.
 * Any other file that begins with the mark of a zip is a 3MF's.
 * One that begins `ply` and the end of a line is a PLY's.
 * One that begins `glTF`, or with the brace that JSON begins with, is a GLB's or a glTF's.
 * One whose first lines each begin with one of the 39 words of an OBJ that obj.ts lists is an OBJ's: no file that begins
 * with a mark reads so.
 * Whatever is left is an STL's, and so is a file that the reader of its mark refused at its head: a binary STL has
 * no mark, and a program may write anything into its first 80 bytes, the mark of another form too. Where both
 * refuse, the first reader's word stands.
 * A file that the reader of its mark refused past its head is of that form, damaged: its word stands and no other
 * reader is asked, whatever the file's bytes would count as.
 */
async function readOf(file: Blob, beside: Companions): Promise<FileRead> {
  const reading: Reading = { pastHead: false }
  const marked = await readByMark(file, beside, reading)
  if (marked && (marked.ok || reading.pastHead)) return marked
  if (await beginsObj(file)) return readObj(file, beside)
  const stl = await readStl(file)
  return stl.ok || !marked ? stl : marked
}

/** What a file gave. `beside`: where its reader may look for a file that it names. */
async function made(file: Blob, beside: Companions): Promise<{ stored: Uint8Array } | Refused> {
  const told = await readOf(file, beside)
  if (!told.ok) return told.had === undefined ? { why: told.why } : { why: told.why, had: told.had }
  const model = keepable(told.model)
  return 'why' in model ? model : { stored: writeStored(model) }
}

/** Reads a file, and says with what it gave what became of the files that came beside it. */
async function read(file: Blob, beside: readonly Beside[] = []): Promise<({ stored: Uint8Array } | Refused) & BesideSaid> {
  const companions = new Companions(beside, MODEL_LIMITS.bytesRead - file.size)
  const gave = await made(file, companions)
  const { took, ...names } = companions.said()
  // A file that gave no model took none: what was handed out of the files beside it made nothing, and each stays what it was in its drop.
  return 'why' in gave ? { ...gave, ...names } : { ...gave, ...names, ...(took ? { took } : {}) }
}

function picture(stored: Uint8Array): ModelPicture | null {
  const body = bodyOfStored(stored)
  return body ? paintBody(body).picture : null
}

/** Answers one ask. It never throws: a file that cannot be read to its end has failed, a form that cannot be painted has no picture. */
export async function answerTo(ask: Ask): Promise<Answer> {
  try {
    return ask.ask === 'read' ? { n: ask.n, ask: 'read', ...(await read(ask.file, ask.beside)) } : { n: ask.n, ask: 'picture', picture: picture(ask.stored) }
  } catch {
    return ask.ask === 'read' ? { n: ask.n, ask: 'read', why: 'failed' } : { n: ask.n, ask: 'picture', picture: null }
  }
}

/** The buffers of an answer that are handed over to the page and not copied. */
export function handedOver(answer: Answer): ArrayBuffer[] {
  if ('stored' in answer) return [answer.stored.buffer as ArrayBuffer]
  return 'picture' in answer && answer.picture ? [answer.picture.rgba.buffer as ArrayBuffer] : []
}
