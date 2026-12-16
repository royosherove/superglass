import * as THREE from 'three'
import { footprintCorners, nodeBaseY, nodeStandingHeight } from '../../../model/geometry'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../../model/types'
import { slideToReveal } from '../../interaction/reveal'
import type { Bounds } from '../../interaction/reveal'
import { nameOnStage } from '../../nodes/labelLayout'
import { BAR_CORNER, FIT_PADDING, MIN_SCALE } from '../constants'
import { distanceForScale, fitRoom, orbitOffset, scaleForDistance, targetAtScale, viewBasis, viewProjector } from '../math'
import type { Framing, Placement, ScreenPoint, StagePart, Viewport } from '../math'

/**
 * Keeping shapes in view by the least move of the camera: the one rule for a shape that a command made or
 * walked to, for one that the pointer pulled out of a dot, and for whatever arrives while the framing is the
 * automatic one (the rig asks: `Rig.keepInView`).
 *
 * - What is in the room already moves nothing: a shape that lands in view stays where it was dropped.
 * - Else the camera moves just far enough at the zoom in hand: a pan without a lens; through a lens a slide
 *   over the ground, which keeps its height, its distance and its angle (the interaction module's
 *   `slideToReveal`). The far edge of what is kept ends on the edge of the room (`roomToKeepIn`).
 * - Only where the room cannot hold them at that zoom the camera backs off, just far enough, and never closes in.
 * - Where even the smallest scale cannot hold them all, the ones named first are held.
 * - For shapes that are being drawn in, what stood in sight is kept after them (`leastMoveForArrivals`).
 *
 * And the measure by which a framing that the rig makes by itself is held back from closing in on a hand at
 * work: how large the ground is drawn where the camera looks (`scaleOnGround`).
 *
 * Pure: a function of the document and of numbers the rig hands over, all in pixels of the stage.
 */

/** What is asked: these shapes, in this room, from where the camera is going. */
export interface Keeping {
  doc: ArchDocument
  /** The shapes to keep in view, the ones that matter most first. Ones the document does not have are left out. */
  ids: readonly ID[]
  /** Where the camera is, or is going. */
  view: Placement
  viewport: Viewport
  /** tan(fov / 2) of the lens, or null for a parallel projection. */
  tanHalf: number | null
  /** The room the shapes must stand in, in pixels from the stage's top left-hand corner. */
  room: StagePart
  /** The corners of the stage that something stands in (`takenCorners`); none where nothing does. No shape may reach into one. */
  takenCorners: readonly StagePart[]
}

/**
 * A corner drawn this far past the room's edge still counts as in it, in pixels. A pan is exact but for the
 * arithmetic; the reveal's own slide through a lens ends within a pixel of where it aims.
 */
const SLACK = { pan: 0.01, slide: 1 } as const
/** Two scales no further apart than this, as a share, are one scale. */
const SAME_SCALE = 1e-6
/** How many times the search for a scale halves what is left: from 2 % to 1600 % that ends within a millionth. */
const ROUNDS = 24
/** A line of sight flatter than this (the cosine of its angle from straight down) is not measured on the ground. */
const LEVEL = 0.05

/** How close a framing may come (`FramingOptions.closest`): what a framing of the rig's own is held to (`closestByItself` of rig/hand.ts). */
export interface Closest {
  /** The most the ground may be drawn at where the camera looks, in pixels a unit (`scaleOnGround`). */
  onGround: number
  /** The most the view's own scale may be: how large the point looked at is drawn, which the zoom's read-out follows. Infinity: the ground alone counts. */
  scale: number
}

/**
 * How large a view draws the ground where the camera looks: pixels of the stage for one unit of the plane at
 * the height `ground`, on the line of sight. Without a lens that is the view's scale. Through a lens the scale
 * of a view is measured at the point it looks at, which slides along the line of sight without the picture
 * changing (rig/focus): two views with the eye in one place say two scales, and this says one number for both.
 * A line of sight that is level never comes down to the ground: there the view's own scale stands.
 */
