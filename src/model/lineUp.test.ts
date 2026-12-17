import { describe, expect, it } from 'vitest'
import { createLayer, createNode } from './defaults'
import { canChange, fixedBlocksStay, oneDistanceABlock, planMoves } from './lineUp'
import type { DiagramContent, NodeItem } from './types'

/** A diagram as one inside a shape is kept: layers, shapes and connectors, with nothing of a whole drawing. */
function inside(): DiagramContent {
  const nodes: NodeItem[] = [
    createNode({ id: 'a', layerId: 'base', x: 0, z: 0 }),
    createNode({ id: 'b', layerId: 'base', x: 200, z: 0 }),
    createNode({ id: 'fixed', layerId: 'base', x: 400, z: 0 }),
    createNode({ id: 'hidden', layerId: 'upper', x: 600, z: 0 }),
  ]
  nodes[2].locked = true
  const upper = createLayer('Upper', 1, 'upper')
  upper.visible = false
  return { layers: [createLayer('Base', 0, 'base'), upper], groundLayerId: 'base', nodes: Object.fromEntries(nodes.map((node) => [node.id, node])), edges: {}, views: [] }
}

describe('the steps between the places and the write', () => {
  it('a block may be changed only where every shape of it may: not with a locked shape, not on a hidden layer', () => {
    const { nodes, ...rest } = inside()
    const content = { nodes, ...rest }
    expect(canChange(content, [nodes.a, nodes.b])).toBe(true)
    expect(canChange(content, [nodes.a, nodes.fixed])).toBe(false)
    expect(canChange(content, [nodes.hidden])).toBe(false)
  })

  it('a block that may not be changed stays whole: each of its shapes is sent to the place it has', () => {
    const content = inside()
    const { a, b, fixed } = content.nodes
    const places = fixedBlocksStay(content, { a: { x: 50, z: 0 }, b: { x: 50, z: 0 }, fixed: { x: 50, z: 0 } }, [[a, fixed], [b]])
    expect(places).toEqual({ a: a.position, b: { x: 50, z: 0 }, fixed: fixed.position })
    expect([...planMoves(content, places).keys()]).toEqual(['b'])
  })

  it('the shapes of a block get one distance, to the last digit', () => {
    const content = inside()
    const { a, b } = content.nodes
    const moves = new Map([
      ['a', { x: 0.1 + 0.2, z: 0 }],
      ['b', { x: 0.3, z: 0 }],
    ])
    oneDistanceABlock(moves, [[a, b]])
    expect(moves.get('b')).toEqual(moves.get('a'))
    expect(moves.get('b')?.x).toBe(0.1 + 0.2)
  })
})
