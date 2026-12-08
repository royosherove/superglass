// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import type { RunState } from '../../factory/runStore'
import { factoryOf, scenariosOf } from '../../model/factory'
import type { Scenario } from '../../model/types'
import type { Check, Facts } from '../types'
import { wordsAsText } from '../words'
import { tutorial } from './scenarios'
import { asItBegins, checksOf, firstPrinted, namesSaid, readAsDocument, shapesAsked, taskOf, walked, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * "Scenarios: what work arrives" held against the app with no browser: its practice drawing, and what tells each
 * task done: not as it begins, by its own thing, and not by another. What every lesson is held to alike is in
 * ../doors.test.ts.
 */

beforeAll(() => registerAllCommands())

/** The app's own names a sentence says: this tutorial names no shape. */
const APP_NAMES = new Set(['Play', 'New'])

/** A run of a scenario on the stage, its playhead in a step. */
const played = (facts: Facts, scenario: Scenario, beat: number): Facts => withRun(facts, { status: 'ready', beat, run: { scenario } as RunState['run'] })

/** A scenario of the person's own, in the drawing and in hand: what "New scenario from the path this piece of work took" leaves. */
function made(facts: Facts, inHand = true): Facts {
  const own: Scenario = { ...facts.scenario, id: 's_mine', name: 'Fix the login timeout, as it went', load: 'one' }
  const factory = factoryOf(facts.doc)
  const doc = { ...facts.doc, factory: { ...factory, scenarios: [...factory.scenarios, own] } }
  return { ...withRun(facts, { beat: -1, playing: false }), doc, undo: facts.undo + 1, scenario: inHand ? own : facts.scenario }
}

/** What a person's keys do to the app's state, one task at a time. */
const DO: Moves = {
  play: [(facts) => played(facts, facts.scenario, 2)],
  // The view asks for the load and works it out: the run on the stage is then the load's.
  load: [(facts) => withRun(withUi(facts, { factoryView: 'simulate' }), { part: 'load', status: 'ready', beat: 0, playing: false, run: { scenario: facts.scenario, part: 'load' } as RunState['run'] })],
  home: [(facts) => withRun(withUi(facts, { factoryView: 'build' }), { part: 'lead', beat: 2 })],
  // Two moments: the first scenario is in hand as the task begins; then "Next scenario" takes the second, and
  // puts the playhead back before the first step.
  other: [(facts) => facts, (facts) => ({ ...played(facts, scenariosOf(facts.doc)[1], -1), scenario: scenariosOf(facts.doc)[1] })],
  again: [(facts) => played(facts, facts.scenario, 2)],
  own: [(facts) => made(facts)],
}

const before = (id: string): Facts => asItBegins(tutorial, DO, id)

describe('the practice drawing of “Scenarios”', () => {
  it('is the example “Ticket to merged pull request”', () => {
    expect(tutorial.drawing().name).toBe('Practice: Ticket to merged pull request')
  })

  it('has two scenarios of its own, the first with a load and the second with more steps to its lead', () => {
    const [first, second] = factoryOf(tutorial.drawing()).scenarios
    expect(factoryOf(tutorial.drawing()).scenarios).toHaveLength(2)
    expect(first.load).toBe('stream')
    expect(second.steps.length).toBeGreaterThan(first.steps.length)
    // The sentence of the task that takes the second in hand says what it tells.
    expect(second.name).toContain('CI goes red once')
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of “Scenarios”', () => {
  it('runs in AI factory, opens in Build, flat, and is about no one view', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode]).toEqual(['scenarios', 'factory', undefined, 'build', '2d'])
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['play', 'load', 'home', 'other', 'again', 'own'])
  })

  it('prints “lead” first where one piece of work has just travelled, and “load” first where the stream is shown', () => {
    expect([firstPrinted(tutorial, /\blead\b/), firstPrinted(tutorial, /\bload\b/)]).toEqual(['play.then', 'load.then'])
    expect(taskOf(tutorial, 'play').then).toBe('One piece of work travels the factory: the lead of this scenario.')
    expect(wordsAsText(taskOf(tutorial, 'load').then!)).toBe('Simulate plays the scenario’s load, all the work it sends, and gives a verdict.')
  })

  it('carries each task out by the one command its sentence names', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ run: 'run.toggle' }],
      [{ run: 'factory.view.simulate' }],
      [{ run: 'factory.view.build' }],
      [{ run: 'scenario.next' }],
      [{ run: 'run.toggle' }],
      [{ run: 'scenario.fromHere' }],
    ])
    for (const task of tutorial.tasks) for (const act of task.keys) if ('run' in act) expect(task.say, task.id).toContain(`{${act.run}}`)
  })

  it('names the rows that make a scenario of one’s own by the words on them, as the picker writes them', () => {
    const picker = readFileSync('src/ui/factory/ScenarioPicker.tsx', 'utf8')

    expect(taskOf(tutorial, 'own').say).toContain('pick New: “From the path this run took”.')
    expect([picker.includes("label: 'New'"), picker.includes("'From the path this run took'")]).toEqual([true, true])
  })

  it('names no shape: no task selects or points at one, and a capital inside a sentence is a name of the app’s own', () => {
    expect(shapesAsked(tutorial)).toEqual([])
    for (const task of tutorial.tasks) expect(namesSaid(task.say).filter((name) => !APP_NAMES.has(name)), `${task.id}.say`).toEqual([])
  })
})

