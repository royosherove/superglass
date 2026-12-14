import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import { groupsOf } from '../model/group'
import type { ArchDocument, ID } from '../model/types'
import { applyOps } from './ops'

/**
 * Groups after a batch of operations: the document that a batch answers holds no word of a group that makes no
 * group, as its file would.
 */

/** Two layers; a, b and c are one group on the low one with the loose shape d beside them; e and f are a group on the high one. */
function grouped(): ArchDocument {
  const doc = createDocument('Groups')
  doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  doc.groundLayerId = 'low'
  doc.settings.snapToGrid = false
  const lay = (id: ID, layerId: ID, x: number, word?: ID) => {
    const shape = createNode({ id, layerId, kind: 'box', x, z: 0 })
    doc.nodes[id] = word === undefined ? shape : { ...shape, groupId: word }
  }
  lay('a', 'low', 0, 'u1')
  lay('b', 'low', 300, 'u1')
  lay('c', 'low', 600, 'u1')
  lay('d', 'low', 900)
  lay('e', 'high', 0, 'u2')
  lay('f', 'high', 300, 'u2')
  return doc
}

/** The word that each shape of a diagram wears; null for none. */
const words = (doc: ArchDocument): Record<ID, ID | null> => Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, node.groupId ?? null]))

describe('groups after a batch of operations', () => {
  it('a shape of a group sent alone to another layer is out, and its word goes', () => {
    const { doc } = applyOps(grouped(), [{ op: 'updateShape', shape: 'c', layer: 'high' }])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1', c: null, d: null, e: 'u2', f: 'u2' })
  })

  it('of a group of two, one removed: the word of the other goes', () => {
    const { doc } = applyOps(grouped(), [{ op: 'removeShape', shape: 'e' }])
    expect(words(doc)).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, f: null })
  })

  it('a whole group sent to another layer by one batch arrives a group', () => {
    const { doc } = applyOps(grouped(), ['a', 'b', 'c'].map((shape) => ({ op: 'updateShape', shape, layer: 'high' })))
    expect(groupsOf(doc)).toEqual([
      ['a', 'b', 'c'],
      ['e', 'f'],
    ])
  })

  it('a batch that touches no shape of a group leaves every word', () => {
    const before = grouped()
    const { doc } = applyOps(before, [{ op: 'updateShape', shape: 'd', label: 'Renamed' }])
    expect(words(doc)).toEqual(words(before))
  })
})

describe('copies that an operation makes of the shapes of a group', () => {
  it('a whole group copied: the copies wear one new word, which no shape of the drawing wore', () => {
    const { doc, results } = applyOps(grouped(), [{ op: 'copyShapes', shapes: ['a', 'b', 'c'] }])
    const copies = (results[0] as { ids: ID[] }).ids
    expect(copies.map((id) => words(doc)[id])).toEqual(['u3', 'u3', 'u3'])
    expect(groupsOf(doc)).toEqual([['a', 'b', 'c'], copies, ['e', 'f']])
  })

  it('one shape of a group copied: the copy wears no word', () => {
    const { doc, results } = applyOps(grouped(), [{ op: 'copyShapes', shapes: ['b'] }])
    const [copy] = (results[0] as { ids: ID[] }).ids
    expect(doc.nodes[copy]).not.toHaveProperty('groupId')
    expect(groupsOf(doc)).toHaveLength(2)
  })

  it('two groups copied by one operation are two new words', () => {
    const { doc, results } = applyOps(grouped(), [{ op: 'copyShapes', shapes: ['a', 'b', 'c', 'd', 'e', 'f'] }])
    const copies = (results[0] as { ids: ID[] }).ids
    expect(copies.map((id) => words(doc)[id])).toEqual(['u3', 'u3', 'u3', null, 'u4', 'u4'])
  })

  it('two batches that each copy the same group leave three groups', () => {
    const pair = grouped()
    for (const id of ['a', 'b', 'c', 'd']) delete pair.nodes[id]
    const once = applyOps(pair, [{ op: 'copyShapes', shapes: ['e', 'f'] }]).doc
    const twice = applyOps(once, [{ op: 'copyShapes', shapes: ['e', 'f'] }]).doc
    expect(groupsOf(twice)).toHaveLength(3)
    expect(new Set(Object.values(words(twice))).size).toBe(3)
  })

  it('the same word on two layers of what is copied, laid onto one layer, is two new words', () => {
    const given = grouped()
    given.nodes.e.groupId = 'u1'
    given.nodes.f.groupId = 'u1'
    const { doc, results } = applyOps(given, [{ op: 'copyShapes', shapes: ['a', 'b', 'e', 'f'], layer: 'high', position: { x: 2000, z: 2000 } }])
    const copies = (results[0] as { ids: ID[] }).ids
    expect(copies.map((id) => words(doc)[id])).toEqual(['u2', 'u2', 'u3', 'u3'])
  })

  it('a copy into the diagram inside a shape wears a word that no shape of any diagram wears', () => {
    const given = applyOps(grouped(), [{ op: 'createSubDiagram', shape: 'd', name: 'Inside' }]).doc
    const inside = Object.keys(given.diagrams ?? {})[0]
    const { doc } = applyOps(given, [{ op: 'copyShapes', shapes: ['e', 'f'], into: inside }])
    expect(groupsOf(doc.diagrams![inside]).map((group) => group.map((id) => doc.diagrams![inside].nodes[id].groupId))).toEqual([['u3', 'u3']])
  })
})
