// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { registerViewCommands } from '../../commands/defs/factory'
import { getCommand } from '../../commands/registry'
import type { RunState } from '../../factory/runStore'
import { factoryOf } from '../../model/factory'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { simulateCommands } from '../../ui/factory/simulate/commands'
import { FACTORY_MENUS } from '../../ui/chrome/menuSpec'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import type { Facts, Tutorial } from '../types'
import { wordsAsText } from '../words'
import { asItBegins, checksOf, firstPrinted, itIsDoneByItsMoves, printedWithSingleKeysOff, readAsDocument, shapesAsked, taskOf, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'
import { tutorial } from './simulate'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * The tutorial about Simulate held against the app with no browser: its practice drawing, and what tells each
 * task done: not as it begins, by its own thing, and not by another. What every lesson is held to alike is in
 * ../doors.test.ts.
 */

beforeAll(() => {
  registerAllCommands()
  // As the view's own folder does when the app has loaded it.
  registerViewCommands('simulate', simulateCommands())
})

/** The ids of the what-ifs the scenario in hand has, in their order. */
const whatIfs = (facts: Facts): string[] => (facts.scenario.whatIfs ?? []).map((one) => one.id)

/** What a person's keys do to the app's state, one task at a time (seen in the app: each as written here). */
const DO: Moves = {
  open: [(facts) => withRun(withUi(facts, { factoryView: 'simulate' }), { part: 'load', status: 'ready', beat: 0, run: { part: 'load' } as RunState['run'] })],
  whatIf: [(facts) => withRun(facts, { whatIf: whatIfs(facts)[0] })],
  other: [(facts) => withRun(facts, { whatIf: whatIfs(facts)[1] })],
  // The fourth task's command writes the what-if into the drawing and takes it off the stage.
  make: [(facts) => ({ ...withRun(facts, { whatIf: null }), undo: facts.undo + 1 })],
  // Undo brings both back: the drawing as it was, the what-if on the stage again.
  undo: [(facts) => ({ ...withRun(facts, { whatIf: whatIfs(facts)[1] }), undo: facts.undo - 1, redo: facts.redo + 1 })],
}

const before = (id: string): Facts => asItBegins(tutorial, DO, id)

describe('the practice drawing of the tutorial about Simulate', () => {
  it('is the example “Ticket to merged pull request”', () => {
    expect(tutorial.drawing().name).toBe('Practice: Ticket to merged pull request')
  })

  it('has a first scenario with a load and what-ifs of its own, the first of them twice the tickets', () => {
    const [first] = factoryOf(tutorial.drawing()).scenarios
    expect(first.load).toBe('stream')
    expect((first.whatIfs ?? []).length).toBeGreaterThanOrEqual(2)
    // The sentence after the first what-if says what it changes.
    expect(first.whatIfs?.[0].name).toBe('Twice the tickets')
    expect(taskOf(tutorial, 'whatIf').then).toContain('twice the tickets')
  })

  it('gives its scenarios ids of their own each time: the what-if the view remembers by scenario is of no practice drawing', () => {
    const own = factoryOf(ticketToPullRequest()).scenarios
    const one = factoryOf(tutorial.drawing()).scenarios
    const two = factoryOf(tutorial.drawing()).scenarios
    expect(one.map((scenario) => scenario.name)).toEqual(own.map((scenario) => scenario.name))
    expect(one.map((scenario) => scenario.steps.length)).toEqual(own.map((scenario) => scenario.steps.length))
    const ids = [...own, ...one, ...two].map((scenario) => scenario.id)
    expect(new Set(ids).size).toBe(ids.length)
    const doc = tutorial.drawing()
    for (const kept of factoryOf(doc).kept) expect(factoryOf(doc).scenarios.map((scenario) => scenario.id)).toContain(kept.scenarioId)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of the tutorial about Simulate', () => {
  it('runs in AI factory, is about Simulate, opens in Build, flat, and takes its title from the table of names', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode]).toEqual(['simulate', 'factory', 'simulate', 'build', '2d'])
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['open', 'whatIf', 'other', 'make', 'undo'])
    expect(tutorial.title).toBe(`${FACTORY_VIEW_INFO.simulate.name}: a verdict and a what-if`)
  })

  it('prints “load” first once the view that plays it is open, and “what-if” first on the row that puts one on the stage', () => {
    expect([firstPrinted(tutorial, /\bload\b/), firstPrinted(tutorial, /what-if/i)]).toEqual(['open.then', 'whatIf.say'])
    expect(taskOf(tutorial, 'whatIf').then).toMatch(/^A what-if changes one thing/)
  })

  it('carries each task out by the command its sentence names: the one with no key by the list of commands or its row in the Factory menu', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ run: 'factory.view.simulate' }],
      [{ run: 'simulate.whatIf.next' }],
      [{ run: 'simulate.whatIf.next' }],
      [{ run: 'simulate.whatIf.adopt' }],
      [{ run: 'edit.undo' }],
    ])
    expect(getCommand('simulate.whatIf.adopt')?.keys ?? []).toEqual([])
    expect(taskOf(tutorial, 'make').say).toBe('Choose “{title:simulate.whatIf.adopt}” in the list of commands ({help.palette}), or under {view:simulate} in the Factory menu.')
    for (const id of ['open', 'whatIf', 'other', 'undo']) for (const act of taskOf(tutorial, id).keys) if ('run' in act) expect(taskOf(tutorial, id).say, id).toContain(`{${act.run}}`)
    // The command the end names has no key either: the end says where it is found.
    expect(getCommand('simulate.whatIf.none')?.keys ?? []).toEqual([])
    expect(tutorial.end).toBe('In the list of commands, “{title:simulate.whatIf.none}” shows the factory as it is drawn again.')
  })

  it('says both ways to the command with no key, the list of commands with its key first, in 120 characters at the most, with single-key shortcuts on and off', () => {
    const title = getCommand('simulate.whatIf.adopt')?.title ?? ''
    const menu = FACTORY_MENUS.find((bar) => bar.id === 'factory')?.label ?? ''
    // A lesson that says the key of the list alone: how a card prints that key with the shortcuts off.
    const theKeyAlone: Tutorial = { ...tutorial, tasks: [], end: '{help.palette}' }
    const on = { said: wordsAsText(taskOf(tutorial, 'make').say), key: wordsAsText('{help.palette}') }
    const off = { said: printedWithSingleKeysOff(tutorial).find(({ where }) => where === 'make.say')?.said ?? '', key: printedWithSingleKeysOff(theKeyAlone)[0].said }

    expect([title, menu, on.key, off.key]).not.toContain('')
    expect(off.key).not.toBe(on.key)
    for (const { said, key } of [on, off]) {
      expect(said).toContain(`the list of commands (${key})`)
      expect(said.split(title)).toHaveLength(2)
      expect(said).toContain(`under ${FACTORY_VIEW_INFO.simulate.name} in the ${menu} menu`)
      expect(said.indexOf('the list of commands')).toBeLessThan(said.indexOf(`${menu} menu`))
      expect(said.length, said).toBeLessThanOrEqual(120)
    }
  })

  it('names no shape: no task selects or points at one', () => {
    expect(shapesAsked(tutorial)).toEqual([])
  })
})

