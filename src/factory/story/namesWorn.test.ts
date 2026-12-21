import { describe, expect, it } from 'vitest'
import type { ID, Scenario, ScenarioStep, StepLook } from '../../model/types'
import type { Beat } from '../engine/types'
import { looksAt } from './looksAt'
import { NAMES_AS_DRAWN, namesWornAt, namesWornAtStep } from './namesWorn'

/*
 * The name that every shape of a story wears at a place of it, for all its diagrams at once: what `looksAt`
 * answers for the diagram of each shape, and the drawn name where it answers none.
 */

const KITCHEN = 'kitchen'
const AMBER = '#c98a1b'

interface Drawn {
  nodeId: ID
  diagram: ID | null
  label: string
}

/** A bakery: three shapes in the main diagram and two in the diagram inside the oven. */
const SHAPES: readonly Drawn[] = [
  { nodeId: 'oven', diagram: null, label: 'Oven cold' },
  { nodeId: 'dough', diagram: null, label: 'Dough' },
  { nodeId: 'shelf', diagram: null, label: 'Shelf' },
  { nodeId: 'tray', diagram: KITCHEN, label: 'Tray empty' },
  // The same id as a shape of the main diagram, in another diagram: a look names one of the two.
  { nodeId: 'oven', diagram: KITCHEN, label: 'Burner' },
]

const step = (id: string, ...looks: StepLook[]): ScenarioStep => ({ id, hops: [], say: id, ...(looks.length > 0 ? { looks } : {}) })
const story = (...steps: ScenarioStep[]): Scenario => ({ id: 'bake', name: 'A loaf', steps }) as Scenario
/** One beat for each list of steps told in it. */
const beatsOf = (...told: string[][]): Beat[] => told.map((steps, index) => ({ index, step: steps[0], steps }) as unknown as Beat)

/** Seven steps over the two diagrams: names given, kept, given again and put back; a state and a colour alone. */
const loaf = (): Scenario =>
  story(
    step('mix'),
    step('heat', { node: 'oven', label: 'Oven hot' }, { node: 'tray', diagram: KITCHEN, label: 'Tray full' }),
    step('rise', { node: 'dough', state: 'busy' }, { node: 'oven', style: { fill: AMBER } }),
    step('bake', { node: 'dough', label: 'Loaf' }, { node: 'oven', diagram: KITCHEN, label: 'Burner lit' }),
    step('cool', { node: 'oven', asDrawn: true }, { node: 'tray', diagram: KITCHEN, label: 'Tray warm' }),
    step('rest', { node: 'oven', state: 'idle' }),
    step('sell', { node: 'oven', label: 'Oven off' }, { node: 'tray', diagram: KITCHEN, asDrawn: true }),
  )
const IDS = ['mix', 'heat', 'rise', 'bake', 'cool', 'rest', 'sell']
const oneEach = beatsOf(...IDS.map((id) => [id]))

/** The names of all shapes at a beat, as the stage would wear them diagram by diagram. */
const byLooksAt = (scenario: Scenario, beats: readonly Beat[], beat: number): string[] => SHAPES.map((shape) => looksAt(scenario, beats, beat, shape.diagram).get(shape.nodeId)?.label ?? shape.label)
const names = (scenario: Scenario, beats: readonly Beat[], beat: number): string[] => SHAPES.map(namesWornAt(scenario, beats, beat))

function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(frozen)
  }
  return value
}

