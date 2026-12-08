// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../../commands/defs'
import { registerViewCommands } from '../../commands/defs/factory'
import { getCommand } from '../../commands/registry'
import { factoryOf, hasLoad } from '../../model/factory'
import type { FactoryRun } from '../../model/types'
import { observeCommands } from '../../ui/factory/observe/commands'
import { useObserve } from '../../ui/factory/observe/store'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import { useRun } from '../../factory'
import { ALL_THE_WORK } from '../../ui/factory/shellWords'
import type { Facts } from '../types'
import { wordsAsText } from '../words'
import { tutorial } from './observe'
import { asItBegins, checksOf, factsAsItOpens, firstPrinted, itIsDoneByItsMoves, readAsDocument, taskOf, withRun, withUi } from './shared/tableTesting'
import type { Moves } from './shared/tableTesting'

vi.mock('../../export', () => ({ quickExport: vi.fn(async () => {}), copyImageToClipboard: vi.fn(async () => {}) }))
vi.mock('../../persistence', () => ({ startNewDocument: vi.fn(), openFromFile: vi.fn(async () => {}), saveToFile: vi.fn() }))
vi.mock('../../scene/interaction', () => ({ cancelActiveGesture: vi.fn(() => false) }))

/*
 * The tutorial about Observe held against the app with no browser: its practice drawing, what it reads of the
 * view's own store, and what tells each task done: not as it begins, by its own thing, and not by another. What
 * every lesson is held to alike is in ../doors.test.ts.
 */

beforeAll(() => {
  registerAllCommands()
  // As the view's own folder does when the app has loaded it.
  registerViewCommands('observe', observeCommands())
})

/** What the lesson reads of the view: the row picked, whether the rows are one piece of work's trace, and how many things went wrong for the followed one. */
const seeing = (facts: Facts, own: { picked: string | null; traced: boolean; wrong: number }): Facts => ({ ...facts, own })

/** The lesson's first task begins with Observe's rows open under the drawing, as a browser that remembers nothing has them. */
function opens(): Facts {
  const facts = factsAsItOpens(tutorial)
  return seeing(withUi(facts, { dock: { ...facts.ui.dock, observe: { ...facts.ui.dock.observe, open: true } } }), { picked: null, traced: false, wrong: 0 })
}

/** A piece of work followed in the list of all work: its own row there is the one picked. */
const followed = (facts: Facts, work: number, wrong: number): Facts => seeing(withRun(facts, { followCase: work }), { picked: `c${work}`, traced: false, wrong })

/** A run of one part of the scenario, as far as a lesson reads it. */
const runOf = (part: FactoryRun['part']): FactoryRun => ({ part }) as FactoryRun

/** What a person's keys do to the app's state, one task at a time (seen in the app: each as written here). */
const MOVES: Moves = {
  // Observe keeps the part that was on the stage, which in Build is the lead, and works it out.
  open: [(facts) => withRun(withUi(facts, { factoryView: 'observe' }), { status: 'ready', run: runOf('lead') })],
  load: [(facts) => withRun(facts, { part: 'load', status: 'ready', run: runOf('load') })],
  // The first piece of work of the list is followed: something went wrong for it, and its row in the list is the one picked.
  follow: [(facts) => followed(facts, 3406, 1)],
  // The same piece of work is followed: its trace opens, and the row where it went wrong is picked.
  problem: [(facts) => seeing(facts, { picked: 'v3406:n_ci:1', traced: true, wrong: 1 })],
  lens: [(facts) => withUi(facts, { lens: { ...facts.ui.lens, observe: 'outcomes' } })],
}
const before = (id: string): Facts => asItBegins(tutorial, MOVES, id, opens())

