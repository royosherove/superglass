import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument, Scenario } from '../model/types'
import { atStepAloneCounted, describeFactory, describeScenario, scenarioOutline } from './factoryText'
import { applyOps } from './ops'
import { describeDocument } from './outline'
import { atStepAloneSaid } from './steps'

/*
 * What is read back of a look that holds at its step alone (`forThisStep`): the answers of "setStep" and
 * "addStep" and the line under a step, in the text of a scenario, in the outline and in the text of the factory
 * that tells one scenario whole, each say how many looks of the step hold at that step alone, as a count; a look
 * that is given again with that word alone turned has not gone. A pottery of five shapes with a story of three steps.
 */

const NAME = 'A firing'
const THROWN = { hop: 'Clay -> Wheel', say: 'A pot is thrown.' }
const FIRED = { hop: 'Wheel -> Kiln', say: 'The pot is fired.' }
const GLAZED = { hop: 'Kiln -> Glaze', say: 'The pot is glazed.' }
const CRACKED = { node: 'kiln', label: 'Kiln: cracked', state: 'cracked' }
const WARM = { node: 'wheel', style: { fill: '#b5651d' } }
const ONCE = { forThisStep: true }

/** The most letters of the clause of an answer, with the space before it, and of the clause of a text, with its space and its brackets. */
const ROOM_OF_ANSWER = 60
const ROOM_OF_TEXT = 30

const pottery = (steps: unknown[] = [THROWN, FIRED, GLAZED]): ArchDocument =>
  structuredClone(
    applyOps(createDocument('Pottery'), [
      { op: 'addShape', label: 'Clay', id: 'clay' },
      { op: 'addShape', label: 'Wheel', id: 'wheel' },
      { op: 'addShape', label: 'Kiln', id: 'kiln' },
      { op: 'addShape', label: 'Glaze', id: 'glaze' },
      { op: 'addShape', label: 'Shelf', id: 'shelf' },
      { op: 'connect', from: 'clay', to: 'wheel', id: 'thrown' },
      { op: 'connect', from: 'wheel', to: 'kiln', id: 'fired' },
      { op: 'connect', from: 'kiln', to: 'glaze', id: 'glazed' },
      { op: 'connect', from: 'glaze', to: 'shelf', id: 'stored' },
      { op: 'setScenario', scenario: NAME, steps },
    ]).doc,
  )

const story = (doc: ArchDocument): Scenario => doc.factory?.scenarios.find((scenario) => scenario.name === NAME) as Scenario
const said = (doc: ArchDocument, fields: Record<string, unknown>): { doc: ArchDocument; say: string } => {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: NAME, ...fields }])
  return { doc: applied.doc, say: applied.results[0].say ?? '' }
}
/** The three texts in which the steps of a story are read back: the text of the scenario, the outline, and the text of the factory where it is asked to tell that scenario whole. */
const texts = (doc: ArchDocument): string[] => [describeScenario(doc, story(doc)), describeDocument(doc), describeFactory(doc, { scenario: story(doc) })]
/** The lines under the steps that say looks, without the room before them. */
const looksLines = (text: string): string[] => text.split('\n').flatMap((line) => (/^ +looks: /.test(line) ? [line.trim()] : []))
/** The same document with these looks on one of its steps, laid in memory, past the operation. */
const withLooks = (doc: ArchDocument, at: number, looks: unknown): ArchDocument => {
  const copy = structuredClone(doc)
  Object.assign(story(copy).steps[at], { looks })
  return copy
}
const stepsNow = (say: string): string => say.slice(say.indexOf('Steps now:'))
const CLAUSE_OF_TEXT = / \(\S+ at this step alone\)/g