export function scaleOnGround(view: Placement, viewportHeight: number, tanHalf: number | null, ground: number): number {
  const down = Math.cos(view.polar)
  if (tanHalf === null || down < LEVEL) return view.scale
  const height = Math.max(viewportHeight, 1)
  const along = distanceForScale(view.scale, height, tanHalf) + (view.target.y - ground) / down
  return along > 1e-3 ? scaleForDistance(along, height, tanHalf) : view.scale
}

/**
 * The view that draws the very picture `view` draws, looked at the depth at which its own scale is `scale`:
 * the eye stays where it is, and the point looked at slides along the line of sight (as rig/focus slides it).
 * Without a lens a view has one scale, and is itself.
 */
export function sameEye<V extends Placement>(view: V, scale: number, viewportHeight: number, tanHalf: number | null): V {
  if (tanHalf === null) return view
  const height = Math.max(viewportHeight, 1)
  const further = distanceForScale(scale, height, tanHalf) - distanceForScale(view.scale, height, tanHalf)
  return { ...view, scale, target: view.target.clone().addScaledVector(viewBasis(view.azimuth, view.polar).forward, further) }
}

/**
 * The largest scale from `lo` to `hi` that `ok` says yes to, given that it says yes to `lo` and to every scale
 * under one it says yes to: `hi` itself where that is one.
 */
export function largestScale(lo: number, hi: number, ok: (scale: number) => boolean): number {
  if (ok(hi)) return hi
  let yes = lo
  let no = hi
  for (let round = 0; round < ROUNDS; round++) {
    const between = Math.sqrt(yes * no)
    if (ok(between)) yes = between
    else no = between
  }
  return yes
}

/**
 * The room in which shapes are kept in view, in pixels from the stage's top left-hand corner: the rectangle a
 * fit may fill (`fitRoom`: the free part of the stage, less the bars' strip at the top and at the foot), with
 * the air at its two sides that a fit of everything leaves there (`FIT_PADDING.content`). A shape that ended
 * on the very edge of the stage, or against a card, would have its handles and the words beside it cut off;
 * and a drawing that has come to fill the room across stands exactly as wide as a fit would draw it, so the
 * fit that follows a card is never closer than the drawing was.
 */
export function roomToKeepIn(viewport: Viewport, free: StagePart | null, strip: number): StagePart {
  const room = fitRoom(viewport, free, strip)
  const width = room.width / (1 + 2 * FIT_PADDING.content)
  return { x: room.x + (room.width - width) / 2, y: room.y, width, height: room.height }
}

/**
 * The corners of the stage that shapes are kept out of, in pixels from the stage's top left-hand corner: the
 * one the view buttons take at the foot on the right (`BAR_CORNER`), where the caller says they stand, and the
 * ones the caller gives: the legend's at the foot on the left and the view cube's at the top on the right
 * (`legendCornerOf`, `cubeCornerOf` of freeNow.ts). One that is not there is given as null.
 */
export function takenCorners(viewport: Viewport, buttons: boolean, others: readonly (StagePart | null)[]): StagePart[] {
  const own = buttons ? [{ x: viewport.width - BAR_CORNER.width, y: viewport.height - BAR_CORNER.height, ...BAR_CORNER }] : []
  return [...own, ...others.filter((corner) => corner !== null)]
}

/**
 * Which shapes are kept in view, the ones that matter most first. While the framing is the automatic one that
 * is every shape on the stage (the whole drawing stays in view as it grows), the named ones first. For a camera
 * a person placed it is the shapes named and no other: what was out of view stays out.
 */
export function shapesToKeep(named: readonly ID[], onStage: readonly ID[], automatic: boolean): ID[] {
  const there = new Set(onStage)
  const first = [...new Set(named)].filter((id) => there.has(id))
  if (!automatic) return first
  const taken = new Set(first)
  return [...first, ...onStage.filter((id) => !taken.has(id))]
}

/**
 * The corners of what a shape takes up on the stage: its footprint, as tall as it stands, and the name written
 * under it, which is where its text field opens. The very corners the reveal slides by (`slideToReveal`), so
 * that what is measured here is what it moved.
 */
