import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../factory/engine'
import { scenario as scenarioOf } from '../factory/engine/testkit'
import { storyScript } from '../factory/story/script'
import { buildStoryboard } from '../factory/story/storyboard'
import type { ArchDocument, Scenario, ScenarioStep, StepHop, StepLook } from '../model/types'
import { FACTORY_LIMITS, LIMITS } from '../model/validate'
import { startDiagram } from '../samples/builder'
import { handOff } from '../samples/factory/kit'
import { showLines } from './fields'
import { applyOps } from './ops'
import { layOneAtATime } from './steps'

/*
 * The answer of "addStep" and of "removeSteps" names a shape by the name that it wears at that step of the
 * story (`ScenarioStep.looks`), as the story as text names it there, and says after it by id which shape wears
 * each such name. On a made-up cider house: a cart, a press, a vat with a diagram inside, and a cellar.
 */

const STORY = 'Pressing day'
const INSIDE = 'g_inside'

/** The cider house; `drawn`: what the press and the cellar are drawn as. */
function ciderHouse(drawn: { press?: string; cellar?: string } = {}): ArchDocument {
  const d = startDiagram('Cider house')
  d.layer('main', { name: 'Yard', color: '#8a94a6' })
  d.shape('main', 'cart', { concept: 'chat-message', label: 'Apple cart', at: [0, 0] })
  d.shape('main', 'press', { concept: 'agent', label: drawn.press ?? 'Press idle', at: [240, 0] })
  d.shape('main', 'vat', { concept: 'ephemeral-agent', label: 'Vat', at: [480, 0] })
  d.shape('main', 'cellar', { concept: 'agent', label: drawn.cellar ?? 'Cellar', at: [720, 0] })
  d.link('cart', 'press', handOff)
  d.link('press', 'vat', handOff)
  d.link('vat', 'cellar', handOff)
  const inner = d.diagram('inside', 'Inside the vat')
  inner.layer('main', { name: 'Vat', color: '#8a94a6' })
  inner.shape('main', 'tap', { concept: 'chat-message', label: 'Tap', at: [0, 0] })
  inner.shape('main', 'jug', { concept: 'guardrail', label: 'Jug', at: [240, 0] })
  inner.link('tap', 'jug', handOff)
  d.explode('vat', 'inside')
  return d.build()
}

type Written = Record<string, unknown>

const hop = (key: string): StepHop => ({ edge: `e_${key}` })
const step = (id: string, key: string, say: string, more: Written = {}): Written => ({ id, hops: [hop(key)], say, ...more })
const named = (key: string, label: string): StepLook => ({ node: `n_${key}`, label })
const mark = (...points: number[]): string => String.fromCodePoint(...points)

/** The drawing with a story of these steps, laid through the door of the operation. */
function withStory(doc: ArchDocument, steps: readonly Written[]): ArchDocument {
  return structuredClone(applyOps(doc, [{ op: 'setScenario', scenario: STORY, steps }]).doc)
}

const storyOf = (doc: ArchDocument): Scenario => doc.factory?.scenarios.find((scenario) => scenario.name === STORY) as Scenario

function said(doc: ArchDocument, fields: Written): { doc: ArchDocument; say: string } {
  const applied = applyOps(doc, [{ op: 'setScenario', scenario: STORY, ...fields }])
  return { doc: applied.doc, say: applied.results[0].say ?? '' }
}

/** The story as text, as a person and an agent read it. */
function textOf(doc: ArchDocument): string {
  const graph = readFactory(doc)
  const run = simulate(graph, storyOf(doc))
  const reader = readRun(run, graph)
  return storyScript(buildStoryboard(doc, graph, run, reader, reader.beats()))
}

/** Five steps: the third gives the press and the cellar other names. */
const DAY: readonly Written[] = [
  step('c1', 'cart_to_press', 'Apples arrive.'),
  step('c2', 'press_to_vat', 'The juice runs.'),
  step('c3', 'vat_to_cellar', 'Barrels go down.', { looks: [named('press', 'Press running'), named('cellar', 'Cellar open')] }),
  step('c4', 'cart_to_press', 'A second cart.'),
  step('c5', 'press_to_vat', 'More juice.', { at: 'n_press' }),
]

