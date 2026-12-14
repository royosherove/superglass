import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { groupsOf, settleGroups } from './group'
import { countingShapes } from './testing/countingShapes'
import type { ArchDocument } from './types'
import { LIMITS } from './validate'

/** A document with as many shapes as a diagram keeps on its one layer; `wordOf` says the word of each, or none. */
function crowd(wordOf: (at: number) => string | undefined): ArchDocument {
  const doc = createDocument('Crowd')
  const [layer] = doc.layers
  for (let at = 0; at < LIMITS.nodes; at++) {
    const shape = createNode({ id: `s${at}`, layerId: layer.id, kind: 'box' })
    const word = wordOf(at)
    doc.nodes[shape.id] = word === undefined ? shape : { ...shape, groupId: word }
  }
  return doc
}

describe('what many groups cost', () => {
  it('after one shape moved, the pass over 20,000 shapes in 10,000 groups takes one walk of the shapes, as it does over 20,000 shapes that wear no word', () => {
    // A drag lays a step at every move of the pointer, and each step reads the shapes of the open diagram again:
    // one walk where no shape wears a word, and one entry of a table for each group on top of it where they do.
    // The shapes count how often one of them is asked for: a pass that walks them once for each group asks ten
    // thousand times as often. One walk asks three times for each shape: its place in the list, whether it is
    // there, and the shape.
    let asked = 0
    const moved = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: countingShapes({ ...doc.nodes, s0: { ...doc.nodes.s0, position: { x: 40, z: 40 } } }, (shapes) => (asked += shapes)) })
    const loose = crowd(() => undefined)
    const grouped = crowd((at) => `u${at >> 1}`)
    const askedIn = (prev: ArchDocument, next: ArchDocument): number => {
      asked = 0
      expect(settleGroups(prev, next)).toBe(next)
      return asked
    }
    expect(groupsOf(grouped)).toHaveLength(LIMITS.nodes / 2)
    const oneWalk = LIMITS.nodes * 3
    expect([askedIn(loose, moved(loose)), askedIn(grouped, moved(grouped))]).toEqual([oneWalk, oneWalk])
  })
})
