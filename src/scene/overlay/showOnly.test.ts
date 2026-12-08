import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import { shownCount, showOnlyText } from './showOnly'

describe('counting what "show only" leaves in sight', () => {
  const doc = createDocument('Test')
  const ids = ['a', 'b', 'c', 'd'].map((id) => {
    doc.nodes[id] = createNode({ id, layerId: doc.layers[0].id, kind: 'box' })
    return id
  })

  it('has nothing to say while everything is shown', () => {
    expect(shownCount(doc.nodes, null)).toBeNull()
  })

  it('counts the shapes in sight against every shape of the diagram on the stage', () => {
    expect(shownCount(doc.nodes, [ids[0], ids[2]])).toEqual({ shown: 2, total: 4 })
    expect(shownCount(doc.nodes, ids)).toEqual({ shown: 4, total: 4 })
  })

  it('counts against the shapes of the phase that holds the stage, where one does', () => {
    expect(shownCount(doc.nodes, [ids[0]], [ids[0], ids[1], ids[3]])).toEqual({ shown: 1, total: 3 })
    expect(shownCount(doc.nodes, [], [])).toEqual({ shown: 0, total: 0 })
    expect(shownCount(doc.nodes, [ids[0]], [ids[0], 'of-another-diagram'])).toEqual({ shown: 1, total: 1 })
  })

  it('does not count a shape twice, nor one that is not in this diagram', () => {
    expect(shownCount(doc.nodes, ['a', 'a', 'removed-since', 'b'])).toEqual({ shown: 2, total: 4 })
    expect(shownCount({}, ['a'])).toEqual({ shown: 0, total: 0 })
  })

  it('says it the way the stage does', () => {
    expect(showOnlyText({ shown: 12, total: 41 })).toBe('Showing 12 of 41 shapes')
    expect(showOnlyText({ shown: 1, total: 41 })).toBe('Showing 1 of 41 shapes')
    expect(showOnlyText({ shown: 1, total: 1 })).toBe('Showing 1 of 1 shape')
    expect(showOnlyText({ shown: 0, total: 3 })).toBe('Showing 0 of 3 shapes')
  })
})
