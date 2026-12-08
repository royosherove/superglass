import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import type { Camera, Ray } from 'three'
import { IN_FRONT } from '../handles/HitArea'
import { ARROW_HEAD, ARROW_HEAD_RADIUS, AXIS_FROM, AXIS_TO, PRIORITY } from '../handles/metrics'
import { onNameOrRing, plateUnder, rimAt } from './rimLayout'
import type { SeenLine, SeenPlate, StagePoint } from './rimLayout'

/**
 * How a plate at the rim is found by the pointer. A plate is drawn over everything, so it is also picked
 * before everything: a shape that stands between the camera and a plate (the 3D view, seen from behind the
 * shape the plate is tied to) must not swallow the press, and neither must the reach of a connector that runs
 * past it. So a plate answers the scene's ray test itself, on the stage as it is seen: "is the pointer within
 * my box?", and reports a hit nearer than anything real can be. The handles of a selection report nearer
 * still and keep the press where one stands on a plate, BUT FOR THE ARROWS THAT MOVE A SELECTED SHAPE (the
 * arrow that lifts it, the gizmo's two): "Go back" selects the very shape a plate stands beside, and a press
 * on the plate must not meet that shape's arrow instead. OF SUCH AN ARROW THE
 * HEAD WINS OVER THE LINK, AND THE LINK WINS ON ITS NAME AND ITS RING: the head is
 * what a person takes an arrow by, the name what a person presses a link by. An arrow whose head lies on a
 * name or a ring is drawn faint (`headsOnNames`), so that the eye is told whose the place is.
 */

/** In front of anything a real ray test can return (those distances are never negative), behind the handles of a selection. */
export const PLATE_AHEAD = -5e5

/**
 * In front of the arrows that move a selected shape as well, and of the faint handles ranked after them;
 * behind every other handle. A handle reports at `IN_FRONT` plus its rank and at most half a rank more
 * (crowding.ts `hitRank`).
 */
export const PLATE_OVER_ARROWS = IN_FRONT + PRIORITY.arrow - 0.25

/**
 * How near the press object of the rim arrow `key` reports for a point of the stage; null where the point is
 * on nothing of that arrow. Its plate and its shaft have the press over an arrow that moves a selected shape,
 * which keeps what they leave free of it AND ITS HEAD wherever that does not lie on the plate's name or ring
 * (there the answer is behind every handle, and the arrow takes the press). Its line on to a shape ends at that shape, where the shape's own
 * arrows stand: along it every handle keeps the press. Where a plate and a line are both under the point,
 * the plate has it.
 */
export function rimAhead(seen: { plates: readonly SeenPlate[]; lines: readonly SeenLine[]; heads: readonly SeenHead[] }, key: string, at: StagePoint): number | null {
  const { plate, line } = rimAt(seen, at.x, at.y)
  if ((plate ?? line)?.key !== key) return null
  if (line?.part === 'tie') return PLATE_AHEAD
  // The name and the ring keep the press; everywhere else on the link the head of an arrow has it.
  const linksOwn = plate !== null && onNameOrRing(plate, at.x)
  return !linksOwn && headUnder(seen.heads, at) ? PLATE_AHEAD : PLATE_OVER_ARROWS
}

/** The head of an arrow that moves a selected shape, as it is seen: a line in pixels of the stage, from where its shaft ends to its tip. */
export interface SeenHead {
  /** Its handle's id (handles/handleStore.ts). */
  id: string
  ax: number
  ay: number
  bx: number
  by: number
}

/** The arrows a selected shape is moved by, by their handles' ids: the one that lifts it and the gizmo's two (handles/MoveGizmo.tsx). */
const MOVES_A_SHAPE: readonly string[] = ['lift', 'axis:x', 'axis:z']
/** How much of such an arrow, from its tip back, is its head. */
const HEAD_SHARE = ARROW_HEAD / (AXIS_TO + ARROW_HEAD - AXIS_FROM)

