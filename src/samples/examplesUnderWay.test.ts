import { describe, expect, it } from 'vitest'
import { ENGINE_LIMITS, readFactory, simulate } from '../factory/engine'
import { mostUnderWay } from '../factory/engine/testkit'
import { flattenToRoot } from '../model/diagrams'
import { hasLoad, isTour, scenariosOf } from '../model/factory'
import { loadSample, SAMPLES } from './index'

/**
 * No shipped example comes near the count of work under way at once that ends a run as too big: each of their
 * runs, the lead and the load, is the record it is with that count lifted, and has a wide margin under it.
 */
describe('the runs of the examples and the count of work under way at once', () => {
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

  it('reads every example, lead and load', () => {
    expect(runs.length).toBeGreaterThan(2 * SAMPLES.length)
  })

  it('leaves every run as it is with the count lifted, and under a tenth of it', () => {
    const touched: string[] = []
    for (const { of, graph, scenario, part } of runs) {
      const run = simulate(graph, scenario, { part })
      const lifted = simulate(graph, scenario, { part, limits: { alive: Infinity } })
      if (JSON.stringify(run) !== JSON.stringify(lifted) || mostUnderWay(run) * 10 >= ENGINE_LIMITS.alive) touched.push(`${of}: ${mostUnderWay(run)} under way at once`)
    }
    expect(touched).toEqual([])
  })
})
