import { Matrix4, Vector3 } from 'three'
import type { Camera } from 'three'
import { stageFrame } from '../factory/frame'
import type { Box } from '../factory/plateLayout'
import { textBoxes } from '../factory/stageText'
import { signAt, waitCardBox } from '../factory/waitSource'
import { ROOM_NAME_AIR_PX, WORK_MARK_TELLS, WORK_NAME_OUTLINE_PX, WORK_RING_PX } from './constants'
import { namesKeptOff, readNamesKeptOff } from './offNames'
import { holdsAnotherName, ownName } from './ownName'
import { drawGround, ringPoints } from './ring'
import type { RingMesh } from './ring'

/**
 * A shape with work in hand always wears a mark a person can tell, at every zoom: even in a large diagram
 * seen from far out it is easy to see which shape is working.
 *
 * The mark is the ring, and the ring is not drawn where a readable name stands (offNames.ts); what is printed
 * on the stage after it (a line under a shape, the sign of a wait and its card, the caption) lies over it, and
 * in the 3D view the shape itself stands in front of the far side of it. Far zoomed out the
 * names keep their size while the shapes shrink: a name as wide as six shapes stands where the band runs, and
 * the band is cut away, down to nothing. THE ONE RULE of what the shape wears then is said below, once
 * (`workMark`, and `nameOutlined` with it): where less than half of the ring's circuit is left to see, the shape's
 * own ground, the top of it inside its outline, is washed in the ring's colour and beats as the ring beats, with
 * what is left of the ring round it. The wash keeps off the names as the ring does; only where less than half of
 * the ground itself is left (a neighbour's name stands on the working shape) is the wash drawn whole: without it
 * the shape would wear nothing at all. THE GROUND IS DRAWN UNDER EVERY NAME'S LETTERS (`WORK_WASH_ORDER`):
 * a name that stands on the working shape is read on the green as it is read on the shape.
 *
 * Far out that ground is as small as the shape, and the shape's own readable name, which keeps its size, wears
 * an outline in the ring's colour (ownName.ts says where that name stands).
 *
 * Decided for each ring of work as it is drawn, from where the camera puts its shape and where the names stand
 * in that drawing: on the stage, in a single picture and in an exported film alike. No name moves or is lost for
 * it: nothing here is told to the names.
 */

/** What tells that a shape is at work: its ring; its ring and its own ground, washed where no name stands; or that ground whole. */
export type WorkMark = 'ring' | 'ground' | 'groundWhole'

/**
 * THE ONE RULE of what a shape with work in hand wears, in its two sentences; no other place says it.
 *
 * The first, the mark: the ring where at least half of its circuit is left to see; else the shape's own ground,
 * washed where no name stands; and that ground whole where the names leave less than half of it. `ringLeft`: the
 * share of the ring's circuit that nothing printed stands on, 0 to 1; `groundLeft`: the share of the shape's own
 * ground that no name stands on, asked only where the ring does not tell.
 */
export function workMark(ringLeft: number, groundLeft: () => number): WorkMark {
  if (ringLeft >= WORK_MARK_TELLS) return 'ring'
  return groundLeft() >= WORK_MARK_TELLS ? 'ground' : 'groundWhole'
}

/**
 * The second, the outline: with its ground the shape's own readable name wears an outline where that ground is
 * less than `WORK_NAME_OUTLINE_PX.small` pixels of the stage across, no other name stands inside the outline
 * (`holdsAnother`) and at least half of the outline is left to see beside the other names (`left`, 0 to 1): as
 * much as tells a ring. Both are asked only where the ground is that small.
 */
export function nameOutlined(mark: WorkMark, across: number, left: () => number, holdsAnother: () => boolean): boolean {
  return mark !== 'ring' && across < WORK_NAME_OUTLINE_PX.small && !holdsAnother() && left() >= WORK_MARK_TELLS
}

/** A point of the stage, in its pixels, y down. */
export interface StagePoint {
  x: number
  y: number
}

/** How many points of a circuit are asked about: every 7.5 degrees of a round one. */
const CIRCUIT_POINTS = 48

/**
 * Walks a closed outline as the stage shows it, the first `n` of its points: `visit` is given `CIRCUIT_POINTS`
 * points spread evenly along it, each `out` pixels outside it. None for an outline that is no outline on the
 * stage (fewer than three points, or all of them on one pixel).
 */
