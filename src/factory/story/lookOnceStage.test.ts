import { describe, expect, it } from 'vitest'
import { lookWritten } from '../../model/shapeDiffers'
import type { Scenario, ScenarioStep, StepLook } from '../../model/types'
import type { Beat } from '../engine/types'
import { looksAt, NOTHING_WORN } from './looksAt'
import { namesWornAt, namesWornAtStep } from './namesWorn'

/*
 * A look that holds for its step alone (`forThisStep`): it counts at the stop that tells its step and at no
 * other, over what the looks that stay give the shape. A print shop of six steps.
 */

const TEAL = '#2f8f83'
const BINDERY = 'bindery'

const step = (id: string, ...looks: StepLook[]): ScenarioStep => ({ id, hops: [], say: id, ...(looks.length > 0 ? { looks } : {}) })
const story = (...steps: ScenarioStep[]): Scenario => ({ id: 'run', name: 'A print run', steps }) as Scenario
const beatsOf = (...told: string[][]): Beat[] => told.map((steps, index) => ({ index, step: steps[0], steps }) as unknown as Beat)
const worn = (scenario: Scenario, beats: readonly Beat[], beat: number, open: string | null = null): Record<string, unknown> => Object.fromEntries(looksAt(scenario, beats, beat, open))

const WARM = { label: 'Press: warm', style: { fill: TEAL } }
/** The second step warms the press for good; the third jams it for that step alone. */
const printRun = (): Scenario =>
  story(step('p1'), step('p2', { node: 'press', ...WARM }), step('p3', { node: 'press', label: 'Press: jammed', state: 'jammed', forThisStep: true }), step('p4'), step('p5'), step('p6'))
const IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']
const oneEach = beatsOf(...IDS.map((id) => [id]))

describe('what a shape wears by a look for one step', () => {
  it('wears it at its step over the look that stays, key by key, and from the next step on what the look that stays gives', () => {
    expect(IDS.map((_, beat) => worn(printRun(), oneEach, beat).press)).toEqual([undefined, WARM, { ...WARM, label: 'Press: jammed', state: 'jammed' }, WARM, WARM, WARM])
    expect(looksAt(printRun(), oneEach, -1, null)).toBe(NOTHING_WORN)
    expect(worn(printRun(), oneEach, oneEach.length).press).toEqual(WARM)
  })

  it('answers by the beat alone: the same after a jump from the last step and from the title', () => {
    const scenario = printRun()
    const straight = worn(scenario, oneEach, 2)
    looksAt(scenario, oneEach, 5, null)
    expect(worn(scenario, oneEach, 2)).toEqual(straight)
    looksAt(scenario, oneEach, -1, null)
    expect(worn(scenario, oneEach, 2)).toEqual(straight)
    expect(worn(scenario, oneEach, 3).press).toEqual(WARM)
  })

  it('counts the looks for one step of every step that a stop tells, and of no other stop', () => {
    const scenario = story(step('p1', { node: 'press', label: 'Press: inked', forThisStep: true }), step('p2', { node: 'cutter', label: 'Cutter: sharp', forThisStep: true }), step('p3', { node: 'press', state: 'slow', forThisStep: true }), step('p4'))
    const beats = beatsOf(['p1', 'p2'], ['p3'], ['p4'])
    expect(worn(scenario, beats, 0)).toEqual({ press: { label: 'Press: inked' }, cutter: { label: 'Cutter: sharp' } })
    expect(worn(scenario, beats, 1)).toEqual({ press: { state: 'slow' } })
    expect(looksAt(scenario, beats, 2, null)).toBe(NOTHING_WORN)
    expect(looksAt(scenario, beats, 3, null)).toBe(NOTHING_WORN)
  })

  it('counts a look for one step of a shape of a diagram inside a shape where that diagram is open, and nowhere else', () => {
    const scenario = story(step('p1'), step('p2', { node: 'press', diagram: BINDERY, label: 'Stitcher: threading', forThisStep: true }), step('p3'))
    const beats = beatsOf(['p1'], ['p2'], ['p3'])
    expect(worn(scenario, beats, 1, BINDERY)).toEqual({ press: { label: 'Stitcher: threading' } })
    expect(looksAt(scenario, beats, 1, null)).toBe(NOTHING_WORN)
    expect(looksAt(scenario, beats, 1, 'another')).toBe(NOTHING_WORN)
    expect(looksAt(scenario, beats, 2, BINDERY)).toBe(NOTHING_WORN)
  })

  it('hands the shape a name, a state and a colour alone: what is worn never holds the word', () => {
    for (let beat = 0; beat < oneEach.length; beat++) for (const look of looksAt(printRun(), oneEach, beat, null).values()) expect(Object.keys(look).sort()).not.toContain('forThisStep')
    expect(Object.keys(looksAt(printRun(), oneEach, 2, null).get('press') ?? {}).sort()).toEqual(['label', 'state', 'style'])
  })

  it('a later look that stays, told in the same stop, lies over it; as drawn in the same stop takes it off', () => {
    const scenario = story(step('p1', { node: 'press', label: 'Press: inked', forThisStep: true }), step('p2', { node: 'press', label: 'Press: warm' }), step('p3', { node: 'cutter', label: 'Cutter: sharp', forThisStep: true }, { node: 'cutter', asDrawn: true }))
    expect(worn(scenario, beatsOf(['p1', 'p2'], ['p3']), 0)).toEqual({ press: { label: 'Press: warm' } })
    expect(worn(scenario, beatsOf(['p1', 'p2'], ['p3']), 1)).toEqual({ press: { label: 'Press: warm' } })
  })

  it('reads the word by the own keys of a look alone', () => {
    const inherits = Object.assign(Object.create({ forThisStep: true }) as StepLook, { node: 'press', label: 'Press: jammed' })
    const scenario = story(step('p1', inherits), step('p2'))
    expect(worn(scenario, beatsOf(['p1'], ['p2']), 1)).toEqual({ press: { label: 'Press: jammed' } })
    expect(lookWritten(inherits)).toEqual({ node: 'press', label: 'Press: jammed' })
  })
})

