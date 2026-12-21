import { describe, expect, it } from 'vitest'
import type { ArchDocument, Scenario, ScenarioStep, StepHop, StepLook } from '../../model/types'
import { FACTORY_LIMITS, LIMITS } from '../../model/validate'
import { startDiagram } from '../../samples/builder'
import { call, handOff } from '../../samples/factory/kit'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat, FactoryGraph, RunReader } from '../engine'
import { scenario as scenarioOf } from '../engine/testkit'
import { captionFor, describeStep, hopsInWords, sentenceFor } from './captions'
import { factsOf, rowsOf } from './facts'
import { storyScript } from './script'
import { buildStoryboard } from './storyboard'

/*
 * The words that Story writes for a step say the name that a shape wears at that step (`ScenarioStep.looks`):
 * the caption, the row of the list with the steps told in it, the band of the card, the frames of the
 * storyboard and the story as text. One made-up bakery is read through all of them.
 */

const INSIDE = 'g_inside'

/** A bakery: an order goes to the mixer, into the oven, onto two shelves, to the counter and the till. `till`: what the till is drawn as. */
function bakery(till = 'Till'): ArchDocument {
  const d = startDiagram('Bakery')
  d.layer('main', { name: 'Shop', color: '#8a94a6' })
  d.shape('main', 'desk', { concept: 'chat-message', label: 'Order desk', at: [0, 0] })
  d.shape('main', 'mixer', { concept: 'agent', label: 'Mixer', at: [240, 0] })
  d.shape('main', 'book', { concept: 'folder', label: 'Recipe book', at: [240, 240] })
  d.shape('main', 'oven', { concept: 'ephemeral-agent', label: 'Oven cold', at: [480, 0] })
  d.shape('main', 'shelf_a', { concept: 'reviewer-agent', label: 'Shelf A', at: [720, 0] })
  d.shape('main', 'shelf_b', { concept: 'reviewer-agent', label: 'Shelf B', at: [720, 240] })
  d.shape('main', 'counter', { concept: 'join', label: 'Counter', at: [960, 0] })
  d.shape('main', 'till', { concept: 'agent', label: till, at: [1200, 0] })
  d.link('desk', 'mixer', handOff)
  d.link('mixer', 'book', call)
  d.link('mixer', 'oven', handOff)
  d.link('oven', 'shelf_a', handOff)
  d.link('oven', 'shelf_b', handOff)
  d.link('shelf_a', 'counter', handOff)
  d.link('shelf_b', 'counter', handOff)
  d.link('counter', 'till', handOff)
  d.link('till', 'oven', call)
  d.link('till', 'mixer', call)
  const inner = d.diagram('inside', 'Inside the oven')
  inner.layer('main', { name: 'Oven', color: '#8a94a6' })
  inner.shape('main', 'rack', { concept: 'chat-message', label: 'Rack', at: [0, 0] })
  inner.shape('main', 'timer', { concept: 'guardrail', label: 'Timer', at: [240, 0] })
  inner.link('rack', 'timer', handOff)
  d.explode('oven', 'inside')
  return d.build()
}

const hop = (key: string): StepHop => ({ edge: `e_${key}` })
const name = (key: string, label: string): StepLook => ({ node: `n_${key}`, label })
const drawn = (key: string): StepLook => ({ node: `n_${key}`, asDrawn: true })

/** The hops of the nine steps of the day, and the looks that each lays. */
const DAY: readonly { id: string; hops: StepHop[]; looks?: StepLook[] }[] = [
  { id: 'b1', hops: [hop('desk_to_mixer')] },
  { id: 'b2', hops: [hop('mixer_to_book')], looks: [name('mixer', 'Mixer busy')] },
  { id: 'b3', hops: [hop('mixer_to_oven')], looks: [name('oven', 'Oven hot'), { node: 'n_book', state: 'busy' }] },
  { id: 'b4', hops: [{ edge: 'e_inside_rack_to_timer', diagram: INSIDE }], looks: [{ node: 'n_inside_rack', diagram: INSIDE, label: 'Rack loaded' }] },
  { id: 'b5', hops: [hop('oven_to_shelf_a'), hop('oven_to_shelf_b')], looks: [name('shelf_a', 'Shelf full'), drawn('mixer')] },
  { id: 'b6', hops: [hop('shelf_a_to_counter'), hop('shelf_b_to_counter')], looks: [drawn('oven'), name('counter', 'Counter open')] },
  { id: 'b7', hops: [hop('counter_to_till')] },
  { id: 'b8', hops: [hop('till_to_oven')] },
  { id: 'b9', hops: [hop('till_to_mixer')] },
]