/** How the sentence begins that says by id which shape wears a name. */
const BY_ID = ' Names worn at that step, by the id of the shape: '
/** That sentence in an answer: '' where the answer has none. */
const byIdIn = (say: string): string => / Names worn at that step, by the id of the shape: (?:[^“]*“[^”]*”)+(?: and \d+ more)?\./.exec(say)?.[0] ?? ''

/** A step that travels to the press and points at it. */
const BACK: Written = { say: 'Back for more.', hops: [hop('cart_to_press')], at: 'n_press' }

describe('the sentence of an added step', () => {
  it('says the name that a shape wears at that step, in its hops and at the shape that it points at', () => {
    const { say } = said(withStory(ciderHouse(), DAY), { addStep: BACK })
    expect(say).toContain('added after “More juice.”: “Back for more.”, along Apple cart to Press running, at Press running.')
  })

  it('says the drawn name of a step added before the step that gives the name', () => {
    const { say } = said(withStory(ciderHouse(), DAY), { addStep: { ...BACK, after: 2 } })
    expect(say).toContain('added after “The juice runs.”: “Back for more.”, along Apple cart to Press idle, at Press idle.')
  })

  it('says the drawn name after a step that puts the shape back', () => {
    const back = withStory(ciderHouse(), [...DAY.slice(0, 4), step('c5', 'press_to_vat', 'More juice.', { looks: [{ node: 'n_press', asDrawn: true }] })])
    expect(said(back, { addStep: BACK }).say).toContain('“Back for more.”, along Apple cart to Press idle, at Press idle.')
  })

  it('counts the look that the added step brings itself', () => {
    const { say } = said(withStory(ciderHouse(), DAY), { addStep: { ...BACK, after: 1, looks: [named('press', 'Press hot')] } })
    expect(say).toContain('“Back for more.”, along Apple cart to Press hot, at Press hot.')
  })
})

describe('the sentence of a removed step', () => {
  it('says the names worn at it in the story as it was, also where the step that gave a name goes with it', () => {
    const { doc, say } = said(withStory(ciderHouse(), DAY), { removeSteps: ['c2', 'c3', 'c5'] })
    expect(storyOf(doc).steps.map((one) => one.id)).toEqual(['c1', 'c4'])
    expect(say).toContain('Removed step 2 (c2): “The juice runs.”, along Press idle to Vat.')
    expect(say).toContain('Removed step 5 (c5): “More juice.”, along Press running to Vat, at Press running.')
  })

  it('says how many looks went with a step by a count that holds no name', () => {
    const { say } = said(withStory(ciderHouse(), DAY), { removeSteps: ['c3'] })
    expect(say).toContain(`Removed step 3 (c3): “Barrels go down.”, along Vat to Cellar open.${BY_ID}n_cellar “Cellar open”. 2 looks of shapes went with it. 4 steps are left.`)
  })
})

describe('a row of the list that tells two steps, of which the second gives a name', () => {
  /** The first row tells k1 and k2: a step that travels and has no caption is told with the step before it. */
  const ROW: readonly Written[] = [
    { id: 'k1', hops: [hop('cart_to_press')], say: '' },
    { id: 'k2', hops: [hop('press_to_vat')], say: '', looks: [named('press', 'Press running')] },
    step('k3', 'vat_to_cellar', 'Barrels go down.'),
  ]

  it('names each shape of the first step of the row, removed, as the story as text names it at that stop', () => {
    const before = withStory(ciderHouse(), ROW)
    expect(textOf(before)).toContain('Apple cart to Press running')
    expect(said(before, { removeSteps: ['k1'] }).say).toContain('Removed step 1 (k1): Apple cart to Press running, with no caption.')
  })

  it('names each shape of a step added on that row as the story as text names it at that stop', () => {
    const added = said(withStory(ciderHouse(), ROW), { addStep: { hops: [hop('press_to_vat')], after: 1 } })
    expect(storyOf(added.doc).steps.map((one) => one.id)).toEqual(['k1', 'st1', 'k2', 'k3'])
    expect(added.say).toContain("told on row 1 of the person's list with the step before it) added after step 1 (k1): Press running to Vat, with no caption.")
    expect(textOf(added.doc)).toContain('Press running to Vat')
    expect(textOf(added.doc)).not.toContain('Press idle')
  })
})

