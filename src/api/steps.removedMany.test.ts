import { describe, expect, it } from 'vitest'
import type { ArchDocument, Scenario, ScenarioStep, StepHop, StepLook } from '../model/types'
import { LIMITS } from '../model/validate'
import { startDiagram } from '../samples/builder'
import { handOff } from '../samples/factory/kit'
import { applyOps } from './ops'
import { layOneAtATime } from './steps'

/*
 * What "removeSteps" answers when it takes several steps of a story away at once. On a made-up print shop: an
 * order desk, a typesetter, a press, a bindery and a counter, one after the other.
 */

const STORY = 'Rush job'

type Written = Record<string, unknown>

const hop = (key: string): StepHop => ({ edge: `e_${key}` })
const step = (id: string, key: string, say: string, more: Written = {}): Written => ({ id, hops: [hop(key)], say, ...more })

function printShop(): ArchDocument {
  const d = startDiagram('Print shop')
  d.layer('main', { name: 'Floor', color: '#8a94a6' })
  d.shape('main', 'desk', { concept: 'chat-message', label: 'Order desk', at: [0, 0] })
  d.shape('main', 'setter', { concept: 'agent', label: 'Typesetter', at: [240, 0] })
  d.shape('main', 'press', { concept: 'agent', label: 'Press', at: [480, 0] })
  d.shape('main', 'bindery', { concept: 'agent', label: 'Bindery', at: [720, 0] })
  d.shape('main', 'counter', { concept: 'agent', label: 'Counter', at: [960, 0] })
  d.link('desk', 'setter', handOff)
  d.link('setter', 'press', handOff)
  d.link('press', 'bindery', handOff)
  d.link('bindery', 'counter', handOff)
  return d.build()
}

/** The drawing with a story of these steps, laid through the door of the operation. */
function withStory(doc: ArchDocument, steps: readonly Written[]): ArchDocument {
  return structuredClone(applyOps(doc, [{ op: 'setScenario', scenario: STORY, steps }]).doc)
}

const storyOf = (doc: ArchDocument): Scenario => doc.factory?.scenarios.find((scenario) => scenario.name === STORY) as Scenario
const stepsOf = (doc: ArchDocument): ScenarioStep[] => storyOf(doc).steps

function removed(doc: ArchDocument, removeSteps: ReadonlyArray<string | number>): { doc: ArchDocument; say: string } {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: STORY, removeSteps }])
  return { doc: applied.doc, say: applied.results[0].say ?? '' }
}

const INKED: StepLook = { node: 'n_press', label: 'Press inked' }

/** Eight steps: the second gives the press another name, the third is told on its row, the fourth holds two looks. */
const RUSH: readonly Written[] = [
  step('r1', 'desk_to_setter', 'An order comes in.'),
  step('r2', 'setter_to_press', 'Type is set.', { looks: [INKED] }),
  step('r3', 'press_to_bindery', ''),
  step('r4', 'bindery_to_counter', 'Books are bound.', { looks: [{ node: 'n_bindery', state: 'busy', style: { fill: '#8a8f98' } }, { node: 'n_counter', style: { fill: '#ff6b63' } }] }),
  step('r5', 'desk_to_setter', 'A second order.'),
  step('r6', 'setter_to_press', 'Set again.', { at: 'n_press' }),
  step('r7', 'press_to_bindery', 'Pressed again.'),
  step('r8', 'bindery_to_counter', 'Bound again.'),
]

