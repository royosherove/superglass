import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { LOOP_LOGIC_KINDS } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import type { EdgeFactory, NodeFactory } from '../../model/types'
import { readFactory } from '../engine'
import { roleSentence } from './setup'

/**
 * What the AI factory says a loop is: nothing travels round it, whatever logic it says, until it is a hand-off; a
 * loop that is a hand-off for an outcome says what a run does with it.
 */

/** The sentence of a connector from "Tests", to itself or to "Merge", as the factory reads the drawing. `run`: how "Tests" runs. */
function sentence(to: 'tests' | 'merge', logic?: LoopLogic, set?: Partial<EdgeFactory>, run?: Partial<NodeFactory>): string {
  const doc = createDocument('Loop sentence')
  const layerId = doc.layers[0].id
  doc.nodes.tests = createNode({ id: 'tests', layerId, kind: 'box', x: 0, z: 0, label: 'Tests', concept: 'code-step' })
  if (run) doc.nodes.tests.factory = run
  doc.nodes.merge = createNode({ id: 'merge', layerId, kind: 'box', x: 400, z: 0, label: 'Merge', concept: 'code-step' })
  const edge = createEdge({ id: 'way', source: 'tests', target: to })
  if (logic) edge.logic = logic
  if (set) edge.factory = set
  doc.edges.way = edge
  const graph = readFactory(doc)
  const link = graph.links.get('way')
  if (!link) throw new Error('the factory read no connector')
  return roleSentence(link, graph)
}

describe('the sentence of a loop in the AI factory', () => {
  it('says that nothing travels round it yet, whatever logic the loop says', () => {
    const said = 'A connector from Tests to itself: nothing travels round it yet.'
    expect(sentence('tests')).toBe(said)
    for (const logic of LOOP_LOGIC_KINDS) expect(sentence('tests', logic), logic).toBe(said)
  })

  it('a loop made a hand-off by hand keeps the sentence of a hand-off: work does go round it', () => {
    expect(sentence('tests', 'while', { role: 'flow' })).toBe('A hand-off: the work travels on to Tests.')
  })

  it('a loop that is a hand-off for an outcome says what a run does: again while its shape ends so, and the shape’s bound', () => {
    const round: Partial<EdgeFactory> = { role: 'flow', on: 'failed' }
    const failsFirst = { failed: 0.3, passed: 0.7 }
    expect(sentence('tests', 'while', round, { outcomes: failsFirst, laps: 3 })).toBe('Again while Tests ends as failed, at most 3 visits in all.')
    expect(sentence('tests', undefined, round, { outcomes: failsFirst, laps: 1 })).toBe('Again while Tests ends as failed, at most 1 visit in all.')
    expect(sentence('tests', 'while', round, { outcomes: failsFirst, laps: 0 })).toBe('Again while Tests ends as failed, with no limit.')
  })

  it('and says in a clause where one piece of work does not come round: its visit ends as the first outcome the shape lists', () => {
    expect(sentence('tests', 'while', { role: 'flow', on: 'failed' }, { outcomes: { passed: 0.7, failed: 0.3 }, laps: 3 })).toBe(
      'Again while Tests ends as failed, at most 3 visits in all. One piece of work ends as passed: it comes round only in a load, or where a step of a story says so.',
    )
  })

  it('a relation between two shapes says what it said', () => {
    expect(sentence('merge', undefined, { role: 'link' })).toBe('A relation: nothing travels. It only says that Tests has to do with Merge.')
  })
})