describe('the road of a name into the sentence', () => {
  /** A line break, a mark that turns the direction of text and curly quotation marks, at the longest length that a name may have. */
  const HOSTILE = `Press${mark(0x0a)}${mark(0x202e)}${mark(0x201c)}hot${mark(0x201d)} `.padEnd(LIMITS.label, 'x')
  const ONE: readonly Written[] = [step('c1', 'cart_to_press', 'Apples arrive.')]

  it('says a worn name to the letter as it says the same name drawn', () => {
    expect(HOSTILE).toHaveLength(LIMITS.label)
    const drawnSo = withStory(ciderHouse({ press: HOSTILE }), ONE)
    const wornSo = withStory(ciderHouse(), ONE)
    storyOf(wornSo).steps[0].looks = [named('press', HOSTILE)]
    const drawnSaid = said(drawnSo, { addStep: BACK }).say
    const wornSaid = said(wornSo, { addStep: BACK }).say
    expect(wornSaid.replace(byIdIn(wornSaid), '')).toBe(drawnSaid)
    expect(drawnSaid).toContain('“Back for more.”, along Apple cart to Press ')
    expect(drawnSaid).not.toMatch(new RegExp(`[${mark(0x0a)}${mark(0x202e)}]`))
    const wornGone = said(wornSo, { removeSteps: ['c1'] }).say
    expect(wornGone.replace(byIdIn(wornGone), '').replace(' 1 look of a shape went with it.', '')).toBe(said(drawnSo, { removeSteps: ['c1'] }).say)
  })

  it('keeps a worn name with a curly quotation mark and a line break inside its quotation by id, on one line', () => {
    const wornSo = withStory(ciderHouse(), ONE)
    storyOf(wornSo).steps[0].looks = [named('press', HOSTILE)]
    const byId = byIdIn(said(wornSo, { addStep: BACK }).say)
    expect(byId.startsWith(`${BY_ID}n_press “Press `)).toBe(true)
    expect(byId.endsWith('…”.')).toBe(true)
    expect([...byId].filter((letter) => letter === mark(0x201c) || letter === mark(0x201d))).toHaveLength(2)
    expect(byId).not.toMatch(new RegExp(`[${mark(0x0a)}${mark(0x202e)}]`))
  })

  it('says a long drawn name with a mark in it as ever, in a story whose looks name other shapes', () => {
    const long = `Cellar ${mark(0x202e)}`.padEnd(70, 'y')
    const story = (looks: boolean): Written[] => [step('c1', 'cart_to_press', 'Apples arrive.', looks ? { looks: [named('press', 'Press running')] } : {}), step('c2', 'vat_to_cellar', 'Barrels go down.')]
    const down: Written = { say: 'Down again.', hops: [hop('vat_to_cellar')], at: 'n_cellar' }
    const plain = said(withStory(ciderHouse({ cellar: long }), story(false)), { addStep: down }).say
    const name = `${showLines(long.slice(0, 60))}…`
    expect(plain).toContain(`“Down again.”, along Vat to ${name}, at ${name}.`)
    expect(said(withStory(ciderHouse({ cellar: long }), story(true)), { addStep: down }).say).toBe(plain)
  })
})