describe('what is read back of a look that holds at its step alone', () => {
  it('setStep given the looks that the step held with the word alone turned says that none went, and how many hold at the step alone', () => {
    const held = said(pottery(), { setStep: { step: 'st2', looks: [CRACKED, WARM] } })
    expect(held.say).not.toContain('alone')
    const once = said(held.doc, { setStep: { step: 'st2', looks: [{ ...CRACKED, ...ONCE }, WARM] } })
    expect(once.say).not.toContain('went')
    expect(once.say).toMatch(/ Its looks give [^.]+\. 1 of its looks holds at this step alone\. Steps now: /)
    expect(story(once.doc).steps[1].looks).toEqual([{ ...CRACKED, ...ONCE }, WARM])
    const back = said(once.doc, { setStep: { step: 'st2', looks: [CRACKED, WARM] } })
    expect(back.say).not.toContain('went')
    expect(back.say).toMatch(/ Its looks give [^.]+\. None of its looks holds at this step alone now\. Steps now: /)
    expect(story(back.doc).steps[1].looks).toEqual([CRACKED, WARM])
    expect(said(back.doc, { setStep: { step: 'st2', looks: [CRACKED, WARM] } }).say).not.toContain('alone')
  })

  it('setStep where a look for the step alone takes the place of another says the count, then the look that went', () => {
    const held = said(pottery(), { setStep: { step: 'st2', looks: [CRACKED, WARM] } })
    const swapped = said(held.doc, { setStep: { step: 'st2', looks: [CRACKED, { node: 'glaze', label: 'Glaze: thin', ...ONCE }] } })
    expect(swapped.say).toContain(' 1 of its looks holds at this step alone. 1 look of a shape that the step held went: ')
    // A step whose looks give no state says the count after the sentence of the step.
    const bare = said(held.doc, { setStep: { step: 'st2', looks: [{ ...WARM, ...ONCE }] } })
    expect(bare.say).not.toContain('Its looks give')
    expect(bare.say).toContain(' 1 of its looks holds at this step alone. 1 look of a shape that the step held went: ')
  })

  it('addStep says how many of the looks of the new step hold at that step alone, after the states and before the steps', () => {
    const looks = [{ node: 'glaze', state: 'wet', ...ONCE }, { node: 'kiln', label: 'Kiln: cooling', ...ONCE }, { node: 'wheel', label: 'Wheel: idle' }]
    const added = said(pottery(), { addStep: { hop: 'Glaze -> Shelf', say: 'The pot is stored.', looks } })
    expect(added.say).toMatch(/ Its looks give [^.]+\. 2 of its looks hold at this step alone\. Steps now: /)
    expect(story(added.doc).steps[3].looks).toEqual(looks)
  })

  it('the three texts say the count in round brackets after the shapes of the looks, before the next part of the line', () => {
    const doc = said(pottery(), { setStep: { step: 'st2', notes: 'Mind the heat.', looks: [{ ...CRACKED, ...ONCE }, { ...WARM, ...ONCE }, { node: 'glaze', label: 'Glaze: thin' }] } }).doc
    for (const text of texts(doc)) {
      const lines = looksLines(text)
      expect(lines).toHaveLength(1)
      expect(lines[0]).toMatch(/^looks: kiln \S+, wheel, glaze \(2 at this step alone\); notes: /)
    }
    // The text of the factory that names no scenario, which a person copies and exports, tells no step.
    expect(looksLines(describeFactory(doc))).toEqual([])
  })

  it('200 looks of fifteen shapes that all say the word: twelve shapes, 3 more, and the count within its letters', () => {
    const pots = Array.from({ length: 15 }, (_, index) => ({ op: 'addShape', label: `Pot ${index + 1}`, id: `pot${index + 1}` }))
    const looks = Array.from({ length: 200 }, (_, index) => ({ node: `pot${(index % 15) + 1}`, label: `Pot ${index}: glazed`, ...ONCE }))
    const doc = applyOps(createDocument('Shelf'), [...pots, { op: 'setScenario', scenario: NAME, steps: [{ say: 'Every pot is glazed.', at: 'Pot 1', looks }] }]).doc
    const shapes = Array.from({ length: 12 }, (_, index) => `pot${index + 1}`).join(', ')
    for (const text of texts(doc)) expect(looksLines(text)).toEqual([`looks: ${shapes} and 3 more (200 at this step alone)`])
    expect(' (200 at this step alone)'.length).toBeLessThanOrEqual(ROOM_OF_TEXT)
  })

  it('the numbers and the rows of the steps are the same with the count as without it, where a step is told with the one before', () => {
    const steps = (word: object): unknown[] => [THROWN, { hop: 'Wheel -> Kiln', looks: [{ ...CRACKED, ...word }] }, { ...GLAZED, looks: [{ ...CRACKED, ...word }, { ...WARM, ...word }] }]
    const drawing = pottery()
    const [plain, counted] = [steps({}), steps(ONCE)].map((given) => said(drawing, { steps: given }).doc)
    const [plainSay, countedSay] = [plain, counted].map((doc) => said(doc, { setStep: { step: 'st3', title: 'Glazing' } }).say)
    expect(stepsNow(plainSay)).toContain('(on row ')
    expect(stepsNow(countedSay)).toBe(stepsNow(plainSay))
    for (const [at, text] of texts(counted).entries()) {
      expect(text.match(CLAUSE_OF_TEXT)).toEqual([' (1 at this step alone)', ' (2 at this step alone)'])
      expect(text.replace(CLAUSE_OF_TEXT, '')).toBe(texts(plain)[at])
    }
  })

  it('with no word anywhere the answers and the texts are as they were, to the letter', () => {
    const changed = said(pottery(), { setStep: { step: 'st2', looks: [CRACKED, WARM] } })
    expect(changed.say).toBe('Step 2 (st2) has its looks of shapes as given. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged. Its looks give kiln the state “cracked”. Steps now: 1 st1, 2 st2, 3 st3.')
    expect(said(pottery(), { addStep: { hop: 'Glaze -> Shelf', say: 'The pot is stored.', looks: [CRACKED] } }).say).toBe('Step 4 of 4 (st4) added after “The pot is glazed.”: “The pot is stored.”, along Glaze to Shelf. Its looks give kiln the state “cracked”. Steps now: 1 st1, 2 st2, 3 st3, 4 st4.')
    expect(describeScenario(changed.doc, story(changed.doc)).split('\n')).toEqual([
      'Scenario "A firing" (s1): one piece of work',
      '  The lead: one piece of work at clay "Clay", where the first step starts',
      '  The load: one piece of work. Starts Mon 09:00 and runs until the work has ended; run 1',
      '  Steps:',
      '    1. clay "Clay" -> wheel "Wheel" (thrown): A pot is thrown.',
      '    2. wheel "Wheel" -> kiln "Kiln" (fired): The pot is fired.',
      '        looks: kiln "cracked", wheel',
      '    3. kiln "Kiln" -> glaze "Glaze" (glazed): The pot is glazed.',
      '',
    ])
    expect(scenarioOutline(changed.doc)).toEqual([
      'Scenarios:',
      '  "A firing" (s1): one piece of work',
      '    1. clay "Clay" -> wheel "Wheel" (thrown): A pot is thrown.',
      '    2. wheel "Wheel" -> kiln "Kiln" (fired): The pot is fired.',
      '        looks: kiln "cracked", wheel',
      '    3. kiln "Kiln" -> glaze "Glaze" (glazed): The pot is glazed.',
    ])
  })

  it('counts own keys alone, and nothing where a document made in memory holds what is no list or no look', () => {
    const inherits = Object.assign(Object.create(ONCE) as Record<string, unknown>, { node: 'kiln', label: 'Kiln: cracked' })
    expect(inherits.forThisStep).toBe(true)
    expect(atStepAloneCounted([inherits])).toBeUndefined()
    expect(said(pottery(), { setStep: { step: 'st2', looks: [inherits] } }).say).not.toContain('alone')
    const notOne = [7, null, 'kiln', ONCE, { node: 'kiln', ...ONCE }, { label: 'Kiln: hot', ...ONCE }, { node: 'kiln', asDrawn: true, ...ONCE }, { node: 'kiln', label: ' ', ...ONCE }, { node: 'kiln', label: 'Kiln: hot', forThisStep: 'yes' }, { node: 'kiln', label: 'Kiln: hot', forThisStep: 1 }, inherits]
    for (const held of ['once', 7, {}, ONCE, notOne]) {
      expect(atStepAloneCounted(held)).toBeUndefined()
      const laid = withLooks(pottery(), 1, held)
      expect(atStepAloneSaid(story(laid).steps[1], story(laid).steps[1])).toBe('')
      for (const text of texts(laid)) expect(text).not.toContain('alone')
    }
  })

  it('steps given whole with the word alone turned on a look of a step that keeps its id say that no look went', () => {
    const whole = (look: object): unknown[] => [{ id: 'st1', ...THROWN }, { id: 'st2', ...FIRED, looks: [look, WARM] }, { id: 'st3', ...GLAZED }]
    const held = said(pottery(), { steps: whole(CRACKED) })
    const once = said(held.doc, { steps: whole({ ...CRACKED, ...ONCE }) })
    expect(once.say).not.toContain('went')
    expect(story(once.doc).steps[1].looks).toEqual([{ ...CRACKED, ...ONCE }, WARM])
    expect(said(once.doc, { steps: whole(CRACKED) }).say).not.toContain('went')
    // Another state is another look.
    expect(said(once.doc, { steps: whole({ ...CRACKED, state: 'mended', ...ONCE }) }).say).toContain('1 look of a shape went with the steps that were replaced')
  })

  it.each([
    [1, '1', 'holds'],
    [200, '200', 'hold'],
    [1_200, '1,200', 'hold'],
    [9_999, '9,999', 'hold'],
    [10_000, 'many', 'hold'],
    [10_001, 'many', 'hold'],
  ])('%i looks for the step alone are said within the letters of each clause', (count, counted, verb) => {
    const looks = Array.from({ length: count }, () => ({ node: 'kiln', label: 'Kiln: hot', ...ONCE }))
    const laid = withLooks(pottery(), 1, looks)
    const [step, bare] = [story(laid).steps[1], story(pottery()).steps[1]]
    expect(atStepAloneCounted(looks)).toEqual({ count, said: counted })
    const answer = atStepAloneSaid(step)
    expect(answer).toBe(` ${counted.charAt(0).toUpperCase()}${counted.slice(1)} of its looks ${verb} at this step alone.`)
    expect(answer.length).toBeLessThanOrEqual(ROOM_OF_ANSWER)
    const none = atStepAloneSaid(bare, step)
    expect(none).toBe(' None of its looks holds at this step alone now.')
    expect(none.length).toBeLessThanOrEqual(ROOM_OF_ANSWER)
    expect(atStepAloneSaid(bare)).toBe('')
    for (const text of texts(laid)) {
      expect(text.match(CLAUSE_OF_TEXT)).toEqual([` (${counted} at this step alone)`])
      expect(` (${counted} at this step alone)`.length).toBeLessThanOrEqual(ROOM_OF_TEXT)
    }
  })
})