describe('the practice drawing of the tutorial about Observe', () => {
  it('has a first scenario with a load, which is the one in hand as it opens', () => {
    const facts = factsAsItOpens(tutorial)
    expect(facts.scenario.id).toBe(factoryOf(facts.doc).scenarios[0].id)
    expect(hasLoad(facts.scenario)).toBe(true)
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of the tutorial about Observe', () => {
  it('runs in AI factory, is about Observe, and opens in Build, flat', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens?.view, tutorial.opens?.mode]).toEqual(['observe', 'factory', 'observe', 'build', '2d'])
  })

  it('takes its title from the table of names', () => {
    expect(tutorial.title).toBe(`${FACTORY_VIEW_INFO.observe.name}: every piece of work`)
  })

  it('asks for the load by its own command before a piece of work is followed: with the lead alone there is one', () => {
    expect(tutorial.tasks.map((task) => task.id)).toEqual(['open', 'load', 'follow', 'problem', 'lens'])
  })

  it('carries each task out by the command its sentence names', () => {
    expect(tutorial.tasks.map((task) => task.keys)).toEqual([
      [{ run: 'factory.view.observe' }],
      [{ run: 'observe.part.load' }],
      [{ run: 'observe.work.next' }],
      [{ run: 'observe.problem.next' }],
      [{ run: 'factory.lens.next' }],
    ])
    for (const id of ['open', 'follow', 'problem', 'lens']) for (const act of taskOf(tutorial, id).keys) if ('run' in act) expect(taskOf(tutorial, id).say, id).toContain(`{${act.run}}`)
  })

  it('sends the person to the switch of the view’s own tab for the command that has no key, and rings that switch', () => {
    expect(getCommand('observe.part.load')?.keys ?? []).toEqual([])
    expect(taskOf(tutorial, 'load').say).toBe(`In the {view:observe} tab on the right, under Reading, choose: “${ALL_THE_WORK}”.`)
    expect(taskOf(tutorial, 'load').point).toEqual({ place: 'side.reading' })
    expect(taskOf(tutorial, 'load').where).toEqual({ view: 'observe' })
    expect(wordsAsText(taskOf(tutorial, 'load').say)).toBe(`In the ${FACTORY_VIEW_INFO.observe.name} tab on the right, under Reading, choose: “${ALL_THE_WORK}”.`)
  })

  it('names that switch by the words on it: the field “Reading” and its option for all the work, as the view’s panel reads them', () => {
    const panel = readFileSync('src/ui/factory/observe/panel/RunSection.tsx', 'utf8')

    expect([panel.includes('<Field label="Reading"'), panel.includes('label: ALL_THE_WORK')]).toEqual([true, true])
  })

  it('prints “lead” first in the line that follows the task that shows it', () => {
    expect(firstPrinted(tutorial, /\blead\b/)).toBe('open.then')
  })

  it('says “lens” nowhere, as the legend’s button does not: the line that follows says what the shapes show then', () => {
    expect(firstPrinted(tutorial, /\blens\b/i)).toBeUndefined()
    expect(taskOf(tutorial, 'lens').then).toMatch(/^The shapes show\b/)
  })

  it('says “load” nowhere, as the switch does not: the line that follows says what a row is then', () => {
    expect(firstPrinted(tutorial, /\bload\b/)).toBeUndefined()
    expect(taskOf(tutorial, 'load').then).toMatch(/^Each row is now one piece of work\b/)
  })

  it('gives the pointer’s way where the ring is round the tab that opens the view', () => {
    expect(taskOf(tutorial, 'open').point).toEqual({ place: 'views.observe' })
    expect(taskOf(tutorial, 'open').say).toBe('Press {factory.view.observe}, or the tab “{view:observe}”.')
  })

  it('gives the pointer’s way to the piece of work the key takes: the first row under the drawing', () => {
    expect(taskOf(tutorial, 'follow').say).toBe('Press {observe.work.next}, or click the first row under the drawing.')
  })

  it('names no button of the view’s own rows: they are pointed at as a whole', () => {
    for (const task of tutorial.tasks) {
      if (!('region' in task.point)) continue
      expect(task.say, task.id).not.toMatch(/\b(button|ringed)\b/)
    }
  })

  it('gives the pointer’s way to the next problem: its button on the bar under the drawing, which the ring is round', () => {
    expect(taskOf(tutorial, 'problem').point).toEqual({ command: 'observe.problem.next' })
    expect(taskOf(tutorial, 'problem').say).toContain('Press {observe.problem.next}, or the button “{title:observe.problem.next}”,')
  })

  it('says at the next problem which row to have followed, in the words of the task before: for another piece of work the key may find nothing', () => {
    expect(taskOf(tutorial, 'follow').say).toContain('the first row')
    expect(taskOf(tutorial, 'problem').say).toMatch(/, while the first row is the one followed\.$/)
  })
})

