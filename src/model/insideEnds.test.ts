import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from './defaults'
import { endShapes, insideShape, liveDiagrams, lostInsides, withoutLostInsides } from './insideEnds'
import type { ArchDocument, ID, NodeItem, SubDiagram } from './types'

/**
 * Source, W and After in the main diagram; W opens "g" (First, Mid, Last); "arrives" goes in at Mid, "leaves"
 * comes out of Last, "plain" says nothing. A second diagram "h" (Other) that nothing opens yet.
 */
function drawing(): ArchDocument {
  const doc = createDocument('Ways')
  const put = (id: ID, x: number): NodeItem => createNode({ id, concept: 'step', label: id, layerId: doc.groundLayerId, x, z: 0, theme: 'classic' })
  doc.nodes = { source: put('source', -300), w: put('w', 0), after: put('after', 300) }
  doc.nodes.w.explodesTo = 'g'
  doc.edges.arrives = createEdge({ id: 'arrives', source: 'source', target: 'w' })
  doc.edges.arrives.target.inside = 'mid'
  doc.edges.leaves = createEdge({ id: 'leaves', source: 'w', target: 'after' })
  doc.edges.leaves.source.inside = 'last'
  doc.edges.plain = createEdge({ id: 'plain', source: 'source', target: 'after' })
  const sub = (id: ID, shapes: ID[]): SubDiagram => ({
    id,
    name: `Inside ${id}`,
    layers: [createLayer('Layer 1', 0, `${id}l`)],
    groundLayerId: `${id}l`,
    nodes: Object.fromEntries(shapes.map((shape, i) => [shape, createNode({ id: shape, concept: 'step', label: shape, layerId: `${id}l`, x: i * 300, z: 0, theme: 'classic' })])),
    edges: {},
    views: [],
  })
  doc.diagrams = { g: sub('g', ['first', 'mid', 'last']), h: sub('h', ['other']) }
  return doc
}

/** The same document with the diagram inside W open: its content on the stage, the main diagram underneath. */
function opened(doc: ArchDocument): ArchDocument {
  const inner = doc.diagrams!.g
  return {
    ...doc,
    layers: inner.layers,
    groundLayerId: inner.groundLayerId,
    nodes: inner.nodes,
    edges: inner.edges,
    views: inner.views,
    openDiagramId: 'g',
    trail: [{ layers: doc.layers, groundLayerId: doc.groundLayerId, nodes: doc.nodes, edges: doc.edges, views: doc.views, diagramId: null, viaNodeId: 'w' }],
  }
}

/** A copy that shares nothing with the document but what an edit would leave alone: as immer hands one on. */
function edited(doc: ArchDocument, recipe: (draft: ArchDocument) => void): ArchDocument {
  const next = structuredClone(doc)
  recipe(next)
  return next
}

describe('the shape an end says', () => {
  it('is a shape of the diagram that the end’s shape opens, and nothing else', () => {
    const doc = drawing()
    expect(insideShape(doc, doc, doc.edges.arrives.target)?.id).toBe('mid')
    expect(insideShape(doc, doc, doc.edges.leaves.source)?.id).toBe('last')
    // Says none; says one that is not there; at a shape with no diagram inside; at a shape that is not there.
    expect(insideShape(doc, doc, doc.edges.plain.target)).toBeUndefined()
    expect(insideShape(doc, doc, { nodeId: 'w', side: 'auto', inside: 'nobody' })).toBeUndefined()
    expect(insideShape(doc, doc, { nodeId: 'after', side: 'auto', inside: 'mid' })).toBeUndefined()
    expect(insideShape(doc, doc, { nodeId: 'gone', side: 'auto', inside: 'mid' })).toBeUndefined()
    // A shape of another diagram is not one of this one.
    expect(insideShape(doc, doc, { nodeId: 'w', side: 'auto', inside: 'other' })).toBeUndefined()
    expect(insideShape(doc, doc, { nodeId: 'w', side: 'auto', inside: 'constructor' })).toBeUndefined()
  })

  it('is read from the diagram as it stands while that diagram is open', () => {
    const open = opened(drawing())
    // The entry of the open diagram in `diagrams` is out of date: the stage is the truth.
    delete open.nodes.mid
    expect(insideShape(open, open.trail![0], open.trail![0].edges.arrives.target)).toBeUndefined()
    expect(insideShape(open, open.trail![0], open.trail![0].edges.leaves.source)?.id).toBe('last')
    expect(liveDiagrams(open).map((one) => one.id)).toEqual(['g', null, 'h'])
    expect(liveDiagrams(drawing()).map((one) => one.id)).toEqual([null, 'g', 'h'])
  })
})

