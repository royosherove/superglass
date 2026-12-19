import { describe, expect, it } from 'vitest'
import { createEdge, createLayer, createNode } from './defaults'
import { layerMoveRefusal, layerMoveSet, moveLayerShapes, stayedSays } from './layerMove'
import type { DiagramContent, NodeItem } from './types'

/** Two layers: three shapes on the lower one, one of them locked, and one shape on the upper one. */
function twoLayers(): DiagramContent {
  const nodes: NodeItem[] = [
    createNode({ id: 'a', layerId: 'low', x: 0, z: 0 }),
    createNode({ id: 'b', layerId: 'low', x: 200, z: 0 }),
    createNode({ id: 'fixed', layerId: 'low', x: 400, z: 0 }),
    createNode({ id: 'above', layerId: 'high', x: 0, z: 200 }),
  ]
  nodes[2].locked = true
  const edges = [
    { ...createEdge({ id: 'within', source: 'a', target: 'b' }), waypoints: [{ x: 100, z: 60 }] },
    { ...createEdge({ id: 'across', source: 'a', target: 'above' }), waypoints: [{ x: 0, z: 100 }] },
    { ...createEdge({ id: 'toFixed', source: 'b', target: 'fixed' }), waypoints: [{ x: 300, z: 60 }] },
  ]
  return {
    layers: [createLayer('Storage', 0, 'low'), createLayer('Compute', 1, 'high')],
    groundLayerId: 'low',
    nodes: Object.fromEntries(nodes.map((node) => [node.id, node])),
    edges: Object.fromEntries(edges.map((edge) => [edge.id, edge])),
    views: [],
  }
}

describe('what a move of a layer across its plane takes', () => {
  it('takes the shapes of the layer that are not locked, and counts the locked ones that stay', () => {
    expect(layerMoveSet(twoLayers(), 'low')).toEqual({ goes: ['a', 'b'], stayed: 1 })
    expect(layerMoveSet(twoLayers(), 'high')).toEqual({ goes: ['above'], stayed: 0 })
  })

  it('moves a shape in every phase: the place it has and each later place', () => {
    const content = twoLayers()
    content.nodes.a.later = [{ from: 'p2', position: { x: 40, z: 80 } }, { from: 'p3', label: 'Renamed' }]
    moveLayerShapes(content, ['a', 'b'], { x: 20, z: -40 })
    expect(content.nodes.a.position).toEqual({ x: 20, z: -40 })
    expect(content.nodes.a.later).toEqual([{ from: 'p2', position: { x: 60, z: 40 } }, { from: 'p3', label: 'Renamed' }])
    expect(content.nodes.b.position).toEqual({ x: 220, z: -40 })
  })

  it('takes a bend between two moved shapes along, and leaves a bend to another layer and to a shape that stays', () => {
    const content = twoLayers()
    moveLayerShapes(content, layerMoveSet(content, 'low').goes, { x: 20, z: 20 })
    expect(content.edges.within.waypoints).toEqual([{ x: 120, z: 80 }])
    expect(content.edges.across.waypoints).toEqual([{ x: 0, z: 100 }])
    expect(content.edges.toFixed.waypoints).toEqual([{ x: 300, z: 60 }])
    expect(content.nodes.fixed.position).toEqual({ x: 400, z: 0 })
    expect(content.nodes.above.position).toEqual({ x: 0, z: 200 })
  })

  it('refuses a locked layer, a hidden layer and a layer with nothing on it, each in one sentence', () => {
    const content = twoLayers()
    expect(layerMoveRefusal(content, 'low')).toBeNull()
    content.layers[0].locked = true
    expect(layerMoveRefusal(content, 'low')).toBe('“Storage” is locked: unlock it to move it')
    content.layers[0].locked = false
    content.layers[0].visible = false
    expect(layerMoveRefusal(content, 'low')).toBe('“Storage” is hidden: show it to move it')
    content.layers.push(createLayer('  ', 2, 'bare'))
    expect(layerMoveRefusal(content, 'bare')).toBe('“Unnamed layer” has no shapes to move')
  })

  it('refuses a layer whose every shape is locked, and says so', () => {
    const content = twoLayers()
    content.nodes.above.locked = true
    expect(layerMoveRefusal(content, 'high')).toBe('Every shape of “Compute” is locked: unlock one to move the layer')
  })

  it('says how many locked shapes stayed', () => {
    expect(stayedSays(1)).toBe('1 locked shape stayed where it was')
    expect(stayedSays(3)).toBe('3 locked shapes stayed where they were')
  })
})