/**
 * The heads of the arrows that move a selected shape, from the handles as they stand on the page
 * (`visibleHandles` of handles/registry.ts: an arrow's two ends); `origin` is the stage's top left-hand corner
 * on the page.
 */
export function arrowHeads(handles: ReadonlyArray<{ entry: { id: string }; ends: ReadonlyArray<StagePoint> }>, origin: StagePoint): SeenHead[] {
  const heads: SeenHead[] = []
  for (const { entry, ends } of handles) {
    if (!MOVES_A_SHAPE.includes(entry.id) || ends.length < 2) continue
    const [foot, tip] = ends
    const bx = tip.x - origin.x
    const by = tip.y - origin.y
    heads.push({ id: entry.id, ax: bx + (foot.x - tip.x) * HEAD_SHARE, ay: by + (foot.y - tip.y) * HEAD_SHARE, bx, by })
  }
  return heads
}

/** A point of a head, by how far along it lies from where the shaft ends (0) to the tip (1). */
function alongHead(head: SeenHead, share: number): StagePoint {
  return { x: head.ax + (head.bx - head.ax) * share, y: head.ay + (head.by - head.ay) * share }
}

/** The head a point of the stage is on, as wide as it is drawn; or null. */
export function headUnder(heads: readonly SeenHead[], at: StagePoint): SeenHead | null {
  for (const head of heads) {
    const dx = head.bx - head.ax
    const dy = head.by - head.ay
    const length = dx * dx + dy * dy
    const nearest = alongHead(head, length === 0 ? 0 : Math.max(0, Math.min(1, ((at.x - head.ax) * dx + (at.y - head.ay) * dy) / length)))
    if (Math.hypot(at.x - nearest.x, at.y - nearest.y) <= ARROW_HEAD_RADIUS) return head
  }
  return null
}

/** The arrows whose head lies on the name or the ring of a plate, by their handles' ids: the link has the press there. */
export function headsOnNames(heads: readonly SeenHead[], plates: readonly SeenPlate[]): string[] {
  const onName = (at: StagePoint): boolean => {
    const plate = plateUnder(plates, at.x, at.y)
    return plate !== null && onNameOrRing(plate, at.x)
  }
  // Its middle or its tip: a head that only touches a plate's edge is taken by the rest of itself.
  return heads.filter((head) => [0.5, 1].some((share) => onName(alongHead(head, share)))).map((head) => head.id)
}

const along = new Vector3()
const sight = new Vector3()
const gap = new Vector3()

/** Where a pointer's ray is on the stage as this camera sees it: pixels, y down. */
export function rayOnStage(ray: Ray, camera: Camera, size: { width: number; height: number }): StagePoint {
  // Any point of the ray in front of the camera is seen where the pointer is.
  along.copy(ray.origin).addScaledVector(ray.direction, 10).project(camera)
  return { x: ((along.x + 1) / 2) * size.width, y: ((1 - along.y) / 2) * size.height }
}

/** The plate a pointer's ray is on, among the plates where they were last drawn; null when it is on none. */
export function plateOnRay(ray: Ray, camera: Camera, size: { width: number; height: number }, seen: readonly SeenPlate[]): SeenPlate | null {
  const at = rayOnStage(ray, camera, size)
  return plateUnder(seen, at.x, at.y)
}

/** Screen pixels a unit of the diagram at a point of the stage, for the camera as it is. */
export function pixelsAt(camera: Camera, at: { x: number; y: number; z: number }, viewportHeight: number): number {
  if (camera instanceof PerspectiveCamera) {
    const distance = gap.set(at.x, at.y, at.z).sub(camera.position).dot(camera.getWorldDirection(sight))
    return viewportHeight / (2 * Math.max(distance, 1e-3) * Math.tan(MathUtils.degToRad(camera.fov) / 2))
  }
  return (camera as Camera & { zoom: number }).zoom
}