describe('what the tutorial about Observe reads of the view’s own store', () => {
  it('is the row that is picked under the drawing, null with none, and whether the rows are one piece of work’s trace', () => {
    const { picked, scope } = useObserve.getState()
    try {
      useObserve.setState({ picked: null, scope: 'all' })
      const none = tutorial.facts?.()
      useObserve.setState({ picked: { case: 7, row: 'v7:n_ci:1' }, scope: 'one' })
      expect([none, tutorial.facts?.()]).toEqual([
        { picked: null, traced: false, wrong: 0 },
        { picked: 'v7:n_ci:1', traced: true, wrong: 0 },
      ])
    } finally {
      useObserve.setState({ picked, scope })
    }
  })

  it('says that nothing went wrong for a piece of work the run that is read does not have', () => {
    const { followCase } = useRun.getState()
    try {
      useRun.setState({ followCase: 7 })
      expect(tutorial.facts?.()).toMatchObject({ wrong: 0 })
    } finally {
      useRun.setState({ followCase })
    }
  })

  it('changes nothing in that store', () => {
    const was = useObserve.getState()
    tutorial.facts?.()
    expect(useObserve.getState()).toBe(was)
  })
})

describe('what tells each task of the tutorial about Observe done', () => {
  itIsDoneByItsMoves(tutorial, MOVES, opens)

  it('asks for the view with its run worked out: while it is being worked out the rows are not there yet', () => {
    const began = before('open')
    const [done] = checksOf(taskOf(tutorial, 'open'))
    expect(done(withRun(withUi(began, { factoryView: 'observe' }), { status: 'working' }), began)).toBe(false)
  })

  it('asks for the rows under the drawing: with them closed the view alone is not it', () => {
    const began = before('open')
    const [done] = checksOf(taskOf(tutorial, 'open'))
    const closed = withUi(MOVES.open[0](began), { dock: { ...began.ui.dock, observe: { ...began.ui.dock.observe, open: false } } })
    expect(done(closed, began)).toBe(false)
  })

  it('is not done the moment the load is asked for, while the run on the stage is still the lead’s', () => {
    const began = before('load')
    const [done] = checksOf(taskOf(tutorial, 'load'))
    expect(done(withRun(began, { part: 'load' }), began)).toBe(false)
  })

  it('is not done while the load is being worked out', () => {
    const began = before('load')
    const [done] = checksOf(taskOf(tutorial, 'load'))
    expect(done(withRun(began, { part: 'load', status: 'working', run: runOf('load') }), began)).toBe(false)
  })

  it('asks for ANOTHER piece of work followed than as the task began', () => {
    const began = followed(before('follow'), 3406, 1)
    const [done] = checksOf(taskOf(tutorial, 'follow'))
    expect([done(began, began), done(withRun(began, { followCase: null }), began), done(followed(began, 3448, 1), began)]).toEqual([false, false, true])
  })

  it('stays in hand after a piece of work for which nothing went wrong: the next task’s key would find nothing for it', () => {
    const began = before('follow')
    const [done] = checksOf(taskOf(tutorial, 'follow'))
    expect([done(followed(began, 3535, 0), began), done(followed(began, 3361, 2), began)]).toEqual([false, true])
  })

  it('asks for another row picked in the trace than as the task began: the same row, none, or a row of the list of all work is not it', () => {
    const began = before('problem')
    const [done] = checksOf(taskOf(tutorial, 'problem'))
    expect([
      done(began, began),
      done(seeing(began, { picked: null, traced: true, wrong: 1 }), began),
      done(seeing(began, { picked: 'c3448', traced: false, wrong: 1 }), began),
      done(seeing(began, { picked: 'v3406:n_agent:1', traced: true, wrong: 0 }), began),
    ]).toEqual([false, false, false, false])
  })

  it('is done by its key where the row was marked before the task began and the key finds nothing more to go to', () => {
    // "Next problem" pressed while the task before was in hand: the trace open already, the row of the one thing that went wrong picked.
    const marked = MOVES.problem[0](before('problem'))
    const task = taskOf(tutorial, 'problem')
    expect(checksOf(task)[0](marked, marked)).toBe(false)
    expect(task.ran?.(marked, marked)).toBe(true)
  })

  it('is not done by a key that found nothing while the rows are still all work', () => {
    const began = before('problem')
    expect(taskOf(tutorial, 'problem').ran?.(began, began)).toBe(false)
  })

  it('asks for another lens in Observe: the lens of another view is not it', () => {
    const began = before('lens')
    const [done] = checksOf(taskOf(tutorial, 'lens'))
    expect(done(withUi(began, { lens: { ...began.ui.lens, build: 'outcomes' } }), began)).toBe(false)
  })
})
