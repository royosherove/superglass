import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LIMITS } from '../model/validate'
import { drawnConnectors } from './connectorCrossings'
import { tidyConnectorsAlone } from './connectorsAlone'
import { planTidy, TIDY_WEIGHTS } from './connectorTidy'
import { applyOps, BATCH_LAYOUT_WORK_AT_MOST, TOO_MUCH_ARRANGING } from './ops'
import { SIDES_WORK_AT_MOST } from './reroute'
import { market, TIDY_ALONE } from './testing/marketStalls'
import { crowded } from './testing/yard'

/**
 * `layout` with "connectorsOnly" where the count of the connectors alone reaches the bound of one tidy: no plan
 * is made. Every row counts the calls of the planner, the work told or the letters of the sentence; none reads
 * a clock, and none makes the plan of a large drawing.
 */

vi.mock('./connectorTidy', async (importOriginal) => ({ ...(await importOriginal<typeof import('./connectorTidy')>()), planTidy: vi.fn() }))

const real = await vi.importActual<typeof import('./connectorTidy')>('./connectorTidy')
const plans = vi.mocked(planTidy)

/** The pairs that so many connectors make: the least that the first reading of a plan tells. */
const pairs = (connectors: number): number => (connectors * (connectors - 1)) / 2
/** The fewest connectors whose pairs alone reach the bound of one tidy. */
const AT_BOUND = 12_650
const idsOf = (drawing: Parameters<typeof drawnConnectors>[0]) => drawnConnectors(drawing).map((edge) => edge.id)
const earlyEnd = (due: number): string =>
  `No connector changed. It ended early at its bound of work with ${due} connectors still due: the same operation again is not sure to reach them. For one connector use updateConnector fromSide / toSide / waypoints.`
const noPlanMayBeMade = (): void => {
  plans.mockImplementation(() => {
    throw new Error('a plan was made')
  })
}

beforeEach(() => {
  plans.mockReset()
  plans.mockImplementation(real.planTidy)
})

describe('a tidy of so many connectors that their count alone reaches the bound', () => {
  it('the count is 12,650: their pairs reach the bound of one tidy, and those of one connector fewer do not', () => {
    expect(pairs(AT_BOUND)).toBeGreaterThanOrEqual(SIDES_WORK_AT_MOST)
    expect(pairs(AT_BOUND - 1)).toBeLessThan(SIDES_WORK_AT_MOST)
  })

  it('at that count no plan is made: nothing changes, every connector is due, and the pairs are the work told', () => {
    noPlanMayBeMade()
    let heard = 0
    const alone = tidyConnectorsAlone(crowded(3_000, AT_BOUND), SIDES_WORK_AT_MOST, (units) => (heard += units))
    expect(plans).not.toHaveBeenCalled()
    expect(alone.plan).toBeNull()
    expect(alone.changed).toEqual([])
    expect(alone.counts).toMatchObject({ asked: AT_BOUND, changed: 0, through: 0, endedEarly: true, due: AT_BOUND })
    expect(alone.say).toBe(earlyEnd(AT_BOUND))
    expect(heard).toBe(pairs(AT_BOUND))
  })

  it('one connector under that count the plan is made once, under the bound, and the answer is of that plan', () => {
    const made = real.planTidy(market(11, 12, 18), idsOf(market(11, 12, 18)), false)
    plans.mockReturnValue(made)
    const drawing = crowded(3_000, AT_BOUND - 1)
    const alone = tidyConnectorsAlone(drawing, SIDES_WORK_AT_MOST)
    expect(plans).toHaveBeenCalledTimes(1)
    const [read, ids, whole, weights, , workAtMost] = plans.mock.calls[0]
    expect(read).toBe(drawing)
    expect(ids).toHaveLength(AT_BOUND - 1)
    expect([whole, weights, workAtMost]).toEqual([false, TIDY_WEIGHTS, SIDES_WORK_AT_MOST])
    expect(alone.plan).toBe(made)
    expect(alone.changed).toEqual(Object.keys(made.edges))
  })

  it('the largest drawing that a file holds is answered by the operation with no plan, and nothing of it changes', () => {
    noPlanMayBeMade()
    const drawing = crowded(LIMITS.nodes, LIMITS.edges)
    const applied = applyOps(drawing, [TIDY_ALONE])
    expect(plans).not.toHaveBeenCalled()
    expect(applied.results).toEqual([{ op: 'layout', ids: [], rerouted: [], say: earlyEnd(LIMITS.edges) }])
    expect(applied.doc.edges).toEqual(drawing.edges)
    expect(applied.doc.nodes).toEqual(drawing.nodes)
  })

  it('a batch of the operation on such a drawing is refused at the place that the pairs give', () => {
    noPlanMayBeMade()
    const drawing = crowded(3_000, AT_BOUND)
    // A tidy begins while the work told so far is under the budget: the first that does not is the one refused.
    const refusedAt = Math.ceil(BATCH_LAYOUT_WORK_AT_MOST / pairs(AT_BOUND))
    const batch = (count: number) => Array.from({ length: count }, () => TIDY_ALONE)
    expect(applyOps(drawing, batch(refusedAt)).results).toHaveLength(refusedAt)
    expect(() => applyOps(drawing, batch(refusedAt + 1))).toThrow(`ops[${refusedAt}] (layout): ${TOO_MUCH_ARRANGING}`)
    expect(plans).not.toHaveBeenCalled()
  })
})

describe('the reckoning beside the plan itself, at a small bound', () => {
  /** A market with one connector from a stall to itself: asked, and never due. */
  const drawing = market(11, 12, 18)
  const like = drawing.edges.ln0
  drawing.edges.round = { ...structuredClone(like), id: 'round', target: structuredClone(like.source) }
  const asked = idsOf(drawing)
  const reached = pairs(asked.length)

  it('a bound that the pairs reach makes no plan; one unit of work more makes the plan of that bound, to the letter', () => {
    const reckoned = tidyConnectorsAlone(drawing, reached)
    expect(plans).not.toHaveBeenCalled()
    expect(reckoned.plan).toBeNull()
    const planned = tidyConnectorsAlone(drawing, reached + 1)
    expect(plans).toHaveBeenCalledTimes(1)
    expect(planned.plan).toEqual(real.planTidy(drawing, asked, false, TIDY_WEIGHTS, undefined, reached + 1))
  })

  it('says what the plan says where its first reading reaches the bound, but for what only a reading knows', () => {
    const reckoned = tidyConnectorsAlone(drawing, reached)
    const planned = tidyConnectorsAlone(drawing, reached + 1)
    expect(planned.changed).toEqual([])
    expect(reckoned.counts.due).toBe(planned.counts.due)
    expect(reckoned.counts.due).toBe(asked.length - 1)
    expect(reckoned.say).toBe(planned.say.replace(/ \d+ still runs? through a shape\./, ''))
    expect(reckoned.say).toBe(earlyEnd(asked.length - 1))
  })
})
