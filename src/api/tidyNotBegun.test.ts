import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../model/types'
import { finishConnectors } from './arrangedLeaves'
import { drawnConnectors } from './connectorCrossings'
import { leastWorkOf, planTidy } from './connectorTidy'
import { fixingSteps } from './fixOperation'
import { depot } from './testing/depotDrawings'

/**
 * A layout tidies the connectors at its end, unless its first readings alone take the work that it has. Of many
 * connectors what was led up to the bound is kept. Every row counts the calls of the planner; none reads a clock.
 */

vi.mock('./connectorTidy', async (importOriginal) => {
  const real = await importOriginal<typeof import('./connectorTidy')>()
  return { ...real, planTidy: vi.fn(real.planTidy) }
})

const plans = vi.mocked(planTidy)
beforeEach(() => {
  plans.mockClear()
})

/** The connectors finished as at the end of a layout that moved every shape. */
function finished(doc: ArchDocument, workAtMost = Infinity): ReturnType<typeof finishConnectors> {
  const all = Object.keys(doc.nodes)
  return finishConnectors(doc, doc, null, all, new Set(all), { steps: fixingSteps(), sides: { kept: new Map() }, tidy: { workAtMost } })
}

describe('the tidy at the end of a layout', () => {
  it('gives none up in a crowded drawing of 120 shapes and 181 connectors, and keeps what it led until its bound', () => {
    const crowded = (): ArchDocument => depot(3, { placed: 'tight', times: 10 })
    expect([Object.keys(crowded().nodes).length, Object.keys(crowded().edges).length]).toEqual([120, 181])
    const sided = finished(crowded(), 0)
    expect(plans).not.toHaveBeenCalled()
    const { rerouted, crossings } = finished(crowded())
    expect(plans.mock.calls.every(([, , whole]) => !whole)).toBe(true)
    expect(rerouted.length).toBeGreaterThan(0)
    expect(crossings).toBeLessThan(sided.crossings!)
  }, 120_000)

  it('is made in one of 22 shapes and 39 connectors, and once or twice more from where it came to rest', () => {
    finished(depot(3, { placed: 'roomy', times: 2 }))
    // The first gives every connector up; the others keep what they do not make better.
    expect(plans.mock.calls.map(([, , whole]) => whole)).toEqual([true, false, ...(plans.mock.calls.length > 2 ? [false] : [])])
  })

  it('is not begun where its first two readings alone reach the bound, and is with one unit of work more', () => {
    const least = leastWorkOf(drawnConnectors(depot(3, { placed: 'tight' })).length, 2)
    finished(depot(3, { placed: 'tight' }), least)
    expect(plans).not.toHaveBeenCalled()
    finished(depot(3, { placed: 'tight' }), least + 1)
    expect(plans).toHaveBeenCalledTimes(1)
  })
})
