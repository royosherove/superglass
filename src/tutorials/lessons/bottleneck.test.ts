// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { registerViewCommands } from '../../commands/defs/factory'
import { getCommand } from '../../commands/registry'
import { openScenario } from '../../factory'
import type { RunState } from '../../factory/runStore'
import { factoryOf } from '../../model/factory'
import { reviewBottleneck } from '../../samples/factory/reviewBottleneck'
import { bottleneckCommands } from '../../ui/factory/bottleneck/commands'
import { useBottleneck } from '../../ui/factory/bottleneck/store'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import type { Facts } from '../types'
import { wordsAsText } from '../words'
import { tutorial } from './bottleneck'
import { asItBegins, checksOf, factsAsItOpens, firstPrinted, itIsDoneByItsMoves, menuWords, namesSaid, readAsDocument, selecting, sentencesOf, shapeId, shapesAsked, shapesFound, taskOf, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn(), saveRunToFile: vi.fn(async () => true) }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false), onStageClick: vi.fn(() => () => {}) }))

/*
 * The tutorial about the fifth view held against the app with no browser: its practice drawing, what it reads of
 * the view's own store, and what tells each task done: not as it begins, by its own thing, and not by another.
 * What every lesson is held to alike is in ../doors.test.ts.
 */

beforeAll(() => {
  registerAllCommands()
  // As the view's own folder does when the app has loaded it (src/ui/factory/bottleneck/index.ts).
  registerViewCommands('bottleneck', bottleneckCommands())
})

afterEach(() => useBottleneck.setState({ cursor: {} }))

/** The lesson's first task begins with the signs on, no bottleneck read and nothing tried, as a browser that remembers nothing has them. */
const opens = (): Facts => withRun(withUi(factsAsItOpens(tutorial), { waits: true }), { constraint: null, tried: [] })

/** One more whole record held by the runtime. */
const oneMoreTried = (facts: Facts): RunState['tried'] => [...facts.run.tried, {} as RunState['tried'][number]]
/** The reading of the load: a bottleneck is said, at this shape; or none is, the factory keeps up. */
const constraintAt = (facts: Facts, name: string | null): RunState['constraint'] => ({ none: name === null ? 'keepsUp' : null, at: name === null ? null : shapeId(facts, name) }) as RunState['constraint']

/** What a person's keys do to the app's state, one task at a time: one move for each check of the task's `done`. */
const DO: Moves = {
  open: [(facts) => withRun(withUi(facts, { factoryView: 'bottleneck', sidePanel: 'view' }), { status: 'ready', part: 'load', beat: 6, tried: oneMoreTried(facts), constraint: constraintAt(facts, 'Reviewers') })],
  go: [(facts) => selecting(facts, ['Reviewers'])],
  try: [(facts) => ({ ...withRun(facts, { whatIf: 'w_tried', tried: oneMoreTried(facts) }), undo: facts.undo + 1 })],
  keep: [(facts) => ({ ...withRun(facts, { whatIf: null, tried: oneMoreTried(facts) }), undo: facts.undo + 1 })],
  next: [(facts) => ({ ...facts, own: 'sendLess' })],
  signs: [(facts) => withUi(facts, { waits: false }), (facts) => withUi(facts, { waits: true })],
}

const before = (id: string): Facts => asItBegins(tutorial, DO, id, opens())

