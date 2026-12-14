import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { Fragment } from '../model/copy'
import { groupsOf, matesOf } from '../model/group'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from './docStore'

/**
 * Groups in the store: after every step the document holds no word of a group that makes no group, as its file
 * would, and Undo gives a step back whole.
 */

const s = () => useDoc.getState()
/** The word that each shape of the open diagram wears; null for none. */
const words = (): Record<ID, ID | null> => Object.fromEntries(Object.values(s().doc.nodes).map((node) => [node.id, node.groupId ?? null]))
const steps = () => s().past.length

/** Two layers; a, b and c are one group on the low one with the loose shape d beside them; e and f are a group on the high one. */
function grouped(): ArchDocument {
  const doc = createDocument('Groups')
  doc.layers = [createLayer('Low', 0, 'low'), createLayer('High', 1, 'high')]
  doc.groundLayerId = 'low'
  const lay = (id: ID, layerId: ID, word?: ID) => {
    const shape = createNode({ id, layerId, kind: 'box' })
    doc.nodes[id] = word === undefined ? shape : { ...shape, groupId: word }
  }
  lay('a', 'low', 'u1')
  lay('b', 'low', 'u1')
  lay('c', 'low', 'u1')
  lay('d', 'low')
  lay('e', 'high', 'u2')
  lay('f', 'high', 'u2')
  return doc
}

describe('groups after a step of the store', () => {
  beforeEach(() => s().setDocument(grouped()))

  it('a shape of a group sent alone to another layer is out and its word goes, and Undo brings shape and word back', () => {
    s().moveNodesToLayer(['c'], 'high')
    expect(words()).toEqual({ a: 'u1', b: 'u1', c: null, d: null, e: 'u2', f: 'u2' })
    expect(groupsOf(s().doc)).toEqual([
      ['a', 'b'],
      ['e', 'f'],
    ])
    expect(steps()).toBe(1)
    s().undo()
    expect(s().doc.nodes.c.layerId).toBe('low')
    expect(words()).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, e: 'u2', f: 'u2' })
  })

  it('of a group of two, one deleted: the word of the other goes in the same step, and Undo brings both back', () => {
    s().removeNodes(['e'])
    expect(words()).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, f: null })
    expect(steps()).toBe(1)
    s().undo()
    expect(words()).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, e: 'u2', f: 'u2' })
    expect(steps()).toBe(0)
  })

  it('a whole group sent to another layer in one step arrives a group', () => {
    s().moveNodesToLayer(['a', 'b', 'c'], 'high')
    expect(groupsOf(s().doc)).toEqual([
      ['a', 'b', 'c'],
      ['e', 'f'],
    ])
  })

  it('a group sent to another layer one shape a step ends: each arrives alone', () => {
    s().moveNodesToLayer(['e'], 'low')
    s().moveNodesToLayer(['f'], 'low')
    expect(words()).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, e: null, f: null })
  })

  it('a whole group sent to the layer of another group stays a group of its own', () => {
    s().moveNodesToLayer(['e', 'f'], 'low')
    expect(groupsOf(s().doc)).toEqual([
      ['a', 'b', 'c'],
      ['e', 'f'],
    ])
  })

  it('a step that touches no shape leaves the shapes the very ones they were', () => {
    const before = s().doc.nodes
    s().renameDocument('Another name')
    expect(s().doc.nodes).toBe(before)
  })

  it('a drawing that was laid past the step is read rightly at once, and its lone word goes with the next step', () => {
    const doc = grouped()
    doc.nodes.d.groupId = 'u2'
    useDoc.setState({ doc })
    expect(groupsOf(s().doc)).toEqual([
      ['a', 'b', 'c'],
      ['e', 'f'],
    ])
    expect(words().d).toBe('u2')
    s().updateNode('a', { label: 'Renamed' })
    expect(words().d).toBeNull()
  })
})