describe('a look for one step as a file can hold it', () => {
  it('keeps the word last where an own key says true beside a name, a state or a colour, and writes no other value', () => {
    expect(Object.keys(lookWritten({ forThisStep: true, style: { fill: TEAL }, label: 'Press: jammed', node: 'press' }) ?? {})).toEqual(['node', 'label', 'style', 'forThisStep'])
    for (const value of [false, null, 0, 1, 'true', [true], {}]) expect(lookWritten({ node: 'press', label: 'Press: jammed', forThisStep: value })).toEqual({ node: 'press', label: 'Press: jammed' })
  })

  it('writes no word beside asDrawn, and a look that says the word and nothing else says nothing', () => {
    expect(lookWritten({ node: 'press', asDrawn: true, forThisStep: true })).toEqual({ node: 'press', asDrawn: true })
    expect(lookWritten({ node: 'press', forThisStep: true })).toBeUndefined()
  })
})

describe('the name that the sentences of a story say of a shape with a look for one step', () => {
  const PRESS = { nodeId: 'press', diagram: null, label: 'Press' }

  it('is at every stop the name that the stage wears', () => {
    const scenario = printRun()
    for (const beats of [oneEach, beatsOf(['p1', 'p2'], ['p3', 'p4'], ['p5'], ['p6']), beatsOf(['p3'], ['p2'], ['p6'])]) {
      for (let beat = -1; beat <= beats.length; beat++) expect(namesWornAt(scenario, beats, beat)(PRESS), `beat ${beat} of ${beats.length}`).toBe(looksAt(scenario, beats, beat, null).get('press')?.label ?? 'Press')
    }
    expect(IDS.map((_, beat) => namesWornAt(scenario, oneEach, beat)(PRESS))).toEqual(['Press', 'Press: warm', 'Press: jammed', 'Press: warm', 'Press: warm', 'Press: warm'])
  })

  it('at a step that no beat tells: the looks for one step of every step told together count, and of no other step', () => {
    const scenario = printRun()
    expect(IDS.map((id) => namesWornAtStep(scenario, [id])(PRESS))).toEqual(['Press', 'Press: warm', 'Press: jammed', 'Press: warm', 'Press: warm', 'Press: warm'])
    expect(namesWornAtStep(scenario, ['p3', 'p4'])(PRESS)).toBe('Press: jammed')
    expect(namesWornAtStep(scenario, ['p4', 'p5'])(PRESS)).toBe('Press: warm')
    expect(namesWornAtStep(scenario, ['p1', 'p3'])(PRESS)).toBe('Press: jammed')
  })
})
