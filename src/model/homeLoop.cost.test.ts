import { describe, expect, it } from 'vitest'
import { createDocument } from './defaults'
import { subDiagramsOf } from './diagrams'
import { countHomeLoops, createHomeLoop, dropHomeLoops, homeLoopsOf, putHomeLoop, whyNoHomeLoop, withoutLostHomeLoops } from './homeLoop'
import type { HomeLoopCounts } from './homeLoop'
import { countingShapes } from './testing/countingShapes'
import { withLoopedDiagrams, withManyHomeLoops, withSixPassed } from './testing/homeLoops'
import type { ArchDocument } from './types'
import { LIMITS } from './validate'

/** A document whose open diagram has the shapes for as many loops as a diagram keeps and no loop, with this many full diagrams inside it. */
function roomFor(fullInside: number): ArchDocument {
  const doc = withManyHomeLoops(createDocument('Room'), LIMITS.loops)
  dropHomeLoops(doc, homeLoopsOf(doc).map((loop) => loop.id))
  return withLoopedDiagrams(doc, fullInside, LIMITS.loops)
}

/** Every pair of two shapes of the open diagram, as many as a diagram keeps loops. */
function pairsOf(doc: ArchDocument): Array<{ home: string; end: string }> {
  const shapes = Object.keys(doc.nodes)
  return shapes.flatMap((home) => shapes.filter((end) => end !== home).map((end) => ({ home, end }))).slice(0, LIMITS.loops)
}

/** Lays a loop for every pair into the open diagram, one after another, with the counts of the document that were made before the first: how many were made. */
function layAll(doc: ArchDocument, counts: HomeLoopCounts): number {
  let made = 0
  for (const pair of pairsOf(doc)) {
    const loop = createHomeLoop(doc, { id: `h${made}`, ...pair }, doc, counts)
    if (!loop) continue
    putHomeLoop(doc, loop, counts)
    made++
  }
  return made
}

const loopsInAll = (doc: ArchDocument): number => [doc, ...Object.values(subDiagramsOf(doc))].reduce((sum, diagram) => sum + homeLoopsOf(diagram).length, 0)

describe('what many loops cost', () => {
  it('2,000 loops laid into a document that holds 18,000 read the loops of no diagram that stands already: the document is counted once, before the first', () => {
    const full = roomFor(LIMITS.loopsInAll / LIMITS.loops - 1)
    // Each diagram inside counts how often its loops are asked for: the same figure on every machine.
    let asked = 0
    for (const inside of Object.values(subDiagramsOf(full))) {
      const { loops } = inside
      Object.defineProperty(inside, 'loops', {
        enumerable: true,
        get() {
          asked++
          return loops
        },
      })
    }
    const counts = countHomeLoops(full)
    const counted = asked
    expect(counted).toBeGreaterThan(0)
    expect(layAll(full, counts)).toBe(LIMITS.loops)
    expect(asked - counted).toBe(0)
    expect(loopsInAll(full)).toBe(LIMITS.loopsInAll)
    expect(whyNoHomeLoop(subDiagramsOf(full).g0, 's0', 's1', 'm0', full)).toBeNull()
    expect(createHomeLoop(full, { id: 'more', home: 's45', end: 's0' }, full, countHomeLoops(full))).toBeNull()
  })
  it('after one shape moved, 2,000 loops that each pass six shapes are held to their rule in 21 asks of a shape each, and 2,000 that pass none in 2 each', () => {
    // A drag lays a step at every move of the pointer, and each step asks every loop of the diagram again. The
    // shapes of the diagram count how often one of them is asked for, and a walk of them all counts for each:
    // a sweep that walks more than the lists of its loops asks more. The same figures on every machine.
    let asked = 0
    const moved = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: countingShapes({ ...doc.nodes, s0: { ...doc.nodes.s0, position: { x: 40, z: 40 } } }, (shapes) => (asked += shapes)) })
    const bare = withManyHomeLoops(createDocument('Bare'), LIMITS.loops)
    const passing = withSixPassed(withManyHomeLoops(createDocument('Passing'), LIMITS.loops))
    const [bareMoved, passingMoved] = [moved(bare), moved(passing)]
    const askedIn = (prev: ArchDocument, next: ArchDocument): number => {
      asked = 0
      expect(withoutLostHomeLoops(prev, next)).toBe(next)
      return asked
    }
    expect(homeLoopsOf(passing).every((loop) => loop.out?.length === 3 && loop.back?.length === 3)).toBe(true)
    // A loop asks whether its home and its end are there; one that passes shapes asks for its home once more
    // and three times for each shape that it passes: is it there, what is it, where does it stand.
    expect([askedIn(bare, bareMoved), askedIn(passing, passingMoved)]).toEqual([LIMITS.loops * 2, LIMITS.loops * (2 + 1 + 6 * 3)])
  })
})
