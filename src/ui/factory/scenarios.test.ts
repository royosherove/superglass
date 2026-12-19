import { beforeEach, describe, expect, it } from 'vitest'
import { editableScenario, openScenario } from '../../factory'
import { readFactory, readRun, simulate } from '../../factory/engine'
import { createDocument } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, createScenario, factoryOf, loadWords } from '../../model/factory'
import { MARKS_ALONE, PAYMENTS_WITH_MARKS } from '../../model/testing/namesTyped'
import type { ScenarioStep } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useDoc } from '../../store/docStore'
import { startStoreSync } from '../../store/sync'
import { useUI } from '../../store/uiStore'
import {
  afterDeleting,
  deleteScenarioInHand,
  duplicateScenarioInHand,
  freeScenarioName,
  newScenario,
  renameScenario,
  loadSaid,
  scenarioHolds,
  scenarioInHand,
  scenarioName,
  scenarioRows,
  takeScenario,
  toldSteps,
} from './scenarios'
import { isBuiltInScenario, openScenarioPicker, renameScenarioInHand, stopRenamingScenario, useShell } from './shell'

const own = () => factoryOf(useDoc.getState().doc).scenarios
const names = () => own().map((scenario) => scenario.name)

// The scenario in hand is kept valid by the store sync, as in the app.
startStoreSync()

/** What a person does next happens in a later turn than what a command did: the command has run its course by then. */
const afterThisTurn = () => Promise.resolve()

beforeEach(() => {
  useDoc.getState().setDocument(createDocument('Test'))
  useUI.setState({ appMode: 'factory', showUI: true, scenarioId: null })
  stopRenamingScenario()
})

