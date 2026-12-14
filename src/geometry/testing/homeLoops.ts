import { createDocument, createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf, putHomeLoop, withMember } from '../../model/homeLoop'
import type { ArchDocument, ShapeKind, Vec2, Vec3 } from '../../model/types'
import { ringPoint } from '../homeLoopLayout'
import type { HomeLoopSpan, LaidHomeLoop } from '../homeLoopLayout'

/** Drawings made from numbers, for the tests of where loops lie and of what laying them costs. */

export interface Placed {
  id: string
  x: number
  z: number
  width?: number
  depth?: number
  kind?: ShapeKind
  rotation?: number
  height?: number
  lift?: number
  /** The id of its layer, where it stands on another than the first: a layer is made the first time one names it, over those that are there. */
  layer?: string
}

/** A diagram of these shapes (boxes of 120 by 80 on the first layer unless told) with one loop for each pair of home and end, named `home>end`, made in that order. */
export function drawingOf(shapes: Placed[], pairs: (readonly [home: string, end: string])[]): ArchDocument {
  const doc = createDocument('Drawing')
  for (const { id, x, z, width = 120, depth = 80, kind = 'box', rotation = 0, height, lift, layer } of shapes) {
    if (layer && !doc.layers.some((one) => one.id === layer)) doc.layers.push(createLayer(layer, doc.layers.length, layer))
    doc.nodes[id] = createNode({ id, layerId: layer ?? doc.layers[0].id, kind, x, z, label: id, size: { width, depth, ...(height === undefined ? {} : { height }) }, rotation, lift })
  }
  for (const [home, end] of pairs) putHomeLoop(doc, { id: `${home}>${end}`, home, end, color: '#41e0ff' })
  return doc
}

/**
 * The drawing with these shapes put into its loop `id`, one after another from the shape `after` on: after the
 * loop's home they are on its trip out, after its end on its trip back. The drawing itself is changed and handed back.
 */
export function passing(doc: ArchDocument, id: string, after: string, shapes: readonly string[]): ArchDocument {
  let loop = homeLoopsOf(doc).find((one) => one.id === id)
  if (!loop) throw new Error(`${id} is not in the drawing.`)
  let before = after
  for (const shape of shapes) {
    loop = withMember(loop, shape, before)
    before = shape
  }
  putHomeLoop(doc, loop)
  return doc
}

/** The same diagram with one shape at another place: a new shape and a new diagram, every other shape the one it was. */
export function movedTo(doc: ArchDocument, id: string, x: number, z: number): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], position: { x, z } } } }
}

/** Whether a point lies inside a loop as it is laid. */
export function insideOf(laid: LaidHomeLoop, point: Vec2): boolean {
  const dx = point.x - laid.centre.x
  const dz = point.z - laid.centre.z
  const along = (dx * laid.along.x + dz * laid.along.z) / laid.rx
  const across = (dx * laid.across.x + dz * laid.across.z) / laid.ry
  return along * along + across * across <= 1
}

/** Numbers from 0 up to 1 that are the same at every run: what a made-up drawing is laid from. */
export function sameNumbers(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

/**
 * How far an arch leans, in degrees: the angle between the plane through its first point, its last point and its
 * middle one, and the upright plane through its first and its last. Its tangent is how far the middle stands
 * beside the straight line between the two feet, seen from above, over how high it stands over that line.
 */
export function leanOf(arch: readonly Vec3[]): number {
  const [from, to, middle] = [arch[0], arch[arch.length - 1], arch[Math.floor(arch.length / 2)]]
  const [runX, runZ] = [to.x - from.x, to.z - from.z]
  const apart = Math.hypot(runX, runZ)
  const share = ((middle.x - from.x) * runX + (middle.z - from.z) * runZ) / (apart * apart)
  const beside = Math.abs((middle.x - from.x) * runZ - (middle.z - from.z) * runX) / apart
  const over = middle.y - (from.y + share * (to.y - from.y))
  return (Math.atan2(beside, over) * 180) / Math.PI
}

/** How far apart the two feet of an arch or of a hop stand, seen from above: where its line leaves the one shape and where it lands on the other. */
export function betweenFeet(laid: LaidHomeLoop, { from, to }: HomeLoopSpan): number {
  const [leaves, lands] = [ringPoint(laid, from), ringPoint(laid, to)]
  return Math.hypot(lands.x - leaves.x, lands.z - leaves.z)
}

/** How far a hop rises over the straight line between its two tops, as a share of the way between its two feet: at 1 it is as high as it is wide. */
export const riseOverFeet = (laid: LaidHomeLoop, hop: { outside: HomeLoopSpan; heights: { rise: number } }): number => hop.heights.rise / betweenFeet(laid, hop.outside)

/** No hop is a spike: it rises less than this share of the way between its two feet. */
export const HOP_STEEPEST = 0.5
/** No hop of the rows and of the examples lies flat: it rises more than this share of the way between its two feet. */
export const HOP_FLATTEST = 0.3
