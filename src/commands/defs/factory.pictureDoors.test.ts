// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { takeRunOff, useRun } from '../../factory/runStore'
import { factoryOf } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { clearAllBreakpoints, setBreakpoints } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { startViewLifecycle } from '../../ui/factory/lifecycle'
import { TO_BREAKPOINT } from '../../ui/breakpoints/ids'
import { setRunsAsFactory } from '../../ui/factory/picture/actions'
import { registerFactoryView } from '../../ui/factory/slots'
import { getCommand, installHotkeys, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { cameOfDoor, startedSomething } from './startedTestkit'
import { press, resetApp, toasts } from './testkit'

/*
 * The doors of a run other than Space, on a drawing that carries the mark `factory.picture`: the step keys, Page
 * Down and Page Up, work sent by hand, a run with other chances, a path kept as a story and the next breakpoint.
 * In Build and in Phases each starts something as on every drawing and says no sentence.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

/** Each door, by what a person calls it: a key as they press it, or a command of the list. */
const DOORS: ReadonlyArray<readonly [string, () => void]> = [
  ['the key of "Next step"', () => press("'")],
  ['the key of "Previous step"', () => press(';')],
  ['the key of "Step over"', () => press('Alt+.')],
  ['the key of "Step into"', () => press('Alt+Shift+.')],
  ['Page Down', () => press('PageDown')],
  ['Page Up', () => press('PageUp')],
  ['the key of "Send one piece of work now"', () => press('E')],
  // Greyed while one piece of work alone would run, where no chance is drawn: asked past that, as where a scenario starts several.
  ['the command run.again', () => void getCommand('run.again')!.run()],
  ['the command that keeps the path of a run as a story', () => void runCommand('scenario.fromHere')],
  [
    '"Go to the next breakpoint", with one set',
    () => {
      setBreakpoints(useDoc.getState().doc, ['b'], true)
      runCommand(TO_BREAKPOINT)
    },
  ],
]

/** The doors that make their run at a press wherever the drawing runs: the two steps of a piece of work wait for a run there, greyed. */
const RUN_AT_ONCE = DOORS.filter(([name]) => /Next step|Previous step|Page|Send one/.test(name))

let uninstall = () => {}
let takeBack: Array<() => void> = []

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

const run = () => useRun.getState()

/** Lays a drawing on the stage in AI factory, in Build, in the flat view, with nothing said yet. */
function inBuild(doc: ArchDocument): void {
  resetApp(doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null, toasts: [] })
}

/** Three shapes in a row joined by connectors that carry work, in Build. */
function drawing(mark: 'marked' | 'not marked'): void {
  inBuild(docOf([{ id: 'a' }, { id: 'b', x: 240 }, { id: 'c', x: 480 }], [{ id: 'ab', source: 'a', target: 'b' }, { id: 'bc', source: 'b', target: 'c' }]))
  if (mark === 'marked') useDoc.getState().updateFactory({ picture: true })
}

/** Opens a view as a press on its tab does. */
async function open(view: FactoryView): Promise<void> {
  useUI.getState().setFactoryView(view)
  await Promise.resolve()
}

beforeEach(async () => {
  // Build and Phases wait for the first press of Play; Story shows a run as it opens.
  takeBack = [registerFactoryView('build', { part: 'lead' }), registerFactoryView('phases', { part: 'lead' }), registerFactoryView('story', { part: 'lead', needsRun: true })]
  takeBack.push(startViewLifecycle())
  await Promise.resolve()
})

afterEach(() => {
  run().pause()
  takeRunOff()
  clearAllBreakpoints(useDoc.getState().doc)
  for (const take of takeBack.reverse()) take()
  useUI.setState({ appMode: 'basic', factoryView: 'build', viewMode: '2d' })
})

/** Takes the stage back to where a row begins: no run, no breakpoint. */
function stageCleared(): void {
  run().pause()
  takeRunOff()
  clearAllBreakpoints(useDoc.getState().doc)
}

