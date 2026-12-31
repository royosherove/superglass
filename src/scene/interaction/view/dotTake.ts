import * as THREE from 'three'
import { nodeBaseY, nodeTopY } from '../../../model/geometry'
import { visibleNodes } from '../../../model/layers'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../../model/types'
import type { Ray3 } from '../../handles/axisMath'
import { sightLine } from '../../handles/screenSpace'
import { DOT_GRAB_PX, DOT_GRAB_PX_COARSE, DOT_RADIUS_PX } from '../dots'
import type { DotSide } from '../dots'
import { standingHeight } from '../footprint'
import { pickNode } from '../pick'
import { nodeReacts } from '../reach'
import { dotsStepAside, useVisuals } from '../visuals'
import { placeDot } from './dotPlacement'
import { DOT_TIGHT_PX, dotOnText, textUnder } from './dotText'

/**
 * Whether a connection dot takes a ray: ONE test for a press on a dot at rest (ConnectionDots.tsx) and for a
 * connector's end that is carried to a dot (`findLanding` of the handles, through carry.ts), so that a dot holds
 * an end exactly where it can be pressed. The two part in two places. The face of another shape: at rest a dot
 * takes nothing there (`askDotAtRest`: a press, a hover and a drag on a shape's face are that shape's) and one
 * of which anything drawn is seen there is not offered at all (`dotOnAnotherShape`): what is drawn can be taken,
 * anywhere on its disc; a carried end is ruled by `findLanding`
 * (the middle of a neighbour has the end; its edge leaves the end to the dot it is on its way to). And the line
 * of a loop: at rest a dot is taken hold of there only on what is drawn of it, and beside that a click picks the
 * loop; a carried end lands on the dot as far as the dot reaches.
 */

/** Width of the ring in the stage's background colour that keeps a dot readable on top of anything. */
export const DOT_HALO_PX = 1.75

const COARSE_POINTER = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches === true
/** How close to a dot's centre the pointer in use takes hold of it, in pixels: a finger gets more than a mouse. */
export const GRAB_PX = COARSE_POINTER ? DOT_GRAB_PX_COARSE : DOT_GRAB_PX

/** The view a dot is asked for: the camera, the stage's size in pixels, and how far the dot reaches. */
export interface DotView {
  camera: THREE.Camera
  viewport: { width: number; height: number }
  grabPx: number
  /** For a dot at rest: whether a click where the pointer is would pick a loop. Asked only where the answer decides. */
  onLoopLine?: () => boolean
  /** For a dot at rest: whether the pointer is on the plate that a name is read on, where the press is the named shape's. */
  onName?: () => boolean
}

/** A dot whose reach a ray passes through. */
export interface DotAsked {
  /** The dot's centre, where it is drawn. */
  centre: THREE.Vector3
  /** How far from that centre the ray passes, and how far the dot reaches (world units). */
  distance: number
  reach: number
  /**
   * False where the dot gives way and takes nothing: on a piece of work of a run, which is what is pointed at
   * there, and on the text of a connector, which is drawn there and seen (dotText.ts); for a press also on the
   * face of another shape and, beside what is drawn of the dot, on the line of a loop (`askDotAtRest`).
   */
  takes: boolean
}

const sight = new THREE.Ray()
const middle = new THREE.Vector3()

/** The line the pointer is seen along, as three.js measures from it. */
function sightAlong(ray: Ray3): THREE.Ray {
  sight.origin.set(ray.origin.x, ray.origin.y, ray.origin.z)
  sight.direction.set(ray.direction.x, ray.direction.y, ray.direction.z).normalize()
  return sight
}

/**
 * True for a dot that takes nothing wherever it is pointed at: on a piece of work of a run the work is what is
 * pointed at, on an arrow that reaches an open diagram from outside the arrow is (`dotsStepAside`), and on the
 * middle of a connector's text the text is drawn and the dot is not (dotText.ts).
 */
function standsAside(doc: ArchDocument, node: NodeItem, centre: THREE.Vector3, scale: number, view: DotView): boolean {
  return (
    dotsStepAside(useVisuals.getState()) ||
    dotOnText(doc, centre, (DOT_RADIUS_PX + DOT_HALO_PX) * scale, view.camera, { nodeId: node.id, reach: view.grabPx * scale })
  )
}

