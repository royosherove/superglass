import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ConnectorTidy from '../../../api/connectorTidy'
import { crowded } from '../../../api/testing/yard'
import { createNode } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'
import { planArrangement } from './arrangeShapes'
import type { ArrangePlan } from './arrangeShapes'

/**
 * Where the tries took another order of the shapes than the arranger's own, the press tidies the one that it takes to
 * its end, and the other only where that took no more work than one count may. The rows count work and read no clock.
 */

/** A bound that the tidies of this small drawing pass, as those of a large one pass the real bound. */
const BOUND = vi.hoisted(() => 1_500_000)
/** The tidies of a press: how far each might go and the work that it told. */
const tidies = vi.hoisted((): { bound: number; work: number }[] => [])
vi.mock('../../../api/connectorTidy', async (real) => {
  const all = await real<typeof ConnectorTidy>()
  const planTidy: typeof all.planTidy = (doc, ids, whole, weights, told, bound = Infinity, ...more) => {
    const tidy = { bound, work: 0 }
    tidies.push(tidy)
    return all.planTidy(doc, ids, whole, weights, (units) => void ((tidy.work += units), told?.(units)), bound, ...more)
  }
  return { ...all, TIDY_WORK_AT_MOST: BOUND, planTidy }
})
beforeEach(() => void (tidies.length = 0))

/** One press with every shape that is not locked in reach. */
const pressed = (doc: ArchDocument): ArrangePlan =>
  planArrangement(doc, { direction: 'right', selection: null, movable: new Set(Object.keys(doc.nodes).filter((id) => !doc.nodes[id].locked)), reach: new Set(Object.keys(doc.edges)) })

describe('the arrangement that a press takes is tidied first', () => {
  it('and alone, where its tidy passes the bound of a count', () => {
    expect(pressed(crowded(24, 40)).refusal).toBeUndefined()
    expect(tidies).toEqual([{ bound: Infinity, work: expect.any(Number) }])
    expect(tidies[0].work).toBeGreaterThan(BOUND)
  })

  it('but to no end where the press is refused: a locked shape stands in the way', () => {
    const doc = crowded(24, 40)
    const { nodes } = pressed(doc)
    tidies.length = 0
    const [layer] = doc.layers
    const { x, z } = nodes.n5.position
    doc.nodes.lock = { ...createNode({ id: 'lock', layerId: layer.id, x, z, label: 'Lock' }), locked: true }
    expect(pressed(doc).refusal).toMatchObject({ kind: 'in-the-way', ids: ['lock'] })
    // The bound is asked before each connector, so a tidy ends a little past it: the first one did, and no other began.
    expect(tidies.map(({ bound }) => bound)).toEqual([BOUND])
    expect(tidies[0].work).toBeLessThan(1.5 * BOUND)
  })
})