describe('a story with many looks', () => {
  const STEPS = 120
  const LOOKS = FACTORY_LIMITS.looks
  /** How often an operation that removes fifty steps may read a look more than one that removes one step. */
  const MORE_AT_MOST = 0

  /** How often each look of the story is read while one operation removes its last steps, and what the operation says. */
  function reads(removed: number): { counts: number[]; say: string } {
    const counts: number[] = []
    const steps: ScenarioStep[] = Array.from({ length: STEPS }, (_, at) => ({
      id: `m${at}`,
      hops: [hop(at % 2 === 0 ? 'cart_to_press' : 'press_to_vat')],
      say: `Typed for ${at}.`,
      looks: Array.from({ length: LOOKS }, (_, look) => {
        const place = counts.push(0) - 1
        const held = { label: `Name ${at} ${look}` } as StepLook
        Object.defineProperty(held, 'node', { enumerable: true, get: () => (counts[place]++, look === 0 ? 'n_press' : `n_other${look}`) })
        return held
      }),
    }))
    const story = scenarioOf({ id: 'many', name: 'Many', steps })
    const fail = (message: string): never => {
      throw new Error(message)
    }
    const say = layOneAtATime(story, { removeSteps: steps.slice(-removed).map((one) => one.id) }, { doc: ciderHouse(), fail, readStep: () => fail('no step is read'), copied: false, whole: { steps: false, whatIfs: false } })
    return { counts, say }
  }

  it(`removes fifty steps (${STEPS} steps of ${LOOKS} looks) reading each look as often as it does to remove one`, () => {
    const one = reads(1)
    const fifty = reads(50)
    expect(one.say).toContain('along Name 119 0 to Vat.')
    expect(fifty.say).toContain('along Apple cart to Name 70 0.')
    expect(fifty.say).toContain('along Name 75 0 to Vat. Names worn at that step, by the id of the shape: n_press “Name 75 0”. 200 looks of shapes went with it. Removed 44 more steps, which held 8,800 looks of shapes, without describing them:')
    expect(fifty.counts.filter((count, at) => count > one.counts[at] + MORE_AT_MOST)).toEqual([])
    expect(Math.max(...one.counts)).toBeGreaterThan(0)
  })
})

describe('a story in which no step gives a name', () => {
  /** What "addStep", "setStep" and "removeSteps" answer over the day, the third step holding these looks. */
  function answers(looks: readonly StepLook[]): string[] {
    const doc = withStory(ciderHouse(), [...DAY.slice(0, 2), step('c3', 'vat_to_cellar', 'Barrels go down.', looks.length > 0 ? { looks } : {}), ...DAY.slice(3)])
    return [said(doc, { addStep: BACK }).say, said(doc, { setStep: { step: 'c5', say: 'Juice again.' } }).say, said(doc, { removeSteps: ['c2', 'c3', 'c5'] }).say]
  }

  it('is answered as ever where it has no looks', () => {
    expect(answers([])).toMatchInlineSnapshot(`
      [
        "Step 6 of 6 (st1) added after “More juice.”: “Back for more.”, along Apple cart to Press idle, at Press idle. Steps now: 1 c1, 2 c2, 3 c3, 4 c4, 5 c5, 6 st1.",
        "Step 5 (c5) now says: “Juice again.”. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged. Steps now: 1 c1, 2 c2, 3 c3, 4 c4, 5 c5.",
        "Removed step 2 (c2): “The juice runs.”, along Press idle to Vat. Removed step 3 (c3): “Barrels go down.”, along Vat to Cellar. Removed step 5 (c5): “More juice.”, along Press idle to Vat, at Press idle. 2 steps are left. Steps now: 1 c1, 2 c4.",
      ]
    `)
  })

  it('is answered as ever where its looks give a colour and a state alone', () => {
    expect(answers([{ node: 'n_press', state: 'busy', style: { fill: '#8a8f98' } }, { node: 'n_cellar', style: { fill: '#ff6b63' } }])).toMatchInlineSnapshot(`
      [
        "Step 6 of 6 (st1) added after “More juice.”: “Back for more.”, along Apple cart to Press idle, at Press idle. Steps now: 1 c1, 2 c2, 3 c3, 4 c4, 5 c5, 6 st1.",
        "Step 5 (c5) now says: “Juice again.”. Its connectors, title, shape pointed at, notes, camera and shown shapes are unchanged. Steps now: 1 c1, 2 c2, 3 c3, 4 c4, 5 c5.",
        "Removed step 2 (c2): “The juice runs.”, along Press idle to Vat. Removed step 3 (c3): “Barrels go down.”, along Vat to Cellar. 2 looks of shapes went with it. Removed step 5 (c5): “More juice.”, along Press idle to Vat, at Press idle. 2 steps are left. Steps now: 1 c1, 2 c4.",
      ]
    `)
  })
})