describe('on a drawing that carries the mark, with no run on the stage', () => {
  it.each(RUN_AT_ONCE)('%s starts something in Build and says no sentence', (_name, door) => {
    drawing('marked')
    door()
    expect(cameOfDoor()).toEqual([true, []])
  })

  it.each(RUN_AT_ONCE)('%s starts something in Phases too', async (_name, door) => {
    drawing('marked')
    await open('phases')
    door()
    expect(cameOfDoor()).toEqual([true, []])
  })

  it.each(DOORS)('%s comes to what it comes to on the same drawing without the mark, in Build and in Phases', async (_name, door) => {
    for (const view of ['build', 'phases'] as const) {
      drawing('not marked')
      await open(view)
      door()
      const withoutMark = cameOfDoor()
      stageCleared()
      drawing('marked')
      await open(view)
      door()
      expect(cameOfDoor(), view).toEqual(withoutMark)
      stageCleared()
    }
  })

  it('a step key that is pressed again steps the run and says no sentence', () => {
    drawing('marked')
    press("'")
    const from = run().beat
    press("'")
    expect([run().beat, toasts()]).toEqual([from + 1, []])
  })

  it('the key that sets a run beside another starts something while a what-if is on the stage, and says no sentence', () => {
    drawing('marked')
    const id = useDoc.getState().addScenario({ name: 'With a what-if', whatIfs: [{ id: 'w1', name: 'A second pair of hands', changes: [{ target: { node: 'b' }, set: { workers: 2 } }] }] })
    useUI.getState().setScenario(id)
    run().setWhatIf('w1')
    expect([run().run, run().whatIf]).toEqual([null, 'w1'])
    press('Shift+M')
    expect(cameOfDoor()).toEqual([true, []])
  })

  it('an undo that puts a person back on the scenario they came from says no sentence in Build', async () => {
    drawing('marked')
    await open('story')
    press("'")
    expect(run().beat).toBeGreaterThanOrEqual(0)
    runCommand('scenario.fromHere')
    expect(useUI.getState().scenarioId).not.toBe('builtin:day')
    await open('build')
    useUI.setState({ toasts: [] })
    useDoc.getState().undo()
    expect([factoryOf(useDoc.getState().doc).scenarios, toasts()]).toEqual([[], []])
  })

  it('Space and then a step key say no sentence; nor the other way round', () => {
    drawing('marked')
    press('Space')
    press("'")
    expect(cameOfDoor()).toEqual([true, []])
    stageCleared()
    press("'")
    press('Space')
    expect(cameOfDoor()).toEqual([true, []])
  })
})

describe('on a drawing that carries the mark, where a run stands', () => {
  it('the step keys step the run that Story put on the stage and say nothing', async () => {
    drawing('marked')
    await open('story')
    expect(run().run).not.toBeNull()
    const from = run().beat
    press("'")
    expect(run().beat).toBe(from + 1)
    press(';')
    expect([run().beat, toasts()]).toEqual([from, []])
  })

  it('back in Build the run still stands, and the key of "Next step" steps it and says no sentence', async () => {
    drawing('marked')
    await open('story')
    await open('build')
    const from = run().beat
    press("'")
    expect([startedSomething(), run().beat, toasts()]).toEqual([true, from + 1, []])
  })
})

describe('the moment the mark is taken off, and on a drawing that is not marked', () => {
  it.each(RUN_AT_ONCE)('%s makes a run again once the mark is off', (_name, door) => {
    drawing('marked')
    setRunsAsFactory(true)
    useUI.setState({ toasts: [] })
    door()
    expect([run().run !== null, toasts()]).toEqual([true, []])
  })

  it.each(RUN_AT_ONCE)('%s makes its run in Build as it always did', (_name, door) => {
    drawing('not marked')
    door()
    expect([run().run !== null, toasts()]).toEqual([true, []])
  })
})