describe('the store lets go: every way an end can come to say a shape that is not there', () => {
  it('reads nothing where no shape and no diagram left, no shape’s diagram changed and no connector came', () => {
    const prev = drawing()
    // Dangling from the start, to show that nothing is read: a move, a label, a connector with nothing said.
    prev.edges.arrives.target.inside = 'nobody'
    const moved = edited(prev, (d) => {
      d.nodes.source.position = { x: -400, z: 0 }
      d.edges.plain.label = 'x'
      d.edges.more = createEdge({ id: 'more', source: 'after', target: 'source' })
    })
    moved.diagrams = prev.diagrams
    expect(withoutLostInsides(prev, moved)).toBe(moved)
    expect(withoutLostInsides(prev, prev)).toBe(prev)
    // Another document altogether is none of its business.
    expect(withoutLostInsides(prev, { ...moved, id: 'another' })).not.toBe(moved)
    expect(withoutLostInsides(prev, { ...moved, id: 'another' }).edges.arrives.target.inside).toBe('nobody')
  })

  it('1: the shape inside is deleted while its diagram is open: the end in the diagram underneath lets go, the others stay', () => {
    const prev = opened(drawing())
    const next = edited(prev, (d) => {
      delete d.nodes.mid
    })
    const tidy = withoutLostInsides(prev, next)
    expect(tidy.trail![0].edges.arrives.target).toEqual({ nodeId: 'w', side: 'auto' })
    expect('inside' in tidy.trail![0].edges.arrives.target).toBe(false)
    expect(tidy.trail![0].edges.leaves.source.inside).toBe('last')
    // Nothing in place: what was handed in is as it was.
    expect(next.trail![0].edges.arrives.target.inside).toBe('mid')
    expect(tidy.trail![0].edges.plain).toBe(next.trail![0].edges.plain)
    expect(lostInsides(prev, tidy)).toEqual([{ diagram: null, edge: 'arrives', end: 'target', shape: 'w' }])
  })

  it('1: the place on that shape goes with it: no key of it is left on the end', () => {
    const drawn = drawing()
    drawn.edges.arrives.target.insideAt = { side: 'n', offset: -0.4 }
    drawn.edges.leaves.source.insideAt = { side: 's', offset: 0.5 }
    const prev = opened(drawn)
    const next = edited(prev, (d) => {
      delete d.nodes.mid
    })
    const tidy = withoutLostInsides(prev, next)
    expect(tidy.trail![0].edges.arrives.target).toEqual({ nodeId: 'w', side: 'auto' })
    expect(tidy.trail![0].edges.leaves.source).toEqual({ nodeId: 'w', side: 'auto', inside: 'last', insideAt: { side: 's', offset: 0.5 } })
  })

  it('1: a shape inside a closed diagram is deleted (an operation, a fix): the end in the open diagram lets go', () => {
    const prev = drawing()
    const next = edited(prev, (d) => {
      delete d.diagrams!.g.nodes.last
    })
    const tidy = withoutLostInsides(prev, next)
    expect(tidy.edges.leaves.source).toEqual({ nodeId: 'w', side: 'auto' })
    expect(tidy.edges.arrives.target.inside).toBe('mid')
    expect(lostInsides(prev, tidy)).toEqual([{ diagram: null, edge: 'leaves', end: 'source', shape: 'w' }])
  })

  it('2: the shape loses its diagram, or is pointed at another: every end at it lets go', () => {
    const prev = drawing()
    const removed = withoutLostInsides(prev, edited(prev, (d) => {
      delete d.nodes.w.explodesTo
      delete d.diagrams!.g
    }))
    expect([removed.edges.arrives.target, removed.edges.leaves.source]).toEqual([{ nodeId: 'w', side: 'auto' }, { nodeId: 'w', side: 'auto' }])
    expect(lostInsides(prev, removed).map((one) => one.edge)).toEqual(['arrives', 'leaves'])
    const pointed = withoutLostInsides(prev, edited(prev, (d) => {
      d.nodes.w.explodesTo = 'h'
    }))
    expect([pointed.edges.arrives.target, pointed.edges.leaves.source]).toEqual([{ nodeId: 'w', side: 'auto' }, { nodeId: 'w', side: 'auto' }])
    expect(lostInsides(prev, pointed)).toHaveLength(2)
  })

  it('a diagram leaves the document: an end of another diagram that said a shape of it lets go', () => {
    const prev = drawing()
    // "h" holds a shape that opens "g" too, with a connector that goes in at First.
    prev.diagrams!.h.nodes.door = { ...prev.diagrams!.h.nodes.other, id: 'door', explodesTo: 'g' }
    prev.diagrams!.h.edges.deep = createEdge({ id: 'deep', source: 'other', target: 'door' })
    prev.diagrams!.h.edges.deep.target.inside = 'first'
    const next = edited(prev, (d) => {
      delete d.diagrams!.g
      delete d.nodes.w.explodesTo
    })
    const tidy = withoutLostInsides(prev, next)
    expect(tidy.diagrams!.h.edges.deep.target).toEqual({ nodeId: 'door', side: 'auto' })
    expect(tidy.edges.arrives.target).toEqual({ nodeId: 'w', side: 'auto' })
    expect(lostInsides(prev, tidy).map((one) => [one.diagram, one.edge])).toEqual([[null, 'arrives'], [null, 'leaves'], ['h', 'deep']])
  })

  it('7: a connector comes by a paste without the diagram its end names: it comes with nothing said', () => {
    const prev = drawing()
    const next = edited(prev, (d) => {
      d.nodes.pasted = { ...d.nodes.after, id: 'pasted', explodesTo: undefined }
      d.edges.came = createEdge({ id: 'came', source: 'source', target: 'pasted' })
      d.edges.came.target.inside = 'mid'
      // One that came with its diagram keeps what it says.
      d.nodes.twin = { ...d.nodes.w, id: 'twin' }
      d.edges.kept = createEdge({ id: 'kept', source: 'source', target: 'twin' })
      d.edges.kept.target.inside = 'first'
    })
    const tidy = withoutLostInsides(prev, next)
    expect(tidy.edges.came.target).toEqual({ nodeId: 'pasted', side: 'auto' })
    expect(tidy.edges.kept.target.inside).toBe('first')
    // It never said anything in this document: nothing was lost, and nothing is told.
    expect(lostInsides(prev, tidy)).toEqual([])
  })
})