describe('what the picker lists', () => {
  const DAY = 86_400
  /** `count` steps: each a hop along a connector, or with `captions` a caption with nothing moving. */
  const steps = (count: number, captions = false): ScenarioStep[] =>
    Array.from({ length: count }, (_, at) => ({ id: `step${at}`, hops: captions ? [] : [{ edge: `e${at}` }], say: `Step ${at + 1}.` }) as ScenarioStep)
  const holds = (input: Parameters<typeof createScenario>[0]) => scenarioHolds(useDoc.getState().doc, createScenario(input))

  it('says how many steps a scenario is told in', () => {
    expect(holds({ steps: steps(12) })).toBe('a story of 12 steps')
    expect(holds({ steps: steps(1) })).toBe('a story of 1 step')
  })

  it('says what a scenario sends beside its lead: so many at once, or that work keeps arriving for so long', () => {
    expect(holds({ starts: [{ at: { node: 'a' }, when: 0, count: 40 }] })).toBe('40 at once')
    expect(holds({ load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } })).toBe('work keeps arriving for 5 days')
    expect(holds({ load: 'stream' })).toBe('work keeps arriving for a working day')
  })

  it('says “stream” of no scenario: that is the model’s word for a script, and the window says the model’s words for every other load', () => {
    const doc = useDoc.getState().doc
    const week = createScenario({ load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } })
    expect([loadWords(doc, week), loadSaid(doc, week)]).toEqual(['a stream for 5 days', 'work keeps arriving for 5 days'])
    const others = [createScenario({}), createScenario({ starts: [{ at: { node: 'a' }, when: 0, count: 40 }] }), createScenario({ steps: steps(8, true) })]
    expect(others.map((scenario) => loadSaid(doc, scenario))).toEqual(others.map((scenario) => loadWords(doc, scenario)))
  })

  it('says both of a scenario that is told and has a load', () => {
    expect(holds({ steps: steps(12), starts: [{ at: { node: 'a' }, when: 0, count: 40 }] })).toBe('a story of 12 steps, 40 at once')
    expect(holds({ steps: steps(9), load: 'stream', clock: { day: 0, hour: 9, lasts: 5 * DAY, seed: 1 } })).toBe('a story of 9 steps, work keeps arriving for 5 days')
  })

  it('says of a tour that it is one, and of a scenario with neither steps nor a load that it is one piece of work', () => {
    expect(holds({ steps: steps(8, true) })).toBe('a story of 8 steps, a tour')
    expect(holds({})).toBe('one piece of work')
    expect(holds({ starts: [{ at: { node: 'a' }, when: 0 }] })).toBe('one piece of work')
  })

  it('counts a step with a hop and no caption with the step before it, as the bar and the Story tab do', () => {
    /** Sixteen hops of which four have no words of their own: twelve stops. */
    const folded = steps(16).map((step, at) => ([3, 7, 8, 12].includes(at) ? { ...step, say: at === 8 ? '   ' : '' } : step))
    expect(toldSteps({ steps: folded })).toBe(12)
    expect(holds({ steps: folded, load: 'stream' })).toBe('a story of 12 steps, work keeps arriving for a working day')
    // The first step is never told with another: there is none before it.
    expect(toldSteps({ steps: steps(3).map((step) => ({ ...step, say: '' })) })).toBe(1)
    // A caption with nothing moving is a step of its own, whatever it says.
    expect(toldSteps({ steps: steps(4, true).map((step) => ({ ...step, say: '' })) })).toBe(4)
    expect(toldSteps({ steps: [] })).toBe(0)
  })

  it('counts every shipped story as the engine tells it: one step for each stop of its lead', () => {
    const counted: string[] = []
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      const graph = readFactory(doc)
      for (const told of factoryOf(doc).scenarios.filter((scenario) => scenario.steps.length > 0)) {
        const run = simulate(graph, told, { part: 'lead' })
        expect([id, told.name, toldSteps(told)]).toEqual([id, told.name, readRun(run, graph).beats().length])
        counted.push(`${id}: ${told.name}`)
      }
    }
    // The example the owner knows has the first shipped story with steps told together: sixteen steps, twelve stops.
    const release = factoryOf(loadSample('ai-software-factory')!).scenarios.find((scenario) => scenario.name === 'A chat message becomes a release')!
    expect([release.steps.length, toldSteps(release)]).toEqual([16, 12])
    expect(counted.length).toBeGreaterThan(10)
  })

  it('gives a scenario with no name a plain word', () => {
    expect(scenarioName({ name: '  ' })).toBe('Untitled scenario')
    expect(scenarioName({ name: ' Night shift ' })).toBe('Night shift')
  })

  it('lists the built-in one alone for a document with no scenario', () => {
    const rows = scenarioRows(useDoc.getState().doc, BUILT_IN_SCENARIOS[0].id)
    expect(rows.own).toEqual([])
    expect(rows.builtIn.map((row) => row.name)).toEqual(['A working day'])
    expect(rows.builtIn.map((row) => row.inHand)).toEqual([true])
    expect(rows.builtIn.every((row) => row.builtIn)).toBe(true)
    // The built-in scenario keeps work arriving for a working day, and says what it is about: two parts of the row.
    expect(rows.builtIn[0]).toMatchObject({ holds: 'work keeps arriving for a working day', about: BUILT_IN_SCENARIOS[0].about })
  })

  it('lists the document\'s scenarios in their order, then the built-in one', () => {
    const a = useDoc.getState().addScenario({ name: 'Night shift', load: 'stream', about: 'Alarms after midnight.' })
    useDoc.getState().addScenario({ name: 'Day shift' })
    const rows = scenarioRows(useDoc.getState().doc, a)
    expect(rows.own.map((row) => row.name)).toEqual(['Night shift', 'Day shift'])
    expect(rows.own[0]).toMatchObject({
      inHand: true,
      builtIn: false,
      holds: 'work keeps arriving for a working day',
      about: 'Alarms after midnight.',
    })
    expect(rows.own[1]).toMatchObject({ inHand: false, holds: 'one piece of work', about: '' })
    // Nothing joins the two: each has its own place in the row.
    expect(Object.keys(rows.own[0]).sort()).toEqual(['about', 'builtIn', 'holds', 'id', 'inHand', 'name'])
    expect(rows.builtIn.map((row) => row.name)).toEqual(['A working day'])
  })

  it('lists a scenario of the document that bears the name of the built-in one alone; the built-in one is listed beside it while it is in hand', () => {
    const copy = useDoc.getState().addScenario({ name: BUILT_IN_SCENARIOS[0].name })
    const rows = scenarioRows(useDoc.getState().doc, copy)
    expect(rows.own.map((row) => [row.name, row.inHand, row.builtIn])).toEqual([['A working day', true, false]])
    expect(rows.builtIn).toEqual([])
    const both = scenarioRows(useDoc.getState().doc, BUILT_IN_SCENARIOS[0].id)
    expect(both.own.map((row) => row.inHand)).toEqual([false])
    expect(both.builtIn.map((row) => [row.name, row.inHand, row.builtIn])).toEqual([['A working day', true, true]])
  })

  it('after a first edit lists the copy alone; one undo lists the built-in one again, a redo the copy alone, and no undo step is added by listing', () => {
    const listed = () => {
      const rows = scenarioRows(useDoc.getState().doc, openScenario().id)
      return { own: rows.own.length, builtIn: rows.builtIn.length }
    }
    const steps = useDoc.getState().past.length
    expect(listed()).toEqual({ own: 0, builtIn: 1 })
    editableScenario(BUILT_IN_SCENARIOS[0].id)
    expect(listed()).toEqual({ own: 1, builtIn: 0 })
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(listed()).toEqual({ own: 0, builtIn: 1 })
    useDoc.getState().redo()
    expect(listed()).toEqual({ own: 1, builtIn: 0 })
    expect(useDoc.getState().past.length).toBe(steps + 1)
  })
})

