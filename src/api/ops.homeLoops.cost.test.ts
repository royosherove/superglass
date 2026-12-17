import { describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { dropHomeLoops, homeLoopsOf } from '../model/homeLoop'
import { liveDiagrams } from '../model/insideEnds'
import { withLoopedDiagrams, withLoopsAsked, withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { applyOps } from './ops'

/** As many diagrams as, each full, leave room in a document for the loops of one more diagram. */
const OTHERS = LIMITS.loopsInAll / LIMITS.loops - 1

/**
 * A document whose main diagram has the shapes for as many loops as a diagram keeps (s0, s1, ...) and no loop,
 * with this many full diagrams inside it. Each is opened from a shape of the main diagram: the end of a batch
 * takes away a diagram that no shape opens.
 */
function roomBeside(fullInside: number): ArchDocument {
  const doc = withManyHomeLoops(createDocument('Room'), LIMITS.loops)
  dropHomeLoops(doc, homeLoopsOf(doc).map((loop) => loop.id))
  withLoopedDiagrams(doc, fullInside, LIMITS.loops)
  for (let at = 0; at < fullInside; at++) doc.nodes[`s${at}`].explodesTo = `g${at}`
  return doc
}

/** An addLoop for every pair of two shapes of the main diagram, as many as a diagram keeps loops. */
function loopsFor(doc: ArchDocument): unknown[] {
  const shapes = Object.keys(doc.nodes)
  return shapes.flatMap((home) => shapes.filter((end) => end !== home).map((end) => ({ op: 'addLoop', home, end }))).slice(0, LIMITS.loops)
}

const loopsInAll = (doc: ArchDocument): number => liveDiagrams(doc).reduce((sum, { content }) => sum + homeLoopsOf(content).length, 0)

/**
 * What a batch costs beside the loops that its document holds, by a count and not by the clock: how often it asks
 * a diagram for its loops, which whoever walks or copies them does first. A batch works on a copy of the document
 * that it is handed, so the counter is laid on every document that is copied while the batch runs; the batch
 * itself counts nothing. The same figure on every machine.
 */
function loopsAsked(doc: ArchDocument, batch: readonly unknown[]): { left: ArchDocument; asked: number } {
  let asked = 0
  const copy = structuredClone
  vi.stubGlobal('structuredClone', <T>(value: T): T => {
    const made = copy(value)
    return typeof made === 'object' && made !== null && 'layers' in made ? (withLoopsAsked(made as T & ArchDocument, () => void (asked += 1)) as T) : made
  })
  try {
    const left = applyOps(doc, batch).doc
    return { left, asked }
  } finally {
    vi.unstubAllGlobals()
  }
}

// A batch changes no document that it is handed, so each arm has one document.
// How often a batch counts its document is held by its own count (ops.homeLoops.counted.test.ts); this row holds
// what the batch does beside the loops that stand already, whoever in it asks for them.
describe('what loops cost in a batch', () => {
  it('a batch of 2,000 addLoop into a document that holds 18,000 loops asks its diagrams for their loops at most twice as often as into an empty document', () => {
    const empty = roomBeside(0)
    const full = roomBeside(OTHERS)
    const batch = loopsFor(empty)
    const inEmpty = loopsAsked(empty, batch).asked
    const { left, asked: inFull } = loopsAsked(full, batch)
    expect(homeLoopsOf(left)).toHaveLength(LIMITS.loops)
    expect(loopsInAll(left)).toBe(LIMITS.loopsInAll)
    expect(() => applyOps(left, [{ op: 'addLoop', home: 's45', end: 's44' }])).toThrow('ops[0] (addLoop): no more loops fit: a diagram keeps 2,000 and a document 20,000.')
    expect(inFull / inEmpty, `${inFull} asks beside 18,000 loops, ${inEmpty} in an empty document`).toBeLessThan(2)
  })
})
