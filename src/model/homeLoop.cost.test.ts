import { describe, expect, it } from 'vitest'
import { quickestOf, steadyMs } from '../testing/time'
import { createDocument } from './defaults'
import { subDiagramsOf } from './diagrams'
import { countHomeLoops, createHomeLoop, dropHomeLoops, homeLoopsOf, putHomeLoop, whyNoHomeLoop, withoutLostHomeLoops } from './homeLoop'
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

/** Lays a loop for every pair into the open diagram, one after another, the document counted once before the first: how many were made. */
function layAll(doc: ArchDocument): number {
  const counts = countHomeLoops(doc)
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
  it('2,000 loops laid into a document that holds 18,000 take at most twice what 2,000 take in an empty document', () => {
    // Each run lays into a document of its own that was made before the clock began; both times are read on the
    // processor's clock, where a busy machine slows neither, and held against each other (src/testing/time.ts).
    const runs = 7
    const others = LIMITS.loopsInAll / LIMITS.loops - 1
    const empty = Array.from({ length: runs }, () => roomFor(0))
    const full = Array.from({ length: runs }, () => roomFor(others))
    const made: number[] = []
    const inEmpty = quickestOf(runs, (run) => void made.push(layAll(empty[run])), steadyMs)
    const inFull = quickestOf(runs, (run) => void made.push(layAll(full[run])), steadyMs)
    expect(new Set(made)).toEqual(new Set([LIMITS.loops]))
    expect(loopsInAll(full[0])).toBe(LIMITS.loopsInAll)
    expect(whyNoHomeLoop(subDiagramsOf(full[0]).g0, 's0', 's1', 'm0', full[0])).toBeNull()
    expect(createHomeLoop(full[0], { id: 'more', home: 's45', end: 's0' }, full[0], countHomeLoops(full[0]))).toBeNull()
    expect(inFull / inEmpty, `${inFull.toFixed(1)} ms beside 18,000 loops, ${inEmpty.toFixed(1)} ms in an empty document`).toBeLessThan(2)
  })
  it('after one shape moved, 2,000 loops that each pass six shapes are held to their rule in at most 12 times what 2,000 that pass none take', () => {
    // A drag lays a step at every move of the pointer, and each step asks every loop of the diagram again. A loop
    // that passes six shapes has six entries to hold to the rule where one that passes none has only its two
    // shapes: about five times the work. Twelve leaves room for a busy machine, and a sweep that walks more
    // than the lists does not stay under it. Both times are read on the processor's clock and held against each other
    // (src/testing/time.ts).
    const moved = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, s0: { ...doc.nodes.s0, position: { x: 40, z: 40 } } } })
    const bare = withManyHomeLoops(createDocument('Bare'), LIMITS.loops)
    const passing = withSixPassed(withManyHomeLoops(createDocument('Passing'), LIMITS.loops))
    const [bareMoved, passingMoved] = [moved(bare), moved(passing)]
    const sweeps = 20
    const sweep = (prev: ArchDocument, next: ArchDocument) => () => {
      for (let at = 0; at < sweeps; at++) withoutLostHomeLoops(prev, next)
    }
    const ofBare = quickestOf(60, sweep(bare, bareMoved), steadyMs)
    const ofPassing = quickestOf(60, sweep(passing, passingMoved), steadyMs)
    expect(homeLoopsOf(passing).every((loop) => loop.out?.length === 3 && loop.back?.length === 3)).toBe(true)
    expect(withoutLostHomeLoops(passing, passingMoved)).toBe(passingMoved)
    expect(ofPassing / ofBare, `${(ofPassing / sweeps).toFixed(3)} ms a sweep where each loop passes six, ${(ofBare / sweeps).toFixed(3)} ms where none passes any`).toBeLessThan(12)
  })
})