/** The day as a story: `say` gives each step its caption ('' for none); `looks: false` leaves every shape as drawn. */
function day(say: (id: string) => string, looks = true): Scenario {
  const steps: ScenarioStep[] = DAY.map((one) => ({ id: one.id, hops: one.hops, say: say(one.id), ...(looks && one.looks ? { looks: one.looks } : {}) }))
  return scenarioOf({ id: 'day', name: 'A day of bread', starts: [{ at: { node: 'n_desk' }, when: 0 }], steps })
}

interface Told {
  doc: ArchDocument
  graph: FactoryGraph
  scenario: Scenario
  run: ReturnType<typeof simulate>
  reader: RunReader
  beats: readonly Beat[]
}

function tell(told: Scenario, doc = bakery()): Told {
  const graph = readFactory(doc)
  const run = simulate(graph, told)
  const reader = readRun(run, graph)
  return { doc, graph, scenario: told, run, reader, beats: reader.beats() }
}

/** The sentence that Story writes at the beat of a step whose caption is being emptied. */
const written = (t: Told, beat: Beat): string => captionFor(t.doc, t.graph, t.run, t.scenario, beat, { reader: t.reader, beats: t.beats, draft: { step: beat.step ?? '', say: '' } }).text
const sentence = (t: Told, step: string): string => sentenceFor(t.doc, t.graph, t.run, t.reader, t.scenario, step)
const rows = (t: Told): ReturnType<typeof rowsOf> => rowsOf(t.doc, t.graph, t.run, t.reader, t.scenario, t.beats, [])
const board = (t: Told): ReturnType<typeof buildStoryboard> => buildStoryboard(t.doc, t.graph, t.run, t.reader, t.beats)

/** For each step the names that its sentence wears in place of the drawn ones. */
const WORN: Record<string, readonly (readonly [string, string])[]> = {
  b1: [],
  b2: [['Mixer', 'Mixer busy']],
  b3: [
    ['Mixer', 'Mixer busy'],
    ['Oven cold', 'Oven hot'],
  ],
  b4: [
    ['Oven cold', 'Oven hot'],
    ['Rack', 'Rack loaded'],
  ],
  b5: [
    ['Oven cold', 'Oven hot'],
    ['Shelf A', 'Shelf full'],
  ],
  b6: [['Counter', 'Counter open']],
  b7: [['Counter', 'Counter open']],
  b8: [],
  b9: [],
}
const wearing = (step: string, text: string): string => WORN[step].reduce((words, [from, to]) => words.replace(from, to), text)

describe('the sentence that Story writes for a step', () => {
  const typed = (id: string): string => `Typed for ${id}.`
  const asDrawn = tell(day(typed, false))
  const worn = tell(day(typed))

  it('tells every step of the day at a beat of its own, in the main diagram and inside the oven', () => {
    expect(worn.beats.map((beat) => beat.steps)).toEqual(DAY.map((one) => [one.id]))
    expect(asDrawn.beats.map((beat) => written(asDrawn, beat))).toEqual([
      'A request comes in at Order desk and goes to Mixer.',
      'Mixer reads from Recipe book.',
      'Mixer hands the request to Oven cold.',
      'Inside Oven cold: Rack hands the request to Timer.',
      'Oven cold goes two ways: to Shelf A and Shelf B.',
      'The parts come together at Counter.',
      'Counter hands the request to Till.',
      'Till asks Oven cold.',
      'Till asks Mixer.',
    ])
  })

  it('says the drawn name before the step of a look, the worn name at it and after it, and the drawn name again from a step that puts it back', () => {
    expect(worn.beats.map((beat) => written(worn, beat))).toEqual([
      'A request comes in at Order desk and goes to Mixer.',
      'Mixer busy reads from Recipe book.',
      'Mixer busy hands the request to Oven hot.',
      'Inside Oven hot: Rack loaded hands the request to Timer.',
      'Oven hot goes two ways: to Shelf full and Shelf B.',
      'The parts come together at Counter open.',
      'Counter open hands the request to Till.',
      'Till asks Oven cold.',
      'Till asks Mixer.',
    ])
    // The same sentence as of the drawing, but for the names: a hand-off, a call, a split, a join, the first step inside.
    worn.beats.forEach((beat, at) => expect(written(worn, beat), DAY[at].id).toBe(wearing(DAY[at].id, written(asDrawn, asDrawn.beats[at]))))
  })

  it('is the same without the beats, by the steps of the story up to the one that is told', () => {
    for (const beat of worn.beats) {
      const alone = captionFor(worn.doc, worn.graph, worn.run, worn.scenario, beat, { draft: { step: beat.step ?? '', say: '' } }).text
      expect(alone.replace(/^Inside [^:]+: /, ''), beat.step).toBe(written(worn, beat).replace(/^Inside [^:]+: /, ''))
    }
  })

  it('says a typed caption to the letter, whatever name the shape wears there', () => {
    const says = (id: string): string => (id === 'b5' ? 'The Oven cold opens.' : typed(id))
    const t = tell(day(says))
    expect(t.beats.map((beat) => captionFor(t.doc, t.graph, t.run, t.scenario, beat, { reader: t.reader, beats: t.beats }).text)).toEqual(DAY.map((one) => says(one.id)))
    expect(rows(t).map((row) => row.say)).toEqual(DAY.map((one) => says(one.id)))
    expect(
      board(t)
        .frames.filter((frame) => frame.kind === 'step')
        .map((frame) => frame.say),
    ).toEqual(DAY.map((one) => says(one.id)))
  })

  it('is written back by sentenceFor with the worn name, for a step that a beat tells and for one that no beat tells', () => {
    expect(DAY.map((one) => sentence(worn, one.id))).toEqual(worn.beats.map((beat) => written(worn, beat)))
    // A step that the run was not made with: the looks of the steps before it and its own count.
    const more = (looks: StepLook[]): Scenario => ({ ...worn.scenario, steps: [...worn.scenario.steps, { id: 'b10', hops: [hop('mixer_to_oven')], say: '', looks }] })
    const untold = (looks: StepLook[]): string => sentenceFor(worn.doc, worn.graph, worn.run, worn.reader, more(looks), 'b10')
    expect(untold([name('mixer', 'Mixer clean')])).toContain('Mixer clean')
    expect(untold([name('mixer', 'Mixer clean')])).toContain('Oven cold')
    expect(untold([name('mixer', 'Mixer clean')])).toBe(untold([]).replace('Mixer', 'Mixer clean'))
    expect(untold([{ node: 'n_shelf_a', state: 'busy' }])).toBe(untold([]))
  })
})

