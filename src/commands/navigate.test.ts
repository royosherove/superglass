import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { NodeItem } from '../model/types'
import { cycleOrder, edgeReadingOrder, flowOrder, pickInDirection, readingOrder, stepIn } from './navigate'

function shape(id: string, x: number, z: number, layerId = 'base', depth = 80): NodeItem {
  return createNode({ id, layerId, x, z, size: { depth } })
}

const ids = (nodes: Array<{ id: string }>) => nodes.map((n) => n.id)

describe('readingOrder', () => {
  it('reads row by row, left to right', () => {
    const nodes = [shape('d', 200, 200), shape('b', 200, 0), shape('c', 0, 200), shape('a', 0, 0)]
    expect(ids(readingOrder(nodes))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('reads shapes that sit a little higher or lower as one row', () => {
    const nodes = [shape('a', 0, 10), shape('b', 200, 0), shape('c', 400, 30), shape('d', 0, 200)]
    expect(ids(readingOrder(nodes))).toEqual(['a', 'b', 'c', 'd'])
  })

  it('starts a new row once a shape is clearly lower', () => {
    const nodes = [shape('a', 300, 0), shape('b', 0, 60)]
    expect(ids(readingOrder(nodes))).toEqual(['a', 'b'])
  })
})

describe('cycleOrder', () => {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  const nodes = [shape('t1', 0, 0, 'top'), shape('b2', 200, 0), shape('m1', 0, 0, 'mid'), shape('b1', 0, 0)]

  it('starts with the active layer, goes on down the stack and wraps round to the top', () => {
    expect(ids(cycleOrder(doc, 'base', nodes))).toEqual(['b1', 'b2', 't1', 'm1'])
    expect(ids(cycleOrder(doc, 'mid', nodes))).toEqual(['m1', 'b1', 'b2', 't1'])
    expect(ids(cycleOrder(doc, 'top', nodes))).toEqual(['t1', 'm1', 'b1', 'b2'])
  })

  it('is one cycle whichever layer is active: only the starting point turns', () => {
    const cycle = ids(cycleOrder(doc, 'top', nodes))
    for (const active of ['base', 'mid', 'top']) {
      const order = ids(cycleOrder(doc, active, nodes))
      const at = cycle.indexOf(order[0])
      expect(order, active).toEqual([...cycle.slice(at), ...cycle.slice(0, at)])
    }
  })

  it('starts on the next layer down that has a shape when the active layer has none', () => {
    const sparse = nodes.filter((n) => n.layerId !== 'mid')
    expect(ids(cycleOrder(doc, 'mid', sparse))).toEqual(['b1', 'b2', 't1'])
    // A layer the document does not know still gets its turn, last.
    expect(ids(cycleOrder(doc, 'base', [...sparse, shape('x1', 0, 0, 'gone')]))).toEqual(['b1', 'b2', 't1', 'x1'])
  })
})

describe('stepIn', () => {
  const order = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('steps forward and back, wrapping round', () => {
    expect(stepIn(order, 'a', 1)?.id).toBe('b')
    expect(stepIn(order, 'c', 1)?.id).toBe('a')
    expect(stepIn(order, 'a', -1)?.id).toBe('c')
  })

  it('starts at the first, or the last going backwards, when nothing is current', () => {
    expect(stepIn(order, undefined, 1)?.id).toBe('a')
    expect(stepIn(order, undefined, -1)?.id).toBe('c')
    expect(stepIn(order, 'gone', 1)?.id).toBe('a')
  })

  it('has nowhere to go in an empty list', () => {
    expect(stepIn([], 'a', 1)).toBeNull()
  })
})

describe('pickInDirection', () => {
  const from = shape('from', 0, 0)
  const RIGHT = { x: 1, z: 0 }
  const LEFT = { x: -1, z: 0 }
  const UP = { x: 0, z: -1 }
  const DOWN = { x: 0, z: 1 }

  it('finds the nearest shape that way', () => {
    const others = [shape('near', 200, 0), shape('far', 500, 0), shape('behind', -200, 0), shape('above', 0, -200)]
    expect(pickInDirection(from, RIGHT, others)?.id).toBe('near')
    expect(pickInDirection(from, LEFT, others)?.id).toBe('behind')
    expect(pickInDirection(from, UP, others)?.id).toBe('above')
    expect(pickInDirection(from, DOWN, others)).toBeNull()
  })

  it('only looks inside a quarter-circle cone', () => {
    const steep = shape('steep', 100, 150)
    expect(pickInDirection(from, RIGHT, [steep])).toBeNull()
    expect(pickInDirection(from, DOWN, [steep])?.id).toBe('steep')
  })

  it('prefers a shape straight ahead over a slightly nearer one off to the side', () => {
    const ahead = shape('ahead', 240, 0)
    const aside = shape('aside', 180, 120)
    expect(pickInDirection(from, RIGHT, [aside, ahead])?.id).toBe('ahead')
  })

  it('prefers the same layer and falls back to the others', () => {
    const upstairs = shape('upstairs', 150, 0, 'top')
    const sameLayer = shape('same', 400, 0)
    expect(pickInDirection(from, RIGHT, [upstairs, sameLayer])?.id).toBe('same')
    expect(pickInDirection(from, RIGHT, [upstairs])?.id).toBe('upstairs')
  })

  it('never picks the shape it starts from', () => {
    expect(pickInDirection(from, RIGHT, [from])).toBeNull()
  })
})

describe('edgeReadingOrder', () => {
  it('orders connectors by where their middles are', () => {
    const doc = createDocument('Test')
    for (const n of [shape('a', 0, 0), shape('b', 300, 0), shape('c', 0, 300), shape('d', 300, 300)]) doc.nodes[n.id] = n
    const low = createEdge({ id: 'low', source: 'c', target: 'd' })
    const high = createEdge({ id: 'high', source: 'a', target: 'b' })
    const left = createEdge({ id: 'left', source: 'a', target: 'c' })
    expect(ids(edgeReadingOrder(doc, [low, left, high]))).toEqual(['high', 'left', 'low'])
  })
})

describe('flowOrder', () => {
  /** A drawing of these shapes on two layers (base, upper), with a connector for each pair. */
  function drawing(shapes: NodeItem[], ways: Array<[from: string, to: string]>) {
    const doc = createDocument('Test')
    doc.layers = [createLayer('Base', 0, 'base'), createLayer('Upper', 1, 'upper')]
    for (const node of shapes) doc.nodes[node.id] = node
    ways.forEach(([source, target], index) => {
      const edge = createEdge({ id: `e${index}`, source, target })
      doc.edges[edge.id] = edge
    })
    return doc
  }
  const walk = (shapes: NodeItem[], ways: Array<[string, string]>, candidates: NodeItem[] = shapes) => ids(flowOrder(drawing(shapes, ways), candidates))

  it('follows a line from where it starts, wherever its shapes stand', () => {
    const shapes = [shape('b', 0, 0), shape('c', 200, 0), shape('a', 400, 0)]
    expect(walk(shapes, [['a', 'b'], ['b', 'c']])).toEqual(['a', 'b', 'c'])
  })

  it('goes round a corner with the connectors, not row by row', () => {
    const shapes = [shape('a', 0, 0), shape('b', 200, 0), shape('c', 200, 200), shape('d', 0, 200)]
    expect(ids(readingOrder(shapes))).toEqual(['a', 'b', 'd', 'c'])
    expect(walk(shapes, [['a', 'b'], ['b', 'c'], ['c', 'd']])).toEqual(['a', 'b', 'c', 'd'])
  })

  it('at a fork takes the first branch to its end, then the second', () => {
    const shapes = [shape('a', 0, 100), shape('b', 200, 0), shape('c', 200, 200), shape('d', 400, 0), shape('e', 400, 200)]
    // the connectors are written in another order than the shapes stand in: the places decide
    expect(walk(shapes, [['a', 'c'], ['a', 'b'], ['c', 'e'], ['b', 'd']])).toEqual(['a', 'b', 'd', 'c', 'e'])
  })

  it('ends a branch at a way back: no shape is visited twice and nothing loops', () => {
    const shapes = [shape('a', 0, 0), shape('b', 200, 0), shape('c', 400, 0), shape('d', 600, 0)]
    expect(walk(shapes, [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'b']])).toEqual(['a', 'b', 'c', 'd'])
  })

  it('visits two branches that meet again once: the shape where they meet belongs to the first', () => {
    const shapes = [shape('a', 0, 100), shape('b', 200, 0), shape('c', 200, 200), shape('d', 400, 100)]
    expect(walk(shapes, [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd']])).toEqual(['a', 'b', 'd', 'c'])
  })

  it('takes the starts in the order of their places, and a ring with no start after every walk', () => {
    const shapes = [shape('x', 0, 0), shape('y', 200, 0), shape('z', 400, 0), shape('p', 0, 400), shape('q', 200, 400), shape('a', 0, 200), shape('b', 200, 200)]
    const ring: Array<[string, string]> = [['x', 'y'], ['y', 'z'], ['z', 'x']]
    expect(walk(shapes, [...ring, ['p', 'q'], ['a', 'b']])).toEqual(['a', 'b', 'p', 'q', 'x', 'y', 'z'])
  })

  it('leaves what no connector touches for last, in the order of its places: a text, a note, a zone, a lone shape', () => {
    const text = createNode({ id: 'text', layerId: 'base', kind: 'text', x: -200, z: -200 })
    const zone = createNode({ id: 'zone', layerId: 'base', kind: 'zone', x: 100, z: -100 })
    const note = createNode({ id: 'note', layerId: 'base', kind: 'note', x: 600, z: 0 })
    const shapes = [text, zone, shape('a', 0, 0), shape('b', 200, 0), note, shape('lone', 0, 300)]
    expect(walk(shapes, [['a', 'b']])).toEqual(['a', 'b', 'text', 'zone', 'note', 'lone'])
  })

  it('goes where the connector goes across the layers, the same whichever layer is in hand', () => {
    const shapes = [shape('r', 400, 0, 'upper'), shape('a', 0, 0), shape('b', 200, 0), shape('s', 0, 200, 'upper')]
    expect(walk(shapes, [['a', 'b'], ['b', 'r'], ['r', 's']])).toEqual(['a', 'b', 'r', 's'])
  })

  it('is one cycle through every candidate, each once', () => {
    const shapes = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, index) => shape(id, (index % 3) * 200, Math.floor(index / 3) * 200, index % 2 ? 'upper' : 'base'))
    const ways: Array<[string, string]> = [['a', 'b'], ['b', 'c'], ['c', 'a'], ['d', 'e'], ['e', 'd'], ['f', 'a'], ['f', 'f'], ['a', 'b']]
    const order = walk(shapes, ways)
    expect([...order].sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'])
    // f is the one start: its walk comes first; d and e are a ring; g stands alone
    expect(order.slice(0, 4)).toEqual(['f', 'a', 'b', 'c'])
  })

  it('walks among the candidates only: a connector to a shape Tab cannot stop at leads nowhere', () => {
    const shapes = [shape('a', 0, 0), shape('hidden', 200, 0), shape('c', 400, 0), shape('d', 600, 0)]
    const ways: Array<[string, string]> = [['a', 'hidden'], ['hidden', 'c'], ['c', 'd']]
    expect(walk(shapes, ways, shapes.filter((s) => s.id !== 'hidden'))).toEqual(['c', 'd', 'a'])
    expect(walk(shapes, ways, [])).toEqual([])
  })
})
