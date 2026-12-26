// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../../commands/defs/everyCommand'
import { FIND_A_COMMAND } from '../../commands/defs/help'
import { resetApp } from '../../commands/defs/testkit'
import type { PaletteItem } from '../../commands/palette/model'
import { runRow } from '../../commands/palette/pickLands'
import { listed } from '../../commands/palette/testkit'
import { allCommands, runCommand, setSingleKeysEnabled } from '../../commands/registry'
import type { Command } from '../../commands/registry'
import { openScenario } from '../../factory'
import { readFactory, readRun, simulate } from '../../factory/engine'
import { hasLoad } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { commitLabel, currentLabel } from '../../scene/overlay/labelCommit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { paletteKeyLabel } from '../../ui/chrome/usePaletteChord'
import { verdict } from '../../ui/factory/simulate/model/verdict'
import { FACTORY_VIEW_INFO } from '../../ui/factory/views'
import { carryOutOne } from '../acts'
import { FOOT_WORDS } from '../cardFoot'
import { shapeInHand } from '../engine'
import { readFacts, selectionIs } from '../facts'
import type { Act, Facts, Task } from '../types'
import { tokensOf, wordsAsText } from '../words'
import { tutorial } from './factoryByKeys'
import { checksOf, readAsDocument, selecting, sentencesOf, taskOf, withRun, withUi } from './shared/tableTesting'

vi.mock('../../export', async () => (await import('../../commands/defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../../commands/defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../../commands/defs/standIns')).interactionStandIn())

/*
 * "A factory from the keyboard" held against the app with no browser. Its tasks are carried out by their own
 * `keys` on the commands' test kit, each key through the door the app gives it at that moment (the list of
 * commands runs its first row for what was typed as the list itself runs a row, Enter on an open name keeps what
 * was typed and Esc the name as it stands), so the drawing
 * at the end is the one the app builds; and what the last sentences say of the run is worked out by the engine
 * on that drawing. What every lesson is held to alike is ../doors.test.ts and ./points.test.ts.
 */

/** The tasks that build and show the factory: carried out on the kit. The last two need a run on the stage, which the app's shell works out. */
const BUILT_BY = ['start', 'pick', 'queue', 'agent', 'ci', 'layer', 'reviewer', 'walk', 'stack']

/** The command each word typed into the list must give as its first row, in the state the tasks before left. */
const MEANT: Readonly<Record<string, string>> = {
  triage: 'insert.concept.triage-agent',
  queue: 'insert.concept.queue',
  'ai agent': 'insert.concept.agent',
  ci: 'insert.concept.ci-pipeline',
  'add layer above': 'layer.addAbove',
  reviewer: 'insert.concept.reviewer',
  '3d': 'view.3d',
  simulate: 'factory.view.simulate',
  play: 'run.toggle',
}

/** The tutorial's own row of the list of commands. */
const ITS_ROW = 'help.tutorial.factoryByKeys'

/** The commands the dialog offers: every one but the command that opens it. */
const offered = (): Command[] => allCommands().filter((command) => command.id !== FIND_A_COMMAND)

/** The row Enter takes for what was typed. */
const firstRow = (typed: string): PaletteItem | undefined => listed(offered(), typed)[0]

/** What a task's keys took from the list: the word typed and the command of the row Enter ran. */
type Taken = Array<[typed: string, command: string]>

/** Tab, until the shape with this written on it is the one selected: how many presses that took. A press for every shape at the most. */
function tabTo(name: string): number {
  const marked = (): boolean => selectionIs(readFacts(tutorial), [name])
  let presses = 0
  while (!marked() && presses < Object.keys(useDoc.getState().doc.nodes).length) {
    runCommand('select.next')
    presses++
  }
  expect(marked(), `Tab reaches ${name}`).toBe(true)
  return presses
}

/** Whether the drawing is what a task builds on, as the app stands now: so for a task that says no such thing. */
const stands = (task: Task, began: Facts): boolean => task.ground === undefined || task.ground.holds(readFacts(tutorial), began)

/**
 * A task's keys on the kit, in order. After each key the task's checks are asked, as the engine asks them: one
 * after another since the task began. Answers how many held, what was taken from the list, how many keys were
 * pressed (a letter typed is a key), and how often the card would have said that the drawing is not what the
 * task builds on: as it began, and after each key until it was done.
 */
