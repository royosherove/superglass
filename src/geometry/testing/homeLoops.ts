import { createDocument, createLayer, createNode } from '../../model/defaults'
import { putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, ShapeKind, Vec2 } from '../../model/types'
import type { LaidHomeLoop } from '../homeLoopLayout'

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
