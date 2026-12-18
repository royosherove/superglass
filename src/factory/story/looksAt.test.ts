import { describe, expect, it } from 'vitest'
import type { Scenario, ScenarioStep, StepLook } from '../../model/types'
import type { Beat } from '../engine/types'
import { looksAt, NOTHING_WORN } from './looksAt'

/*
 * What the shapes of a diagram wear at a beat of a told story: the looks of the steps told up to and with that
 * beat, laid in the order of the steps, a later one winning key by key.
 */

const GREY = '#8a8f98'
const RED = '#d64545'

const step = (id: string, ...looks: StepLook[]): ScenarioStep => ({ id, hops: [], say: id, ...(looks.length > 0 ? { looks } : {}) })
const story = (...steps: ScenarioStep[]): Scenario => ({ id: 's1', name: 'Accounts', steps }) as Scenario
/** One beat for each list of steps told in it. */
const beatsOf = (...told: string[][]): Beat[] => told.map((steps, index) => ({ index, step: steps[0], steps }) as unknown as Beat)

/** Four steps: the second closes account A, the third recolours it, the fourth puts it back. */
const accounts = (): Scenario =>
  story(
    step('st1'),
    step('st2', { node: 'a', label: 'A: closed', style: { fill: GREY } }, { node: 'b', label: 'B: open' }),
    step('st3', { node: 'a', style: { fill: RED } }),
    step('st4', { node: 'a', asDrawn: true }),
  )
const oneEach = beatsOf(['st1'], ['st2'], ['st3'], ['st4'])
const worn = (scenario: Scenario, beats: readonly Beat[], beat: number, open: string | null = null): Record<string, unknown> => Object.fromEntries(looksAt(scenario, beats, beat, open))