function carryOut(task: Task): { reached: number; taken: Taken; pressed: number; offGround: number } {
  const began = readFacts(tutorial)
  const checks = checksOf(task)
  const taken: Taken = []
  let reached = 0
  let pressed = 0
  let typed = ''
  let offGround = stands(task, began) ? 0 : 1
  const press = (act: Act): void => {
    const ui = useUI.getState()
    pressed += 'type' in act ? act.type.length : 1
    if ('type' in act) typed = act.type
    else if ('run' in act) expect(runCommand(act.run), `${task.id}: ${act.run} runs`).toBe(true)
    else if (ui.dialog === 'palette') {
      // Enter in the list: its first row runs as the list runs it (a shape lands joined), and the list is gone.
      const first = firstRow(typed)
      expect(first?.enabled, `${task.id}: the first row for “${typed}” can run`).toBe(true)
      ui.openDialog(null)
      if (first) taken.push([typed, first.command.id])
      if (first) runRow(first, { connected: true })
    } else if (ui.editing) {
      // Enter or Esc on an open name: what was typed is written, or the name as it stands is kept.
      commitLabel(ui.editing, typed === '' ? (currentLabel(ui.editing) ?? '') : typed)
      ui.setEditing(null)
    }
    if (!('type' in act)) typed = ''
  }
  for (const act of task.keys) {
    press(act)
    const now = readFacts(tutorial)
    while (reached < checks.length && checks[reached](now, began)) reached++
    if (reached < checks.length && !stands(task, began)) offGround++
  }
  return { reached, taken, pressed, offGround }
}

/** A task as a presenter does it who types a name of their own before the task's last key, which then keeps that name. */
const namedOtherwise = (task: Task, name: string): Task => ({ ...task, keys: [...task.keys.slice(0, -1), { type: name }, ...task.keys.slice(-1)] })

interface Built {
  doc: ArchDocument
  facts: Facts
  /** What each task came to. */
  tasks: Array<{ id: string; falseAsItBegan: boolean; reached: number; checks: number; taken: Taken; pressed: number; offGround: number }>
}

/**
 * The lesson's drawing on the kit's stage as the tutorial opens it, and these tasks carried out by their keys.
 * `own` names the tasks at which a presenter types a name of their own for the new shape.
 */
function build(ids: readonly string[] = BUILT_BY, own: Readonly<Record<string, string>> = {}): Built {
  resetApp(tutorial.drawing())
  const tasks = ids.map((id) => {
    const task = id in own ? namedOtherwise(taskOf(tutorial, id), own[id]) : taskOf(tutorial, id)
    const asItBegins = readFacts(tutorial)
    const falseAsItBegan = !checksOf(task)[0](asItBegins, asItBegins)
    return { id, falseAsItBegan, checks: checksOf(task).length, ...carryOut(task) }
  })
  return { doc: useDoc.getState().doc, facts: readFacts(tutorial), tasks }
}

/** What Simulate says of a drawing: the built-in scenario's load, worked out by the engine. */
function ran(doc: ArchDocument) {
  const graph = readFactory(doc)
  const run = simulate(graph, openScenario(), { part: 'load' })
  return { run, said: verdict(run, graph, readRun(run, graph)) }
}

let built: ReturnType<typeof build>

beforeAll(async () => {
  await registerEveryCommand()
  built = build()
}, 240_000)

describe('the practice drawing of “A factory from the keyboard”', () => {
  it('is one shape, a person named Customer, on one layer', () => {
    const doc = tutorial.drawing()
    expect(doc.name).toBe('Practice: A factory from the keyboard')
    expect(Object.values(doc.nodes).map((shape) => [shape.label, shape.concept])).toEqual([['Customer', 'person']])
    expect([Object.keys(doc.edges).length, doc.layers.length]).toEqual([0, 1])
  })

  it('is read as a document with nothing repaired', () => {
    expect(readAsDocument(tutorial)).toEqual({ warnings: [], repairs: 0 })
  })
})

