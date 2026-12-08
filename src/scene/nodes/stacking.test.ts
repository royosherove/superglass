import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { stackRank, stackRanks } from './stacking'

function docWith(nodes: Array<Omit<NewNodeInput, 'layerId'> & { layerId?: string }>): ArchDocument {
  const doc = createDocument('test')
  for (const input of nodes) {
    const node = createNode({ layerId: doc.layers[0].id, ...input })
    doc.nodes[node.id] = node
  }
  return doc
}

describe('stackRanks', () => {
  it('leaves shapes that do not overlap alone', () => {
    const doc = docWith([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 400, z: 0 },
    ])
    expect(stackRanks(doc).size).toBe(0)
  })

  it('puts a later shape one level above an earlier one of the same height that it overlaps', () => {
    const doc = docWith([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 80, z: 30 },
    ])
    const ranks = stackRanks(doc)
    expect(ranks.get('a')).toBeUndefined()
    expect(ranks.get('b')).toBe(1)
  })

  it('builds a staircase from a pile, in document order', () => {
    const doc = docWith([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 80, z: 30 },
      { id: 'c', x: 160, z: 60 },
      { id: 'd', x: -60, z: -30 },
    ])
    const ranks = stackRanks(doc)
    expect(ranks.get('b')).toBe(1)
    expect(ranks.get('c')).toBe(2)
    // d overlaps a (0) and b (1) but not c: it goes on top of the higher of the two
    expect(ranks.get('d')).toBe(2)
  })

  it('does not count shapes that merely touch', () => {
    const doc = docWith([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 160, z: 0 },
    ])
    expect(stackRanks(doc).size).toBe(0)
  })

  it('ignores overlaps between shapes of different heights: the taller one simply covers the other', () => {
    const doc = docWith([
      { id: 'note', kind: 'note', x: 0, z: 0 },
      { id: 'box', x: 40, z: 20 },
      { id: 'zone', kind: 'zone', x: 0, z: 0 },
    ])
    expect(stackRanks(doc).size).toBe(0)
  })

  it('treats a lifted shape by where its top ends up', () => {
    const level = docWith([
      { id: 'tall', x: 0, z: 0, size: { height: 40 } },
      { id: 'lifted', x: 60, z: 20, size: { height: 28 }, lift: 12 },
    ])
    expect(stackRanks(level).get('lifted')).toBe(1)
    const apart = docWith([
      { id: 'tall', x: 0, z: 0, size: { height: 40 } },
      { id: 'lifted', x: 60, z: 20, size: { height: 28 }, lift: 30 },
    ])
    expect(stackRanks(apart).size).toBe(0)
  })

  it('uses the rotated footprint', () => {
    const doc = docWith([
      { id: 'a', x: 0, z: 0, size: { width: 200, depth: 20 } },
      // beside a's long side: clear of it when upright, across it when turned a quarter
      { id: 'b', x: 0, z: 60, size: { width: 200, depth: 20 }, rotation: 90 },
    ])
    expect(stackRanks(doc).get('b')).toBe(1)
    const upright = docWith([
      { id: 'a', x: 0, z: 0, size: { width: 200, depth: 20 } },
      { id: 'b', x: 0, z: 60, size: { width: 200, depth: 20 } },
    ])
    expect(stackRanks(upright).size).toBe(0)
  })

  it('never ranks free text: it has no faces', () => {
    const doc = docWith([
      { id: 'a', kind: 'text', x: 0, z: 0 },
      { id: 'b', kind: 'text', x: 20, z: 5 },
    ])
    expect(stackRanks(doc).size).toBe(0)
  })

  it('keeps layers apart, unless the stack is collapsed onto one plane', () => {
    const doc = docWith([{ id: 'a', x: 0, z: 0 }])
    const upper = createLayer('Upper', 1, 'upper')
    doc.layers.push(upper)
    const b = createNode({ id: 'b', layerId: upper.id, x: 40, z: 10 })
    doc.nodes[b.id] = b
    expect(stackRanks(doc).size).toBe(0)
    doc.settings.layerSpacing = 0
    expect(stackRanks(doc).get('b')).toBe(1)
  })

  it('skips hidden layers', () => {
    const doc = docWith([{ id: 'a', x: 0, z: 0 }])
    const hidden = createLayer('Hidden', 1, 'hidden')
    hidden.visible = false
    doc.layers.push(hidden)
    doc.settings.layerSpacing = 0
    const b = createNode({ id: 'b', layerId: hidden.id, x: 40, z: 10 })
    doc.nodes[b.id] = b
    expect(stackRanks(doc).size).toBe(0)
  })
})

describe('stackRank', () => {
  it('answers per shape and follows the document', () => {
    const doc = docWith([
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 80, z: 30 },
    ])
    expect(stackRank(doc, 'a')).toBe(0)
    expect(stackRank(doc, 'b')).toBe(1)
    expect(stackRank(doc, 'missing')).toBe(0)
    // a new document object (as every edit produces) is ranked afresh
    const moved: ArchDocument = { ...doc, nodes: { ...doc.nodes, b: { ...doc.nodes.b, position: { x: 600, z: 0 } } } }
    expect(stackRank(moved, 'b')).toBe(0)
    expect(stackRank(doc, 'b')).toBe(1)
  })
})