/** The dot of `side` as `ray` meets it; null when the ray passes out of its reach. */
export function askDot(doc: ArchDocument, node: NodeItem, side: DotSide, ray: Ray3, view: DotView): DotAsked | null {
  const centre = new THREE.Vector3()
  const scale = placeDot(doc, node, side, view.camera, view.viewport, centre)
  const reach = view.grabPx * scale
  const distance = Math.sqrt(Math.max(0, sightAlong(ray).distanceSqToPoint(centre)))
  if (!(reach > 0 && distance <= reach)) return null
  const givesWay =
    standsAside(doc, node, centre, scale, view) ||
    // Over a text's plate a dot is taken hold of only on what is drawn of it.
    (distance > DOT_TIGHT_PX * scale && textUnder(doc, ray, view.camera))
  return { centre, distance, reach, takes: !givesWay }
}

/**
 * True where `ray` is on the face of a shape other than `node` that is there for the pointer. A zone is a
 * backdrop that shapes stand in (pick.ts): the dots of what stands in it are over it everywhere.
 */
function onAnotherShape(doc: ArchDocument, node: NodeItem, ray: Ray3): boolean {
  return pickNode(doc, ray, (other) => other.id !== node.id && other.kind !== 'zone' && nodeReacts(doc, other)) !== null
}

/**
 * The line `camera` sees a point of a dot along, begun level with the camera: what a pointer that stands on
 * that point is asked along.
 */
function sightThrough(camera: THREE.Camera, point: THREE.Vector3): Ray3 {
  const direction = sightLine(camera, point).clone()
  const behind = point.clone().sub(camera.position).dot(direction)
  return { origin: point.clone().addScaledVector(direction, -behind), direction }
}

/**
 * How many points round the rim of a dot are asked for another shape's face, beside its middle: 1.4 px apart, so
 * that the straight side of a face cannot pass between two of them and reach what is drawn of the dot.
 */
const RIM_POINTS = 24
const onRim = new THREE.Vector3()

/**
 * The lines `camera` sees what is drawn of a dot along: first the one through its middle at `centre`, then those
 * through the points of its rim. The dot is a disc of DOT_RADIUS_PX that faces the camera, `scale` world units a
 * pixel; its rim is asked one pixel further out (`DOT_TIGHT_PX`), because a pointer stands on whole pixels, up to
 * 0.71 px from the place it means, and the edge of a face is reckoned to a fraction of one.
 */
function sightsOf(centre: THREE.Vector3, scale: number, camera: THREE.Camera): Ray3[] {
  const sights = [sightThrough(camera, centre)]
  for (let i = 0; i < RIM_POINTS; i++) {
    const turn = (2 * Math.PI * i) / RIM_POINTS
    onRim.set(Math.cos(turn), Math.sin(turn), 0).applyQuaternion(camera.quaternion).multiplyScalar(DOT_TIGHT_PX * scale).add(centre)
    sights.push(sightThrough(camera, onRim))
  }
  return sights
}

const apart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/**
 * The shapes other than `node`, there for the pointer and no zone, that one of the lines of `sightsOf` could
 * meet: those whose box, taken as a ball, comes as near to the middle's line as the rim's lines run from it
 * (side by side in the flat view, widening with the distance in 3D). Asked once for a dot, so that its many
 * lines are asked of the few shapes beside it and not of every shape of the drawing.
 */
function shapesNear(doc: ArchDocument, node: NodeItem, [middle, ...rim]: Ray3[]): ReadonlySet<ID> {
  const begun = Math.max(...rim.map((sight) => apart(sight.origin, middle.origin)))
  const widening = Math.max(...rim.map((sight) => apart(sight.direction, middle.direction)))
  const near = new Set<ID>()
  for (const other of visibleNodes(doc)) {
    if (other.id === node.id || other.kind === 'zone' || !nodeReacts(doc, other)) continue
    const tall = standingHeight(other)
    // A flat shape is met as a thin slab (pick.ts): two units more than half its box covers that.
    const ball = Math.hypot(other.size.width, other.size.depth, tall) / 2 + 2
    const x = other.position.x - middle.origin.x
    const y = nodeBaseY(doc, other) + tall / 2 - middle.origin.y
    const z = other.position.z - middle.origin.z
    const away = Math.hypot(x, y, z)
    const along = x * middle.direction.x + y * middle.direction.y + z * middle.direction.z
    const beside = Math.sqrt(Math.max(0, away * away - along * along))
    if (beside <= ball + begun + (away + ball + begun) * widening) near.add(other.id)
  }
  return near
}

