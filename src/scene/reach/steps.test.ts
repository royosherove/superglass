import { describe, expect, it } from 'vitest'
import { reachOf } from '../../threats/reach'
import { made } from '../../threats/testing'
import { metUpTo, stepBeside, stepsOf } from './steps'

/** A row of shapes on one layer: a to b to c, c to a gate that checks, the gate to d; and a to d by a side way of two flows. */
function row() {
  const d = made(['ground'])
  for (const [at, id] of ['a', 'b', 'c', 'gate', 'd', 'side'].entries()) d.shape(id, 'ground', at * 300, 0)
  d.doc.nodes.gate.concept = 'access-policy'
  d.flow('a', 'b')
  d.flow('b', 'c')
  d.flow('c', 'gate')
  d.flow('gate', 'd')
  d.flow('a', 'side')
  return d.doc
}

describe('a reach shown step by step', () => {
  const reach = reachOf(row(), 'a', 'from')!

  it('has as many steps as the most flows to anything that it met, a check too', () => {
    expect(reach.reached.map((one) => [one.shape, one.step])).toEqual([
      ['b', 1],
      ['side', 1],
      ['c', 2],
    ])
    expect(reach.stopped.map((one) => [one.shape, one.step])).toEqual([['gate', 3]])
    expect(stepsOf(reach)).toBe(3)
    expect(stepsOf({ reached: reach.reached, stopped: [] })).toBe(2)
    expect(stepsOf({ reached: [], stopped: [] })).toBe(0)
  })

  it('holds, up to a step, what the reading met in that many flows and nothing further', () => {
    const shapes = (upTo: number) => {
      const met = metUpTo(reach, upTo)
      return [met.reached.map((one) => one.shape), met.stopped.map((one) => one.shape)]
    }
    expect(shapes(1)).toEqual([['b', 'side'], []])
    expect(shapes(2)).toEqual([['b', 'side', 'c'], []])
    expect(shapes(3)).toEqual([['b', 'side', 'c'], ['gate']])
    expect(metUpTo(reach, 3)).toEqual({ reached: reach.reached, stopped: reach.stopped })
  })

  it('goes round a ring: one further than the whole is the first step, one back from the first is the whole', () => {
    expect([3, 1, 2].map((upTo) => stepBeside(3, upTo, 1))).toEqual([1, 2, 3])
    expect([3, 2, 1].map((upTo) => stepBeside(3, upTo, -1))).toEqual([2, 1, 3])
  })

  it('stays where a reach has one step or none, and counts from the whole where the reach has grown shorter since', () => {
    for (const by of [1, -1] as const) {
      expect(stepBeside(1, 1, by)).toBe(1)
      expect(stepBeside(0, 0, by)).toBe(0)
    }
    expect(stepBeside(2, 5, 1)).toBe(1)
    expect(stepBeside(2, 5, -1)).toBe(1)
  })
})
