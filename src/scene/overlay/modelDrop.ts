import { coarserWords, coloursNamedTwiceWords, keptAsFileWords, notAddedWords, oneColourWords, readingWords, readWithWords, refusalNamed } from '../../drop/modelWords'
import { FILE_SHAPE } from '../../drop/plan'
import { shapeNameOf } from '../../drop/words'
import { FILE_LIMITS } from '../../files/limits'
import { entry } from '../../files/table'
import type { FileSolid } from '../../files/table'
import type { ID, Vec2 } from '../../model/types'
import { useRemote } from '../../remote/status'
import { readModelFile } from '../../solid/model'
import type { ModelRead } from '../../solid/model'
import { baseOf, boxOfModel } from '../../solid/solid'
import { useUI } from '../../store/uiStore'
import { arrivalOver, modelArrives } from '../nodes/modelsHeld'
import { notify } from './notify'
import { addFileShape, standOnEntry, storeForShape } from './storedDrop'
import type { OfDrop } from './storedDrop'

/**
 * A dropped 3D model that becomes a shape which stands. The file is read once, in a worker (src/solid/model).
 * What goes to the drawing's store is Superglass's own small form of the model and never the file as it came, and
 * the shape and the entry it names are laid in one undo step. A file that gives no model says its own reason: it
 * is kept as a file where the store can hold the file, and where it cannot, nothing is added.
 * Fetched, with the reader, when the first model is let go.
 */

/** What a dropped model became: its shape, or null where nothing was added (the reason was said), and what its sentence adds. */
export interface ModelDropped {
  id: ID | null
  said?: string
  /** The files of its drop that the model read as parts of itself: none of them is a shape of its own. */
  took: File[]
}

/** Where a shape that is about to be made is aimed, by how wide it will be. */
type Aim = (width?: number) => Vec2

/** Takes a sentence that is still up away: what it said is over. */
function unsay(message: string): void {
  const ui = useUI.getState()
  const up = ui.toasts.find((toast) => toast.message === message)
  if (up) ui.dismissToast(up.id)
}

/** Whether the drawing's store can hold a file of this size as it came: the server's bound on one file, or with none what a drawing keeps inside. */
function storeHolds(bytes: number): boolean {
  return bytes <= (useRemote.getState().connected ? FILE_LIMITS.file : FILE_LIMITS.inside)
}

/** The old road, for a file that gave no model: a file shape with the model's own reason, or the reason alone where the store cannot hold the file. */
async function asFile(file: File, aim: Aim | undefined, refused: Extract<ModelRead, { ok: false }>, drop: OfDrop | undefined): Promise<ModelDropped> {
  // The file that the model asked for and did not get: one whose name two of the dropped files have, or one that did not come.
  const asked = (refused.why === 'named-twice' ? refused.twice : refused.missed)?.[0]
  if (!storeHolds(file.size)) {
    notify(notAddedWords(file.name, refused.why, refused.had, asked), 'error')
    return { id: null, took: [] }
  }
  return { id: await addFileShape(file, aim?.(FILE_SHAPE.width), drop), said: keptAsFileWords(refused.why, refused.had, asked), took: [] }
}

/**
 * Reads a dropped model and stands it as a shape, selected: says at once that it is being read, stores the form,
 * and lays the entry and the shape that names it in one undo step. `dropped`: the files of its drop, itself among
 * them: the others are the only place where a file that the model names is looked for. `drop`: the drop it is
 * of, which says what the store refused of many of its files.
 */
export async function addModelShape(file: File, aim: Aim | undefined, dropped: readonly File[] = [], drop?: OfDrop): Promise<ModelDropped> {
  const reading = readingWords(file.name)
  notify(reading)
  // The list is made as the model is read and let go with it: a drop of many models holds one at a time.
  const beside = dropped.filter((one) => one !== file)
  const read = await readModelFile(file, { beside: beside.map((one) => ({ name: one.name, file: one })) }).finally(() => unsay(reading))
  if (!read.ok) return asFile(file, aim, { ...read, why: refusalNamed(file.name, read.why) }, drop)
  const stored = await storeForShape(new Blob([read.stored as Uint8Array<ArrayBuffer>]), `${file.name}.solid`, drop, file.name)
  if (stored === null) return { id: null, took: [] }
  const solid: FileSolid = { triangles: read.triangles, box: read.box, ...(read.plain ? { plain: true } : {}) }
  const model = entry(stored.name, stored, { data: stored.data, solid })
  const size = baseOf(boxOfModel(solid))
  // The stage reads the form the page has in hand, by the road it reads a stored one.
  modelArrives(model.hash, read.stored)
  const id = standOnEntry('form', file.name, model, { label: shapeNameOf(file.name, 'Model'), size }, aim?.(size.width), 'art')
  arrivalOver(model.hash)
  const took = (read.took ?? []).map((at) => beside[at])
  const said = [
    ...(read.had > read.triangles ? [coarserWords(read.had, read.triangles)] : []),
    ...(took.length > 0 ? [readWithWords(took.map((part) => part.name))] : []),
    ...(read.plain && read.twice ? [coloursNamedTwiceWords(read.twice[0])] : []),
    ...(read.plain && !read.twice && read.missed ? [oneColourWords(read.missed[0])] : []),
  ]
  return { id, said: said.length > 0 ? said.join(' ') : undefined, took }
}