describe('the table of “A factory from the keyboard”', () => {
  it('runs in AI factory, in Build, flat, and is about no view', () => {
    expect([tutorial.id, tutorial.app, tutorial.view, tutorial.opens]).toEqual(['factoryByKeys', 'factory', undefined, { view: 'build', mode: '2d' }])
    expect(tutorial.tasks.map((task) => task.id)).toEqual([...BUILT_BY, 'simulate', 'play'])
  })

  it('names no key as the way but Tab, Enter, Esc and the key of the list', () => {
    const tokens = new Set(sentencesOf(tutorial).flatMap(({ text }) => tokensOf(text)))
    expect([...tokens].sort()).toEqual(['help.palette', 'key:Enter', 'key:Escape', 'select.next', 'tool.cancel', 'view:simulate'])
    expect(wordsAsText('{select.next} {key:Enter} {key:Escape} {tool.cancel}')).toBe('Tab Enter Esc Esc')
  })

  it('names for the list the key the status bar’s corner names, with single-key shortcuts on and off', () => {
    const say = taskOf(tutorial, 'pick').say
    const said = (): string => `Press ${paletteKeyLabel()}, type “triage”, press Enter: a triage agent lands joined to Customer. Press Esc to keep its name.`
    expect(wordsAsText(say)).toBe(said())
    expect(paletteKeyLabel()).toBe('/')
    setSingleKeysEnabled(false)
    try {
      expect(wordsAsText(say)).toBe(said())
      expect(paletteKeyLabel()).not.toBe('/')
      // Tab and Enter are named keys: they work either way, and are printed as they were.
      expect(wordsAsText(taskOf(tutorial, 'start').say)).toMatch(/^Press Tab until Customer is marked\./)
    } finally {
      setSingleKeysEnabled(true)
    }
  })

  it('opens the list, types a word and presses Enter wherever a sentence asks for a word typed', () => {
    for (const task of tutorial.tasks) {
      const words = task.keys.flatMap((act, i) => ('type' in act && i > 0 && 'run' in task.keys[i - 1] && (task.keys[i - 1] as { run: string }).run === 'help.palette' ? [act.type] : []))
      for (const word of words) expect(task.say, task.id).toContain(`“${word}”`)
      if (words.length > 0) expect(task.say, task.id).toContain('{help.palette}')
    }
  })
})

describe('the list of commands', () => {
  it('finds the tutorial by “keyboard” and “keys” among its first ten rows and by “factory” among its first eleven, and gives it first for its title', () => {
    resetApp(tutorial.drawing())
    const place = (typed: string): number => listed(offered(), typed).findIndex((row) => row.command.id === ITS_ROW)
    for (const word of ['keyboard', 'keys', 'factory']) expect(place(word), word).toBeGreaterThanOrEqual(0)
    for (const word of ['keyboard', 'keys']) expect(place(word), word).toBeLessThan(10)
    // “factory” also begins the names of shapes: the card “Factory definition” stands before the tutorial.
    expect(place('factory'), 'factory').toBeLessThan(11)
    expect(place('a factory from the keyboard')).toBe(0)
  })

  it.each(['factory', 'basic'] as const)('gives first what it gave before there was such a tutorial, for every word that finds it: “keys” is the sheet of shortcuts and “demo” the examples (%s)', (app) => {
    resetApp(tutorial.drawing())
    useUI.getState().setAppMode(app)
    try {
      const firstWithoutIt = (typed: string): string | undefined => listed(offered().filter((command) => command.id !== ITS_ROW), typed)[0]?.command.id
      for (const word of ['keys', 'key', 'keyboard', 'demo', 'fast', 'factory']) expect(firstRow(word)?.command.id, word).toBe(firstWithoutIt(word))
      expect([firstRow('keys')?.command.id, firstRow('demo')?.command.id]).toEqual(['help.shortcuts', 'file.examples'])
      for (const word of ['keys', 'demo', 'fast']) expect(listed(offered(), word).map((row) => row.command.id), word).toContain(ITS_ROW)
    } finally {
      resetApp(tutorial.drawing())
    }
  })
})