function shapeCorners(doc: ArchDocument, node: NodeItem): THREE.Vector3[] {
  const base = nodeBaseY(doc, node)
  const top = base + Math.max(nodeStandingHeight(node), 0)
  const corners: THREE.Vector3[] = []
  for (const corner of footprintCorners(node)) {
    corners.push(new THREE.Vector3(corner.x, base, corner.z))
    if (top > base) corners.push(new THREE.Vector3(corner.x, top, corner.z))
  }
  // The two ends of the bottom of the name: the shape itself holds the rest.
  for (const corner of nameOnStage(node)?.corners.slice(2) ?? []) corners.push(new THREE.Vector3(corner.x, base, corner.z))
  return corners
}

function boundsOf(part: StagePart): Bounds {
  return { left: part.x, right: part.x + part.width, top: part.y, bottom: part.y + part.height }
}

/** Where a view draws a set of corners, as one box of the stage; null when one of them is behind a lens. */
function drawn(corners: readonly THREE.Vector3[], project: (point: THREE.Vector3) => ScreenPoint | null): Bounds | null {
  const box: Bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (const corner of corners) {
    const at = project(corner)
    if (!at) return null
    box.left = Math.min(box.left, at.x)
    box.right = Math.max(box.right, at.x)
    box.top = Math.min(box.top, at.y)
    box.bottom = Math.max(box.bottom, at.y)
  }
  return box
}

/** Whether a view draws every one of the shapes inside the room and clear of every corner of the stage that something stands in, on any side of it: each by its own box. */
function holds(shapes: readonly THREE.Vector3[][], view: Placement, ask: Keeping, room: Bounds): boolean {
  const project = viewProjector(view, ask.viewport, ask.tanHalf)
  const slack = ask.tanHalf === null ? SLACK.pan : SLACK.slide
  return shapes.every((corners) => {
    const box = drawn(corners, project)
    if (!box) return false
    if (box.left < room.left - slack || box.right > room.right + slack || box.top < room.top - slack || box.bottom > room.bottom + slack) return false
    return ask.takenCorners.every(
      (corner) => box.right <= corner.x + slack || box.left >= corner.x + corner.width - slack || box.bottom <= corner.y + slack || box.top >= corner.y + corner.height - slack,
    )
  })
}

/** How far a stretch has to travel to lie inside a room that is long enough for it: not at all, or until its far end is on the room's. */
function travel(from: number, to: number, roomFrom: number, roomTo: number): number {
  if (from < roomFrom) return roomFrom - from
  return to > roomTo ? roomTo - to : 0
}

/** Without a lens: the view panned just far enough for the room to hold the shapes, where it is large enough for them. */
function panned(shapes: readonly THREE.Vector3[][], view: Placement, viewport: Viewport, room: Bounds): Placement | null {
  const box = drawn(shapes.flat(), viewProjector(view, viewport, null))
  if (!box) return null
  const dx = travel(box.left, box.right, room.left, room.right)
  const dy = travel(box.top, box.bottom, room.top, room.bottom)
  const { right, up } = viewBasis(view.azimuth, view.polar)
  // The picture travels right and down the stage as the point looked at travels left and up it.
  return { ...view, target: view.target.clone().addScaledVector(right, -dx / view.scale).addScaledVector(up, dy / view.scale) }
}

/** The point of a level plane that a lens draws at a place of the stage; null where the line of sight never reaches the plane. */
function planeUnder(view: Placement, viewport: Viewport, tanHalf: number): (at: { x: number; y: number }, planeY: number) => Vec3 | null {
  const { right, up, forward } = viewBasis(view.azimuth, view.polar)
  const height = Math.max(viewport.height, 1)
  const eye = orbitOffset(view.azimuth, view.polar).multiplyScalar(distanceForScale(view.scale, height, tanHalf)).add(view.target)
  const focal = height / (2 * tanHalf)
  const ray = new THREE.Vector3()
  return (at, planeY) => {
    ray.copy(forward).addScaledVector(right, (at.x - viewport.width / 2) / focal).addScaledVector(up, (viewport.height / 2 - at.y) / focal)
    if (Math.abs(ray.y) < 1e-9) return null
    const reach = (planeY - eye.y) / ray.y
    return reach > 0 ? { x: eye.x + ray.x * reach, y: planeY, z: eye.z + ray.z * reach } : null
  }
}