function along(outline: readonly StagePoint[], n: number, out: number, visit: (x: number, y: number) => void): void {
  let length = 0
  let area = 0
  for (let k = 0; k < n; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % n]
    length += Math.hypot(b.x - a.x, b.y - a.y)
    area += a.x * b.y - b.x * a.y
  }
  if (n < 3 || !(length > 1e-6)) return
  // Outside is on the right of the way an outline runs that goes round with the clock on the stage, and on the left of one that goes against it.
  const side = area < 0 ? -1 : 1
  const step = length / CIRCUIT_POINTS
  let next = step / 2
  let walked = 0
  for (let k = 0; k < n; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % n]
    const run = Math.hypot(b.x - a.x, b.y - a.y)
    for (; run > 0 && next <= walked + run; next += step) {
      const t = (next - walked) / run
      visit(a.x + (b.x - a.x) * t + ((b.y - a.y) / run) * side * out, a.y + (b.y - a.y) * t - ((b.x - a.x) / run) * side * out)
    }
    walked += run
  }
}

/** Says whether something stands on a point of the stage that a ring of work is not seen under. */
export type Printed = (x: number, y: number) => boolean

/**
 * The share of a ring's circuit that is left to see, 0 to 1: of the points along the outline of its shape as the
 * stage shows it (the first `n` of `outline`), `out` pixels outside it, those that nothing is printed on. 1 for
 * an outline that is no outline on the stage.
 */
export function circuitLeft(outline: readonly StagePoint[], n: number, out: number, printed: Printed): number {
  let asked = 0
  let clear = 0
  along(outline, n, out, (x, y) => {
    asked++
    if (!printed(x, y)) clear++
  })
  return asked === 0 ? 1 : clear / asked
}

/** How far from its middle towards its outline the ground of a shape is asked about. */
const GROUND_RINGS = [0.3, 0.6, 0.9] as const

/** The share of a shape's own ground that is left to see: as `circuitLeft`, of points spread over the inside of an outline with no dent. */
export function groundLeft(outline: readonly StagePoint[], n: number, printed: Printed): number {
  let mx = 0
  let my = 0
  for (let k = 0; k < n; k++) {
    mx += outline[k].x / n
    my += outline[k].y / n
  }
  let asked = 0
  let clear = 0
  along(outline, n, 0, (x, y) => {
    for (const share of GROUND_RINGS) {
      asked++
      if (!printed(mx + (x - mx) * share, my + (y - my) * share)) clear++
    }
  })
  return asked === 0 ? 1 : clear / asked
}