/** How many of a task's checks hold one after another at ONE moment, as the engine counts them. */
const heldAtOnce = (checks: Check[], now: Facts, began: Facts): number => {
  let reached = 0
  while (reached < checks.length && checks[reached](now, began)) reached++
  return reached
}
/** "A working day": the scenario every drawing can play, and the picker's last row here. */
const workingDay = (facts: Facts): Scenario => scenariosOf(facts.doc)[2]

describe('what tells each task of “Scenarios” done', () => {
  it('is not done as the task begins and done once its thing is done', () => {
    for (const { task, began, after } of walked(tutorial, DO)) {
      const checks = checksOf(task)
      expect(after, `${task.id}: one move a check`).toHaveLength(checks.length)
      // Where a task's first check is the moment it begins, the checks do not all hold at once.
      expect(heldAtOnce(checks, began, began), `${task.id} as it begins`).toBeLessThan(checks.length)
      checks.forEach((check, i) => expect(check(after[i], began), `${task.id}, check ${i + 1}`).toBe(true))
    }
  })

  it('asks for the work to have moved on: a run that stands before or in its first step is not yet it', () => {
    const began = before('play')
    const [done] = checksOf(taskOf(tutorial, 'play'))
    expect(done(played(began, began.scenario, -1), began)).toBe(false)
    expect(done(played(began, began.scenario, 0), began)).toBe(false)
    expect(done(withRun(played(began, began.scenario, 2), { status: 'working' }), began)).toBe(false)
  })

  it('asks for the load worked out in Simulate, not for the view alone', () => {
    const began = before('load')
    const [done] = checksOf(taskOf(tutorial, 'load'))
    expect(done(withUi(began, { factoryView: 'simulate' }), began)).toBe(false)
    expect(done(withRun(withUi(began, { factoryView: 'simulate' }), { part: 'load', status: 'working' }), began)).toBe(false)
    expect(done(withRun(withUi(began, { factoryView: 'observe' }), { part: 'load', status: 'ready' }), began)).toBe(false)
  })

  it('is not done the moment Simulate asks for the load, while the run on the stage is still the lead’s', () => {
    const began = before('load')
    const [done] = checksOf(taskOf(tutorial, 'load'))
    expect(done(withRun(withUi(began, { factoryView: 'simulate' }), { part: 'load' }), began)).toBe(false)
  })

  it('waits for the scenario its sentence names: “A working day” leaves the task in hand, and the key goes on round to it', () => {
    const began = before('other')
    const checks = checksOf(taskOf(tutorial, 'other'))
    const [first, second] = scenariosOf(began.doc)
    expect(workingDay(began).id).toBe('builtin:day')
    expect(scenariosOf(began.doc)).toHaveLength(3)
    // The picker's third row by the pointer: another scenario than it began as, and not the one the lines after speak of.
    const day = { ...began, scenario: workingDay(began) }
    expect(heldAtOnce(checks, day, began)).toBe(1)
    // "Next scenario" from there: the first again, then the second.
    expect(heldAtOnce(checks, { ...began, scenario: first }, began)).toBe(1)
    expect(checks[1]({ ...began, scenario: second }, began)).toBe(true)
    // A scenario of the person's own, made meanwhile, is not it either.
    expect(checks[1](made(began), began)).toBe(false)
  })

  it('is done by the key alone where the checks are first read after it, as “Do it for me” reads them', () => {
    // The engine carries a task out by its keys and reads the checks only once a key has changed something:
    // the first moment it sees is the second scenario in hand, held against the facts before the key.
    const began = before('other')
    const checks = checksOf(taskOf(tutorial, 'other'))
    const afterTheKey = { ...began, scenario: scenariosOf(began.doc)[1] }
    expect(heldAtOnce(checks, afterTheKey, began)).toBe(checks.length)
    // And never by the key that leads elsewhere: from the second, "Next scenario" goes to “A working day”.
    const fromSecond = { ...began, scenario: scenariosOf(began.doc)[1] }
    expect(heldAtOnce(checks, { ...fromSecond, scenario: workingDay(began) }, fromSecond)).toBe(1)
  })

  it('is never done as it begins: with the second scenario in hand already, it is done once that one was left and taken again', () => {
    const second = scenariosOf(before('other').doc)[1]
    const began = { ...before('other'), scenario: second }
    const checks = checksOf(taskOf(tutorial, 'other'))
    expect(heldAtOnce(checks, began, began)).toBe(0)
    expect(checks[0]({ ...began, scenario: workingDay(began) }, began)).toBe(true)
    expect(checks[1]({ ...began, scenario: second }, began)).toBe(true)
  })

  it('names the row to choose by the second scenario’s own name, and the lines after it are about that one', () => {
    const second = factoryOf(tutorial.drawing()).scenarios[1]
    const quoted = /“([^”]+)”/.exec(taskOf(tutorial, 'other').say)?.[1]
    expect(quoted).toBe(second.name)
    expect(taskOf(tutorial, 'other').say).toContain('{scenario.next}')
    expect(taskOf(tutorial, 'other').then).toContain(second.name.replace(/^…and /, ''))
  })

  it('gives the pointer’s way where the ring is round a tab that does the task', () => {
    for (const id of ['load', 'home']) {
      const task = taskOf(tutorial, id)
      expect('place' in task.point && task.point.place.startsWith('views.'), id).toBe(true)
      expect(task.say, id).toMatch(/, or the tab “\{view:(simulate|build)\}”/)
    }
  })

  it('asks for a run of the scenario in hand when playing again: the run of the scenario before is not it', () => {
    const began = before('again')
    const [done] = checksOf(taskOf(tutorial, 'again'))
    // As the task begins the playhead is before the first step.
    expect(began.run.beat).toBe(-1)
    expect(done(played(began, scenariosOf(began.doc)[0], 2), began)).toBe(false)
    expect(done(played(began, began.scenario, 2), began)).toBe(true)
  })

  it('asks for a scenario the drawing did not hold, in hand', () => {
    const began = before('own')
    const [done] = checksOf(taskOf(tutorial, 'own'))
    expect(done(made(began, false), began)).toBe(false)
    // Another of the drawing's own scenarios taken in hand is not a scenario of one's own.
    expect(done({ ...began, scenario: scenariosOf(began.doc)[0] }, began)).toBe(false)
    expect(done(made(began), began)).toBe(true)
  })
})
