import { describe, expect, it } from 'vitest'
import { ENGINE_LIMITS, readFactory, simulate } from '../factory/engine'
import { flattenToRoot } from '../model/diagrams'
import { hasLoad, isTour, scenariosOf } from '../model/factory'
import type { FactoryRun } from '../model/types'
import { loadSample, SAMPLES } from './index'

/** The stretches of time in which work was held to gather a batch or to wait for its other parts. */
const heldIn = (run: FactoryRun): number => run.spans.filter((span) => span.kind === 'hold' && (span.reason === 'batch' || span.reason === 'parts')).length

/**
 * No shipped example comes near the count of held work that ends a run as too big: each of their runs, the lead
 * and the load, is the record it is with that count lifted, and has a wide margin under it.
 */
describe('the runs of the examples and the count of held work', () => {
  const runs = SAMPLES.flatMap((sample) => {
    const doc = loadSample(sample.id)
    if (!doc) return []
    const graph = readFactory(flattenToRoot(doc))
    return scenariosOf(doc).flatMap((scenario) =>
      (['lead', 'load'] as const)
        .filter((part) => (part === 'load' ? hasLoad(scenario) : !isTour(scenario)))
        .map((part) => ({ of: `${sample.id}, ${scenario.id}, ${part}`, graph, scenario, part })),
    )
  })

  it('leaves every run as it is with the count lifted, and under a tenth of it', () => {
    const touched: string[] = []
    let held = 0
    for (const { of, graph, scenario, part } of runs) {
      const run = simulate(graph, scenario, { part })
      const lifted = simulate(graph, scenario, { part, limits: { held: Infinity } })
      held += heldIn(run)
      if (JSON.stringify(run) !== JSON.stringify(lifted) || heldIn(run) * 10 >= ENGINE_LIMITS.held) touched.push(`${of}: ${heldIn(run)} held`)
    }
    expect(touched).toEqual([])
    // Some examples do gather: the row reads what it means to.
    expect(held).toBeGreaterThan(0)
  })
})