describe('the tasks, carried out by their keys on the kit', () => {
  it('each is false as it begins and done by its own keys, its checks one after another', () => {
    expect(built.tasks.map(({ id, falseAsItBegan, reached, checks }) => ({ id, falseAsItBegan, done: reached === checks }))).toEqual(BUILT_BY.map((id) => ({ id, falseAsItBegan: true, done: true })))
  })

  it('find the meant row as the FIRST row of the list for every word typed, in the state the tasks before left', () => {
    const taken = built.tasks.flatMap((task) => task.taken)
    expect(taken).toEqual(taken.map(([typed]) => [typed, MEANT[typed]]))
    expect(taken.map(([typed]) => typed)).toEqual(['triage', 'queue', 'ai agent', 'ci', 'add layer above', 'reviewer', '3d'])
    // The last two words, where their tasks stand: Build in 3D with Reviewer in hand, then Simulate.
    expect(firstRow('simulate')?.command.id).toBe(MEANT.simulate)
    useUI.getState().setFactoryView('simulate')
    expect([firstRow('play')?.command.id, firstRow('play')?.enabled]).toEqual([MEANT.play, true])
    useUI.getState().setFactoryView('build')
  })

  it('build six shapes of six kinds with the six names, joined along the line, the reviewer on a second layer, seen in 3D', () => {
    const { doc, facts } = built
    const name = (id: string): string => doc.nodes[id].label
    expect(Object.values(doc.nodes).map((shape) => [shape.label, shape.concept])).toEqual([
      ['Customer', 'person'],
      ['Triage agent', 'triage-agent'],
      ['Queue', 'queue'],
      ['Coding agent', 'agent'],
      ['CI', 'ci-pipeline'],
      ['Reviewer', 'reviewer'],
    ])
    expect(Object.values(doc.edges).map((way) => `${name(way.source.nodeId)} > ${name(way.target.nodeId)}`)).toEqual(['Customer > Triage agent', 'Triage agent > Queue', 'Queue > Coding agent', 'Coding agent > CI', 'CI > Reviewer'])
    expect(doc.layers.map((layer) => Object.values(doc.nodes).filter((shape) => shape.layerId === layer.id).map((shape) => shape.label))).toEqual([['Customer', 'Triage agent', 'Queue', 'Coding agent', 'CI'], ['Reviewer']])
    // Nothing is marked as the layers are shown: the bar of a marked shape would lie across the drawing.
    expect([facts.ui.viewMode, facts.ui.selection.nodeIds.map(name)]).toEqual(['3d', []])
  })

  it('take one Undo for a shape, its connector and its name, as the card says after the fifth shape', () => {
    expect(taskOf(tutorial, 'ci').then).toBe('One Undo would take the new shape, its connector and its name together.')
    // Five shapes added and one layer: six steps, however many names were typed.
    expect(built.facts.undo).toBe(6)
  })

  it('press 76 keys for the factory itself (95 is the measure), and 103 with Tab along the line, the look in 3D and the run', () => {
    const pressed = (ids: readonly string[]): number => built.tasks.filter((task) => ids.includes(task.id)).reduce((sum, task) => sum + task.pressed, 0)
    const typed = (id: string): number => taskOf(tutorial, id).keys.reduce((sum, act) => sum + ('type' in act ? act.type.length : 1), 0)
    expect(pressed(BUILT_BY.slice(0, BUILT_BY.indexOf('reviewer') + 1))).toBe(76)
    // Tab walks the whole line: one press to Customer, five more to Reviewer.
    expect(pressed(['walk'])).toBe(6)
    expect(pressed(BUILT_BY) + typed('simulate') + typed('play')).toBe(103)
  })

  it('“stack” is done once the two layers are seen with no shape marked, in whichever order Esc and “3d” come', () => {
    const [done] = checksOf(taskOf(tutorial, 'stack'))
    // As the walk leaves it: flat, the mark on the reviewer.
    const walked = withUi(selecting(built.facts, ['Reviewer']), { viewMode: '2d' })
    const stillMarked = withUi(walked, { viewMode: '3d' })
    const stillFlat = selecting(walked, [])
    expect([done(walked, walked), done(stillMarked, walked), done(stillFlat, walked), done(selecting(stillMarked, []), walked)]).toEqual([false, false, false, true])
  })
})

/** The tasks that add the shapes and the layer. */
const ADDING = BUILT_BY.slice(0, BUILT_BY.indexOf('walk'))
/** A name of one's own for each of the five shapes a person adds, by the task that adds it. */
const OWN_NAMES = { pick: 'Sorter', queue: 'Backlog', agent: 'Coder', ci: 'Checks', reviewer: 'Lead engineer' }

