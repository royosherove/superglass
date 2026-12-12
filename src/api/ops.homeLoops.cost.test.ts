import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { dropHomeLoops, homeLoopsOf } from '../model/homeLoop'
import { liveDiagrams } from '../model/insideEnds'
import { withLoopedDiagrams, withManyHomeLoops } from '../model/testing/homeLoops'
import type { ArchDocument } from '../model/types'
import { LIMITS } from '../model/validate'
import { quickestOf, steadyMs } from '../testing/time'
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

// A batch changes no document that it is handed, so each arm has one document, made before the clock begins.
// How often a batch counts its document is held by a count, not by a clock (ops.homeLoops.counted.test.ts).
// Both times are read on the processor's clock, where a busy machine slows neither, as the least of several
// runs, and held against each other (src/testing/time.ts).
describe('what loops cost in a batch', () => {
  it('a batch of 2,000 addLoop into a document that holds 18,000 loops takes at most twice what it takes into an empty document', () => {
    const runs = 3
    const empty = roomBeside(0)
    const full = roomBeside(OTHERS)
    const batch = loopsFor(empty)
    let left = full
    const inEmpty = quickestOf(runs, () => void applyOps(empty, batch), steadyMs)
    const inFull = quickestOf(runs, () => void (left = applyOps(full, batch).doc), steadyMs)
    expect(homeLoopsOf(left)).toHaveLength(LIMITS.loops)
    expect(loopsInAll(left)).toBe(LIMITS.loopsInAll)
    expect(() => applyOps(left, [{ op: 'addLoop', home: 's45', end: 's44' }])).toThrow('ops[0] (addLoop): no more loops fit: a diagram keeps 2,000 and a document 20,000.')
    expect(inFull / inEmpty, `${inFull.toFixed(1)} ms beside 18,000 loops, ${inEmpty.toFixed(1)} ms in an empty document`).toBeLessThan(2)
  })
})
