import { beforeEach, describe, expect, it, vi } from 'vitest'
import { countCrossings } from '../../../api/connectorCrossings'
import type * as ConnectorTidy from '../../../api/connectorTidy'
import type { ArchDocument } from '../../../model/types'
import { loadSample } from '../../../samples'
import { planArrangement } from './arrangeShapes'
import type { ArrangeRequest } from './arrangeShapes'

const tidies = vi.hoisted(() => ({ made: 0 }))
vi.mock('../../../api/connectorTidy', async (real) => {
  const all = await real<typeof ConnectorTidy>()
  return { ...all, planTidy: (...asked: Parameters<typeof all.planTidy>) => (tidies.made++, all.planTidy(...asked)) }
})
beforeEach(() => void (tidies.made = 0))

/** The crossings of an example after one press, with every shape and connector in reach. */
function pressed(id: string, direction: ArrangeRequest['direction']): number {
  const doc = loadSample(id) as ArchDocument
  const { nodes, edges, refusal } = planArrangement(doc, { direction, selection: null, movable: new Set(Object.keys(doc.nodes)), reach: new Set(Object.keys(doc.edges)) })
  expect(refusal).toBeUndefined()
  return countCrossings({ ...doc, nodes: { ...doc.nodes, ...nodes }, edges: { ...doc.edges, ...edges } })
}

describe('a press takes the order of the shapes that has the fewer crossings once the connectors are tidied', () => {
  it.each([
    ['dev-workflow', 'right', 1],
    ['open-factory-ticket-line', 'down', 1],
  ] as const)('%s, %s', (id, direction, atMost) => {
    expect(pressed(id, direction)).toBeLessThanOrEqual(atMost)
  })

  it('tidies each of the two orders once, and the one that it takes not again', () => {
    pressed('dev-workflow', 'right')
    expect(tidies.made).toBe(2)
  })

  it('tidies once where nothing crosses in the first order', () => {
    pressed('emails-filtered', 'down')
    expect(tidies.made).toBe(1)
  })
})