/**
 * Through a lens: the view slid over the ground just far enough for the room to hold the shapes. Where the
 * first of them cannot be drawn from where the camera is, the slide starts from where the last one stands.
 */
function slid(ask: Keeping, ids: readonly ID[], view: Placement, tanHalf: number, room: Bounds): Placement | null {
  const project = viewProjector(view, ask.viewport, tanHalf)
  const point = new THREE.Vector3()
  const slide = slideToReveal(
    ask.doc,
    { project: (p) => project(point.set(p.x, p.y, p.z)), onPlane: planeUnder(view, ask.viewport, tanHalf), room },
    ids,
    ids.length > 1 ? ids[ids.length - 1] : undefined,
  )
  return slide && { ...view, target: new THREE.Vector3(view.target.x + slide.x, view.target.y, view.target.z + slide.z) }
}

/** A view at another scale about the middle of the room: what stands in the room stays in it as the camera backs off. */
function atScale(view: Placement, scale: number, viewport: Viewport, room: Bounds): Placement {
  const dx = (room.left + room.right) / 2 - viewport.width / 2
  const dy = viewport.height / 2 - (room.top + room.bottom) / 2
  return { ...view, scale, target: targetAtScale(view, scale, view.azimuth, view.polar, dx, dy) }
}

/**
 * Where the camera has to be for a room to hold the shapes: `here` when it holds them where it is; else after
 * the least move at the zoom in hand; else backed off just far enough for that move to hold them. Null when
 * the smallest scale cannot hold them.
 */
function heldIn(ask: Keeping, ids: readonly ID[], room: Bounds): Placement | 'here' | null {
  const shapes = ids.map((id) => shapeCorners(ask.doc, ask.doc.nodes[id]))
  const held = (view: Placement) => holds(shapes, view, ask, room)
  /** The view after the least move at its own zoom, a pan or the reveal's slide, where that holds the shapes. */
  const moved = (from: Placement): Placement | null => {
    const to = ask.tanHalf === null ? panned(shapes, from, ask.viewport, room) : slid(ask, ids, from, ask.tanHalf, room)
    return to && held(to) ? to : null
  }
  if (held(ask.view)) return 'here'
  const atThisZoom = moved(ask.view)
  if (atThisZoom) return atThisZoom
  const backedOff = (scale: number) => atScale(ask.view, scale, ask.viewport, room)
  const holdsAt = (scale: number) => held(backedOff(scale)) || moved(backedOff(scale)) !== null
  if (ask.view.scale <= MIN_SCALE || !holdsAt(MIN_SCALE)) return null
  const back = backedOff(largestScale(MIN_SCALE, ask.view.scale, holdsAt))
  return held(back) ? back : moved(back)
}

/** Whether one place for the camera is less of a move from where it is than another: it stays closer, or as close and nearer by. */
function lessOfAMove(one: Placement, other: Placement, from: Placement): boolean {
  if (Math.abs(one.scale / other.scale - 1) > SAME_SCALE) return one.scale > other.scale
  return one.target.distanceTo(from.target) < other.target.distanceTo(from.target)
}

/**
 * The rooms to try for the stage's taken corners to be kept clear: the room as it is, and for each corner the
 * room past it and the room beside it, each on the side where the room's middle is: above a corner at the
 * stage's foot, below one at its top. With several corners every pairing of those.
 */
