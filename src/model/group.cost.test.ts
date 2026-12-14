import { describe, expect, it } from 'vitest'
import { quickestOf, steadyMs } from '../testing/time'
import { createDocument, createNode } from './defaults'
import { groupsOf, settleGroups } from './group'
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
  it('after one shape moved, the pass over 20,000 shapes in 10,000 groups takes at most 12 times what it takes over 20,000 shapes that wear no word', () => {
    // A drag lays a step at every move of the pointer, and each step reads the shapes of the open diagram again:
    // one walk where no shape wears a word, and one entry of a table for each group on top of it where they do.
    // Twelve leaves room for a busy machine, and a pass that walks the shapes once for each group does not stay
    // under it. Both times are read on the processor's clock and held against each other (src/testing/time.ts).
    const moved = (doc: ArchDocument): ArchDocument => ({ ...doc, nodes: { ...doc.nodes, s0: { ...doc.nodes.s0, position: { x: 40, z: 40 } } } })
    const loose = crowd(() => undefined)
    const grouped = crowd((at) => `u${at >> 1}`)
    const [looseMoved, groupedMoved] = [moved(loose), moved(grouped)]
    const sweeps = 5
    const sweep = (prev: ArchDocument, next: ArchDocument) => () => {
      for (let at = 0; at < sweeps; at++) settleGroups(prev, next)
    }
    const ofLoose = quickestOf(40, sweep(loose, looseMoved), steadyMs)
    const ofGrouped = quickestOf(40, sweep(grouped, groupedMoved), steadyMs)
    expect(groupsOf(grouped)).toHaveLength(LIMITS.nodes / 2)
    expect(settleGroups(loose, looseMoved)).toBe(looseMoved)
    expect(settleGroups(grouped, groupedMoved)).toBe(groupedMoved)
    expect(ofGrouped / ofLoose, `${(ofGrouped / sweeps).toFixed(3)} ms a pass over 10,000 groups, ${(ofLoose / sweeps).toFixed(3)} ms where no shape wears a word`).toBeLessThan(12)
  })
})