describe('freeScenarioName', () => {
  it('numbers a new scenario after those there are, past any name that is taken', () => {
    expect(freeScenarioName([])).toBe('Scenario 1')
    expect(freeScenarioName(['Night shift'])).toBe('Scenario 2')
    expect(freeScenarioName(['Scenario 2', 'scenario 3 '])).toBe('Scenario 4')
  })
})

describe('afterDeleting', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  it('takes the one after it, the one before the last, nothing for the only one', () => {
    expect(afterDeleting(list, 'a')).toBe('b')
    expect(afterDeleting(list, 'b')).toBe('c')
    expect(afterDeleting(list, 'c')).toBe('b')
    expect(afterDeleting([{ id: 'a' }], 'a')).toBeNull()
    expect(afterDeleting(list, 'nobody')).toBeNull()
  })
})

describe('the actions, on the stores', () => {
  it('starts with the built-in scenario in hand', () => {
    expect(scenarioInHand()).toMatchObject({ scenario: { id: BUILT_IN_SCENARIOS[0].id }, builtIn: true })
  })

  it('makes a new scenario, takes it in hand and starts renaming it; undo takes it away', () => {
    const id = newScenario()
    expect(names()).toEqual(['Scenario 1'])
    expect(useUI.getState().scenarioId).toBe(id)
    expect(useShell.getState().renamingScenario).toBe(id)
    useDoc.getState().undo()
    expect(names()).toEqual([])
    // The scenario that is gone is not in hand any more, nor being renamed.
    expect(useUI.getState().scenarioId).toBeNull()
    expect(useShell.getState().renamingScenario).toBeNull()
    expect(openScenario().id).toBe(BUILT_IN_SCENARIOS[0].id)
  })

  it('renames a scenario of the document in one undo step, and refuses an empty or an unchanged name', () => {
    const id = useDoc.getState().addScenario({ name: 'Night shift' })
    expect(renameScenario(id, '  Late shift ')).toBe(true)
    expect(names()).toEqual(['Late shift'])
    expect(renameScenario(id, '   ')).toBe(false)
    expect(renameScenario(id, 'Late shift')).toBe(false)
    expect(renameScenario(BUILT_IN_SCENARIOS[0].id, 'Mine')).toBe(false)
    useDoc.getState().undo()
    expect(names()).toEqual(['Night shift'])
  })

  it('renames a scenario to a pasted name without the letters that nobody sees, and refuses a name of nothing but such letters', () => {
    const id = useDoc.getState().addScenario({ name: 'Night shift' })
    expect(renameScenario(id, PAYMENTS_WITH_MARKS)).toBe(true)
    expect(renameScenario(id, MARKS_ALONE)).toBe(false)
    expect(names()).toEqual(['Payments'])
  })

  it('duplicates the scenario in hand and takes the copy in hand', () => {
    const id = useDoc.getState().addScenario({ name: 'Night shift' })
    takeScenario(id)
    const copy = duplicateScenarioInHand()
    expect(names()).toEqual(['Night shift', 'Night shift copy'])
    expect(useUI.getState().scenarioId).toBe(copy)
    useDoc.getState().undo()
    expect(names()).toEqual(['Night shift'])
  })

  it('makes a built-in scenario the document\'s own by duplicating it', () => {
    takeScenario(BUILT_IN_SCENARIOS[0].id)
    const copy = duplicateScenarioInHand()
    expect(names()).toEqual(['A working day'])
    expect(copy).not.toBe(BUILT_IN_SCENARIOS[0].id)
    expect(scenarioInHand()).toMatchObject({ scenario: { id: copy, load: 'stream' }, builtIn: false })
  })

  it('deletes the scenario in hand and takes its neighbour in hand; undo brings it back', () => {
    const a = useDoc.getState().addScenario({ name: 'A' })
    const b = useDoc.getState().addScenario({ name: 'B' })
    const c = useDoc.getState().addScenario({ name: 'C' })
    takeScenario(b)
    expect(deleteScenarioInHand()).toBe(true)
    expect(names()).toEqual(['A', 'C'])
    expect(useUI.getState().scenarioId).toBe(c)
    expect(deleteScenarioInHand()).toBe(true)
    expect(useUI.getState().scenarioId).toBe(a)
    expect(deleteScenarioInHand()).toBe(true)
    // None left: the first of what is always there.
    expect(names()).toEqual([])
    expect(useUI.getState().scenarioId).toBeNull()
    expect(openScenario().id).toBe(BUILT_IN_SCENARIOS[0].id)
    useDoc.getState().undo()
    expect(names()).toEqual(['A'])
  })

  it('puts a scenario back in hand when its delete is undone, unless another was chosen meanwhile', async () => {
    const a = useDoc.getState().addScenario({ name: 'A' })
    const b = useDoc.getState().addScenario({ name: 'B' })
    const c = useDoc.getState().addScenario({ name: 'C' })
    takeScenario(b)
    deleteScenarioInHand()
    expect(openScenario().id).toBe(c)
    await afterThisTurn()
    useDoc.getState().undo()
    expect(names()).toEqual(['A', 'B', 'C'])
    expect(openScenario().id).toBe(b)
    // Deleted again by redo, where nothing takes its neighbour in hand: undo still puts it back in hand.
    useDoc.getState().redo()
    expect(names()).toEqual(['A', 'C'])
    await afterThisTurn()
    useDoc.getState().undo()
    expect(openScenario().id).toBe(b)
    // A person who chose another scenario after the delete stays with it.
    deleteScenarioInHand()
    await afterThisTurn()
    takeScenario(a)
    useDoc.getState().undo()
    expect(names()).toEqual(['A', 'B', 'C'])
    expect(openScenario().id).toBe(a)
  })

  it('goes back through two deletes, one undo at a time', async () => {
    useDoc.getState().addScenario({ name: 'A' })
    const b = useDoc.getState().addScenario({ name: 'B' })
    const c = useDoc.getState().addScenario({ name: 'C' })
    takeScenario(b)
    deleteScenarioInHand()
    await afterThisTurn()
    deleteScenarioInHand()
    await afterThisTurn()
    expect(names()).toEqual(['A'])
    useDoc.getState().undo()
    expect(openScenario().id).toBe(c)
    useDoc.getState().undo()
    expect(openScenario().id).toBe(b)
  })

  it('puts the only scenario of a document back in hand too, and leaves alone one that was not in hand', async () => {
    const a = useDoc.getState().addScenario({ name: 'A' })
    takeScenario(a)
    deleteScenarioInHand()
    expect(openScenario().id).toBe(BUILT_IN_SCENARIOS[0].id)
    await afterThisTurn()
    useDoc.getState().undo()
    expect(openScenario().id).toBe(a)
    const b = useDoc.getState().addScenario({ name: 'B' })
    useDoc.getState().removeScenario(b)
    await afterThisTurn()
    useDoc.getState().undo()
    expect(names()).toEqual(['A', 'B'])
    expect(openScenario().id).toBe(a)
  })

  it('never deletes or renames a built-in scenario', () => {
    expect(isBuiltInScenario(useDoc.getState().doc, BUILT_IN_SCENARIOS[0].id)).toBe(true)
    expect(deleteScenarioInHand()).toBe(false)
    expect(renameScenarioInHand()).toBe(false)
    expect(useShell.getState().renamingScenario).toBeNull()
  })
})

