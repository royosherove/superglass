import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { useUI } from '../../store/uiStore'
import { LEAVE_MS, noteDocumentChange, noteShownChange, resetLiveChanges } from '../liveChanges'
import { noteOnStage } from '../nodes/onStage'
import { departingEdges, departingPresence, REVEAL_STEPS, revealAt } from './live'

function diagram(): ArchDocument {
  const doc = createDocument('live')
  for (const [id, x] of [
    ['a', 0],
    ['b', 300],
    ['c', 600],
  ] as Array<[string, number]>) {
    doc.nodes[id] = createNode({ id, x, z: 0, layerId: doc.layers[0].id })
  }
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b' })
  doc.edges.bc = createEdge({ id: 'bc', source: 'b', target: 'c' })
  return doc
}

function without(doc: ArchDocument, edges: string[], nodes: string[] = []): ArchDocument {
  const next = { ...doc, nodes: { ...doc.nodes }, edges: { ...doc.edges } }
  for (const id of edges) delete next.edges[id]
  for (const id of nodes) delete next.nodes[id]
  return next
}

/**
 * Holds the clock a connector leaves by at `at` milliseconds: what is left of it is then a matter of that
 * number alone, however long the machine takes to route a diagram between the change and the look at it.
 */
function clockAt(at: number): void {
  vi.spyOn(performance, 'now').mockReturnValue(at)
}

afterEach(() => {
  vi.restoreAllMocks()
  resetLiveChanges()
  useUI.getState().showOnly(null)
})

describe('revealAt', () => {
  it('is nothing before a connector sets off and all of it once it has arrived', () => {
    expect(revealAt(0)).toBe(0)
    expect(revealAt(-1)).toBe(0)
    expect(revealAt(1)).toBe(1)
    expect(revealAt(3)).toBe(1)
    expect(revealAt(Number.NaN)).toBe(1)
  })

  it('only ever grows, in whole steps, quickly at first', () => {
    let last = 0
    for (let i = 0; i <= 200; i++) {
      const share = revealAt(i / 200)
      expect(share).toBeGreaterThanOrEqual(last)
      expect(Math.abs(share * REVEAL_STEPS - Math.round(share * REVEAL_STEPS))).toBeLessThan(1e-9)
      last = share
    }
    expect(revealAt(0.5)).toBeGreaterThan(0.8)
  })
})

describe('connectors that were just removed', () => {
  it('are still to be drawn, with the route they had', () => {
    const before = diagram()
    const after = without(before, ['ab'])
    clockAt(1000)
    noteDocumentChange(before, after, { now: 1000, animate: true })
    const gone = departingEdges(after)
    expect(gone.map((g) => g.edge.id)).toEqual(['ab'])
    expect(gone[0].route.points[0].x).toBe(80)
    expect(gone[0].layers).toEqual({ source: before.layers[0].id, target: before.layers[0].id })
    // All of it on the instant it is removed, less and less from then on, and nothing when its time is up.
    expect(departingPresence('ab')).toBe(1)
    expect(departingPresence('bc')).toBe(0)
    clockAt(1000 + LEAVE_MS / 2)
    const halfway = departingPresence('ab')
    expect(halfway).toBeGreaterThan(0)
    expect(halfway).toBeLessThan(0.5)
    expect(departingEdges(after).map((g) => g.edge.id)).toEqual(['ab'])
    clockAt(1000 + LEAVE_MS)
    expect(departingPresence('ab')).toBe(0)
    expect(departingEdges(after)).toEqual([])
  })

  it('are routed in the document they were last part of when their shape went with them', () => {
    const before = diagram()
    const after = without(before, ['ab', 'bc'], ['b'])
    noteDocumentChange(before, after, { now: performance.now(), animate: true })
    const gone = departingEdges(after)
    expect(gone.map((g) => g.edge.id).sort()).toEqual(['ab', 'bc'])
    for (const g of gone) expect(g.route.length).toBeGreaterThan(100)
  })

  it('are gone once they have faded', () => {
    const before = diagram()
    const after = without(before, ['ab'])
    noteDocumentChange(before, after, { now: performance.now() - LEAVE_MS - 1, animate: true })
    expect(departingEdges(after)).toEqual([])
    expect(departingPresence('ab')).toBe(0)
  })

  it('are not drawn again when they are back, were hidden, or were not shown', () => {
    const before = diagram()
    const after = without(before, ['ab'])
    noteDocumentChange(before, after, { now: performance.now(), animate: true })
    // Undone before the fade was over: the connector is part of the diagram again.
    expect(departingEdges(before)).toEqual([])

    resetLiveChanges()
    const hidden = { ...before, layers: before.layers.map((layer) => ({ ...layer, visible: false })) }
    noteDocumentChange(hidden, without(hidden, ['ab']), { now: performance.now(), animate: true })
    expect(departingEdges(without(hidden, ['ab']))).toEqual([])

    resetLiveChanges()
    useUI.getState().showOnly(['b', 'c'])
    noteDocumentChange(before, after, { now: performance.now(), animate: true })
    expect(departingEdges(after)).toEqual([])
  })

  it('leave nothing behind when a change is not to be animated', () => {
    const before = diagram()
    const after = without(before, ['ab'])
    noteDocumentChange(before, after, { now: performance.now(), animate: false })
    expect(departingEdges(after)).toEqual([])
  })
})