describe('copies of the shapes of a group', () => {
  beforeEach(() => s().setDocument(grouped()))

  /** What Copy keeps of these shapes: each as it stands, word and all. */
  const copied = (...ids: ID[]): Fragment => ({ nodes: ids.map((id) => structuredClone(s().doc.nodes[id])), edges: [] })
  /** Lays the copies as Paste and Duplicate do: a little aside, each on the layer of its original. */
  const paste = (fragment: Fragment): ID[] => s().insertFragment(fragment, { offset: { x: 40, z: 40 }, fallbackLayerId: 'low' }).nodeIds

  it('a whole group copied: the copies wear one new word, and their originals keep theirs', () => {
    const copies = paste(copied('a', 'b', 'c'))
    const [word] = copies.map((id) => words()[id])
    expect(word).toMatch(/^u_[a-z0-9]{8}$/)
    expect(copies.map((id) => words()[id])).toEqual([word, word, word])
    expect(groupsOf(s().doc)).toEqual([['a', 'b', 'c'], copies, ['e', 'f']])
  })

  it('one shape of a group copied: the copy wears no word', () => {
    const [copy] = paste(copied('b'))
    expect(s().doc.nodes[copy]).not.toHaveProperty('groupId')
    expect(groupsOf(s().doc)).toEqual([
      ['a', 'b', 'c'],
      ['e', 'f'],
    ])
  })

  it('two groups and a loose shape copied: two new words, and none for the copy of the loose shape', () => {
    const copies = paste(copied('a', 'b', 'c', 'd', 'e', 'f'))
    const worn = copies.map((id) => words()[id])
    expect(worn[3]).toBeNull()
    expect(new Set(worn).size).toBe(3)
    expect(worn.filter((word) => word === 'u1' || word === 'u2')).toEqual([])
    expect(groupsOf(s().doc)).toEqual([['a', 'b', 'c'], copies.slice(0, 3), ['e', 'f'], copies.slice(4)])
  })

  it('what was copied once and is laid twice makes two groups, each with a word of its own', () => {
    const kept = copied('e', 'f')
    const first = paste(kept)
    const second = paste(kept)
    expect(groupsOf(s().doc)).toEqual([['a', 'b', 'c'], ['e', 'f'], first, second])
    expect(new Set([...first, ...second].map((id) => words()[id])).size).toBe(2)
    expect(kept.nodes.map((node) => node.groupId)).toEqual(['u2', 'u2'])
  })

  it('the same word on two layers of what is copied, laid onto one layer, is two new words', () => {
    const doc = grouped()
    doc.nodes.e.groupId = 'u1'
    doc.nodes.f.groupId = 'u1'
    s().setDocument(doc)
    const copies = s().insertFragment(copied('a', 'b', 'e', 'f'), { layerId: 'high', fallbackLayerId: 'low' }).nodeIds
    const worn = copies.map((id) => words()[id])
    expect(worn[0]).toBe(worn[1])
    expect(worn[2]).toBe(worn[3])
    expect(worn[0]).not.toBe(worn[2])
    expect(worn).not.toContain('u1')
  })

  it('a copy is one step, and Undo takes the copies and their word away', () => {
    paste(copied('a', 'b', 'c'))
    expect(steps()).toBe(1)
    s().undo()
    expect(words()).toEqual({ a: 'u1', b: 'u1', c: 'u1', d: null, e: 'u2', f: 'u2' })
  })

  it('a layer duplicated: the copies of a group on it are a group of their own on the new layer', () => {
    const layer = s().duplicateLayer('low')
    const copies = Object.values(s().doc.nodes).filter((node) => node.layerId === layer)
    expect(copies).toHaveLength(4)
    expect(groupsOf(s().doc)).toEqual([['a', 'b', 'c'], ['e', 'f'], copies.filter((node) => node.groupId !== undefined).map((node) => node.id)])
    expect(matesOf(s().doc, 'a')).toEqual(['a', 'b', 'c'])
  })
})
