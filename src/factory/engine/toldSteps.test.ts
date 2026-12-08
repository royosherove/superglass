import { describe, expect, it } from 'vitest'
import type { ScenarioStep } from '../../model/types'
import { doorway } from './testcases'
import { factory } from './testkit'
import { copiesOf, endOf, hopsIn, startOf, stationAt } from './toldSteps'
import type { FactoryGraph, Link } from './types'

/*
 * The rules of toldSteps.ts that no test of its readers holds: turned wrong in the one place, each of these failed
 * nothing in the tests of the engine or of the story (the ways on, the told story, recording, a click, the
 * captions). What those tests do hold (a story's steps, also where a scenario made by hand leaves the list out;
 * the diagram a hop names; that work travels a call, and neither a relation nor a `uses` connector; where a
 * hand-off against its arrow starts; a hop and a shape as a scenario names them; that a shape inside is found
 * behind a door at all) is not written here a second time.
 */

/** "A doorway", the engine's fixture: two shapes, `first` and then `second`, open the one diagram `in`. */
function twoDoors(): FactoryGraph {
  const spec = doorway()
  return factory(spec.shapes, spec.connectors, spec.inner)
}

describe('the hops of a step', () => {
  it('are all of them, in the order the step lists them', () => {
    const split: ScenarioStep = { id: 'split', hops: [{ edge: 'a' }, { edge: 'b', back: true }, { edge: 'c', diagram: 'in' }], say: '' }

    expect(hopsIn(split)).toEqual([{ edge: 'a' }, { edge: 'b', back: true }, { edge: 'c', diagram: 'in' }])
  })

  it('are none, where a step made by hand leaves the list out', () => {
    const withoutList = { id: 'note', say: 'A caption' } as ScenarioStep

    expect(hopsIn(withoutList)).toEqual([])
  })
})

describe('the copies of a connector that a hop names', () => {
  it('come in the order of the graph: the one behind the first door, then the one behind the second', () => {
    expect(copiesOf(twoDoors(), { edge: 'i2', diagram: 'in' }).map((link) => link.id)).toEqual(['first/i2', 'second/i2'])
  })
})

describe('a hop that says it goes against the arrow', () => {
  const graph = factory(
    [{ id: 'agent' }, { id: 'model' }, { id: 'ci' }],
    [
      { id: 'ask', from: 'agent', to: 'model', role: 'call' },
      { id: 'pr', from: 'agent', to: 'ci' },
    ],
  )
  const ask = graph.links.get('ask') as Link
  const pr = graph.links.get('pr') as Link

  it('ends where the hand-off starts, along a hand-off', () => {
    expect(endOf(pr, { edge: 'pr', back: true })).toBe('agent')
  })

  it('starts where the call starts, along a call: a call is never told against its arrow', () => {
    expect(startOf(ask, { edge: 'ask', back: true })).toBe('agent')
  })

  it('ends where the call ends, along a call', () => {
    expect(endOf(ask, { edge: 'ask', back: true })).toBe('model')
  })
})

describe('the shape a scenario names in a diagram inside a shape', () => {
  it('is the one inside, also when a shape of the main diagram has the same id', () => {
    const graph = factory([{ id: 'door', inside: 'in' }, { id: 'build' }], [{ id: 'on', from: 'door', to: 'build' }], { in: { shapes: [{ id: 'build' }], connectors: [] } })

    expect(stationAt(graph, { node: 'build', diagram: 'in' })?.id).toBe('door/build')
  })

  it('is its first copy, where two shapes open the diagram: the one behind the first door', () => {
    expect(stationAt(twoDoors(), { node: 'start', diagram: 'in' })?.id).toBe('first/start')
  })
})
