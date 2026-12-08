import { Matrix4, Vector3 } from 'three'
import type { Camera, Object3D } from 'three'
import { boxAcross } from '../../startEnd/flag/forms'
import { seenAt } from '../breakpoints/BreakMarks'
import type { Box } from '../factory/plateLayout'
import { signAcross } from '../factory/signRules'

/**
 * How large a flag is on the page. A flag is drawn at the drawing's own scale, read where its pole stands, as
 * the signs on a connector are (../factory/signRules.ts): at 100 per cent and nearer it has its table's size
 * (src/startEnd/flag/forms.ts); zoomed out it shrinks with its shape. It stays a flag, a pole and its cloth,
 * for as long as its shape is `FLAG_FROM` pixels across: `FLAG_LEAST` wide at the least, and then never more
 * than half as wide as its shape. On a smaller shape it is a plain mark, which never goes entirely: a sign's
 * least size remains.
 */

/** A flag is drawn as a flag where its shape is this many pixels across on the page, or more; under it, as a plain mark. */
const FLAG_FROM = 16
/** How many pixels across a flag that is drawn as a flag is at the least. */
const FLAG_LEAST = 8

/** Whether a flag is a plain mark on the page: its shape is too small there for a pole and a cloth to tell anything. A zone has no room of its own (`shape` is none) and is never that small. */
export function plainThere(shape: Box | undefined): boolean {
  return shape !== undefined && shape.width < FLAG_FROM
}

const level = new Vector3()
const beside = new Vector3()
const toContent = new Matrix4()

/**
 * How many pixels one unit of the drawing takes where a point of the stage's content is seen, for a thing that
 * faces the reader there, as a flag does; 0 where the point is not seen. In 3D it is taken at the point itself:
 * far from the camera it is less than near it.
 */
export function unitAt(at: Vector3, root: Object3D, camera: Camera, width: number, height: number): number {
  const here = seenAt(at, root, camera, width, height)
  // One unit along the way that is level and across the picture, among the stage's content.
  level.setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(toContent.copy(root.matrixWorld).invert())
  const there = seenAt(beside.copy(at).add(level), root, camera, width, height)
  return here && there ? Math.hypot(there.x - here.x, there.y - here.y) : 0
}

/**
 * The room a flag takes on the page where one unit of the drawing takes `unit` pixels: its table's box at that
 * scale, in whole pixels; never wider or taller than its shape is on the page (`shape`: none for a zone, which
 * holds other shapes); and never under a sign's least size. Zoomed out, a flag that is drawn as a flag is
 * `FLAG_LEAST` wide at the least and at most half as wide as its shape.
 */
export function roomOnPage(box: { width: number; height: number }, unit: number, shape: Box | undefined): { width: number; height: number } {
  const least = signAcross(box.width, 0)
  const fits = shape ? Math.floor(Math.min(shape.width, (shape.height * box.width) / box.height)) : box.width
  const scaled = Math.max(least, Math.min(signAcross(box.width, unit), fits))
  if (unit >= 1 || plainThere(shape)) return boxAcross(box, scaled)
  const half = shape ? Math.floor(shape.width / 2) : box.width
  return boxAcross(box, Math.min(Math.max(scaled, FLAG_LEAST), half))
}