describe('six steps or fewer of an ordinary story removed at once', () => {
  const say = (removeSteps: ReadonlyArray<string | number>): string => removed(withStory(printShop(), RUSH), removeSteps).say

  it('one step that holds looks', () => {
    expect(say(['r4'])).toBe("Removed step 4 (r4, row 3 of the person's list): “Books are bound.”, along Bindery to Counter. 2 looks of shapes went with it. 7 steps are left. Steps now: 1 r1, 2 r2, 3 r3 (on row 2), 4 r5 (row 3), 5 r6 (row 4), 6 r7 (row 5), 7 r8 (row 6). A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  })

  it('one step whose row tells a second step', () => {
    expect(say(['r2'])).toBe("Removed step 2 (r2): “Type is set.”, along Typesetter to Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. 1 look of a shape went with it. r3, which was told with r2, is now told with step 1. 7 steps are left. Steps now: 1 r1, 2 r3 (on row 1), 3 r4 (row 2), 4 r5 (row 3), 5 r6 (row 4), 6 r7 (row 5), 7 r8 (row 6). A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  })

  it('two steps, as the caller names them', () => {
    expect(say(['r6', 1])).toBe("Removed step 6 (r6, row 5 of the person's list): “Set again.”, along Typesetter to Press inked, at Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. Removed step 1 (r1): “An order comes in.”, along Order desk to Typesetter. 6 steps are left. Steps now: 1 r2, 2 r3 (on row 1), 3 r4 (row 2), 4 r5 (row 3), 5 r7 (row 4), 6 r8 (row 5). A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  })

  it('three steps', () => {
    expect(say(['r2', 'r4', 'r7'])).toBe("Removed step 2 (r2): “Type is set.”, along Typesetter to Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. 1 look of a shape went with it. Removed step 4 (r4, row 3 of the person's list): “Books are bound.”, along Bindery to Counter. 2 looks of shapes went with it. Removed step 7 (r7, row 6 of the person's list): “Pressed again.”, along Press inked to Bindery. Names worn at that step, by the id of the shape: n_press “Press inked”. r3, which was told with r2, is now told with step 1. 5 steps are left. Steps now: 1 r1, 2 r3 (on row 1), 3 r5 (row 2), 4 r6 (row 3), 5 r8 (row 4). A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  })

  it('six steps', () => {
    expect(say([1, 2, 3, 4, 5, 6])).toBe("Removed step 1 (r1): “An order comes in.”, along Order desk to Typesetter. Removed step 2 (r2): “Type is set.”, along Typesetter to Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. 1 look of a shape went with it. Removed step 3 (r3, told on row 2 of the person's list with the step before it): Press inked to Bindery, with no caption. Names worn at that step, by the id of the shape: n_press “Press inked”. Removed step 4 (r4, row 3 of the person's list): “Books are bound.”, along Bindery to Counter. 2 looks of shapes went with it. Removed step 5 (r5, row 4 of the person's list): “A second order.”, along Order desk to Typesetter. Removed step 6 (r6, row 5 of the person's list): “Set again.”, along Typesetter to Press inked, at Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. 2 steps are left. Steps now: 1 r7, 2 r8.")
  })

  it('six steps, the two that stay named last', () => {
    expect(say(['r8', 'r7', 'r6', 'r5', 'r4', 'r2'])).toBe("Removed step 8 (r8, row 7 of the person's list): “Bound again.”, along Bindery to Counter. Removed step 7 (r7, row 6 of the person's list): “Pressed again.”, along Press inked to Bindery. Names worn at that step, by the id of the shape: n_press “Press inked”. Removed step 6 (r6, row 5 of the person's list): “Set again.”, along Typesetter to Press inked, at Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. Removed step 5 (r5, row 4 of the person's list): “A second order.”, along Order desk to Typesetter. Removed step 4 (r4, row 3 of the person's list): “Books are bound.”, along Bindery to Counter. 2 looks of shapes went with it. Removed step 2 (r2): “Type is set.”, along Typesetter to Press inked. Names worn at that step, by the id of the shape: n_press “Press inked”. 1 look of a shape went with it. r3, which was told with r2, is now told with step 1. 2 steps are left. Steps now: 1 r1, 2 r3 (on row 1). A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  })
})

/** The sentences of an answer that describe a removed step, each to its last letter before the next. */
const described = (say: string): string[] => say.split(/(?=Removed step )/).filter((part) => part.startsWith('Removed step '))

/** The sentence that describes the one step that an answer removed, without what the answer says after it. */
const sentenceAlone = (say: string): string => say.slice(0, say.search(/ (?:Removed \d+ (?:more )?steps?\b|\S+, which was told with \S+, |\d+ steps? (?:is|are) left\.|No steps are left:)/))

const WITHIN = 'one answer describes 6 removed steps at the most, within 16,000 characters.'

describe('seven steps or more removed at once', () => {
  it('describes the first six as when each is removed alone, and counts the seventh with its looks', () => {
    const before = withStory(printShop(), RUSH)
    const named = ['r1', 'r2', 'r3', 'r5', 'r6', 'r7', 'r4']
    const { doc, say } = removed(before, named)
    const six = named.slice(0, 6).map((id) => sentenceAlone(removed(before, [id]).say))
    expect(say).toBe(`${six.join(' ')} Removed 1 more step, which held 2 looks of shapes, without describing it: ${WITHIN} 1 step is left. Steps now: 1 r8.`)
    expect(stepsOf(doc)).toEqual([stepsOf(before)[7]])
  })
})

const BOATS = 14
const CRANES = 5
const TIDES = 51
/** A mark that a sentence writes out, by its number. */
const TURNING = String.fromCodePoint(0x202e)
/** The longest name that a look may hold. */
const LONGEST_NAME = TURNING.repeat(LIMITS.label)

const upTo = (count: number): number[] => Array.from({ length: count }, (_, at) => at + 1)

/** A quay that hands to fourteen boats, and five cranes that each hand to the first five boats. */
function harbour(): ArchDocument {
  const d = startDiagram('Harbour')
  d.layer('main', { name: 'Water', color: '#8a94a6' })
  d.shape('main', 'quay', { concept: 'chat-message', label: 'Quay', at: [0, 0] })
  for (const boat of upTo(BOATS)) {
    d.shape('main', `boat${boat}`, { concept: 'agent', label: `Boat ${boat}`, at: [480, boat * 120] })
    d.link('quay', `boat${boat}`, handOff)
  }
  for (const crane of upTo(CRANES)) {
    d.shape('main', `crane${crane}`, { concept: 'agent', label: `Crane ${crane}`, at: [240, crane * 120] })
    for (const boat of upTo(CRANES)) d.link(`crane${crane}`, `boat${boat}`, handOff)
  }
  return d.build()
}

/**
 * The harbour with a story of 51 steps that each travel from the quay to every boat. `worn`: every step holds
 * one look, and the looks of the first give every boat and every crane the longest name.
 */
function tides(worn: boolean): ArchDocument {
  const steps = upTo(TIDES).map((tide) => ({ id: `t${tide}`, say: `Crates for tide ${tide}.`, hops: upTo(BOATS).map((boat) => hop(`quay_to_boat${boat}`)), ...(worn ? { looks: [{ node: 'n_quay', state: 'busy' }] } : {}) }))
  const doc = withStory(harbour(), steps)
  if (worn) stepsOf(doc)[0].looks = [...upTo(BOATS).map((boat) => `n_boat${boat}`), ...upTo(CRANES).map((crane) => `n_crane${crane}`)].map((node) => ({ node, label: LONGEST_NAME }))
  return doc
}

const FIFTY = upTo(50).map((tide) => `t${tide}`)

describe('fifty steps removed at once', () => {
  /** The most letters of the whole answer over the story whose shapes wear the longest names. */
  const MOST_LETTERS = 9_902

  it('describes six steps at the most within its room of letters, counts the others with their looks, and leaves the last step', () => {
    const before = tides(true)
    const { doc, say } = removed(before, FIFTY)
    expect(described(say).length).toBeGreaterThan(0)
    expect(described(say).length).toBeLessThanOrEqual(6)
    expect(say.length).toBeLessThanOrEqual(MOST_LETTERS)
    expect(say).toContain(` Removed 49 more steps, which held 49 looks of shapes, without describing them: ${WITHIN} 1 step is left. Steps now: 1 t51.`)
    expect(say).not.toMatch(/[\n\r]/)
    expect(say.includes(TURNING)).toBe(false)
    expect(stepsOf(doc)).toEqual([stepsOf(before)[50]])
  })

  it('describes six and counts 44 where no step holds a look', () => {
    const before = tides(false)
    const { doc, say } = removed(before, FIFTY)
    expect(described(say).map(sentenceAlone)).toEqual(FIFTY.slice(0, 6).map((id) => sentenceAlone(removed(before, [id]).say)))
    expect(say).toContain(` Removed 44 more steps without describing them: ${WITHIN} 1 step is left. Steps now: 1 t51.`)
    expect(stepsOf(doc)).toEqual([stepsOf(before)[50]])
  })
})

describe('the room of letters with few steps', () => {
  it('counts a step whose own sentence passes the room, removed alone, and takes it away', () => {
    const before = tides(true)
    stepsOf(before).push({ id: 'lift', say: 'Every crane lifts.', hops: upTo(CRANES).flatMap((crane) => upTo(CRANES).map((boat) => hop(`crane${crane}_to_boat${boat}`))) })
    const { doc, say } = removed(before, ['lift'])
    expect(say).toBe(`Removed 1 step without describing it: ${WITHIN} 51 steps are left. Steps now: ${upTo(TIDES).map((tide) => `${tide} t${tide}`).join(', ')}.`)
    expect(stepsOf(doc)).toEqual(stepsOf(before).slice(0, TIDES))
  })

  it('describes the first of two steps whose sentences together pass the room as when it is removed alone, and counts the second', () => {
    const before = tides(true)
    const { doc, say } = removed(before, ['t3', 't2'])
    expect(say.startsWith(`${sentenceAlone(removed(before, ['t3']).say)} Removed 1 more step, which held 1 look of a shape, without describing it: ${WITHIN} 49 steps are left.`)).toBe(true)
    expect(stepsOf(doc)).toEqual(stepsOf(before).filter((step) => step.id !== 't2' && step.id !== 't3'))
  })
})

describe('the sentences that one answer makes', () => {
  const fail = (message: string): never => {
    throw new Error(message)
  }

  /** How many of these steps have their caption read more often than the least read of them, while one operation removes them all. */
  function readForASentence(doc: ArchDocument, ids: readonly string[]): number {
    const story = storyOf(doc)
    const reads = new Map<string, number>(ids.map((id) => [id, 0]))
    story.steps = story.steps.map((step) => {
      const { say, ...rest } = step
      return Object.defineProperty(rest, 'say', { enumerable: true, get: () => (reads.set(step.id, (reads.get(step.id) ?? 0) + 1), say) }) as ScenarioStep
    })
    layOneAtATime(story, { removeSteps: [...ids] }, { doc, fail, readStep: () => fail('no step is read'), copied: false, whole: { steps: false, whatIfs: false } })
    const least = Math.min(...ids.map((id) => reads.get(id) ?? 0))
    return ids.filter((id) => (reads.get(id) ?? 0) > least).length
  }

  it('are those of six removed steps where fifty go', () => {
    expect(readForASentence(tides(false), FIFTY)).toBe(6)
  })

  it('are those of the steps that fit the room and of the first that does not', () => {
    expect(readForASentence(tides(true), FIFTY)).toBe(2)
  })
})

describe('the steps that were told with a removed step', () => {
  const AROUND = ['desk_to_setter', 'setter_to_press', 'press_to_bindery', 'bindery_to_counter']
  /** A step with a caption, and after it this many steps without one, which are told on its row. */
  const row = (head: string, told: number): Written[] => [step(head, AROUND[0], `Job ${head}.`), ...upTo(told).map((at) => step(`${head}_${at}`, AROUND[at % AROUND.length], ''))]
  const retold = (say: string): number => say.match(/, which was told with /g)?.length ?? 0

  it('are said for the first six, and counted after them', () => {
    const before = withStory(printShop(), [...row('a', 8), step('z', AROUND[0], 'The last job.')])
    const { doc, say } = removed(before, ['a'])
    expect(say).toBe(`Removed step 1 (a): “Job a.”, along Order desk to Typesetter. a_1, which was told with a, has a row of its own now (step 1). a_2, which was told with a, is now told with step 1. a_3, which was told with a, is now told with step 1. a_4, which was told with a, is now told with step 1. a_5, which was told with a, is now told with step 1. a_6, which was told with a, is now told with step 1. 2 more steps were told with a removed step: "Steps now" says where each is told. 9 steps are left. Steps now: 1 a_1, 2 a_2 (on row 1), 3 a_3 (on row 1), 4 a_4 (on row 1), 5 a_5 (on row 1), 6 a_6 (on row 1), 7 a_7 (on row 1), 8 a_8 (on row 1), 9 z (row 2). A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.`)
    expect(stepsOf(doc)).toEqual(stepsOf(before).slice(1))
  })

  it('are six sentences and one count where fifty removed steps each had seven told with them, in a story of 400 steps', () => {
    const heads = upTo(50).map((at) => `h${at}`)
    const before = withStory(printShop(), heads.flatMap((head) => row(head, 7)))
    expect(stepsOf(before)).toHaveLength(400)
    const { doc, say } = removed(before, heads)
    expect(described(say)).toHaveLength(6)
    expect(retold(say)).toBe(6)
    expect(say).toContain(` Removed 44 more steps without describing them: ${WITHIN} h1_1, which was told with h1, `)
    expect(say).toContain(' 344 more steps were told with a removed step: "Steps now" says where each is told. 350 steps are left. Steps now: 1 h1_1, ')
    expect(stepsOf(doc)).toEqual(stepsOf(before).filter((one) => !heads.includes(one.id)))
  })
})