function roomsToTry(room: Bounds, corners: readonly StagePart[]): Bounds[] {
  let rooms = [room]
  for (const corner of corners) {
    const onTheLeft = corner.x + corner.width / 2 < (room.left + room.right) / 2
    const atTheTop = corner.y + corner.height / 2 < (room.top + room.bottom) / 2
    const past = (within: Bounds): Bounds => (atTheTop ? { ...within, top: Math.max(within.top, corner.y + corner.height) } : { ...within, bottom: Math.min(within.bottom, corner.y) })
    const beside = (within: Bounds): Bounds => (onTheLeft ? { ...within, left: Math.max(within.left, corner.x + corner.width) } : { ...within, right: Math.min(within.right, corner.x) })
    rooms = rooms.flatMap((within) => [within, past(within), beside(within)])
  }
  return rooms
}

/**
 * The least move that keeps the shapes in view: the target and the scale to give the camera, its angle kept;
 * or null when nothing has to move, because the view holds them already or nothing can be worked out.
 *
 * The stage's taken corners are kept clear by one of several rooms, whichever asks the least move
 * (`roomsToTry`).
 */
export function leastMove(ask: Keeping): Framing | null {
  const rooms = roomsToTry(boundsOf(ask.room), ask.takenCorners)
  const known = ask.ids.filter((id) => ask.doc.nodes[id])
  for (let count = known.length; count > 0; count--) {
    const ids = known.slice(0, count)
    let best: Placement | undefined
    for (const within of rooms) {
      const at = heldIn(ask, ids, within)
      if (at === 'here') return null
      if (at && (!best || lessOfAMove(at, best, ask.view))) best = at
    }
    if (best) return { target: best.target, scale: best.scale }
  }
  return null
}

/**
 * The least move into a room that the caller named (the part of the stage a dialog leaves free, for the shape
 * its highlighted row marks). Nothing moves while the view holds the shapes NAMED there, whatever else of the
 * drawing stands outside that room; where it does not, the least move that keeps what is kept (`ask.ids`: with
 * the automatic framing the rest of the drawing too, so that one move makes room for every row that follows).
 */
export function leastMoveInto(ask: Keeping, named: readonly ID[]): Framing | null {
  return leastMove({ ...ask, ids: named }) === null ? null : leastMove(ask)
}

/**
 * What stands in sight: of the shapes given, the ones that the view draws whole in the room and clear of the
 * corners that are taken, in the order given. Where it draws none of them whole (a person closed in on one large
 * shape), the shape that it draws over the middle of the room, if there is one.
 */
export function inSight(ask: Keeping): ID[] {
  const room = boundsOf(ask.room)
  const shapes = ask.ids.filter((id) => ask.doc.nodes[id]).map((id) => ({ id, corners: shapeCorners(ask.doc, ask.doc.nodes[id]) }))
  const whole = shapes.filter(({ corners }) => holds([corners], ask.view, ask, room))
  if (whole.length > 0) return whole.map(({ id }) => id)
  const project = viewProjector(ask.view, ask.viewport, ask.tanHalf)
  const middle = { x: (room.left + room.right) / 2, y: (room.top + room.bottom) / 2 }
  const over = shapes.find(({ corners }) => {
    const box = drawn(corners, project)
    return box !== null && box.left <= middle.x && box.right >= middle.x && box.top <= middle.y && box.bottom >= middle.y
  })
  return over ? [over.id] : []
}

/**
 * The least move for shapes that are being drawn in (`came`). Nothing moves while the view holds them, whatever
 * else stands outside the room. Where it does not, what stood in sight (`stood`: `inSight` of the shapes on the
 * stage, asked by the caller of the part of the stage that a person sees, which is wider than the room by the
 * air at its sides) is kept too, after everything that is kept anyway (`ask.ids`): a slide at the zoom in hand
 * where that holds all of them, a step back where it does not; and where the smallest scale cannot hold all,
 * what stood in sight is let go first.
 */
export function leastMoveForArrivals(ask: Keeping, came: readonly ID[], stood: readonly ID[]): Framing | null {
  const kept = new Set(ask.ids)
  return leastMoveInto({ ...ask, ids: [...ask.ids, ...stood.filter((id) => !kept.has(id))] }, came)
}
