import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { homeLoopsOf } from './homeLoop'
import type { ArchDocument, HomeLoop, ID } from './types'
import { applyUnwrap, planUnwrap } from './unwrap'
import type { UnwrapHints } from './unwrap'
import { LIMITS, parseDocument, serializeDocument } from './validate'
import { applyWrap, planWrap, wrapShape } from './wrap'

/** A station: five shapes in a row on one layer. */
function station(): ArchDocument {
  const doc = createDocument('Station')
  ;['hall', 'track', 'kiosk', 'clock', 'stairs'].forEach((id, at) => {
    doc.nodes[id] = createNode({ id, concept: 'step', label: id, layerId: doc.groundLayerId, x: at * 300, z: 0, theme: 'classic' })
  })
  return doc
}

/** A loop with everything a loop can hold. */
const BOARD: HomeLoop = { id: 'board', home: 'hall', end: 'track', color: '#ff8fb1', back: ['kiosk'], wide: 0.3, outBends: [{ at: 0.6, by: 0.25 }], outLabel: 'depart', backLabel: 'arrive', hidden: 'back' }
const WATCH: HomeLoop = { id: 'watch', home: 'clock', end: 'stairs', color: '#8fb4ff' }

const withLoops = (doc: ArchDocument, ...loops: HomeLoop[]): ArchDocument => {
  doc.loops = Object.fromEntries(loops.map((loop) => [loop.id, loop]))
  return doc
}

/** Wraps hall, track and kiosk of the station in a shape `w` whose diagram is `platform`. */
function wrapped(doc: ArchDocument): ArchDocument {
  const plan = planWrap(doc, ['hall', 'track', 'kiosk'], wrapShape(doc, { concept: 'step', label: 'Platform' }, 'w'))
  if (!plan) throw new Error('no plan')
  applyWrap(doc, doc, null, plan, { diagram: 'platform', layers: ['pl1'] })
  return doc
}

/** Unwraps `w` and answers the plan that was carried out. */
function unwrapped(doc: ArchDocument, hints: UnwrapHints = {}) {
  const plan = planUnwrap(doc, doc, 'w', hints)
  if (!plan) throw new Error('no plan')
  applyUnwrap(doc, doc, null, plan)
  return plan
}

/** Ids in the order they are asked for, each with its letter: `n1`, `h2`. */
function counting(): { id: NonNullable<UnwrapHints['id']>; asked: string[] } {
  const asked: string[] = []
  return { asked, id: (prefix) => `${prefix}${asked.push(prefix)}` }
}

