import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { countHomeLoops, dropHomeLoops, homeLoopBends, homeLoopsOf } from '../model/homeLoop'
import { withLoopsAsked, withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { applyOps } from './ops'

vi.mock('../model/homeLoop', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/homeLoop')>()
  return { ...real, countHomeLoops: vi.fn(real.countHomeLoops) }
})

const counted = vi.mocked(countHomeLoops)

/** What the points of a new loop cost a batch, by counts: they add no count of the loops of the drawing and no question for them. */

const MANY = 600

/** A drawing with the shapes for this many loops and no loop. */
function room(): ArchDocument {
  const doc = withManyHomeLoops(createDocument('Yard'), MANY)
  dropHomeLoops(doc, homeLoopsOf(doc).map((loop) => loop.id))
  return doc
}

/** An addLoop for every pair of two shapes, this many, each with these fields beside. */
function batchOf(doc: ArchDocument, fields: object): unknown[] {
  const shapes = Object.keys(doc.nodes)
  return shapes.flatMap((home) => shapes.filter((end) => end !== home).map((end) => ({ op: 'addLoop', home, end, ...fields }))).slice(0, MANY)
}

/** How often a batch asks a diagram for its loops, counted on every copy of the document that it works on. */
function asks(doc: ArchDocument, batch: readonly unknown[]): { left: ArchDocument; asked: number } {
  let asked = 0
  const copy = structuredClone
  vi.stubGlobal('structuredClone', <T>(value: T): T => {
    const made = copy(value)
    return typeof made === 'object' && made !== null && 'layers' in made ? (withLoopsAsked(made as T & ArchDocument, () => void (asked += 1)) as T) : made
  })
  try {
    return { left: applyOps(doc, batch).doc, asked }
  } finally {
    vi.unstubAllGlobals()
  }
}

describe('what the points of a new loop cost a batch', () => {
  beforeEach(() => {
    counted.mockClear()
  })

  it(`${MANY} addLoop with points count the loops of the drawing as often as ${MANY} without, and ask for them no more often`, () => {
    const doc = room()
    const plain = asks(doc, batchOf(doc, {}))
    const countsPlain = counted.mock.calls.length
    counted.mockClear()
    const bent = asks(doc, batchOf(doc, { outBends: [{ at: 0.3, by: 2 }, { at: 0.6, by: 0.5 }], backBends: [{ at: 0.5, by: 3 }] }))
    expect(homeLoopsOf(bent.left)).toHaveLength(MANY)
    expect(homeLoopsOf(bent.left).every((loop) => homeLoopBends(loop, 'out').length === 2 && homeLoopBends(loop, 'back').length === 1)).toBe(true)
    expect(counted.mock.calls.length).toBe(countsPlain)
    expect(countsPlain).toBe(1)
    expect(bent.asked).toBeLessThanOrEqual(plain.asked)
  })
})
