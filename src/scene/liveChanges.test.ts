import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import {
  ARRIVE_MS,
  easeOut,
  easeOutBack,
  edgeArrival,
  LEAVE_MS,
  leavingEdges,
  leavingNodes,
  liveChangesActive,
  nodeArrival,
  noteDocumentChange,
  noteShownChange,
  resetLiveChanges,
  STAGGER_MAX_MS,
  STAGGER_MS,
  startLiveChanges,
} from './liveChanges'
import { noteOnStage, wasOnStage } from './nodes/onStage'

function docWith(nodeIds: string[], edges: Array<[string, string, string]> = []): ArchDocument {
  const doc = createDocument('Test')
  doc.id = 'doc'
  const layerId = doc.layers[0].id
  for (const id of nodeIds) doc.nodes[id] = createNode({ id, layerId, kind: 'box' })
  for (const [id, source, target] of edges) doc.edges[id] = createEdge({ id, source, target })
  return doc
}

beforeEach(() => resetLiveChanges())

describe('things arriving', () => {
  it('lets new shapes arrive one after another, and a new connector once its shapes are nearly there', () => {
    const before = docWith(['a'])
    const after = docWith(['a', 'b', 'c', 'd'], [['e', 'b', 'c']])
    noteDocumentChange(before, after, { now: 1000, animate: true })
    expect(nodeArrival('a', 1000)).toBe(1) // was there already
    expect(nodeArrival('b', 1000)).toBe(0)
    expect(nodeArrival('c', 1000 + STAGGER_MS)).toBe(0)
    expect(nodeArrival('b', 1000 + ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(nodeArrival('c', 1000 + ARRIVE_MS / 2)).toBeLessThan(0.5)
    expect(edgeArrival('e', 1000 + STAGGER_MS)).toBe(0)
    expect(edgeArrival('e', 1000 + STAGGER_MS + ARRIVE_MS * 0.55 + ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(liveChangesActive(1000 + 100)).toBe(true)
    const done = 1000 + STAGGER_MS + ARRIVE_MS * 0.55 + ARRIVE_MS + 1
    expect([nodeArrival('b', done), nodeArrival('d', done), edgeArrival('e', done)]).toEqual([1, 1, 1])
    expect(liveChangesActive(done)).toBe(false)
  })

  it('never takes long to get a large batch going', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `n${i}`)
    noteDocumentChange(docWith([]), docWith(ids), { now: 0, animate: true })
    expect(nodeArrival('n199', STAGGER_MAX_MS + 1)).toBeGreaterThan(0)
    expect(liveChangesActive(STAGGER_MAX_MS + ARRIVE_MS + 1)).toBe(false)
  })
})

describe('things leaving', () => {
  it('keeps removed shapes and connectors for a moment, with the document they were part of', () => {
    const before = docWith(['a', 'b'], [['e', 'a', 'b']])
    const after = docWith(['a'])
    noteDocumentChange(before, after, { now: 500, animate: true })
    const nodes = leavingNodes(500 + LEAVE_MS / 2)
    expect(nodes.map((l) => l.node.id)).toEqual(['b'])
    expect(nodes[0].doc).toBe(before)
    expect(nodes[0].progress).toBeCloseTo(0.5, 6)
    expect(leavingEdges(500 + LEAVE_MS / 2).map((l) => l.edge.id)).toEqual(['e'])
    expect(leavingNodes(500 + LEAVE_MS + 1)).toEqual([])
    expect(leavingEdges(500 + LEAVE_MS + 1)).toEqual([])
    expect(liveChangesActive(500 + LEAVE_MS + 1)).toBe(false)
  })

  it('lets a shape that comes back (undo) arrive instead of lingering as a leftover', () => {
    const withB = docWith(['a', 'b'])
    const withoutB = docWith(['a'])
    noteDocumentChange(withB, withoutB, { now: 0, animate: true })
    noteDocumentChange(withoutB, withB, { now: 50, animate: true })
    expect(leavingNodes(60)).toEqual([])
    expect(nodeArrival('b', 50)).toBe(0)
  })
})

describe('when nothing should move', () => {
  it('has everything in place at once: another document, a drag, an export, reduced motion', () => {
    noteDocumentChange(docWith(['a']), docWith(['a', 'b']), { now: 0, animate: true })
    noteDocumentChange(docWith(['a', 'b']), docWith(['c']), { now: 10, animate: false })
    expect([nodeArrival('b', 10), nodeArrival('c', 10)]).toEqual([1, 1])
    expect(leavingNodes(10)).toEqual([])
    expect(liveChangesActive(10)).toBe(false)
  })
})

/** Says that these shapes are drawn, as their views do (scene/nodes/onStage.ts). */
function drawn(doc: ArchDocument, ids: string[]): void {
  for (const id of ids) noteOnStage(doc.nodes[id], true)
}

describe('a story brings parts onto the stage (the shown set, docs/design/ai-factory-spec.md 6.6)', () => {
  it('lets the shapes that come into the set arrive one after another, and a connector once both its ends are nearly there', () => {
    const doc = docWith(['a', 'b', 'c', 'd'], [
      ['bc', 'b', 'c'],
      ['ab', 'a', 'b'],
      ['ad', 'a', 'd'],
    ])
    noteShownChange(['a'], ['a', 'b', 'c'], doc, { now: 1000, animate: true })
    expect(nodeArrival('a', 1000)).toBe(1) // was on the stage already
    expect(nodeArrival('b', 1000)).toBe(0)
    expect(nodeArrival('b', 1000 + ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(nodeArrival('c', 1000 + STAGGER_MS)).toBe(0)
    expect(nodeArrival('c', 1000 + STAGGER_MS + ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(nodeArrival('d', 1000)).toBe(1) // not in the set: nothing of it is on its way
    // b to c waits for c, the later of its two shapes; a to b for b, and then its turn among the connectors.
    const bc = 1000 + STAGGER_MS + ARRIVE_MS * 0.55
    const ab = 1000 + ARRIVE_MS * 0.55 + STAGGER_MS / 2
    expect(edgeArrival('bc', bc)).toBe(0)
    expect(edgeArrival('bc', bc + ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(edgeArrival('ab', ab)).toBe(0)
    expect(edgeArrival('ab', ab + ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(edgeArrival('ad', 1000)).toBe(1) // d is not on the stage, so neither is the connector
    expect(liveChangesActive(1000 + 100)).toBe(true)
    const done = bc + ARRIVE_MS + 1
    expect([nodeArrival('b', done), nodeArrival('c', done), edgeArrival('bc', done), edgeArrival('ab', done)]).toEqual([1, 1, 1, 1])
    expect(liveChangesActive(done)).toBe(false)
    expect(leavingNodes(1000)).toEqual([])
  })

  it('never takes long to get a large part going', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `n${i}`)
    noteShownChange(['n0'], ids, docWith(ids), { now: 0, animate: true })
    expect(nodeArrival('n199', STAGGER_MAX_MS + 1)).toBeGreaterThan(0)
    expect(liveChangesActive(STAGGER_MAX_MS + ARRIVE_MS + 1)).toBe(false)
  })

  it('goes from the whole factory to its first part: nothing arrives, the rest leaves', () => {
    const doc = docWith(['a', 'b', 'c'])
    drawn(doc, ['a', 'b', 'c'])
    noteShownChange(null, ['a'], doc, { now: 0, animate: true })
    expect([nodeArrival('a', 0), nodeArrival('b', 0), nodeArrival('c', 0)]).toEqual([1, 1, 1])
    expect(leavingNodes(10).map((l) => l.node.id)).toEqual(['b', 'c'])
  })

  it('leaves a shape alone that the document is bringing in at this very moment', () => {
    const before = docWith(['a'])
    const after = docWith(['a', 'x'])
    noteDocumentChange(before, after, { now: 0, animate: true })
    // store/sync.ts adds a shape that was just drawn to the set a story holds.
    noteShownChange(['a'], ['a', 'x'], after, { now: 10, animate: true })
    expect(nodeArrival('x', ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
  })
})

describe('a story takes parts off the stage again', () => {
  it('keeps what goes out of the set for a moment: a picture of each shape, the connectors themselves', () => {
    const doc = docWith(['a', 'b', 'c'], [
      ['bc', 'b', 'c'],
      ['ab', 'a', 'b'],
    ])
    drawn(doc, ['a', 'b', 'c'])
    noteShownChange(['a', 'b', 'c'], ['a'], doc, { now: 500, animate: true })
    const nodes = leavingNodes(500 + LEAVE_MS / 2)
    expect(nodes.map((l) => l.node.id)).toEqual(['b', 'c'])
    expect(nodes.every((l) => l.unshown === true && l.doc === doc)).toBe(true)
    expect(nodes[0].progress).toBeCloseTo(0.5, 6)
    // The shape is still in the diagram and its own view has stopped drawing it: what leaves is a picture of it,
    // equal to it, which the shapes' module takes for a shape that was on the stage.
    expect(nodes[0].node).not.toBe(doc.nodes.b)
    expect(nodes[0].node).toEqual(doc.nodes.b)
    expect(wasOnStage(nodes[0].node, nodes[0].doc)).toBe(true)
    // The same picture every frame: the scene keeps one view for it.
    expect(leavingNodes(500 + LEAVE_MS / 2 + 16)[0].node).toBe(nodes[0].node)
    const edges = leavingEdges(500 + LEAVE_MS / 2)
    expect(edges.map((l) => l.edge.id).sort()).toEqual(['ab', 'bc'])
    expect(edges.every((l) => l.unshown === true && l.doc === doc && l.edge === doc.edges[l.edge.id])).toBe(true)
    expect(liveChangesActive(500 + LEAVE_MS - 1)).toBe(true)
    expect(leavingNodes(500 + LEAVE_MS + 1)).toEqual([])
    expect(leavingEdges(500 + LEAVE_MS + 1)).toEqual([])
    expect(liveChangesActive(500 + LEAVE_MS + 1)).toBe(false)
  })

  it('says nothing of what was not drawn: a shape on a hidden layer, one whose view has not drawn it yet', () => {
    const doc = docWith(['a', 'b', 'c', 'h'], [
      ['bc', 'b', 'c'],
      ['bh', 'b', 'h'],
    ])
    const hidden = { ...doc.layers[0], id: 'hidden', visible: false }
    doc.layers.push(hidden)
    doc.nodes.h.layerId = hidden.id
    drawn(doc, ['a', 'b', 'h']) // c has no view yet; h's layer is hidden
    noteShownChange(['a', 'b', 'c', 'h'], ['a'], doc, { now: 0, animate: true })
    expect(leavingNodes(10).map((l) => l.node.id)).toEqual(['b'])
    expect(leavingEdges(10)).toEqual([])
  })

  it('marks what the document removed as before, with no `unshown`', () => {
    const before = docWith(['a', 'b'], [['ab', 'a', 'b']])
    noteDocumentChange(before, docWith(['a']), { now: 0, animate: true })
    expect(leavingNodes(10)[0]).toEqual({ node: before.nodes.b, doc: before, progress: 10 / LEAVE_MS })
    expect(leavingNodes(10)[0].node).toBe(before.nodes.b)
    expect('unshown' in leavingEdges(10)[0]).toBe(false)
  })

  it('lets a shape that comes back while it is leaving arrive, and one that goes while it is arriving leave', () => {
    const doc = docWith(['a', 'b'], [['ab', 'a', 'b']])
    drawn(doc, ['a', 'b'])
    noteShownChange(['a', 'b'], ['a'], doc, { now: 0, animate: true })
    noteShownChange(['a'], ['a', 'b'], doc, { now: 50, animate: true })
    expect(leavingNodes(60)).toEqual([])
    expect(leavingEdges(60)).toEqual([])
    expect(nodeArrival('b', 50)).toBe(0)
    expect(edgeArrival('ab', 60)).toBe(0)
    noteShownChange(['a', 'b'], ['a'], doc, { now: 100, animate: true })
    expect([nodeArrival('b', 100), edgeArrival('ab', 100)]).toEqual([1, 1])
    expect(leavingNodes(110).map((l) => l.node.id)).toEqual(['b'])
    // The connector waited for its shape and had drawn nothing of itself yet: nothing of it leaves.
    expect(leavingEdges(110)).toEqual([])
  })

  it('a step back in the middle of an arrival: what had not begun makes no picture, what had begun leaves from as solid as it was', () => {
    const doc = docWith(['a', 'b', 'c', 'd'], [
      ['ab', 'a', 'b'],
      ['bc', 'b', 'c'],
    ])
    drawn(doc, ['a', 'b', 'c', 'd'])
    noteShownChange(['a'], ['a', 'b', 'c', 'd'], doc, { now: 0, animate: true })
    // 60 ms on, b is a seventh of its way in, c has only just begun, and d's turn in the batch has not come.
    const now = STAGGER_MS + 15
    const [b, c] = [nodeArrival('b', now), nodeArrival('c', now)]
    expect(b).toBeCloseTo(now / ARRIVE_MS, 6)
    expect(c).toBeCloseTo(15 / ARRIVE_MS, 6)
    expect(nodeArrival('d', now)).toBe(0)
    noteShownChange(['a', 'b', 'c', 'd'], ['a'], doc, { now, animate: true })
    const leaving = leavingNodes(now)
    expect(leaving.map((l) => l.node.id)).toEqual(['b', 'c'])
    // An arriving shape is drawn `easeOut(arrival)` solid and a leaving one `1 - easeOut(progress)`: the picture
    // takes over where the shape was, and never at its full size.
    expect(1 - easeOut(leaving[0].progress)).toBeCloseTo(easeOut(b), 6)
    expect(1 - easeOut(leaving[1].progress)).toBeCloseTo(easeOut(c), 6)
    expect(leaving[1].progress).toBeGreaterThan(leaving[0].progress)
    // No connector had begun to draw itself, so none leaves; and nothing goes on arriving.
    expect(leavingEdges(now)).toEqual([])
    expect([nodeArrival('b', now), nodeArrival('c', now), nodeArrival('d', now), edgeArrival('ab', now)]).toEqual([1, 1, 1, 1])
    // What was only partly there is gone sooner than what stood whole.
    expect(leavingNodes(now + LEAVE_MS * (1 - leaving[0].progress) + 1)).toEqual([])
    expect(liveChangesActive(now + LEAVE_MS)).toBe(false)
  })

  it('a connector that was drawing itself leaves from as far as it had come, and its shape, which stood, whole', () => {
    const doc = docWith(['a', 'b'], [['ab', 'a', 'b']])
    drawn(doc, ['a', 'b'])
    noteShownChange(['a'], ['a', 'b'], doc, { now: 0, animate: true })
    const now = ARRIVE_MS * 0.55 + ARRIVE_MS / 2
    expect(edgeArrival('ab', now)).toBeCloseTo(0.5, 6)
    noteShownChange(['a', 'b'], ['a'], doc, { now, animate: true })
    const [edge] = leavingEdges(now)
    expect(edge.edge).toBe(doc.edges.ab)
    expect(1 - easeOut(edge.progress)).toBeCloseTo(easeOut(0.5), 6)
    expect(leavingNodes(now).map((l) => [l.node.id, l.progress])).toEqual([['b', 0]])
  })
})

describe('when the set is not a story’s, or nothing should move', () => {
  it('has the set apply at once', () => {
    const doc = docWith(['a', 'b', 'c'], [['ab', 'a', 'b']])
    drawn(doc, ['a', 'b', 'c'])
    noteShownChange(['a', 'c'], ['a', 'b'], doc, { now: 0, animate: false })
    expect([nodeArrival('b', 0), edgeArrival('ab', 0)]).toEqual([1, 1])
    expect(leavingNodes(0)).toEqual([])
    expect(liveChangesActive(0)).toBe(false)
  })

  it('has everything a story put on its way where it is, and leaves what the document put on its way alone', () => {
    const before = docWith(['a', 'b', 'c', 'gone'], [['ab', 'a', 'b']])
    const doc = docWith(['a', 'b', 'c', 'new'], [['ab', 'a', 'b']])
    drawn(doc, ['a', 'b', 'c'])
    // The agent adds a shape and removes another; then a story's step brings b in and takes c off.
    noteDocumentChange(before, doc, { now: 0, animate: true })
    noteShownChange(['a', 'c', 'new'], ['a', 'b', 'new'], doc, { now: 10, animate: true })
    expect(nodeArrival('b', 10)).toBe(0)
    expect(leavingNodes(20).map((l) => l.node.id).sort()).toEqual(['c', 'gone'])
    // The set is given back (the stage stops telling), or a person takes it: everything is there at once.
    noteShownChange(['a', 'b', 'new'], null, doc, { now: 30, animate: false })
    expect([nodeArrival('b', 30), edgeArrival('ab', 30)]).toEqual([1, 1])
    expect(leavingNodes(40).map((l) => l.node.id)).toEqual(['gone'])
    expect(nodeArrival('new', ARRIVE_MS / 2)).toBeCloseTo(0.5, 6)
    expect(liveChangesActive(40)).toBe(true)
  })
})

describe('following the stores', () => {
  let stop: () => void
  const ui = () => useUI.getState()
  /** Three shapes and two connectors on the stage, all drawn; returns the ids. */
  function onStage() {
    useDoc.getState().newDocument('Live')
    const layerId = useDoc.getState().doc.layers[0].id
    const [a, b, c] = [0, 1, 2].map(() => useDoc.getState().addNode({ layerId }))
    const ab = useDoc.getState().addEdge({ source: a, target: b })!
    const bc = useDoc.getState().addEdge({ source: b, target: c })!
    resetLiveChanges()
    drawn(useDoc.getState().doc, [a, b, c])
    return { a, b, c, ab, bc }
  }
  /** What is on its way right now: [shapes arriving, connectors arriving, shapes leaving, connectors leaving]. */
  const moving = (ids: { a: string; b: string; c: string; ab: string; bc: string }) => [
    [ids.a, ids.b, ids.c].filter((id) => nodeArrival(id) < 1).length,
    [ids.ab, ids.bc].filter((id) => edgeArrival(id) < 1).length,
    leavingNodes().length,
    leavingEdges().length,
  ]

  beforeEach(() => {
    useUI.setState({ shownNodeIds: null, shownBy: null, exporting: false, diagramTransition: null })
    stop = startLiveChanges()
  })
  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
  })

  it('a story’s set: a growing list arrives, a shrinking one leaves', () => {
    const ids = onStage()
    ui().showOnly([ids.a], 'story')
    expect(moving(ids)).toEqual([0, 0, 2, 2])
    resetLiveChanges()
    ui().showOnly([ids.a, ids.b, ids.c], 'story')
    expect(moving(ids)).toEqual([2, 2, 0, 0])
  })

  it('giving the set back has everything there at once', () => {
    const ids = onStage()
    ui().showOnly([ids.a], 'story')
    ui().showOnly([ids.a, ids.b], 'story')
    expect(moving(ids)).toEqual([1, 1, 1, 1])
    ui().showOnly(null)
    expect(moving(ids)).toEqual([0, 0, 0, 0])
  })

  it('a person’s set applies at once, as it always did, also when it takes a story’s over', () => {
    const ids = onStage()
    ui().showOnly([ids.a])
    expect(moving(ids)).toEqual([0, 0, 0, 0])
    ui().showOnly([ids.a, ids.b])
    expect(moving(ids)).toEqual([0, 0, 0, 0])
    ui().showOnly(null)
    ui().showOnly([ids.a], 'story')
    ui().showOnly([ids.a, ids.b], 'story')
    ui().showOnly([ids.a, ids.b, ids.c])
    expect(moving(ids)).toEqual([0, 0, 0, 0])
  })

  it('nothing moves during a capture, while a shape explodes or collapses, or with reduced motion', () => {
    const ids = onStage()
    useUI.setState({ exporting: true })
    ui().showOnly([ids.a], 'story')
    ui().showOnly([ids.a, ids.b], 'story')
    expect(moving(ids)).toEqual([0, 0, 0, 0])
    useUI.setState({ exporting: false, diagramTransition: 'entering' })
    ui().showOnly([ids.a], 'story')
    ui().showOnly([ids.a, ids.c], 'story')
    expect(moving(ids)).toEqual([0, 0, 0, 0])
    useUI.setState({ diagramTransition: null })
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    ui().showOnly([ids.a], 'story')
    ui().showOnly([ids.a, ids.b, ids.c], 'story')
    expect(moving(ids)).toEqual([0, 0, 0, 0])
  })

  it('goes on following the document: what is added arrives, what is removed leaves', () => {
    const ids = onStage()
    const layerId = useDoc.getState().doc.layers[0].id
    const d = useDoc.getState().addNode({ layerId })
    expect(nodeArrival(d)).toBeLessThan(1)
    useDoc.getState().removeNodes([ids.c])
    expect(leavingNodes().map((l) => l.node.id)).toEqual([ids.c])
    expect(leavingNodes()[0].unshown).toBeUndefined()
  })
})

describe('easing', () => {
  it('starts at 0, ends at 1, and the pop overshoots a little on the way', () => {
    expect([easeOut(0), easeOut(1), easeOutBack(0), easeOutBack(1)].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 1, 0, 1])
    expect(easeOut(0.5)).toBeGreaterThan(0.5)
    expect(Math.max(...Array.from({ length: 50 }, (_, i) => easeOutBack(i / 49)))).toBeGreaterThan(1.02)
    expect(easeOut(-3)).toBe(0)
    expect(easeOut(3)).toBe(1)
  })
})
