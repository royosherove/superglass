import type { Camera, OrthographicCamera } from 'three'
import type { FileTable } from '../../files/table'
import { fromPathEnd, headInSight } from '../../geometry/lineOfSight'
import type { PathEnd, Standing } from '../../geometry/lineOfSight'
import { normalize, sub } from '../../geometry/path'
import type { MeasuredPath } from '../../geometry/path'
import { standingBody } from '../../geometry/standingBody'
import { endAttachOver } from '../../model/geometry'
import type { NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { shapeOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import type { HeadPlacement } from './layout'

/**
 * Where an arrowhead is drawn in the 3D view. A line that comes to the far side of its shape ends behind it, and
 * its head with it: that head stands on its line where the shape stops hiding it, so that its tip touches the
 * shape as the eye sees it. The line, its end and the flat view stay as they are.
 */

/** A head back on its line: the place of its tip and the way it points. */
export interface HeadPlaced {
  at: Vec3
  direction: Vec3
}

/** Far enough from a drawing that a parallel camera sees every place of it from one way. */
const FAR = 1e6

/** The way from a place to the eye of a camera. */
export function towardEye(camera: Camera): (at: Vec3) => Vec3 {
  const pose = camera.matrixWorld.elements
  if ((camera as OrthographicCamera).isOrthographicCamera === true) {
    const way = { x: pose[8] * FAR, y: pose[9] * FAR, z: pose[10] * FAR }
    return () => way
  }
  return (at) => ({ x: pose[12] - at.x, y: pose[13] - at.y, z: pose[14] - at.z })
}

/** What stands before a head: the body of the shape that it points at, with its foot at the height of that shape. */
function bodyAt(head: HeadPlacement, shape: NodeItem, rise: Parameters<typeof endAttachOver>[2], files: FileTable | undefined): Standing | null {
  return standingBody(shape, head.at.y - endAttachOver(0, shape, rise), files)
}

const endOfPath = (head: HeadPlacement): PathEnd => (head.of?.end === 'source' ? 'start' : 'end')

/** Where a head of `length` is drawn that stands `back` from its end on its line. */
export function headOnLine(head: HeadPlacement, path: MeasuredPath, length: number, back: number): HeadPlaced {
  const at = fromPathEnd(path, endOfPath(head), back)
  return { at, direction: normalize(sub(at, fromPathEnd(path, endOfPath(head), back + length)), head.direction) }
}

/** What a head was placed by, and how far from its end it stands: worked out again only where one of them turned. */
export interface HeadKept {
  /** The head, its line and its shape. */
  by: readonly unknown[]
  body: Standing | null
  /** Its length and the pose of the camera. */
  seenBy: readonly number[]
  back: number
}

const same = (a: readonly unknown[], b: readonly unknown[]): boolean => a.every((was, i) => was === b[i])

/** How far from its end a head stands for this camera, with the shape that the stage draws there now. The same answer object for as long as nothing it reads has turned. */
export function headPlaced(head: HeadPlacement, path: MeasuredPath, length: number, camera: Camera, kept: HeadKept | null): HeadKept {
  const { doc } = useDoc.getState()
  const end = head.of && doc.edges[head.of.edge]?.[head.of.end]
  const node = end && doc.nodes[end.nodeId]
  const shape = node && shapeOnStage(doc, node)
  const by = [head, path, end, shape, doc.files]
  const pose = camera.matrixWorld.elements
  const seenBy = [length, pose[8], pose[9], pose[10], pose[12], pose[13], pose[14]]
  const still = kept !== null && same(kept.by, by)
  if (still && same(kept.seenBy, seenBy)) return kept
  const body = still ? kept.body : shape ? bodyAt(head, shape, end, doc.files) : null
  return { by: still ? kept.by : by, body, seenBy, back: body ? headInSight(path, endOfPath(head), length, body, towardEye(camera)) : 0 }
}

/** A head on its way to another place of its line covers most of the way in this many seconds. */
const SLIDE_SECONDS = 0.08
/** The canvas draws on demand: the first frame after a rest reports the whole rest as its time. */
const LONGEST_FRAME = 1 / 30
/** A head follows its place at once by this part of its length in one frame: a slow turn of the view asks for less. */
const AT_ONCE = 0.25

/**
 * How far from its end a head is drawn in this frame, `seconds` after the last one, where it was drawn at `drawn`
 * and belongs at `back`. Where its line comes out from behind the shape in two places, its place goes from one to
 * the other between two frames; the head slides there along the line.
 */
export function slideHead(drawn: number, back: number, length: number, seconds: number): number {
  const way = back - drawn
  const step = Math.max(AT_ONCE * length, Math.abs(way) * (1 - Math.exp(-Math.min(seconds, LONGEST_FRAME) / SLIDE_SECONDS)))
  return Math.abs(way) <= step ? back : drawn + Math.sign(way) * step
}

/** Whether things may move on the stage by themselves: not while a picture or a film is taken, nor for whoever asks for less motion. */
export function headsMaySlide(): boolean {
  return !useUI.getState().exporting && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
}