/** Whether a point of the stage lies inside an outline with no dent, the first `n` points of it, whichever way it runs. */
export function insideOutline(outline: readonly StagePoint[], n: number, x: number, y: number): boolean {
  let side = 0
  for (let k = 0; k < n; k++) {
    const a = outline[k]
    const b = outline[(k + 1) % n]
    const turn = (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
    if (turn === 0) continue
    if (side !== 0 && turn > 0 !== side > 0) return false
    side = turn
  }
  return n >= 3
}

const toClip = new Matrix4()
const point = new Vector3()
/**
 * The two lines of the ring in hand as the stage shows them, one pair of lists for every ring, grown as the
 * longest line asks: where the band runs round, at the foot of the shape, and where the shape's own ground ends,
 * at the top of it.
 */
const foot: StagePoint[] = []
const roof: StagePoint[] = []
let points = 0

/**
 * Reads both lines of a ring as the camera shows them, in pixels of the stage (`ringGeometry`: the band's
 * vertices are two for each point, the ground's follow them, one for each).
 */
function readLines(ring: RingMesh, camera: Camera): void {
  toClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(ring.matrixWorld)
  const at = ring.geometry.getAttribute('position')
  points = ringPoints(ring)
  for (const [line, first, each] of [[foot, 0, 2], [roof, 2 * points, 1]] as const) {
    while (line.length < points) line.push({ x: 0, y: 0 })
    for (let k = 0; k < points; k++) {
      point.fromBufferAttribute(at, first + each * k).applyMatrix4(toClip)
      line[k].x = ((point.x + 1) / 2) * stageFrame.width
      line[k].y = ((1 - point.y) / 2) * stageFrame.height
    }
  }
}

/** Whether a box holds a point of the stage, taken `ROOM_NAME_AIR_PX` larger all round: the air a ring keeps from a name. */
function boxHolds(box: Box, x: number, y: number): boolean {
  return x > box.x - ROOM_NAME_AIR_PX && y > box.y - ROOM_NAME_AIR_PX && x < box.x + box.width + ROOM_NAME_AIR_PX && y < box.y + box.height + ROOM_NAME_AIR_PX
}

/** How far up the shape's body, from its foot (0) to its top (1), a point is asked about. */
const BODY_LEVELS = [0.25, 0.5, 0.75, 1] as const

/**
 * Whether the body of the shape in hand stands in front of a point of the stage: the ring lies at the foot of
 * it, and in the 3D view the body rises in front of the band's far side. The body is its foot carried up to its
 * top; in the flat view the two are one outline and the band is all outside it.
 */
function behindBody(x: number, y: number): boolean {
  const dx = roof[0].x - foot[0].x
  const dy = roof[0].y - foot[0].y
  return BODY_LEVELS.some((level) => insideOutline(foot, points, x - dx * level, y - dy * level))
}

/**
 * What a ring of work is not seen under in the drawing about to be made: everything of the stage's book (the
 * names, which the ring keeps off, and the lines, cards and caption drawn over it), the signs of waits and the
 * card of a wait; and the shape's own body.
 */
const unseen: Printed = (x, y) => {
  const card = waitCardBox()
  return textBoxes().some((box) => boxHolds(box, x, y)) || signAt(x, y) !== null || (card !== null && boxHolds(card, x, y)) || behindBody(x, y)
}

/** Where a readable name stands, with its air: what the ring and the wash keep off (offNames.ts). */
const onNames: Printed = (x, y) => {
  const boxes = namesKeptOff.boxes.value
  for (let k = 0; k < namesKeptOff.count.value; k++) if (x > boxes[k].x && y > boxes[k].y && x < boxes[k].z && y < boxes[k].w) return true
  return false
}

/** The four corners of the name in hand, one list for every ring. */
const corners: StagePoint[] = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]

/** The share of the outline round a name that is left to see: it gives way to every other name, as the ring does. */
function outlineLeft(name: Box): number {
  const [right, bottom] = [name.x + name.width, name.y + name.height]
  corners[0].x = corners[3].x = name.x
  corners[1].x = corners[2].x = right
  corners[0].y = corners[1].y = name.y
  corners[2].y = corners[3].y = bottom
  return circuitLeft(corners, corners.length, WORK_NAME_OUTLINE_PX.gap + WORK_NAME_OUTLINE_PX.foot / 2, onNames)
}

/** How many pixels of the stage the shape's own ground measures across, on its longer side. */
function groundAcross(): number {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let k = 0; k < points; k++) {
    left = Math.min(left, roof[k].x)
    right = Math.max(right, roof[k].x)
    top = Math.min(top, roof[k].y)
    bottom = Math.max(bottom, roof[k].y)
  }
  return Math.max(right - left, bottom - top)
}

/**
 * Has a ring of work draw what tells its shape in the drawing about to be made: the band alone, or the shape's
 * own ground with it (`workMark`), and with a ground that is small the outline round the shape's own name
 * (`nameOutlined`). What it decided is left on the mesh for whoever looks (`userData.mark`; `userData.left`: the
 * share of the circuit that is left to see; `userData.named`: the box of the name that wears the outline, or null).
 */
export function markOnShape(ring: RingMesh, camera: Camera): void {
  readNamesKeptOff()
  // Asked a little outside the band's inner edge, where it runs at the foot of a beat: the answer does not go with the beat.
  readLines(ring, camera)
  const left = circuitLeft(foot, points, ring.material.uniforms.inner.value + WORK_RING_PX.foot / 2, unseen)
  const mark = workMark(left, () => groundLeft(roof, points, onNames))
  const name = mark === 'ring' ? null : ownName(ring)
  const named = name !== null && nameOutlined(mark, groundAcross(), () => outlineLeft(name), () => holdsAnotherName(name)) ? name : null
  drawGround(ring, mark !== 'ring', mark === 'groundWhole', named)
  ring.userData.mark = mark
  ring.userData.left = left
  ring.userData.named = named
}