describe('the name that every shape of a story wears at a beat', () => {
  it('is at every beat the name that looksAt answers for the diagram of the shape, and the drawn name where it answers none', () => {
    const scenario = loaf()
    for (const beats of [oneEach, beatsOf(['mix', 'heat'], ['rise'], ['bake', 'cool', 'rest'], ['sell']), beatsOf(['mix'], ['heat'], ['bake'], ['sell'])]) {
      for (let beat = -1; beat <= beats.length; beat++) expect(names(scenario, beats, beat), `beat ${beat} of ${beats.length}`).toEqual(byLooksAt(scenario, beats, beat))
    }
  })

  it('keeps a name until a later step says another, and gives the drawn name back from a step that says asDrawn', () => {
    const oven = (beat: number): string => namesWornAt(loaf(), oneEach, beat)(SHAPES[0])
    expect(IDS.map((_, beat) => oven(beat))).toEqual(['Oven cold', 'Oven hot', 'Oven hot', 'Oven hot', 'Oven cold', 'Oven cold', 'Oven off'])
    const tray = (beat: number): string => namesWornAt(loaf(), oneEach, beat)(SHAPES[3])
    expect(IDS.map((_, beat) => tray(beat))).toEqual(['Tray empty', 'Tray full', 'Tray full', 'Tray full', 'Tray warm', 'Tray warm', 'Tray empty'])
  })

  it('changes no name by a look that says a state or a colour alone', () => {
    expect(namesWornAt(loaf(), oneEach, 2)(SHAPES[1])).toBe('Dough')
    expect(namesWornAt(loaf(), oneEach, 2)(SHAPES[0])).toBe('Oven hot')
    expect(namesWornAt(loaf(), oneEach, 5)(SHAPES[0])).toBe('Oven cold')
  })

  it('wears nothing before the first step, at no beat, and in a story without looks', () => {
    const drawn = SHAPES.map((shape) => shape.label)
    expect(names(loaf(), oneEach, -1)).toEqual(drawn)
    expect(names(loaf(), oneEach, Number.NaN)).toEqual(drawn)
    expect(names(loaf(), oneEach, 0)).toEqual(drawn)
    expect(namesWornAt(story(step('mix'), step('heat')), beatsOf(['mix'], ['heat']), 1)).toBe(NAMES_AS_DRAWN)
    expect(namesWornAt({ id: 'bake', name: 'No steps' } as Scenario, [], 0)).toBe(NAMES_AS_DRAWN)
  })

  it('answers as looksAt does where the beats tell the steps in another order than the story has them', () => {
    const scenario = loaf()
    const beats = beatsOf(['sell'], ['cool'], ['heat'], ['bake'], ['mix'])
    for (let beat = 0; beat < beats.length; beat++) expect(names(scenario, beats, beat), `beat ${beat}`).toEqual(byLooksAt(scenario, beats, beat))
  })

  it('does not write the story or its looks', () => {
    const scenario = frozen(loaf())
    const beats = frozen(beatsOf(...IDS.map((id) => [id])))
    const before = JSON.stringify(scenario)
    for (let beat = 0; beat < beats.length; beat++) names(scenario, beats, beat)
    namesWornAtStep(scenario, ['sell'])(SHAPES[0])
    expect(JSON.stringify(scenario)).toBe(before)
  })
})

describe('the name that every shape wears at a step that no beat tells', () => {
  it('counts the steps in the order of the story up to and with that step', () => {
    const at = (id: string): string[] => SHAPES.map(namesWornAtStep(loaf(), [id]))
    expect(at('mix')).toEqual(['Oven cold', 'Dough', 'Shelf', 'Tray empty', 'Burner'])
    expect(at('heat')).toEqual(['Oven hot', 'Dough', 'Shelf', 'Tray full', 'Burner'])
    expect(at('bake')).toEqual(['Oven hot', 'Loaf', 'Shelf', 'Tray full', 'Burner lit'])
    expect(at('sell')).toEqual(['Oven off', 'Loaf', 'Shelf', 'Tray empty', 'Burner lit'])
    for (const [place, id] of IDS.entries()) expect(at(id), id).toEqual(byLooksAt(loaf(), oneEach, place))
  })

  it('goes by the last of several steps, and is as drawn for a step that the story does not have', () => {
    expect(SHAPES.map(namesWornAtStep(loaf(), ['heat', 'bake']))).toEqual(SHAPES.map(namesWornAtStep(loaf(), ['bake'])))
    expect(namesWornAtStep(loaf(), ['gone'])).toBe(NAMES_AS_DRAWN)
    expect(namesWornAtStep(loaf(), [])).toBe(NAMES_AS_DRAWN)
  })
})

describe('the looks of a story are laid once along it', () => {
  /** A story whose looks count how often their shape is read. */
  function counted(): { scenario: Scenario; reads: () => number[] } {
    const scenario = loaf()
    const counts: number[] = []
    for (const one of scenario.steps) {
      for (const look of one.looks ?? []) {
        const place = counts.push(0) - 1
        const node = look.node
        Object.defineProperty(look, 'node', { enumerable: true, get: () => (counts[place]++, node) })
      }
    }
    return { scenario, reads: () => [...counts] }
  }

  it('reads each look once for all the beats of a story, however often a beat is asked', () => {
    const { scenario, reads } = counted()
    names(scenario, oneEach, 0)
    const once = reads()
    expect(Math.min(...once)).toBeGreaterThan(0)
    for (let again = 0; again < 3; again++) for (let beat = 0; beat < oneEach.length; beat++) names(scenario, oneEach, beat)
    expect(reads()).toEqual(once)
  })

  it('lays them again for a new list of steps in the same story, and for a list that was written in place', () => {
    const scenario = loaf()
    const oven = (): string => namesWornAt(scenario, oneEach, 6)(SHAPES[0])
    expect(oven()).toBe('Oven off')
    scenario.steps = scenario.steps.map((one) => (one.id === 'sell' ? step('sell', { node: 'oven', label: 'Oven sold' }) : one))
    expect(oven()).toBe('Oven sold')
    scenario.steps[6] = step('sell', { node: 'oven', label: 'Oven kept' })
    expect(oven()).toBe('Oven kept')
    expect(namesWornAtStep(scenario, ['sell'])(SHAPES[0])).toBe('Oven kept')
    scenario.steps.splice(6, 1)
    expect(namesWornAtStep(scenario, ['rest'])(SHAPES[0])).toBe('Oven cold')
    expect(oven()).toBe('Oven cold')
  })
})