describe('what was lost, for the person to be told', () => {
  it('is an end that said a shape, says nothing now, is at the same shape, and whose shape inside is not there', () => {
    const prev = drawing()
    // Taken off by a person: the shape inside is still there. Not lost.
    const cleared = edited(prev, (d) => {
      delete d.edges.arrives.target.inside
    })
    expect(lostInsides(prev, cleared)).toEqual([])
    // Given another shape: not lost either.
    const moved = edited(prev, (d) => {
      d.edges.arrives.target = { nodeId: 'after', side: 'auto' }
    })
    expect(lostInsides(prev, moved)).toEqual([])
    // Says another shape now: not lost.
    const other = edited(prev, (d) => {
      d.edges.arrives.target.inside = 'first'
      delete d.diagrams!.g.nodes.mid
    })
    expect(lostInsides(prev, other)).toEqual([])
    // The connector itself is gone: nothing of it to tell.
    const gone = edited(prev, (d) => {
      delete d.edges.arrives
      delete d.diagrams!.g.nodes.mid
    })
    expect(lostInsides(prev, gone)).toEqual([])
    expect(lostInsides(prev, prev)).toEqual([])
    expect(lostInsides(prev, { ...cleared, id: 'another' })).toEqual([])
  })
})

describe('the shapes a way stands at while nobody has said one, read from the diagram’s own connectors', () => {
  /** "g" of the drawing with its three shapes joined as told: each pair a connector from the first to the second. */
  function joined(pairs: Array<[ID, ID]>): SubDiagram {
    const inner = drawing().diagrams!.g
    for (const [from, to] of pairs) inner.edges[`${from}-${to}`] = createEdge({ id: `${from}-${to}`, source: from, target: to })
    return inner
  }
  const ids = (shapes: NodeItem[]): ID[] => shapes.map((shape) => shape.id)

  it('a way in stands at a shape no connector comes into, a way out at a shape none leaves', () => {
    const row = joined([['first', 'mid'], ['mid', 'last']])
    const shapes = Object.values(row.nodes)
    expect(ids(endShapes(row, 'in', shapes))).toEqual(['first'])
    expect(ids(endShapes(row, 'out', shapes))).toEqual(['last'])
  })

  it('names every such shape: two that nothing comes into are both first', () => {
    const fork = joined([['first', 'last'], ['mid', 'last']])
    expect(ids(endShapes(fork, 'in', Object.values(fork.nodes)))).toEqual(['first', 'mid'])
    expect(ids(endShapes(fork, 'out', Object.values(fork.nodes)))).toEqual(['last'])
  })

  it('with no connector, and in a ring where every shape has one each way, every shape handed in', () => {
    const loose = joined([])
    expect(ids(endShapes(loose, 'in', Object.values(loose.nodes)))).toEqual(['first', 'mid', 'last'])
    const ring = joined([['first', 'mid'], ['mid', 'last'], ['last', 'first']])
    expect(ids(endShapes(ring, 'in', Object.values(ring.nodes)))).toEqual(['first', 'mid', 'last'])
    expect(ids(endShapes(ring, 'out', Object.values(ring.nodes)))).toEqual(['first', 'mid', 'last'])
  })

  it('a connector from a shape to itself, and one whose other shape is gone, count for nothing', () => {
    const odd = joined([['first', 'first'], ['gone', 'mid'], ['mid', 'last']])
    expect(ids(endShapes(odd, 'in', Object.values(odd.nodes)))).toEqual(['first', 'mid'])
  })

  it('answers among the shapes it is handed alone, judged by every connector of the diagram', () => {
    const row = joined([['first', 'mid'], ['mid', 'last']])
    expect(ids(endShapes(row, 'in', [row.nodes.mid, row.nodes.last]))).toEqual(['mid', 'last'])
    expect(ids(endShapes(row, 'out', [row.nodes.first, row.nodes.last]))).toEqual(['last'])
  })
})