describe('a presenter who names a shape their own way', () => {
  it('is not stuck: with a name of their own on all five shapes every task that adds a shape is done by its keys, and Tab walks the line to the reviewer', () => {
    const own = build(ADDING, OWN_NAMES)
    expect(own.tasks.map(({ id, reached, checks }) => ({ id, done: reached === checks }))).toEqual(ADDING.map((id) => ({ id, done: true })))
    expect(Object.values(own.doc.nodes).map((shape) => shape.label)).toEqual(['Customer', 'Sorter', 'Backlog', 'Coder', 'Checks', 'Lead engineer'])
    // Tab as a person presses it: once round the line is enough, whatever is written on its shapes.
    const walk = taskOf(tutorial, 'walk')
    const checks = checksOf(walk)
    const began = readFacts(tutorial)
    let reached = 0
    for (let press = 0; press < 6 && reached < checks.length; press++) {
      runCommand('select.next')
      const now = readFacts(tutorial)
      while (reached < checks.length && checks[reached](now, began)) reached++
    }
    expect(reached).toBe(checks.length)
    // Its sentence names the reviewer by what it is: the name on it may be the presenter's own.
    expect(walk.say).toContain('until the reviewer is marked')
  })

  it('is not told that a shape is gone: each task’s ring finds its shape by its kind, whatever is written on it', () => {
    build(ADDING, OWN_NAMES)
    const ringed = tutorial.tasks.flatMap((task) => ('shape' in task.point ? [[task.id, shapeInHand(task)?.label]] : []))
    expect(ringed).toEqual([
      ['start', 'Customer'],
      ['queue', 'Sorter'],
      ['agent', 'Backlog'],
      ['ci', 'Coder'],
      ['reviewer', 'Checks'],
      ['walk', 'Customer'],
    ])
  })
})

describe('a learner who slips', () => {
  /** The tasks that build on the mark the task before left. */
  const BUILD_ON_THE_MARK = ['pick', 'queue', 'agent', 'ci', 'layer', 'reviewer']
  const loseTheMark = (): void => useUI.getState().select({ nodeIds: [], edgeIds: [] })

  /** The drawing as a task begins, the tasks before it carried out by their keys; then a slip: whether that task's card says so. */
  function saysSoAfter(id: string, slip: () => void): boolean {
    build(BUILT_BY.slice(0, BUILT_BY.indexOf(id)))
    const began = readFacts(tutorial)
    slip()
    return !stands(taskOf(tutorial, id), began)
  }

  it('is told in one sentence, which names the button the card then has, at every task that builds on the mark', () => {
    expect(tutorial.tasks.filter((task) => task.ground !== undefined).map((task) => task.id)).toEqual(BUILD_ON_THE_MARK)
    expect([...new Set(tutorial.tasks.flatMap((task) => (task.ground ? [task.ground.say] : [])))]).toEqual([`The mark or the drawing is not as this task needs it: “${FOOT_WORDS.putBack}” sets it right.`])
  })

  it('is told nothing while the cards are done as they say, from each task’s first key to its last: with the names the cards give, and with names of one’s own', () => {
    expect(built.tasks.filter((task) => task.offGround > 0).map((task) => task.id)).toEqual([])
    expect(build(ADDING, OWN_NAMES).tasks.filter((task) => task.offGround > 0).map((task) => task.id)).toEqual([])
  })

  it('is told so once the mark is lost, at each of those tasks', () => {
    expect(BUILD_ON_THE_MARK.filter((id) => saysSoAfter(id, loseTheMark))).toEqual(BUILD_ON_THE_MARK)
  })

  it('is told so once another shape than the task’s was dropped: it is joined to the marked shape, and is the marked one from then on', () => {
    expect(saysSoAfter('pick', () => void carryOut(taskOf(tutorial, 'queue')))).toBe(true)
  })

  it('is told so at the reviewer’s task once Tab has found the mark again on the lower layer: that layer is in hand again, and the reviewer would land there', () => {
    const backOnTheLowerLayer = (): void => {
      loseTheMark()
      tabTo('CI')
    }
    expect(saysSoAfter('reviewer', backOnTheLowerLayer)).toBe(true)
    const { doc, ui } = readFacts(tutorial)
    expect([ui.selection.nodeIds.map((id) => doc.nodes[id].label), doc.layers.findIndex((layer) => layer.id === ui.activeLayerId)]).toEqual([['CI'], 0])
  })
})

