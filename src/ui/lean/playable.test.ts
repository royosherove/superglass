import { describe, expect, it } from 'vitest'
import { factory, scenario } from '../../factory/engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../factory/engine/testkit'
import type { FactoryGraph } from '../../factory/engine/types'
import type { Scenario } from '../../model/types'
import { playable } from './playable'

/*
 * Whether a piece of work can be played, on small drawings of the engine's test kit: its shapes take part in a
 * run and stand from left to right in the order given, so that work starts at the first of them that no
 * hand-off arrives at, and its connectors are hand-offs unless they say otherwise.
 */

const A: ShapeSpec = { id: 'a' }
const B: ShapeSpec = { id: 'b' }
const ALONE: ShapeSpec = { id: 'alone' }
const joined = (how: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id: 'ab', from: 'a', to: 'b', ...how })
/** One piece of work that lists no start and tells no step: it enters where the drawing says that work starts. */
const ONE = scenario()
/** A lone shape that stands first in reading order, then two connected ones. */
const LONE_FIRST = factory([ALONE, A, B], [joined()])
/** What is answered, in one word: true or false, or the shape at which the work would start for nothing. */
function answer(graph: FactoryGraph, inHand: Scenario): boolean | string {
  const { can, stuckAt } = playable(graph, inHand)
  return stuckAt === undefined ? can : stuckAt.id
}

describe('whether a piece of work can be played', () => {
  it('is not so on an empty drawing, with one shape, or with two that nothing connects', () => {
    expect([answer(factory([], []), ONE), answer(factory([A], []), ONE), answer(factory([A, B], []), ONE)]).toEqual([false, false, false])
  })

  it('is so once a hand-off leads from one shape that takes part to another, in either direction and among other shapes', () => {
    expect(answer(factory([A, B], [joined()]), ONE)).toBe(true)
    expect(answer(factory([A, B], [{ id: 'ba', from: 'b', to: 'a' }]), ONE)).toBe(true)
    expect(answer(factory([A, B, ALONE], [joined()]), ONE)).toBe(true)
  })

  it('is not so where the connector carries no work: a call, a resource in use and a plain relationship', () => {
    for (const role of ['call', 'uses', 'link'] as const) expect(answer(factory([A, B], [joined({ role })]), ONE), role).toBe(false)
  })

  it('is not so where one of the two takes no part in a run, at either end, nor where a shape is connected to itself alone', () => {
    const apart: ShapeSpec = { id: 'b', role: 'none' }
    expect(answer(factory([A, apart], [joined()]), ONE)).toBe(false)
    expect(answer(factory([{ id: 'a', role: 'none' }, B], [joined()]), ONE)).toBe(false)
    expect(answer(factory([A], [{ id: 'aa', from: 'a', to: 'a' }]), ONE)).toBe(false)
  })

  it('is so where the hand-off stands in the diagram inside a shape', () => {
    const outer: ShapeSpec = { id: 'outer', inside: 'in' }
    expect(answer(factory([outer], [], { in: { shapes: [A, B], connectors: [joined()] } }), ONE)).toBe(true)
  })

  it('is not so where the work would start at a shape that leads nowhere, a lone shape that stands first in reading order before two connected ones: and says which shape', () => {
    expect(answer(LONE_FIRST, ONE)).toBe('alone')
  })

  it('is so on that drawing under a scenario whose work starts at a connected shape, by its first start or by the first step that it tells; and not so under one whose first start is the lone shape, wherever that stands', () => {
    expect(answer(LONE_FIRST, scenario({ starts: [{ at: { node: 'a' }, when: 0 }] }))).toBe(true)
    expect(answer(LONE_FIRST, scenario({ steps: [{ id: '1', hops: [{ edge: 'ab' }], say: '' }] }))).toBe(true)
    expect(answer(factory([A, B, ALONE], [joined()]), scenario({ starts: [{ at: { node: 'alone' }, when: 0 }] }))).toBe('alone')
  })

  it('keeps the rule of any two joined shapes where no piece of work enters: under a tour, and under a first start at a shape that is not there', () => {
    const tour = scenario({ steps: [{ id: '1', hops: [], say: 'Look at this.' }] })
    const lost = scenario({ starts: [{ at: { node: 'gone' }, when: 0 }] })
    expect([answer(LONE_FIRST, tour), answer(LONE_FIRST, lost)]).toEqual([true, true])
    expect([answer(factory([ALONE, A], []), tour), answer(factory([ALONE, A], []), lost)]).toEqual([false, false])
  })

  it('goes inside a shape that holds a diagram, as the work does: not so where that shape leads nowhere and the shape inside it leads nowhere either, and says the shape outside', () => {
    const outer: ShapeSpec = { id: 'outer', inside: 'in' }
    expect(answer(factory([outer, A, B], [joined()], { in: { shapes: [{ id: 'within' }], connectors: [] } }), ONE)).toBe('outer')
  })
})
