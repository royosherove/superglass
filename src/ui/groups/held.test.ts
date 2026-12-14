import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from '../../model/defaults'
import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { groupHeld } from './held'

/** A shape on a layer that wears this word, or none. */
function shape(id: ID, layerId: ID, word?: ID): NodeItem {
  const made = createNode({ id, layerId, kind: 'box' })
  return word === undefined ? made : { ...made, groupId: word }
}

/** One layer with a group of three (a, b, c), a loose shape (d) and a group of two (e, f). */
function drawing(): ArchDocument {
  const doc = createDocument('Groups')
  doc.layers = [createLayer('Low', 0, 'low')]
  doc.groundLayerId = 'low'
  const shapes = [shape('a', 'low', 'u1'), shape('b', 'low', 'u1'), shape('c', 'low', 'u1'), shape('d', 'low'), shape('e', 'low', 'u2'), shape('f', 'low', 'u2')]
  doc.nodes = Object.fromEntries(shapes.map((node) => [node.id, node]))
  return doc
}

/** What is held with these shapes and connectors selected, while every shape but those of `off` can be selected. */
const held = (nodeIds: ID[], edgeIds: ID[] = [], off: ID[] = []) => groupHeld(drawing(), { nodeIds, edgeIds }, (id) => !off.includes(id))

describe('what of a group the selected shapes hold', () => {
  it('a whole group, with the count of its shapes', () => {
    expect(held(['a', 'b', 'c'])).toEqual({ kind: 'whole', shapes: 3, notSelected: 0 })
    expect(held(['f', 'e'])).toEqual({ kind: 'whole', shapes: 2, notSelected: 0 })
  })

  it('a whole group with connectors selected beside it: connectors do not count', () => {
    expect(held(['a', 'b', 'c'], ['e1', 'e2'])).toEqual({ kind: 'whole', shapes: 3, notSelected: 0 })
  })

  it('a whole group where its other shapes cannot be selected now, with the count of those', () => {
    expect(held(['a', 'b'], [], ['c'])).toEqual({ kind: 'whole', shapes: 3, notSelected: 1 })
  })

  it('nothing for some shapes of a group while the others could be selected', () => {
    expect(held(['a', 'b'])).toBeNull()
  })

  it('one shape of a group, with the count of the shapes of its group', () => {
    expect(held(['b'])).toEqual({ kind: 'one', shapes: 3 })
    expect(held(['b'], [], ['a', 'c'])).toEqual({ kind: 'one', shapes: 3 })
  })

  it('nothing for one shape of a group with a connector selected beside it', () => {
    expect(held(['b'], ['e1'])).toBeNull()
  })

  it('nothing for a group and a loose shape, for two groups, and for shapes of no group', () => {
    expect(held(['a', 'b', 'c', 'd'])).toBeNull()
    expect(held(['a', 'b', 'c', 'e', 'f'])).toBeNull()
    expect(held(['d'])).toBeNull()
    expect(held([])).toBeNull()
    expect(held([], ['e1'])).toBeNull()
  })

  it('passes over an id that is no shape, and counts a shape named twice once', () => {
    expect(held(['a', 'gone', 'b', 'c', 'a'])).toEqual({ kind: 'whole', shapes: 3, notSelected: 0 })
    expect(held(['gone', 'b'])).toEqual({ kind: 'one', shapes: 3 })
    expect(held(['gone'])).toBeNull()
  })
})
