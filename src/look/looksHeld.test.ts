import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { handWins } from './hand'

// What a batch gives the hand at its end is counted; the hand does what it does.
vi.mock('./hand', async (original) => {
  const real = await original<typeof import('./hand')>()
  return { ...real, handWins: vi.fn(real.handWins) }
})

/** How many shapes and connectors can be reached from `told`, each object once. */
function styledIn(told: unknown): number {
  const seen = new Set<unknown>()
  const open: unknown[] = [told]
  let count = 0
  while (open.length > 0) {
    const one = open.pop()
    if (typeof one !== 'object' || one === null || seen.has(one)) continue
    seen.add(one)
    if ('style' in one && typeof one.style === 'object') count += 1
    for (const inner of one instanceof Map ? [...one.keys(), ...one.values()] : Object.values(one)) open.push(inner)
  }
  return count
}

/** 200 boxes in Neon. */
function drawing(): ArchDocument {
  const doc = createDocument('Two hundred')
  for (let index = 0; index < 200; index += 1) doc.nodes[`n${index}`] = createNode({ id: `n${index}`, kind: 'box', layerId: doc.groundLayerId, x: index % 20, z: Math.floor(index / 20) })
  return applyOps(doc, [{ op: 'setSettings', palette: 'neon' }]).doc
}

/** The shapes and connectors that one batch holds for the hand when it ends: where the hand began, and what the batch says of its looks. */
function heldBy(doc: ArchDocument, ops: readonly unknown[]): number {
  const told = vi.mocked(handWins)
  told.mockClear()
  applyOps(doc, ops)
  const [began, , looks] = told.mock.lastCall ?? []
  return styledIn([began, looks])
}

const look = (index: number) => ({ op: 'setSettings', palette: index % 2 === 0 ? 'dark' : 'neon' })
/** A box that is added and written on in the next operation. */
const added = (index: number) => [
  { op: 'addShape', id: `a${index}`, kind: 'box', label: `a${index}` },
  { op: 'updateShape', shape: `a${index}`, style: { stroke: '#4cc9ff' } },
]
/** The first box made another sort and written on in the next operation. */
const sort = (index: number) => [
  { op: 'updateShape', shape: 'n0', kind: index % 2 === 0 ? 'ellipse' : 'box' },
  { op: 'updateShape', shape: 'n0', style: { stroke: '#4cc9ff' } },
]
const typed = { op: 'updateShape', shapes: 'all', style: { stroke: '#4cc9ff' } }

describe('what one batch holds of the looks that it lays', () => {
  it.each([
    ['one look after another', (index: number) => [look(index)]],
    ['a colour of a look typed on every shape before each look', (index: number) => [typed, look(index)]],
  ])('is no more after fifty looks than after one, on 200 shapes: %s', (_name, step) => {
    const doc = drawing()
    const one = heldBy(doc, step(0))
    const fifty = heldBy(doc, Array.from({ length: 50 }, (_, index) => step(index)).flat())
    expect(one).toBeGreaterThan(0)
    expect(fifty).toBeLessThanOrEqual(one)
  })
})

describe('what one batch holds of the shapes that it lays into the look', () => {
  it('is one copy of each shape that it added and wrote on, on 200 shapes: 199 more for 200 added than for one', () => {
    const doc = drawing()
    expect(heldBy(doc, Array.from({ length: 200 }, (_, index) => added(index)).flat()) - heldBy(doc, added(0))).toBe(199)
  })

  it('is no more after one shape became another sort fifty times, written on each time, than after once', () => {
    const doc = drawing()
    expect(heldBy(doc, Array.from({ length: 50 }, (_, index) => sort(index)).flat())).toBeLessThanOrEqual(heldBy(doc, sort(0)))
  })
})
