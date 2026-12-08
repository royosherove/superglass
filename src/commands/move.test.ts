import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { applyMoves, planMoves, shiftedPositions, zoneContents } from './move'

function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Upper', 1, 'upper')]
  doc.groundLayerId = 'base'
  const nodes: NodeItem[] = [
    createNode({ id: 'zone', layerId: 'base', kind: 'zone', x: 0, z: 0, size: { width: 600, depth: 400 } }),
    createNode({ id: 'inner', layerId: 'base', kind: 'zone', x: -100, z: 0, size: { width: 300, depth: 200 } }),
    createNode({ id: 'a', layerId: 'base', x: -100, z: 0 }),
    createNode({ id: 'b', layerId: 'base', x: 150, z: 100 }),
    createNode({ id: 'out', layerId: 'base', x: 600, z: 0 }),
    createNode({ id: 'above', layerId: 'upper', x: 0, z: 0 }),
  ]
  for (const n of nodes) doc.nodes[n.id] = n
  const edges = [
    createEdge({ id: 'ab', source: 'a', target: 'b', waypoints: [{ x: 0, z: 50 }] }),
    createEdge({ id: 'bout', source: 'b', target: 'out', waypoints: [{ x: 400, z: 50 }] }),
  ]
  for (const e of edges) doc.edges[e.id] = e
  return doc
}

const ids = (nodes: NodeItem[]) => nodes.map((n) => n.id).sort()

describe('zoneContents', () => {
  it('is everything smaller on the same layer whose centre is inside', () => {
    const doc = sample()
    expect(ids(zoneContents(doc, doc.nodes.zone))).toEqual(['a', 'b', 'inner'])
    expect(ids(zoneContents(doc, doc.nodes.inner))).toEqual(['a'])
  })

  it('is nothing for a shape that is not a zone', () => {
    const doc = sample()
    expect(zoneContents(doc, doc.nodes.a)).toEqual([])
  })

  it('does not let a small zone carry the big one it sits on', () => {
    const doc = sample()
    expect(ids(zoneContents(doc, doc.nodes.inner))).not.toContain('zone')
  })
})

describe('planMoves', () => {
  it('moves the shapes that were asked for', () => {
    const doc = sample()
    const moves = planMoves(doc, shiftedPositions([doc.nodes.out], { x: 20, z: -20 }))
    expect([...moves]).toEqual([['out', { x: 20, z: -20 }]])
  })

  it('carries the contents of a zone, at any depth of nesting', () => {
    const doc = sample()
    const moves = planMoves(doc, shiftedPositions([doc.nodes.zone], { x: 40, z: 0 }))
    expect([...moves.keys()].sort()).toEqual(['a', 'b', 'inner', 'zone'])
    expect(moves.get('a')).toEqual({ x: 40, z: 0 })
  })

  it('lets a shape inside a moving zone keep a move of its own', () => {
    const doc = sample()
    const positions = { ...shiftedPositions([doc.nodes.zone], { x: 40, z: 0 }), a: { x: -100, z: 60 } }
    const moves = planMoves(doc, positions)
    expect(moves.get('a')).toEqual({ x: 0, z: 60 })
    expect(moves.get('b')).toEqual({ x: 40, z: 0 })
  })

  it('leaves locked shapes where they are, whether asked for or carried', () => {
    const doc = sample()
    doc.nodes.a.locked = true
    doc.nodes.out.locked = true
    const moves = planMoves(doc, shiftedPositions([doc.nodes.zone, doc.nodes.out], { x: 40, z: 0 }))
    expect([...moves.keys()].sort()).toEqual(['b', 'inner', 'zone'])
  })

  it('leaves out shapes that are already where they should be', () => {
    const doc = sample()
    expect(planMoves(doc, { out: { x: 600, z: 0 } }).size).toBe(0)
  })
})

describe('applyMoves', () => {
  it('moves the shapes and nothing else', () => {
    const doc = sample()
    const moves = planMoves(doc, shiftedPositions([doc.nodes.out], { x: 20, z: -20 }))
    const after = produce(doc, (draft) => applyMoves(draft, moves))
    expect(after.nodes.out.position).toEqual({ x: 620, z: -20 })
    expect(after.nodes.a).toBe(doc.nodes.a)
    expect(after.edges).toBe(doc.edges)
  })

  it('takes bend points along only when both ends make the same move', () => {
    const doc = sample()
    const moves = planMoves(doc, shiftedPositions([doc.nodes.zone], { x: 40, z: 10 }))
    const after = produce(doc, (draft) => applyMoves(draft, moves))
    // a and b both moved with the zone: their connector's bend point follows.
    expect(after.edges.ab.waypoints).toEqual([{ x: 40, z: 60 }])
    // b moved but `out` did not: that bend point stays.
    expect(after.edges.bout.waypoints).toEqual([{ x: 400, z: 50 }])
  })
})