describe('the sentence that says by id which shape wears a name', () => {
  const TREES = 14
  /** The most letters that the sentence adds to the answer over the orchard, every name sixty marks that are written out. */
  const MOST_LETTERS = 4_600

  /** A gate that hands to fourteen trees, and a story whose first step gives every tree this name. */
  function orchard(nameOf: (tree: number) => string): ArchDocument {
    const d = startDiagram('Orchard')
    d.layer('main', { name: 'Rows', color: '#8a94a6' })
    d.shape('main', 'gate', { concept: 'chat-message', label: 'Gate', at: [0, 0] })
    for (let tree = 1; tree <= TREES; tree += 1) {
      d.shape('main', `tree${tree}`, { concept: 'agent', label: `Tree ${tree}`, at: [240, tree * 120] })
      d.link('gate', `tree${tree}`, handOff)
    }
    const doc = withStory(d.build(), [step('p1', 'gate_to_tree1', 'Picking starts.')])
    storyOf(doc).steps[0].looks = Array.from({ length: TREES }, (_, at) => named(`tree${at + 1}`, nameOf(at + 1)))
    return doc
  }

  /** A step that travels from the gate to every tree. */
  const TO_ALL: Written = { say: 'Everyone picks.', hops: Array.from({ length: TREES }, (_, at) => hop(`gate_to_tree${at + 1}`)) }

  it('follows the sentence of the step, before the states and the count of looks, and says a shape that is named twice once', () => {
    const doc = withStory(ciderHouse(), DAY)
    expect(said(doc, { addStep: { ...BACK, looks: [{ node: 'n_vat', state: 'full' }] } }).say).toContain(`, at Press running.${BY_ID}n_press “Press running”. Its looks give n_vat the state “full”. Steps now:`)
    expect(said(doc, { removeSteps: ['c5'] }).say).toContain(`, at Press running.${BY_ID}n_press “Press running”. 4 steps are left.`)
  })

  it('says two shapes in the order in which the sentence names them', () => {
    const { say } = said(withStory(ciderHouse(), DAY), { addStep: { say: 'To the cellar.', hops: [hop('vat_to_cellar')], at: 'n_press' } })
    expect(say).toContain(`along Vat to Cellar open, at Press running.${BY_ID}n_cellar “Cellar open”, n_press “Press running”. Steps now:`)
  })

  it('says a shape inside a shape with its diagram', () => {
    const inside = withStory(ciderHouse(), [step('c1', 'cart_to_press', 'Apples arrive.', { looks: [{ node: 'n_inside_jug', diagram: INSIDE, label: 'Jug full' }] })])
    const { say } = said(inside, { addStep: { say: 'A jug is drawn.', hops: [{ edge: 'e_inside_tap_to_jug', diagram: INSIDE }] } })
    expect(say).toContain(`“A jug is drawn.”, along Tap to Jug full.${BY_ID}n_inside_jug in ${INSIDE} “Jug full”. Steps now:`)
  })

  it('says twelve of fourteen shapes and how many more', () => {
    const byId = byIdIn(said(orchard((tree) => `Tree ${tree} picked`), { addStep: TO_ALL }).say)
    expect(byId).toBe(`${BY_ID}${Array.from({ length: 12 }, (_, at) => `n_tree${at + 1} “Tree ${at + 1} picked”`).join(', ')} and 2 more.`)
  })

  it('is not said where every name of the sentence is as drawn, nor in the answer of "setStep"', () => {
    const doc = withStory(ciderHouse(), DAY)
    expect(said(doc, { addStep: { ...BACK, after: 2 } }).say).not.toContain('Names worn')
    expect(said(doc, { removeSteps: ['c2'] }).say).not.toContain('Names worn')
    expect(said(doc, { setStep: { step: 'c5', say: 'Juice again.' } }).say).not.toContain('Names worn')
  })

  it('adds a bounded number of letters, however long the names and however many the shapes', () => {
    const letters = byIdIn(said(orchard(() => mark(0x202e).repeat(LIMITS.label)), { addStep: TO_ALL }).say).length
    expect(letters).toBeGreaterThan(0)
    expect(letters).toBeLessThanOrEqual(MOST_LETTERS)
  })
})