describe('what the shapes of a diagram wear at a beat of a story', () => {
  it('wears nothing before the first step, at a step before the first look, and in a story without looks', () => {
    expect(looksAt(accounts(), oneEach, -1, null)).toBe(NOTHING_WORN)
    expect(looksAt(accounts(), oneEach, 0, null)).toBe(NOTHING_WORN)
    expect(looksAt(accounts(), oneEach, Number.NaN, null)).toBe(NOTHING_WORN)
    expect(looksAt(story(step('st1'), step('st2')), beatsOf(['st1'], ['st2']), 1, null)).toBe(NOTHING_WORN)
    expect(looksAt({ id: 's1', name: 'No steps' } as Scenario, [], 0, null)).toBe(NOTHING_WORN)
  })

  it('wears the name and the fill colour of a look from its step on', () => {
    expect(worn(accounts(), oneEach, 1)).toEqual({ a: { label: 'A: closed', style: { fill: GREY } }, b: { label: 'B: open' } })
  })

  it('lays a later step over an earlier one key by key: a colour alone leaves the name of the earlier step', () => {
    expect(worn(accounts(), oneEach, 2)).toEqual({ a: { label: 'A: closed', style: { fill: RED } }, b: { label: 'B: open' } })
  })

  it('puts a shape back as drawn from the step that says "asDrawn", and leaves what the other shapes wear', () => {
    expect(worn(accounts(), oneEach, 3)).toEqual({ b: { label: 'B: open' } })
    expect(worn(accounts(), oneEach, 99)).toEqual({ b: { label: 'B: open' } })
  })

  it('lays the looks of one step in the order of its list: the later of two looks of one shape wins, and a look after "asDrawn" is worn', () => {
    const twice = story(step('st1', { node: 'a', label: 'first', style: { fill: GREY } }, { node: 'a', label: 'second' }, { node: 'b', label: 'B' }, { node: 'b', asDrawn: true }, { node: 'b', style: { fill: RED } }))
    expect(worn(twice, beatsOf(['st1']), 0)).toEqual({ a: { label: 'second', style: { fill: GREY } }, b: { style: { fill: RED } } })
  })

  it('answers by the beat alone: the same whether the beats before it were told one by one or the story jumped there', () => {
    const forwards = [0, 1, 2, 3].map((beat) => worn(accounts(), oneEach, beat))
    const backwards = [3, 2, 1, 0].map((beat) => worn(accounts(), oneEach, beat)).reverse()
    expect(backwards).toEqual(forwards)
    expect(worn(accounts(), oneEach, 2)).toEqual(forwards[2])
  })

  it('lays the steps in the order of the story, not of the beats, and every step folded into a beat with it', () => {
    const folded = beatsOf(['st1', 'st2', 'st3'], ['st4'])
    expect(worn(accounts(), folded, 0)).toEqual({ a: { label: 'A: closed', style: { fill: RED } }, b: { label: 'B: open' } })
    const told = beatsOf(['st3'], ['st2'])
    expect(worn(accounts(), told, 0)).toEqual({ a: { style: { fill: RED } } })
    expect(worn(accounts(), told, 1)).toEqual({ a: { label: 'A: closed', style: { fill: RED } }, b: { label: 'B: open' } })
  })

  it('lays nothing of a step that no beat tells, and reads a beat that names its one step alone', () => {
    expect(worn(accounts(), beatsOf(['st1'], ['st3']), 1)).toEqual({ a: { style: { fill: RED } } })
    const alone = [{ index: 0, step: 'st2', steps: [] } as unknown as Beat]
    expect(worn(accounts(), alone, 0)).toEqual({ a: { label: 'A: closed', style: { fill: GREY } }, b: { label: 'B: open' } })
  })

  it('wears a look of a shape of a diagram inside a shape where that diagram is open, and nowhere else', () => {
    const inside = story(step('st1', { node: 'a', label: 'main' }, { node: 'a', diagram: 'g1', label: 'inside' }))
    expect(worn(inside, beatsOf(['st1']), 0, null)).toEqual({ a: { label: 'main' } })
    expect(worn(inside, beatsOf(['st1']), 0, 'g1')).toEqual({ a: { label: 'inside' } })
    expect(looksAt(inside, beatsOf(['st1']), 0, 'g2')).toBe(NOTHING_WORN)
  })

  it('lays the name, the state and the fill colour alone, whatever else memory holds on a look', () => {
    const more = { node: 'a', label: 'A: closed', state: 'closed', style: { fill: GREY, stroke: RED }, position: { x: 900, z: 900 }, size: { width: 5 } } as unknown as StepLook
    const broken = [{ node: 'b', label: 7 }, { node: 'b', state: 7 }, { node: 'b', asDrawn: true, label: 'both' }, { node: 'b', asDrawn: true, state: 'open' }, { label: 'no shape' }, null] as unknown as StepLook[]
    expect(worn(story(step('st1', { node: 'b', label: 'B: open' }, more, ...broken)), beatsOf(['st1']), 0)).toEqual({ a: { label: 'A: closed', state: 'closed', style: { fill: GREY } }, b: { label: 'B: open' } })
  })

  it('a state holds from its step until a later look says another state: a look that says a name or a colour alone leaves it, and "asDrawn" takes it off with the rest', () => {
    const told = story(step('st1', { node: 'a', state: 'open' }), step('st2', { node: 'a', label: 'A: late' }), step('st3', { node: 'a', state: 'closed', style: { fill: GREY } }), step('st4', { node: 'a', asDrawn: true }))
    expect(worn(told, oneEach, 0)).toEqual({ a: { state: 'open' } })
    expect(worn(told, oneEach, 1)).toEqual({ a: { label: 'A: late', state: 'open' } })
    expect(worn(told, oneEach, 2)).toEqual({ a: { label: 'A: late', state: 'closed', style: { fill: GREY } } })
    expect(looksAt(told, oneEach, 3, null)).toBe(NOTHING_WORN)
    // A jump to a beat says what the walk to it says.
    expect(worn(told, beatsOf(['st1', 'st2', 'st3']), 0)).toEqual(worn(told, oneEach, 2))
  })

  it('writes neither the story nor its looks', () => {
    const scenario = accounts()
    const before = JSON.stringify(scenario)
    looksAt(scenario, oneEach, 3, null)
    expect(JSON.stringify(scenario)).toBe(before)
  })
})
