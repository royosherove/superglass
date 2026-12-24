import { createDocument, createNode } from '../../model/defaults'
import { HOME_LOOP_BENDS, homeLoopsOf, trueHomeLoopBends } from '../../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint } from '../../model/types'
import { LIMITS } from '../../model/validate'
import { applyOps } from '../ops'

/** The id of the one loop of `mill`. */
export const MILL_LOOP = 'h_mill'

/** A drawing of three shapes, Kiln, Loom and Dock, with one plain loop from Kiln out to Loom and back. */
export function mill(): ArchDocument {
  const doc = createDocument('Mill')
  const layerId = doc.layers[0].id
  doc.nodes.kiln = createNode({ id: 'kiln', layerId, x: 0, z: 0, label: 'Kiln' })
  doc.nodes.loom = createNode({ id: 'loom', layerId, x: 640, z: 0, label: 'Loom' })
  doc.nodes.dock = createNode({ id: 'dock', layerId, x: 320, z: 480, label: 'Dock' })
  return applyOps(doc, [{ op: 'addLoop', id: MILL_LOOP, home: 'kiln', end: 'loom', color: '#3ddc97' }]).doc
}

/** The one loop of a drawing that began as `mill`. */
export const millLoop = (doc: ArchDocument): HomeLoop => homeLoopsOf(doc).find((loop) => loop.id === MILL_LOOP) as HomeLoop

/** The drawing after one updateLoop of its loop with these fields. */
export const millAfter = (doc: ArchDocument, fields: object): ReturnType<typeof applyOps> => applyOps(doc, [{ op: 'updateLoop', loop: MILL_LOOP, ...fields }])

/** Numbers from 0 up to 1 that are the same at every run: a different row for each seed. */
export function sameEveryRun(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A list of one to six points that a side of a loop takes, in an order of chance: each a little further than the
 * least from the point before it, and `by` from a twentieth to six.
 */
export function pointsThatStand(random: () => number): HomeLoopBendPoint[] {
  const { ease, apart } = HOME_LOOP_BENDS
  const count = 1 + Math.floor(random() * LIMITS.loopBends)
  const step = apart * 1.001
  const room = Math.PI - 2 * ease - (count - 1) * step - 0.002
  const starts = Array.from({ length: count }, () => random() * room).sort((one, other) => one - other)
  const points = starts.map((start, place) => ({ at: (1 - Math.cos(ease + 0.001 + start + place * step)) / 2, by: 0.05 + random() * 5.95 }))
  for (let place = points.length - 1; place > 0; place--) {
    const other = Math.floor(random() * (place + 1))
    ;[points[place], points[other]] = [points[other], points[place]]
  }
  return points
}

/** Whether the one rule of the model lets every entry of a list stand. */
export function stands(list: readonly unknown[]): boolean {
  let all = true
  trueHomeLoopBends(list, () => {
    all = false
  })
  return all
}

/** The same points in the order of `at`, as a loop keeps them. */
export const byAt = (points: readonly HomeLoopBendPoint[]): HomeLoopBendPoint[] => [...points].sort((one, other) => one.at - other.at)