describe('connectors that a story\'s step took off the stage', () => {
  /** The diagram with its three shapes drawn, as the stage has them before the step. */
  function drawn(): ArchDocument {
    const doc = diagram()
    for (const node of Object.values(doc.nodes)) noteOnStage(node, true)
    return doc
  }

  it('are still to be drawn while they leave, though they are in the document and no longer shown', () => {
    const doc = drawn()
    // The story steps back: c goes off the stage, and the connector that loses its end goes with it.
    useUI.getState().showOnly(['a', 'b'], 'story')
    clockAt(1000)
    noteShownChange(['a', 'b', 'c'], ['a', 'b'], doc, { now: 1000, animate: true })
    const gone = departingEdges(doc)
    expect(gone.map((g) => g.edge.id)).toEqual(['bc'])
    // Drawn from the document it is still part of: its own object, its route and its layers there.
    expect(gone[0].edge).toBe(doc.edges.bc)
    expect(gone[0].doc).toBe(doc)
    expect(gone[0].route.length).toBeGreaterThan(100)
    expect(gone[0].layers).toEqual({ source: doc.layers[0].id, target: doc.layers[0].id })
    expect(departingPresence('bc')).toBe(1)
    // The connector that keeps both its ends is not leaving.
    expect(departingPresence('ab')).toBe(0)
    // It fades as one the document removed does, and is gone when its time is up.
    clockAt(1000 + LEAVE_MS / 2)
    expect(departingPresence('bc')).toBeGreaterThan(0)
    expect(departingPresence('bc')).toBeLessThan(0.5)
    clockAt(1000 + LEAVE_MS)
    expect(departingEdges(doc)).toEqual([])
  })

  it('are gone once they have faded, and at once when the set is not a story\'s to animate', () => {
    const doc = drawn()
    useUI.getState().showOnly(['a', 'b'], 'story')
    noteShownChange(['a', 'b', 'c'], ['a', 'b'], doc, { now: performance.now() - LEAVE_MS - 1, animate: true })
    expect(departingEdges(doc)).toEqual([])

    resetLiveChanges()
    // A person holds the set: it applies at once, and nothing leaves.
    useUI.getState().showOnly(['a', 'b'])
    noteShownChange(['a', 'b', 'c'], ['a', 'b'], doc, { now: performance.now(), animate: false })
    expect(departingEdges(doc)).toEqual([])
  })

  it('leave a connector the document removed to the rule it always had: not drawn when it was not shown', () => {
    const before = drawn()
    const after = without(before, ['ab'])
    useUI.getState().showOnly(['b', 'c'], 'story')
    noteDocumentChange(before, after, { now: performance.now(), animate: true })
    expect(departingEdges(after)).toEqual([])
  })
})
