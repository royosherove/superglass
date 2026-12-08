// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { factoryOf } from '../../model/factory'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import type { Facts } from '../types'
import { asItBegins, checksOf, factsAsItOpens, firstPrinted, itIsDoneByItsMoves, readAsDocument, taskOf, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'
import { tutorial } from './story'

/*
 * The tutorial about Story held against the app with no browser: its practice drawing, where it opens, and what
 * tells each task done: not as it begins, by its own thing, and not by another. What every lesson is held to
 * alike is in ../doors.test.ts.
 */

/** What a person's keys do to the app's state, one task at a time (seen in the app: each as written here). */
const MOVES: Moves = {
  // The view works the scenario out and says what it is about before the first step.
  open: [(facts) => withRun(withUi(facts, { factoryView: 'story' }), { status: 'ready', caption: { title: facts.scenario.name, text: 'What the scenario is about.' } })],
  step: [(facts) => withRun(facts, { beat: facts.run.beat + 1 })],
  back: [(facts) => withRun(facts, { beat: facts.run.beat - 1 })],
  tell: [(facts) => withRun(facts, { playing: true, beat: 0 }), (facts) => withRun(facts, { playing: false })],
  // "Add the next step along the main path" adds one step after the last, in one undo step.
  add: [(facts) => ({ ...facts, undo: facts.undo + 1, scenario: { ...facts.scenario, steps: [...facts.scenario.steps, { ...facts.scenario.steps[0], id: 'st_added' }] } })],
  present: [(facts) => withUi(facts, { presenting: true }), (facts) => withUi(facts, { presenting: false })],
}
const before = (id: string): Facts => asItBegins(tutorial, MOVES, id)
const told = (doc = tutorial.drawing()) => factoryOf(doc).scenarios[1]

describe('the practice drawing of the tutorial about Story', () => {
  it('stops the told story one step short of the example’s: its last step is the person’s to add', () => {
    const whole = told(ticketToPullRequest()).steps
    expect(told().steps).toEqual(whole.slice(0, -1))
  })

  it('leaves the example’s other scenario as it is', () => {
    expect(factoryOf(tutorial.drawing()).scenarios[0].steps).toEqual(factoryOf(ticketToPullRequest()).scenarios[0].steps)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of the tutorial about Story', () => {
  it('runs in AI factory, is about Story, and opens in Build, flat', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode]).toEqual(['story', 'factory', 'story', 'build', '2d'])
  })

  it('takes its title from the table of names', () => {
    expect(tutorial.title).toBe(`${FACTORY_VIEW_INFO.story.name}: tell one piece of work`)
  })

  it('names the scenario it opens with by the example’s own name for its told one', () => {
    expect(tutorial.opens?.scenario).toBe(told(ticketToPullRequest()).name)
  })

  it('has a scenario of that name in its practice drawing: the told one', () => {
    const facts = factsAsItOpens(tutorial)
    expect(facts.scenario.id).toBe(told(facts.doc).id)
  })

  it('has its six tasks in the order the app needs: the step is added once the story was told, before presenting', () => {
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['open', 'step', 'back', 'tell', 'add', 'present'])
  })

  it('carries each task out by the commands its sentence names, and Escape where it says so', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ run: 'factory.view.story' }],
      [{ run: 'run.stepForward' }],
      [{ run: 'run.stepBack' }],
      [{ run: 'run.toggle' }, { run: 'run.toggle' }],
      [{ run: 'story.wayOn.first' }],
      [{ run: 'factory.present' }, { press: 'Escape' }],
    ])
    for (const task of tutorial.tasks) for (const act of task.keys) expect(task.say, task.id).toContain('run' in act ? `{${act.run}}` : `{key:${'press' in act ? act.press : ''}}`)
  })

  it('prints “lead” first once the view that tells it is open', () => {
    expect(firstPrinted(tutorial, /\blead\b/)).toBe('open.then')
  })

  it('gives the pointer’s way wherever the ring is round a control: the tab, the step buttons, Play and Present', () => {
    const ringed = tutorial.tasks.filter((task) => 'command' in task.point || 'place' in task.point)
    expect(ringed.map((task) => task.id)).toEqual(['open', 'step', 'back', 'tell', 'present'])
    for (const task of ringed) expect(task.say, task.id).toMatch(/, or the ((tab|button) “\{(view|title):[\w.]+\}”|Play button)/)
  })

  it('points at the row of the Factory menu that adds the step: no button and no shape is on the page for it then', () => {
    expect(taskOf(tutorial, 'add').point).toEqual({ menu: 'factory', row: 'story.wayOn.first' })
  })
})

describe('what tells each task of the tutorial about Story done', () => {
  itIsDoneByItsMoves(tutorial, MOVES)

  it('asks for the story’s words on the stage in Story: the view alone, or words in another view, are not it', () => {
    const began = before('open')
    const [done] = checksOf(taskOf(tutorial, 'open'))
    expect(done(withUi(began, { factoryView: 'story' }), began)).toBe(false)
    expect(done(withRun(began, { caption: { text: 'A caption in Build.' } }), began)).toBe(false)
  })

  it('takes a step forward for a step: a step back is not it', () => {
    const began = before('step')
    const [done] = checksOf(taskOf(tutorial, 'step'))
    expect(done(withRun(began, { beat: began.run.beat - 1 }), began)).toBe(false)
  })

  it('takes a step back for the step taken back: a step forward is not it', () => {
    const began = before('back')
    const [done] = checksOf(taskOf(tutorial, 'back'))
    expect(done(withRun(began, { beat: began.run.beat + 1 }), began)).toBe(false)
  })

  it('asks for a step more in the scenario that was in hand: another scenario with more steps is not it', () => {
    const began = before('add')
    const [done] = checksOf(taskOf(tutorial, 'add'))
    const longer = MOVES.add[0](began).scenario
    expect(done({ ...began, scenario: { ...longer, id: 's_another' } }, began)).toBe(false)
  })

  it('is not done by leaving a presentation that never began', () => {
    const began = before('present')
    const [presenting] = checksOf(taskOf(tutorial, 'present'))
    expect(presenting(withUi(began, { presenting: false }), began)).toBe(false)
  })
})