describe('an Unwrap and the loops of the diagram inside', () => {
  it('a wrap and then an Unwrap give the loop back as it was, after the loops that stayed', () => {
    const doc = wrapped(withLoops(station(), BOARD, WATCH))
    const plan = unwrapped(doc)
    expect(plan.homeLoops).toEqual({ go: [{ from: 'board', id: 'board' }], split: [], full: [] })
    expect(plan.homeLoopsAtShape).toEqual([])
    expect(doc.loops).toEqual({ watch: WATCH, board: BOARD })
    expect(Object.keys(doc.loops ?? {})).toEqual(['watch', 'board'])
    expect(doc.diagrams).toBeUndefined()
  })

  it('a plan changes nothing', () => {
    const doc = wrapped(withLoops(station(), BOARD, WATCH))
    const [outer, inner] = [doc.loops, doc.diagrams?.platform.loops]
    planUnwrap(doc, doc, 'w')
    expect(doc.loops).toBe(outer)
    expect(doc.diagrams?.platform.loops).toBe(inner)
  })

  it('a loop comes out under a new id where the diagram has its id, and follows the shapes that were renamed', () => {
    const doc = wrapped(withLoops(station(), BOARD, WATCH))
    doc.nodes.hall = { ...doc.nodes.clock, id: 'hall' }
    doc.nodes.kiosk = { ...doc.nodes.clock, id: 'kiosk' }
    doc.loops = { ...doc.loops, board: { id: 'board', home: 'clock', end: 'hall', color: '#41e0ff' } }
    const made = counting()
    const plan = unwrapped(doc, { id: made.id })
    expect(made.asked).toEqual(['n', 'n', 'h'])
    expect(plan.homeLoops.go).toEqual([{ from: 'board', id: 'h3' }])
    expect(doc.loops?.h3).toEqual({ ...BOARD, id: 'h3', home: 'n1', back: ['n2'] })
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['watch', 'board', 'h3'])
  })

  it('a loop at the shape that is unwrapped goes with it and is counted', () => {
    const doc = wrapped(withLoops(station(), BOARD, WATCH))
    doc.loops = { ...doc.loops, lift: { id: 'lift', home: 'w', end: 'stairs', color: '#41e0ff' }, ramp: { id: 'ramp', home: 'clock', end: 'w', color: '#3ddc97' } }
    const plan = unwrapped(doc)
    expect(plan.homeLoopsAtShape).toEqual(['lift', 'ramp'])
    expect(Object.keys(doc.loops ?? {})).toEqual(['watch', 'board'])
  })

  it('a document written after a wrap and after an Unwrap reads back the same and needs no repair', () => {
    const doc = wrapped(withLoops(station(), BOARD, WATCH))
    for (const stage of ['wrapped', 'unwrapped']) {
      if (stage === 'unwrapped') unwrapped(doc)
      const written = serializeDocument(doc)
      const read = parseDocument(written)
      expect(read.warnings, stage).toEqual([])
      expect(serializeDocument(read.doc), stage).toBe(written)
    }
  })
})

describe('an Unwrap onto a diagram that holds as many loops as a file keeps', () => {
  /** The wrapped station with as many loops in the open diagram as a file keeps of one, `filler0` first. */
  function full(): ArchDocument {
    const doc = wrapped(withLoops(station(), BOARD, WATCH))
    const loops: Record<ID, HomeLoop> = { ...doc.loops }
    for (let at = 0; Object.keys(loops).length < LIMITS.loops; at++) {
      doc.nodes[`post${at}`] = { ...doc.nodes.clock, id: `post${at}` }
      loops[`filler${at}`] = { id: `filler${at}`, home: `post${at}`, end: 'stairs', color: '#41e0ff' }
    }
    doc.loops = loops
    return doc
  }

  it('the loop that comes out is let go and counted, and the diagram holds as many as before', () => {
    const doc = full()
    const plan = unwrapped(doc)
    expect(plan.homeLoops).toEqual({ go: [], split: [], full: ['board'] })
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
    expect(Object.hasOwn(doc.loops ?? {}, 'board')).toBe(false)
  })

  it('a loop at the unwrapped shape leaves its room to the loop that comes out', () => {
    const doc = full()
    doc.loops = { ...doc.loops, filler0: { id: 'filler0', home: 'post0', end: 'w', color: '#41e0ff' } }
    const plan = unwrapped(doc)
    expect(plan.homeLoopsAtShape).toEqual(['filler0'])
    expect(plan.homeLoops.go).toEqual([{ from: 'board', id: 'board' }])
    expect(homeLoopsOf(doc)).toHaveLength(LIMITS.loops)
  })
})

describe('what memory may hold in the diagram inside', () => {
  it('a null, a number and a text in the place of a loop do not come out and nothing throws', () => {
    const doc = wrapped(withLoops(station(), BOARD))
    const inner = doc.diagrams?.platform
    if (inner) inner.loops = { nothing: null, seven: 7, said: 'loop', ...inner.loops } as unknown as Record<ID, HomeLoop>
    expect(unwrapped(doc).homeLoops.go).toEqual([{ from: 'board', id: 'board' }])
    expect(Object.keys(doc.loops ?? {})).toEqual(['board'])
  })
})