describe('the practice drawing of the tutorial about the fifth view', () => {
  it('is the example “Review becomes the bottleneck”, with the one shape a task points at', () => {
    expect(tutorial.drawing().name).toBe('Practice: Review becomes the bottleneck')
    expect(shapesAsked(tutorial)).toEqual(['Reviewers'])
    expect(shapesFound(tutorial, shapesAsked(tutorial))).toEqual([1])
  })

  it('gives its scenarios ids of their own each time: what the view remembers by scenario is of no practice drawing', () => {
    const own = factoryOf(reviewBottleneck()).scenarios
    const one = factoryOf(tutorial.drawing()).scenarios
    const two = factoryOf(tutorial.drawing()).scenarios
    expect(one.map((scenario) => scenario.name)).toEqual(own.map((scenario) => scenario.name))
    expect(one.map((scenario) => scenario.steps.length)).toEqual(own.map((scenario) => scenario.steps.length))
    const ids = [...own, ...one, ...two].map((scenario) => scenario.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of one.map((scenario) => scenario.id)) expect(id).toMatch(/^s_[A-Za-z0-9]+$/)
    // No kept run names a scenario the drawing no longer has.
    const doc = tutorial.drawing()
    for (const kept of factoryOf(doc).kept) expect(factoryOf(doc).scenarios.map((scenario) => scenario.id)).toContain(kept.scenarioId)
    // The thing in hand another drawing's scenario left in the view's store is not this drawing's.
    useBottleneck.setState({ cursor: { [own[0].id]: 'sendLess' } })
    expect(one.some((scenario) => useBottleneck.getState().cursor[scenario.id] !== undefined)).toBe(false)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of the tutorial about the fifth view', () => {
  it('is about that view, runs in AI factory and opens in Build, flat, with the signs as a fresh browser has them', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode, tutorial.opens?.waits]).toEqual(['bottleneck', 'factory', 'bottleneck', 'build', '2d', undefined])
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['open', 'go', 'try', 'keep', 'next', 'signs'])
  })

  it('takes the view’s name from the one table of names, and writes it nowhere', () => {
    const name = FACTORY_VIEW_INFO.bottleneck.name
    expect(tutorial.title).toBe(`${name}: what work waits for`)
    expect(tutorial.title).not.toMatch(/[{}]/)
    // As written, with what the card prints from the registry taken out: the view's name is in no sentence.
    for (const { where, text } of sentencesOf(tutorial)) expect(text.replace(/\{[^{}]+\}/g, ''), where).not.toContain(name)
    expect(tutorial.about).not.toContain(name)
  })

  it('says at the end under which name the five things are, and not that the panel shows them', () => {
    // After "Do it for me" the panel on the right shows Design, with the view’s own tab beside it.
    expect(tutorial.end).toContain('under {view:bottleneck} on the right')
    expect(wordsAsText(tutorial.end ?? '')).toContain(`under ${FACTORY_VIEW_INFO.bottleneck.name} on the right`)
  })

  it('says at the end that proving is found in the list of commands, by its command’s title', () => {
    expect(tutorial.end).toMatch(/^The list of commands has “\{title:bottleneck\.prove\}”, three trials of what you tried;/)
  })

  it('prints “bottleneck” first once the person has gone to it', () => {
    expect(firstPrinted(tutorial, /bottleneck/i)).toBe('go.then')
  })

  it('carries each task out by the commands its sentence names: the one with no key through the palette, the signs twice', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ run: 'factory.view.bottleneck' }],
      [{ run: 'bottleneck.go' }],
      [{ run: 'bottleneck.try' }],
      [{ run: 'bottleneck.keep' }],
      [{ run: 'bottleneck.play.next' }],
      [{ run: 'factory.waits' }, { run: 'factory.waits' }],
    ])
    expect(getCommand('bottleneck.keep')?.keys ?? []).toEqual([])
    expect(taskOf(tutorial, 'keep').say).toBe('Press the button “{title:bottleneck.keep}” under the drawing, or find it with {help.palette}.')
    // Proving takes the what-if off the stage, and keeping needs one there: proving is said at the end and is no task.
    expect(tutorial.tasks.some((task) => task.keys.some((act) => 'run' in act && act.run === 'bottleneck.prove'))).toBe(false)
    expect(tutorial.end).toContain('{title:bottleneck.prove}')
  })

  it('selects no shape by its keys and names none in a sentence: the bottleneck is whichever shape the run says', () => {
    for (const task of tutorial.tasks) {
      expect(task.keys.some((act) => 'select' in act), task.id).toBe(false)
      expect(namesSaid(task.say).filter((name) => !menuWords().includes(name)), `${task.id}.say`).toEqual([])
    }
  })
})

describe('what the tutorial reads from the view’s own store', () => {
  it('is the thing to try a person put in hand for the scenario in hand: null until they move on', () => {
    expect(tutorial.facts?.()).toBeNull()
    useBottleneck.getState().setCursor(openScenario().id, 'sendLess')
    expect(tutorial.facts?.()).toBe('sendLess')
    // Another scenario's is not this one's.
    useBottleneck.setState({ cursor: { 's_other': 'shorter' } })
    expect(tutorial.facts?.()).toBeNull()
  })

  it('changes nothing in that store', () => {
    const before = useBottleneck.getState()
    tutorial.facts?.()
    expect(useBottleneck.getState()).toBe(before)
  })
})

