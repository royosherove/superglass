// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { takeRunOff, useRun } from '../../factory/runStore'
import type { ArchDocument } from '../../model/types'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { clearAllBreakpoints, setBreakpoints } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { startViewLifecycle } from '../../ui/factory/lifecycle'
import { TO_BREAKPOINT } from '../../ui/breakpoints/ids'
import { setRunsAsFactory } from '../../ui/factory/picture/actions'
import { A_PICTURE_PLAYS_IN_STORY } from '../../ui/factory/picture/words'
import { registerFactoryView } from '../../ui/factory/slots'
import { getCommand, installHotkeys, runCommand } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, toasts } from './testkit'

/*
 * The doors of a run other than Space, on a drawing that is marked as a picture, not a factory: the step keys,
 * Page Down and Page Up, work sent by hand, a run with other chances, a path kept as a story and the next breakpoint. In Build and in
 * Phases, with no run on the stage, none of them makes one and one sentence says where the stories play. A run
 * that a view put on the stage is stepped as on every drawing.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const SENTENCE = `${A_PICTURE_PLAYS_IN_STORY}.`
/** Each door, by what a person calls it: a key as they press it, or a command of the list. */
const DOORS: ReadonlyArray<readonly [string, () => void]> = [
  ['the key of "Next step"', () => press("'")],
  ['the key of "Previous step"', () => press(';')],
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

describe('on a drawing marked as a picture, with no run on the stage', () => {
  it.each(DOORS)('%s makes no run in Build and says in one sentence where its stories play', (_name, door) => {
    drawing('marked')
    door()
    expect([run().run, run().playing, toasts()]).toEqual([null, false, [SENTENCE]])
  })

  it.each(DOORS)('%s makes no run in Phases either', async (_name, door) => {
    drawing('marked')
    await open('phases')
    door()
    expect([run().run, toasts()]).toEqual([null, [SENTENCE]])
  })

  it('says the sentence once for a key that is held and for a second press, while it still stands', () => {
    drawing('marked')
    press("'")
    press("'")
    press('PageDown')
    expect(toasts()).toEqual([SENTENCE])
  })

  it('says the sentence with its full stop, in 120 letters at the most', () => {
    expect(SENTENCE.endsWith('Story.')).toBe(true)
    expect(SENTENCE.length).toBeLessThanOrEqual(120)
  })
})

describe('on a drawing marked as a picture, where a run stands', () => {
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

  it('back in Build the run is gone, and the key of "Next step" says the sentence again', async () => {
    drawing('marked')
    await open('story')
    await open('build')
    expect(run().run).toBeNull()
    press("'")
    expect([run().run, toasts()]).toEqual([null, [SENTENCE]])
  })
})

describe('the moment the mark is taken off, and on a drawing that is not marked', () => {
  it.each(DOORS.slice(0, 5))('%s makes a run again once the mark is off', (_name, door) => {
    drawing('marked')
    setRunsAsFactory(true)
    useUI.setState({ toasts: [] })
    door()
    expect([run().run !== null, toasts()]).toEqual([true, []])
  })

  it.each(DOORS.slice(0, 5))('%s makes its run in Build as it always did', (_name, door) => {
    drawing('not marked')
    door()
    expect([run().run !== null, toasts()]).toEqual([true, []])
  })
})
