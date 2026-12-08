import { describe, expect, it } from 'vitest'
import type { Scenario } from '../../model/types'
import { passedOver } from './passedOver'
import { factory, scenario } from './testkit'

/*
 * The half of passedOver.ts that no test of its readers holds: turned wrong in the one place (a step that names no
 * connector that work travels is not counted), it failed nothing in the tests of the engine or of the story. That
 * a step which cannot happen is counted, the tests of the ways on, of recording and of a click hold.
 */

describe('a step that names no connector that work travels', () => {
  const graph = factory(
    [{ id: 'src', role: 'source' }, { id: 'agent' }, { id: 'notes' }],
    [
      { id: 'in', from: 'src', to: 'agent' },
      { id: 'about', from: 'agent', to: 'notes', role: 'link' },
    ],
  )
  const thenAlong = (edge: string): Scenario =>
    scenario({
      steps: [
        { id: 'first', hops: [{ edge: 'in' }], say: '' },
        { id: 'second', hops: [{ edge }], say: '' },
      ],
    })

  it('is passed over when the diagram has no such connector', () => {
    expect([...passedOver(graph, thenAlong('gone'))]).toEqual(['second'])
  })

  it('is passed over when its connector is a relation', () => {
    expect([...passedOver(graph, thenAlong('about'))]).toEqual(['second'])
  })
})