describe('what tells each task of the tutorial about the fifth view done', () => {
  itIsDoneByItsMoves(tutorial, DO, opens)

  it('asks for the load worked out and a bottleneck said, not for the view alone', () => {
    const began = before('open')
    const [done] = checksOf(taskOf(tutorial, 'open'))
    expect(done(withUi(began, { factoryView: 'bottleneck' }), began)).toBe(false)
    expect(done(withRun(withUi(began, { factoryView: 'bottleneck' }), { status: 'working', constraint: constraintAt(began, 'Reviewers') }), began)).toBe(false)
    // A factory that keeps up has no bottleneck to go to.
    expect(done(withRun(withUi(began, { factoryView: 'bottleneck' }), { status: 'ready', constraint: constraintAt(began, null) }), began)).toBe(false)
    expect(done(withRun(withUi(began, { factoryView: 'simulate' }), { status: 'ready', constraint: constraintAt(began, 'Reviewers') }), began)).toBe(false)
  })

  it('asks for the bottleneck alone to be selected, whichever shape it is', () => {
    const began = before('go')
    const [done] = checksOf(taskOf(tutorial, 'go'))
    expect(done(selecting(began, ['Coding agents']), began)).toBe(false)
    expect(done(selecting(began, ['Reviewers', 'Coding agents']), began)).toBe(false)
    // After a keep the bottleneck may have moved: the shape the run names is the one asked for.
    const moved = withRun(began, { constraint: constraintAt(began, 'Coding agents') })
    expect(done(selecting(moved, ['Coding agents']), began)).toBe(true)
    expect(done(selecting(moved, ['Reviewers']), began)).toBe(false)
  })

  it('asks for a try that was worked out, and for a keep that changed the drawing', () => {
    const tried = before('try')
    const [done] = checksOf(taskOf(tutorial, 'try'))
    expect(done(withRun(tried, { whatIf: 'w_tried' }), tried)).toBe(false)
    expect(done(withRun(tried, { tried: oneMoreTried(tried) }), tried)).toBe(false)
    const kept = before('keep')
    const [isKept] = checksOf(taskOf(tutorial, 'keep'))
    // The what-if taken off the stage with nothing kept ("No what-if", "Prove it") is not a keep.
    expect(isKept(withRun(kept, { whatIf: null }), kept)).toBe(false)
    expect(isKept({ ...kept, undo: kept.undo + 1 }, kept)).toBe(false)
  })

  it('asks for the signs to go and then to come back, in that order', () => {
    const began = before('signs')
    const [gone, back] = checksOf(taskOf(tutorial, 'signs'))
    expect(began.ui.waits).toBe(true)
    expect(gone(began, began)).toBe(false)
    expect(back(withUi(began, { waits: false }), began)).toBe(false)
  })
})

describe('the pointer’s way in the tutorial about the fifth view', () => {
  it('is said where the ring is round the tab that opens the view, and round the shape to go to', () => {
    const open = taskOf(tutorial, 'open')
    expect(open.point).toEqual({ place: 'views.bottleneck' })
    expect(open.say).toBe('Press {factory.view.bottleneck}, or the ringed tab.')
    const go = taskOf(tutorial, 'go')
    expect('shape' in go.point).toBe(true)
    expect(go.say).toBe('Press {bottleneck.go}, or click the ringed shape.')
    // A click on that shape is what the task asks for: it alone is selected, and it is the one that sets the pace.
    const began = before('go')
    expect(checksOf(go)[0](selecting(began, ['Reviewers']), began)).toBe(true)
    expect(checksOf(go)[0](selecting(began, ['Reviewers', 'Coding agents']), began)).toBe(false)
  })

  it('says the view’s name and the word “bottleneck” in no sentence before the line that shows the bottleneck', () => {
    const said = [taskOf(tutorial, 'open').say, taskOf(tutorial, 'open').then ?? '', taskOf(tutorial, 'go').say].map((text) => wordsAsText(text))
    for (const text of said) expect(text.toLowerCase()).not.toContain('bottleneck')
    expect(taskOf(tutorial, 'go').then).toMatch(/^The bottleneck\b/)
  })

  it('names no button inside the view’s card: a card is pointed at as a whole, and its inside is the view’s own', () => {
    for (const task of tutorial.tasks) {
      if (!('place' in task.point) || task.point.place !== 'stage.card') continue
      expect(task.say, task.id).not.toMatch(/\b(button|ringed|click)\b/)
    }
  })
})