describe('the list, the card and the storyboard of a story whose steps are told together', () => {
  // No step has a caption: the engine tells the steps of one diagram in the beat of the first of them.
  const t = tell(day(() => ''))

  it('say what the caption says: the row, the steps told in it, the band of the card and the frames', () => {
    expect(t.beats.map((beat) => beat.steps)).toEqual([['b1', 'b2', 'b3'], ['b4'], ['b5', 'b6', 'b7', 'b8', 'b9']])
    const captions = t.beats.map((beat) => captionFor(t.doc, t.graph, t.run, t.scenario, beat, { reader: t.reader, beats: t.beats }).text)
    // A beat wears the looks of all the steps that it tells, as the stage does.
    expect(captions).toEqual([
      'A request comes in at Order desk and goes to Mixer busy.',
      'Inside Oven hot: Rack loaded hands the request to Timer.',
      'Oven cold goes two ways: to Shelf full and Shelf B.',
    ])
    const list = rows(t)
    expect(list.map((row) => row.say)).toEqual(captions)
    expect(list.map((row) => row.folded.map((step) => step.title))).toEqual([
      ['Mixer busy to Recipe book', 'Mixer busy to Oven hot'],
      [],
      ['Shelf full and Shelf B to Counter open', 'Counter open to Till', 'Till to Oven cold', 'Till to Mixer'],
    ])
    expect(list[1].band).toEqual({ label: 'Inside Oven hot', color: null, inside: true })
    const frames = board(t).frames.filter((frame) => frame.kind === 'step')
    expect(frames.map((frame) => frame.say)).toEqual(captions)
    const asDrawn = tell(day(() => '', false))
    const drawnMoves = board(asDrawn)
      .frames.filter((frame) => frame.kind === 'step')
      .map((frame) => frame.moves)
    expect(drawnMoves.every((moves) => moves !== '')).toBe(true)
    expect(frames[0].moves).toBe(drawnMoves[0].replaceAll('Mixer', 'Mixer busy').replaceAll('Oven cold', 'Oven hot'))
    expect(frames[1].moves).toBe(drawnMoves[1].replaceAll('Rack', 'Rack loaded'))
    expect(frames[2].moves).toBe(drawnMoves[2].replaceAll('Shelf A', 'Shelf full').replaceAll('Counter', 'Counter open'))
  })

  it('names the shape that a caption points at as it is worn at that step', () => {
    const at = { node: 'n_oven' }
    const steps: ScenarioStep[] = [
      { id: 'look', hops: [], say: 'Here it stands.', at },
      { id: 'warm', hops: [], say: 'Now it warms.', at, looks: [name('oven', 'Oven hot')] },
      { id: 'cool', hops: [], say: 'And cools again.', at, looks: [drawn('oven')] },
    ]
    const tour = tell(scenarioOf({ id: 'tour', name: 'A look around', steps }))
    expect(
      board(tour)
        .frames.filter((frame) => frame.kind === 'step')
        .map((frame) => frame.facts),
    ).toEqual(['Oven cold', 'Oven hot', 'Oven cold'])
  })
})

