// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { takeRunOff, useRun } from '../../factory/runStore'
import type { ArchDocument } from '../../model/types'
import { notMeantToRun } from '../../model/notMeantToRun'
import { loadSample, SAMPLES } from '../../samples'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { FactoryView } from '../../store/uiStore'
import { startViewLifecycle } from '../../ui/factory/lifecycle'
import { setRunsAsFactory } from '../../ui/factory/picture/actions'
import { STEP_INTO, STEP_OVER } from '../../ui/runDebug/ids'
import { registerFactoryView } from '../../ui/factory/slots'
import { commandUnavailable } from '../meta'
import { allCommands, installHotkeys, isEnabled, shortcutLabel } from '../registry'
import { registerAllCommands } from './index'
import { cameOfDoor } from './startedTestkit'
import { press, resetApp, toasts } from './testkit'

/*
 * A drawing that carries the mark `factory.picture`, in the views that wait for the first press of Play (Build and
 * Phases): a run that Story put on the stage stays there as on every drawing, the key Space plays it, and the
 * commands that wait for a run send a person to Play.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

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

/** Two shapes joined by a connector that carries work, in Build. */
function drawing(mark: 'marked' | 'not marked'): void {
  inBuild(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
  if (mark === 'marked') useDoc.getState().updateFactory({ picture: true })
}

/** Opens a view as a press on its tab does. */
const open = (view: FactoryView) => useUI.getState().setFactoryView(view)

beforeEach(async () => {
  // Build and Phases wait for the first press of Play; Story shows a run as it opens.
  takeBack = [registerFactoryView('build', { part: 'lead' }), registerFactoryView('phases', { part: 'lead' }), registerFactoryView('story', { part: 'lead', needsRun: true })]
  takeBack.push(startViewLifecycle())
  await Promise.resolve()
})

afterEach(() => {
  run().pause()
  takeRunOff()
  useLoopsAlone.setState({ playing: false })
  for (const take of takeBack.reverse()) take()
  useUI.setState({ appMode: 'basic', factoryView: 'build', viewMode: '2d' })
})

describe('the key Space back in Build or Phases, after Story put a run on the stage', () => {
  it.each(['build', 'phases'] as const)('starts something on a drawing that carries the mark and says no sentence, in %s', (view) => {
    drawing('marked')
    open('story')
    expect(run().run).not.toBeNull()
    open(view)
    press('Space')
    expect(cameOfDoor()).toEqual([true, []])
  })

  it('plays the story again from Story, where a run stands once more', () => {
    drawing('marked')
    open('story')
    open('build')
    open('story')
    press('Space')
    expect([run().run !== null, run().playing, toasts()]).toEqual([true, true, []])
  })

  it('plays the run that stands on a drawing that is not marked', () => {
    drawing('not marked')
    open('story')
    open('build')
    expect(run().run).not.toBeNull()
    press('Space')
    expect([run().playing, toasts()]).toEqual([true, []])
  })
})

/** The steps that go on, as "Next step" does. */
const GO_ON = [STEP_OVER, STEP_INTO]

/** What every greyed command says now, by its id. */
function greyedSay(): Map<string, string> {
  const said = new Map<string, string>()
  for (const command of allCommands()) {
    const why = command.hidden || isEnabled(command) ? undefined : commandUnavailable(command.id)
    if (why !== undefined) said.set(command.id, why)
  }
  return said
}

/** The ids of the greyed commands that send a person to Play: by its word, or by its key. */
function sendToPlay(said: Map<string, string>): string[] {
  const key = shortcutLabel('run.toggle')!
  return [...said].filter(([, why]) => /\bPlay\b/.test(why) || why.includes(`(${key})`) || why.includes(`press ${key}`)).map(([id]) => id)
}

describe('the commands that wait for a run, in Build with no run on the stage', () => {
  /** The commands that send a person to Play on a drawing that runs, with what each says there. */
  function waitingForPlay(): Map<string, string> {
    drawing('not marked')
    const said = greyedSay()
    return new Map(sendToPlay(said).map((id) => [id, said.get(id)!]))
  }

  it.each(['build', 'phases'] as const)('send a person to Play on a drawing that carries the mark, to the letter as on one that does not, in %s', (view) => {
    const before = waitingForPlay()
    expect([...before.keys()]).toEqual(expect.arrayContaining(['run.keep', 'run.save', 'run.follow', 'factory.waits.next', 'factory.waits.previous', ...GO_ON]))
    drawing('marked')
    open(view)
    const said = greyedSay()
    for (const [id, was] of before) expect(said.get(id), id).toBe(was)
  })

  it('name the key of Play again, to the letter, the moment the mark is taken off', () => {
    const before = waitingForPlay()
    drawing('marked')
    setRunsAsFactory(true)
    const said = greyedSay()
    for (const [id, was] of before) expect(said.get(id), id).toBe(was)
  })
})

describe('every example that carries the mark, in Build with no run on the stage', () => {
  it('greys the commands that send a person to Play as it does with the mark taken off, in the same words', () => {
    const marked = SAMPLES.map(({ id }) => ({ id, doc: loadSample(id) as ArchDocument })).filter(({ doc }) => notMeantToRun(doc))
    expect(marked.length).toBeGreaterThan(0)
    for (const { id, doc } of marked) {
      inBuild(doc)
      const said = greyedSay()
      const toPlay = sendToPlay(said).map((command) => [command, said.get(command)])
      expect(toPlay.length, id).toBeGreaterThan(0)
      setRunsAsFactory(true)
      const without = greyedSay()
      expect(toPlay, id).toEqual(sendToPlay(without).map((command) => [command, without.get(command)]))
    }
  })
})
