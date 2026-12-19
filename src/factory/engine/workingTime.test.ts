import { describe, expect, it } from 'vitest'
import { simulate, startSimulation } from './simulate'
import { DAY, factory, recordFaults, scenario } from './testkit'

/**
 * The working time of a run (`SimulateOptions.workingTime`): an asker that works a run out in slices says how
 * long it may take, and a run that is past that at the head of a slice ends as too big and says so.
 */
const graph = factory(
  [{ id: 'in', role: 'source', every: 10 }, { id: 'a', takes: 30, workers: 4 }, { id: 'end' }],
  [{ id: 'e1', from: 'in', to: 'a' }, { id: 'e2', from: 'a', to: 'end' }],
)
const day = scenario({ load: 'stream', clock: { lasts: DAY } })

describe('the working time of a run', () => {
  it('ends the run as too big at the head of the first slice after its time was spent, with its record whole', () => {
    let spent = 0
    const simulation = startSimulation(graph, day, { workingTime: { most: 10, spent: () => spent } })
    simulation.advance(Infinity, 2_000)
    spent = 10
    simulation.advance(Infinity, 2_000)
    expect(simulation.done).toBe(false)
    spent = 10.5
    simulation.advance(Infinity, 2_000)
    const { run } = simulation
    expect([simulation.done, run.stopped, run.marks[run.marks.length - 1].say]).toEqual([
      true,
      'tooBig',
      'This run is too big to work out whole: it takes more than 10 seconds to work out here. It stopped here. Try a shorter time, or fewer arrivals.',
    ])
    expect(run.ended).toBeLessThan(DAY)
    expect(recordFaults(run, graph)).toEqual([])
  })

  it('leaves a run that ends within its time the record it is with no such bound', () => {
    const simulation = startSimulation(graph, day, { workingTime: { most: 10, spent: () => 10 } })
    while (!simulation.done) simulation.advance(Infinity, 2_000)
    expect(simulation.run).toEqual(simulate(graph, day))
  })
})