describe('what stays under the name as drawn', () => {
  /** The shape that the work starts at wears another name from the first step on. */
  const renamed = (): Scenario => {
    const told = day((id) => `Typed for ${id}.`)
    told.steps[0] = { ...told.steps[0], looks: [name('desk', 'Order hatch')] }
    return told
  }

  it('the line of the start on the title of the storyboard: it stands before the first step', () => {
    const t = tell(renamed())
    const [title, first] = board(t).frames
    expect(title.facts).toMatch(/ at Order desk\.$/)
    expect(first.moves).toBe('Order hatch to Mixer')
  })

  it('the shape that a step is inside, in the facts of the step', () => {
    const t = tell(day((id) => `Typed for ${id}.`))
    expect(factsOf(t.run, t.reader, t.graph, t.beats[3]).inside).toBe('Oven cold')
    expect(rows(t)[3].band.label).toBe('Inside Oven hot')
  })

  it('every sentence that is asked for with no names handed', () => {
    const t = tell(day(() => ''))
    expect(hopsInWords(t.graph, DAY[2].hops)).toBe('Mixer to Oven cold')
    expect(describeStep(t.doc, t.graph, DAY[2].hops, { before: 'request', after: 'request' })).toBe('Mixer hands the request to Oven cold.')
  })
})

describe('a name that a shape wears goes every road that a drawn name goes', () => {
  /** A name with a line break, a mark that turns the direction of text and curly quotation marks, as long as a look may hold. */
  const head = `${String.fromCodePoint(0x201c)}Till${String.fromCodePoint(0x201d)}${String.fromCodePoint(0x0a)}${String.fromCodePoint(0x202e)}open `
  const LONG = head + 'x'.repeat(LIMITS.label - head.length)

  it('reads the same, from the step of the look on, as a drawing whose shape is drawn under that name', () => {
    expect(LONG).toHaveLength(LIMITS.label)
    const told = (looks: boolean): Scenario => {
      const story = day(() => '', false)
      if (looks) story.steps[0] = { ...story.steps[0], looks: [name('till', LONG)] }
      return story
    }
    const drawnSo = tell(told(false), bakery(LONG))
    const wornSo = tell(told(true))
    expect(storyScript(board(wornSo))).toBe(storyScript(board(drawnSo)))
    // The story as text says a name on one line: the line break of the name is a space there, in both.
    expect(storyScript(board(wornSo))).toContain(`Counter to ${LONG.replace(String.fromCodePoint(0x0a), ' ')}`)
    expect(rows(wornSo).map((row) => [row.title, row.say, row.folded.map((step) => step.title), row.band])).toEqual(
      rows(drawnSo).map((row) => [row.title, row.say, row.folded.map((step) => step.title), row.band]),
    )
    expect(DAY.map((one) => sentence(wornSo, one.id))).toEqual(DAY.map((one) => sentence(drawnSo, one.id)))
  })
})

describe('a story with many steps and many looks', () => {
  const STEPS = 300
  const LOOKS = FACTORY_LIMITS.looks

  it(`writes the captions of all its beats (${STEPS} steps of ${LOOKS} looks) reading each look once`, () => {
    const counts: number[] = []
    const steps: ScenarioStep[] = Array.from({ length: STEPS }, (_, at) => ({
      id: `m${at}`,
      hops: at === 0 ? [hop('desk_to_mixer')] : [{ ...hop('mixer_to_oven'), back: at % 2 === 0 }],
      say: `Typed for ${at}.`,
      looks: Array.from({ length: LOOKS }, (_, look) => {
        const place = counts.push(0) - 1
        const node = look === 0 ? 'n_oven' : look === 1 ? 'n_mixer' : `n_other${look}`
        const held = { label: `Name ${at} ${look}` } as StepLook
        Object.defineProperty(held, 'node', { enumerable: true, get: () => (counts[place]++, node) })
        return held
      }),
    }))
    const t = tell(scenarioOf({ id: 'many', name: 'Many', starts: [{ at: { node: 'n_desk' }, when: 0 }], steps }))
    expect(t.beats).toHaveLength(STEPS)
    counts.fill(0)
    const captions = t.beats.map((beat) => written(t, beat))
    expect(captions[7]).toContain('Name 7 0')
    expect(captions[7]).toContain('Name 7 1')
    for (const beat of t.beats) written(t, beat)
    rows(t)
    for (const one of steps) sentence(t, one.id)
    expect(counts).toHaveLength(STEPS * LOOKS)
    expect(new Set(counts)).toEqual(new Set([1]))
  })
})
