// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory/runStore'
import { flowIsAnimating, somethingPlays } from '../../sim/pulse'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { docOf } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { getCommand, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp } from './testkit'

/*
 * The key Space in AI factory on a drawing of two shapes, one loop and no connector: the loops play alone. No piece
 * of work would take a step there, so no run is made.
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

const said = () => useUI.getState().toasts.map(({ message }) => message)
const lit = () => getCommand('run.toggle')!.checked?.()

beforeEach(() => {
  resetApp(docOf([{ id: 'a' }, { id: 'b', x: 240 }]))
  useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
  useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null, toasts: [] })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useLoopsAlone.setState({ playing: false })
  useUI.setState({ appMode: 'basic', viewMode: '2d' })
})

describe('the key Space in AI factory on two shapes with one loop and no connector', () => {
  it('plays the loops alone: Play is lit, the stage keeps drawing, no run is made and nothing is said', () => {
    const steps = useDoc.getState().past.length
    press('Space')
    expect([somethingPlays(), lit(), flowIsAnimating()]).toEqual([true, true, true])
    expect([useRun.getState().run, useRun.getState().playing, said()]).toEqual([null, false, []])
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  it('pauses at the next Space and plays again at the one after', () => {
    press('Space')
    press('Space')
    expect([somethingPlays(), lit(), flowIsAnimating()]).toEqual([false, false, false])
    press('Space')
    expect(somethingPlays()).toBe(true)
    expect(useRun.getState().run).toBeNull()
  })

  it('stops at Shift+P, and makes no run by that', () => {
    press('Space')
    press('Shift+p')
    expect([somethingPlays(), lit(), useRun.getState().run, said()]).toEqual([false, false, null, []])
  })

  it('plays the loops in the 3D view too, and through a turn of the view: no run is made and nothing is said', () => {
    useUI.setState({ viewMode: '3d' })
    press('Space')
    expect([somethingPlays(), lit(), useRun.getState().run, said()]).toEqual([true, true, null, []])
    useUI.getState().setViewMode('2d')
    expect([somethingPlays(), lit(), useRun.getState().run, said()]).toEqual([true, true, null, []])
    useUI.getState().setViewMode('3d')
    expect([somethingPlays(), lit(), useRun.getState().run, said()]).toEqual([true, true, null, []])
    press('Space')
    expect([somethingPlays(), lit()]).toEqual([false, false])
  })

  it('says that motion is reduced where the system asks for less motion, and plays nothing', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    press('Space')
    expect([somethingPlays(), useRun.getState().run, said()]).toEqual([false, null, ['Motion is reduced on this computer, so nothing travels round a loop.']])
  })

  it('leaves a drawing with no loop to the run’s own Play, and the loops alone do not play', () => {
    resetApp(docOf([{ id: 'a' }, { id: 'b', x: 240 }]))
    useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', toasts: [] })
    press('Space')
    expect(useLoopsAlone.getState().playing).toBe(false)
  })

  it('plays the run as before where a connector carries work, with the loop there too', () => {
    resetApp(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', toasts: [] })
    press('Space')
    expect([useLoopsAlone.getState().playing, useRun.getState().run !== null]).toEqual([false, true])
    useRun.getState().pause()
  })
})
