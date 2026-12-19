// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { takeRunOff, useRun } from '../../factory/runStore'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { somethingPlays } from '../../sim/pulse'
import { useSim } from '../../sim/simStore'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setRunsAsFactory } from '../../ui/factory/picture/actions'
import { registerFactoryView } from '../../ui/factory/slots'
import { getCommand, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { cameOfDoor } from './startedTestkit'
import { press, resetApp, toasts } from './testkit'

/*
 * The key Space in AI factory on a drawing that carries the mark `factory.picture`: it starts something as on
 * every drawing and says no sentence. A run that a view put on the stage plays and pauses as on every drawing.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

const lit = () => getCommand('run.toggle')!.checked?.()
const run = () => useRun.getState()

/** Lays a drawing on the stage in AI factory, in Build, in the flat view, with nothing said yet. */
function inBuild(doc: ArchDocument): void {
  resetApp(doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null, toasts: [] })
}

/** Two shapes joined by a connector that carries work, on a drawing that carries the mark; with one loop where asked. */
function picture(loop: 'with a loop' | 'with no loop'): void {
  inBuild(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
  if (loop === 'with a loop') useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
  useDoc.getState().updateFactory({ picture: true })
}

afterEach(() => {
  vi.unstubAllGlobals()
  run().pause()
  useSim.getState().pause()
  useLoopsAlone.setState({ playing: false })
  useUI.setState({ appMode: 'basic', viewMode: '2d' })
})

describe('the key Space in AI factory on a drawing that carries the mark, with no run on the stage', () => {
  it('starts something where a connector carries work: Play is lit and no sentence is said', () => {
    picture('with no loop')
    expect(run().run).toBeNull()
    press('Space')
    expect([cameOfDoor(), lit()]).toEqual([[true, []], true])
  })

  it('starts something where the drawing shows a loop too: Play is lit and no sentence is said', () => {
    picture('with a loop')
    press('Space')
    expect([cameOfDoor(), lit()]).toEqual([[true, []], true])
  })

  it('pauses at the next Space and goes back to the start at Shift+P, and says no sentence by either', () => {
    picture('with a loop')
    press('Space')
    press('Space')
    expect([somethingPlays(), lit()]).toEqual([false, false])
    press('Space')
    press('Shift+p')
    expect([somethingPlays(), lit(), toasts()]).toEqual([false, false, []])
  })

  it('starts something in the 3D view too', () => {
    picture('with a loop')
    useUI.setState({ viewMode: '3d' })
    press('Space')
    expect([cameOfDoor(), lit()]).toEqual([[true, []], true])
  })

  it('starts something where the system asks for less motion, and says no sentence', () => {
    picture('with a loop')
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    press('Space')
    expect(cameOfDoor()).toEqual([true, []])
  })

  it('starts something with the mark taken off and with the mark set again', () => {
    picture('with no loop')
    setRunsAsFactory(true)
    useUI.setState({ toasts: [] })
    press('Space')
    expect(cameOfDoor()).toEqual([true, []])
    inBuild(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
    setRunsAsFactory(false)
    useUI.setState({ toasts: [] })
    press('Space')
    expect(cameOfDoor()).toEqual([true, []])
  })
})

describe('the key Space on a drawing that carries the mark, where a run is on the stage or the view shows one as it opens', () => {
  it('plays and pauses a run that a view put on the stage, and says nothing', () => {
    picture('with no loop')
    run().ensure()
    expect(run().run).not.toBeNull()
    press('Space')
    expect(run().playing).toBe(true)
    press('Space')
    expect([run().playing, toasts()]).toEqual([false, []])
  })

  it('leaves the press to the run’s own Play in a view that shows a run as it opens and has none', () => {
    picture('with no loop')
    const takeBack = registerFactoryView('story', { needsRun: true })
    useUI.setState({ factoryView: 'story' })
    press('Space')
    takeBack()
    expect([run().run !== null, run().playing, toasts()]).toEqual([true, true, []])
  })

  it('where the loops travel alone and a run comes onto the stage, Space pauses the loops, and the next Space plays the run', () => {
    picture('with a loop')
    useLoopsAlone.setState({ playing: true })
    run().ensure()
    expect([useLoopsAlone.getState().playing, lit(), run().run !== null, run().playing]).toEqual([true, true, true, false])
    press('Space')
    expect([useLoopsAlone.getState().playing, lit(), run().playing]).toEqual([false, false, false])
    press('Space')
    expect([useLoopsAlone.getState().playing, run().playing, toasts()]).toEqual([false, true, []])
  })
})

describe('the key Space in Basic on a drawing that carries the mark', () => {
  it('plays the data flow, makes no run and says nothing: the mark has no say there', () => {
    picture('with no loop')
    useUI.setState({ appMode: 'basic' })
    press('Space')
    expect([useSim.getState().playing, run().run, toasts()]).toEqual([true, null, []])
  })
})

describe('every example that carries the mark, in Build with no run on the stage', () => {
  it('starts something at Space and says no sentence', () => {
    const marked = SAMPLES.map(({ id }) => ({ id, doc: loadSample(id) as ArchDocument })).filter(({ doc }) => notMeantToRun(doc))
    expect(marked.length).toBeGreaterThan(0)
    for (const { id, doc } of marked) {
      inBuild(doc)
      press('Space')
      expect(cameOfDoor(), id).toEqual([true, []])
      run().pause()
      takeRunOff()
      useLoopsAlone.setState({ playing: false })
    }
  })
})