describe('the last two tasks, by what a person’s keys do to the app’s state', () => {
  const stacked = (): Facts => built.facts

  it('“simulate” is done once the view is open with the load’s run on the stage, not by the view alone', () => {
    const [done] = checksOf(taskOf(tutorial, 'simulate'))
    const open = withUi(stacked(), { factoryView: 'simulate' })
    expect([done(stacked(), stacked()), done(open, stacked())]).toEqual([false, false])
    const { run } = ran(built.doc)
    expect(done(withRun(open, { status: 'ready', run }), stacked())).toBe(true)
  })

  it('“simulate” is done on a scenario of one piece of work too, once the view shows that piece’s run: a keyboard that has its slash on the row of digits makes such a scenario with its first slash', () => {
    const [done] = checksOf(taskOf(tutorial, 'simulate'))
    resetApp(built.doc)
    try {
      // What that slash runs in AI factory, with Customer marked as the lesson's second task has it.
      useUI.getState().select({ nodeIds: [Object.keys(built.doc.nodes)[0]], edgeIds: [] })
      expect(runCommand('scenario.fromHere')).toBe(true)
      const made = readFacts(tutorial)
      expect(hasLoad(made.scenario)).toBe(false)
      const open = withUi(made, { factoryView: 'simulate' })
      const piece = simulate(readFactory(made.doc), made.scenario, { part: 'lead' })
      expect([done(open, made), done(withRun(open, { status: 'ready', run: piece }), made)]).toEqual([false, true])
    } finally {
      resetApp(tutorial.drawing())
    }
  })

  it('“play” is done once the run plays and the work has moved on', () => {
    const [plays, movedOn] = checksOf(taskOf(tutorial, 'play'))
    const { run } = ran(built.doc)
    const ready = withRun(withUi(stacked(), { factoryView: 'simulate' }), { status: 'ready', run, playing: false, beat: -1 })
    expect([plays(ready, ready), movedOn(ready, ready)]).toEqual([false, false])
    const playing = withRun(ready, { playing: true, beat: 0 })
    expect([plays(playing, ready), movedOn(playing, ready)]).toEqual([true, false])
    expect(movedOn(withRun(playing, { beat: 2 }), ready)).toBe(true)
  })
})

describe('what the lesson says of the run', () => {
  /*
   * Worked out by the engine on the drawing the tasks build, and on the same drawing built again. Its shapes have
   * new ids each time, the luck of a run follows them, and so the verdict is not one: of sixteen builds fourteen
   * said "Falls behind at Customer", one "Falls behind at Reviewer" and one "Keeps up, with little to spare". So
   * the lesson says what the card is for, and quotes neither a verdict nor a count.
   */
  it('quotes no verdict and no count of a run, whatever luck the drawing has', () => {
    const verdicts = [ran(built.doc), ...Array.from({ length: 5 }, () => ran(build().doc))].map(({ said }) => said.say)
    expect(verdicts.every((say) => say.length > 0)).toBe(true)
    for (const { where, text } of sentencesOf(tutorial)) {
      for (const say of verdicts) expect(text, where).not.toContain(say)
      expect(text, where).not.toMatch(/\d+ of \d+|\d an hour|falls behind at|keeps up with/i)
    }
  })

  it('says of the run only what holds for every luck: the load is a working day, and the card says how the factory did', () => {
    const { run } = ran(built.doc)
    expect([openScenario().name, run.part, run.ended]).toEqual(['A working day', 'load', 8 * 3600])
    expect(wordsAsText(taskOf(tutorial, 'simulate').then ?? '')).toMatch(/^Simulate worked a working day out\. Its card says whether your factory keeps up, or where it falls behind\.$/)
  })

  it('says at the end whose card is meant: the view’s, not the tutorial’s own, on which the sentence stands', () => {
    expect(wordsAsText(tutorial.end ?? '')).toBe(`Built and run from the keyboard. What ${FACTORY_VIEW_INFO.simulate.name}’s card says of it is where a design session begins.`)
  })
})

describe('the two tasks that walk the mark', () => {
  /** What is written on the marked shapes. */
  const marked = (): string[] => useUI.getState().selection.nodeIds.map((id) => useDoc.getState().doc.nodes[id]?.label ?? '')

  it('write the key their sentences teach: once at “start”, and at “walk” once to Customer and five times along the line', () => {
    const next: Act = { run: 'select.next' }
    expect(taskOf(tutorial, 'start').keys).toEqual([next])
    expect(taskOf(tutorial, 'walk').keys).toEqual(Array.from({ length: 6 }, () => next))
  })

  it('leave Customer marked at “start” and the reviewer at “walk” when “Do it for me” carries their keys out, the mark on each shape of the line in turn', () => {
    resetApp(tutorial.drawing())
    for (const act of taskOf(tutorial, 'start').keys) expect(carryOutOne(act)).toBe(true)
    expect(marked()).toEqual(['Customer'])
    build(BUILT_BY.slice(0, BUILT_BY.indexOf('walk')))
    expect(marked()).toEqual(['Reviewer'])
    const walked = taskOf(tutorial, 'walk').keys.map((act) => (carryOutOne(act) ? marked().join() : null))
    expect(walked).toEqual(['Customer', 'Triage agent', 'Queue', 'Coding agent', 'CI', 'Reviewer'])
  })
})
