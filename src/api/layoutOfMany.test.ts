import { describe, expect, it } from 'vitest'
import { ownCopy } from '../model/ownCopy'
import type { ArchDocument } from '../model/types'
import { finishConnectors } from './arrangedLeaves'
import { countCrossings } from './connectorCrossings'
import { fixingSteps } from './fixOperation'
import { applyOps, createFromOps } from './ops'
import type { Op } from './ops'
import { SIDES_WORK_AT_MOST } from './reroute'

/**
 * Drawings of more connectors than the bound of a layout has room to count often: the orders are tried by straight
 * lines, and what was tidied up to the bound is kept (`hasMany`, ./arrangedLeaves.ts). No row reads a clock.
 */

const LONG = 120_000

/** Numbers from 0 to 1 that a seed deals, the same ones each time. */
function dealt(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
}

/** A bakery of ovens on two floors, in rows as a hand would set them down, each joined to one a little before it and some to one further on. */
function bakery(ovens: number, seed: number): ArchDocument {
  const next = dealt(seed)
  const side = Math.ceil(Math.sqrt(ovens))
  const ops: Op[] = [{ op: 'addLayer', id: 'upstairs', name: 'Upstairs' }]
  for (let i = 0; i < ovens; i++) {
    const position = { x: (i % side) * 200 + Math.round(next() * 60), z: Math.floor(i / side) * 180 + Math.round(next() * 60) }
    ops.push({ op: 'addShape', kind: 'box', id: `oven-${i}`, label: `Oven ${i}`, position, ...(i % 2 === 1 && { layer: 'upstairs' }) })
  }
  for (let i = 1; i < ovens; i++) ops.push({ op: 'connect', id: `tray-${i}`, from: `oven-${Math.max(0, i - 1 - Math.floor(next() * 6))}`, to: `oven-${i}` })
  for (let i = 0; i < ovens * 0.4; i++) {
    const from = Math.floor(next() * (ovens - 1))
    ops.push({ op: 'connect', id: `cart-${i}`, from: `oven-${from}`, to: `oven-${Math.min(ovens - 1, from + 1 + Math.floor(next() * 12))}` })
  }
  return createFromOps('Bakery', ops).doc
}

const laid = (doc: ArchDocument, direction: 'right' | 'down'): ArchDocument => applyOps(doc, [{ op: 'layout', force: true, direction }]).doc
const crossingsOf = (doc: ArchDocument): number => countCrossings(ownCopy(doc))

describe('a layout of a drawing of many connectors', () => {
  it.each([[60, 1], [60, 2], [60, 3]])('%i shapes, dealt by %i: ends with no more crossings than the drawing had', (ovens, seed) => {
    const doc = bakery(ovens, seed)
    const drawn = crossingsOf(doc)
    for (const direction of ['right', 'down'] as const) expect(crossingsOf(laid(doc, direction)), direction).toBeLessThanOrEqual(drawn)
  }, LONG)

  it('the same drawing comes out the same, and laid out again it stays', () => {
    const doc = bakery(60, 1)
    const once = laid(doc, 'right')
    const { nodes, edges } = laid(bakery(60, 1), 'right')
    expect({ nodes, edges }).toEqual({ nodes: once.nodes, edges: once.edges })
    expect(laid(once, 'right').nodes).toEqual(once.nodes)
  }, LONG)

  it('at the bound of the work the connectors keep what was tidied until then', () => {
    const crossings = (workAtMost: number): number => {
      const doc = ownCopy(bakery(60, 1))
      const every = Object.keys(doc.nodes)
      finishConnectors(doc, doc, null, every, new Set(every), { steps: fixingSteps(), sides: { workAtMost: SIDES_WORK_AT_MOST }, tidy: { workAtMost } })
      return crossingsOf(doc)
    }
    const [none, some] = [crossings(0), crossings(3_000_000)]
    expect(some).toBeLessThan(none)
  }, LONG)
})
