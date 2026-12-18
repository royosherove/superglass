import { describe, expect, it } from 'vitest'
import { readingOf } from './crossings'
import { housed } from './largeDrawings'
import { made } from './testing'
import type { Made } from './testing'
import { TREE_ALL, TREE_ANY, TREE_STEP } from './tree'

/** Two boundaries side by side with two parts in each and three flows: one within the office, two from the office into the vault. */
function parts(): Made {
  const d = made()
  d.zone('office', 'ground', [0, 0, 1000, 1000])
  d.zone('vault', 'ground', [2000, 0, 1000, 1000])
  d.shape('desk', 'ground', -200, 0)
  d.shape('printer', 'ground', 200, 0)
  d.shape('ledger', 'ground', 1800, 0)
  d.shape('safe', 'ground', 2200, 0)
  d.flow('desk', 'printer')
  d.flow('desk', 'ledger')
  d.flow('printer', 'safe')
  return d
}

/** The same with a tree of five nodes in the office: a goal over a step and a gate of two steps. Two of the steps attack parts in the vault. */
function withTree(d: Made): Made {
  const node = (id: string, concept: string, x: number): void => {
    d.doc.nodes[d.shape(id, 'ground', x, 300)].concept = concept
  }
  node('goal', TREE_ANY, 0)
  node('both', TREE_ALL, -100)
  node('bribe', TREE_STEP, 100)
  node('pick', TREE_STEP, -200)
  node('copy', TREE_STEP, -300)
  for (const [upper, lower] of [['goal', 'both'], ['goal', 'bribe'], ['both', 'pick'], ['both', 'copy']]) d.flow(upper, lower)
  d.flow('pick', 'safe')
  d.flow('bribe', 'ledger')
  return d
}

describe('a line of an attack tree is no flow of the reading', () => {
  it('every connector of a drawing with no tree is a flow', () => {
    const d = parts()
    expect(readingOf(d.doc).flows.map((flow) => flow.connector)).toEqual(Object.keys(d.doc.edges))
  })

  it('a tree of five nodes in a boundary, two of whose steps attack parts in another, adds no flow: the three flows, as without the tree', () => {
    const [without, withIt] = [readingOf(parts().doc), readingOf(withTree(parts()).doc)]
    expect(withIt.flows).toEqual(without.flows)
    expect(withIt.flows.map((flow) => flow.connector)).toEqual(['desk>printer', 'desk>ledger', 'printer>safe'])
    expect(withIt.boundaries.all).toEqual(without.boundaries.all)
  })

  it('a line from a part to a node of a tree is no flow either', () => {
    const d = withTree(parts())
    d.flow('safe', 'goal')
    expect(readingOf(d.doc).flows).toHaveLength(3)
  })

  it('reads 10,000 flows among 10,000 lines of attack trees: 10,000 flows', () => {
    expect(readingOf(housed(10_000, 10_000)).flows).toHaveLength(10_000)
  })
})