describe('what a command asks of the strip', () => {
  it('renames only while the strip is on screen', () => {
    const id = useDoc.getState().addScenario({ name: 'Night shift' })
    takeScenario(id)
    useUI.setState({ showUI: false })
    expect(renameScenarioInHand()).toBe(false)
    expect(openScenarioPicker()).toBe(false)
    useUI.setState({ showUI: true, appMode: 'basic' })
    expect(renameScenarioInHand()).toBe(false)
    expect(openScenarioPicker()).toBe(false)
    useUI.setState({ appMode: 'factory' })
    expect(renameScenarioInHand()).toBe(true)
    expect(useShell.getState().renamingScenario).toBe(id)
  })

  it('stops renaming when another scenario is taken in hand, and when the interface is left or hidden', () => {
    const a = useDoc.getState().addScenario({ name: 'A' })
    const b = useDoc.getState().addScenario({ name: 'B' })
    takeScenario(a)
    expect(renameScenarioInHand()).toBe(true)
    takeScenario(b)
    expect(useShell.getState().renamingScenario).toBeNull()
    expect(renameScenarioInHand()).toBe(true)
    useUI.getState().setAppMode('basic')
    expect(useShell.getState().renamingScenario).toBeNull()
    useUI.getState().setAppMode('factory')
    expect(renameScenarioInHand()).toBe(true)
    useUI.getState().setShowUI(false)
    expect(useShell.getState().renamingScenario).toBeNull()
  })

  it('stops renaming a scenario that is deleted under the field', () => {
    const a = useDoc.getState().addScenario({ name: 'A' })
    takeScenario(a)
    expect(renameScenarioInHand()).toBe(true)
    useDoc.getState().removeScenario(a)
    expect(useShell.getState().renamingScenario).toBeNull()
  })
})