describe('what tells each task of the tutorial about Simulate done', () => {
  itIsDoneByItsMoves(tutorial, DO)

  it('asks for the load worked out in Simulate: the view alone, or the lead there, is not yet it', () => {
    const began = before('open')
    const [done] = checksOf(taskOf(tutorial, 'open'))
    expect(done(withUi(began, { factoryView: 'simulate' }), began)).toBe(false)
    expect(done(withRun(withUi(began, { factoryView: 'simulate' }), { part: 'load', status: 'working' }), began)).toBe(false)
    expect(done(withRun(withUi(began, { factoryView: 'simulate' }), { part: 'lead', status: 'ready' }), began)).toBe(false)
  })

  it('is not done the moment the load is asked for, while a run of the lead still stands as ready', () => {
    const began = before('open')
    const [done] = checksOf(taskOf(tutorial, 'open'))
    const leadPlayed = withRun(began, { status: 'ready', run: { part: 'lead' } as RunState['run'] })
    expect(done(withRun(withUi(leadPlayed, { factoryView: 'simulate' }), { part: 'load' }), began)).toBe(false)
  })

  it('asks for ANOTHER what-if at the second press: the same one, or none, is not it', () => {
    const began = before('other')
    const [done] = checksOf(taskOf(tutorial, 'other'))
    expect(began.run.whatIf).toBe(whatIfs(began)[0])
    expect(done(began, began)).toBe(false)
    expect(done(withRun(began, { whatIf: null }), began)).toBe(false)
    expect(done(withRun(began, { whatIf: whatIfs(began)[2] }), began)).toBe(true)
  })

  it('takes the what-if for written into the drawing when the drawing was changed AND the what-if left the stage', () => {
    const began = before('make')
    const [done] = checksOf(taskOf(tutorial, 'make'))
    // Another change of the drawing with the what-if still on the stage, and the what-if taken off with nothing written.
    expect(done({ ...began, undo: began.undo + 1 }, began)).toBe(false)
    expect(done(withRun(began, { whatIf: null }), began)).toBe(false)
  })

  it('takes a change back by Undo alone: one change more is not it', () => {
    const began = before('undo')
    const [done] = checksOf(taskOf(tutorial, 'undo'))
    expect(done({ ...began, undo: began.undo + 1 }, began)).toBe(false)
    expect(done({ ...began, undo: began.undo - 1 }, began)).toBe(true)
  })
})

describe('the pointer’s way in the tutorial about Simulate', () => {
  it('is said where the ring is round the tab that opens the view', () => {
    const open = taskOf(tutorial, 'open')
    expect(open.point).toEqual({ place: 'views.simulate' })
    expect(open.say).toBe('Press {factory.view.simulate}, or the tab “{view:simulate}”.')
  })

  it('names no button inside the view’s card: a card is pointed at as a whole, and its inside is the view’s own', () => {
    for (const task of tutorial.tasks) {
      if (!('place' in task.point) || task.point.place !== 'stage.card') continue
      expect(task.say, task.id).not.toMatch(/\b(button|ringed|click)\b/)
    }
  })
})