/**
 * True where anything drawn of a dot of `node` is seen on the face of another shape: its middle at `centre`, or
 * its rim (`sightsOf`). Such a dot is not offered at rest: it is not drawn (ConnectionDots.tsx) and takes nothing
 * (`askDotAtRest`), as a dot over the middle of a connector's text is not (dotText.ts, its rule 1). So a dot
 * that is seen can be taken anywhere on its disc, and no dot is seen on a neighbour's tile: one drawn there was
 * pressed for the neighbour, or the neighbour for it. The shape's other dots stay, and this one is asked anew in
 * every frame and at every press: it is back as soon as the whole of it stands clear (a zoom in, a move of
 * either shape).
 */
export function dotOnAnotherShape(doc: ArchDocument, node: NodeItem, centre: THREE.Vector3, scale: number, camera: THREE.Camera): boolean {
  const sights = sightsOf(centre, scale, camera)
  const near = shapesNear(doc, node, sights)
  return near.size > 0 && sights.some((sight) => pickNode(doc, sight, (other) => near.has(other.id)) !== null)
}

/**
 * The dot of `side` as the pointer meets it at rest, for a press and for what is under the pointer: `askDot`,
 * but for the face of another shape. A dot stands 14 px outside its shape, so where shapes stand close and
 * small on the screen it lies on the neighbour, or reaches onto it. With anything drawn of it on a face it is
 * not offered and takes nothing anywhere (`dotOnAnotherShape`). A dot that is offered is drawn whole on no face
 * and takes a press anywhere on its disc; its reach is wider than its disc, and where the pointer is on a
 * neighbour's face within that reach the dot takes nothing: a press is the neighbour's (a click selects it, a
 * drag moves it, a press twice opens its text) and adds no shape nobody asked for. So it is on the line of a
 * loop (`DotView.onLoopLine`): a loop may run through a dot, and there the dot is taken hold of only on what is
 * drawn of it (`DOT_TIGHT_PX`, as over a text's plate); beside that the press is the stage's, where a click
 * picks the loop. On the plate that a name is read on it takes nothing (`DotView.onName`): the press is the
 * named shape's, and a dot whose middle lies on one is not drawn (ConnectionDots.tsx).
 */
export function askDotAtRest(doc: ArchDocument, node: NodeItem, side: DotSide, ray: Ray3, view: DotView): DotAsked | null {
  const asked = askDot(doc, node, side, ray, view)
  if (!asked?.takes) return asked
  const scale = asked.reach / view.grabPx
  const givesWay =
    onAnotherShape(doc, node, ray) ||
    dotOnAnotherShape(doc, node, asked.centre, scale, view.camera) ||
    (asked.distance > DOT_TIGHT_PX * scale && view.onLoopLine?.() === true) ||
    view.onName?.() === true
  return givesWay ? { ...asked, takes: false } : asked
}

/**
 * True while `ray` is on its way from a shape to its dot of `side`: within the dot's reach of the straight
 * line, as it is seen, from the middle of the shape's top face to the dot where it is drawn. The dot's own reach
 * is the end of that way. A pointer that leaves a shape for one of its dots goes along it, past whatever stands
 * close; beside it the pointer is going somewhere else. No way leads to a dot that takes nothing.
 */
export function onWayToDot(doc: ArchDocument, node: NodeItem, side: DotSide, ray: Ray3, view: DotView): boolean {
  const centre = new THREE.Vector3()
  const scale = placeDot(doc, node, side, view.camera, view.viewport, centre)
  const reach = view.grabPx * scale
  if (!(reach > 0) || standsAside(doc, node, centre, scale, view)) return false
  middle.set(node.position.x, nodeTopY(doc, node), node.position.z)
  return sightAlong(ray).distanceSqToSegment(middle, centre) <= reach * reach
}
