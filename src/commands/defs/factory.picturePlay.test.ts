// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { useRun } from '../../factory/runStore'
import { LESS_MOTION_HOLDS_LOOPS } from '../../factory/words/nothingPlays'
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
import { CARD_SAYS, CARD_TITLE, PLAY_STARTS_NO_RUN } from '../../ui/factory/picture/words'
import { registerFactoryView } from '../../ui/factory/slots'
import { getCommand, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, toasts } from './testkit'

/*
 * The key Space in AI factory on a drawing that is marked as a picture, not a factory. Where no run is on the
 * stage, Play starts none: the loops that the picture shows play alone, and a picture with no loop says why
 * nothing runs. A run that a view put on the stage plays and pauses as on every drawing.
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

/** Two shapes joined by a connector that carries work, marked as a picture; with one loop where asked. */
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

describe('the key Space in AI factory on a drawing marked as a picture, with no run on the stage', () => {
  it('starts no run where a connector carries work: one sentence says why, nothing plays and Play is not lit', () => {
    picture('with no loop')
    expect(run().run).toBeNull()
    press('Space')
    expect([run().run, run().playing, somethingPlays(), lit()]).toEqual([null, false, false, false])
    expect(toasts()).toEqual([PLAY_STARTS_NO_RUN])
  })

  it('says the sentence in the words of the card, in 120 letters at the most', () => {
    expect(PLAY_STARTS_NO_RUN.startsWith(`${CARD_TITLE.slice(0, -1)}: `)).toBe(true)
    const whereStoriesPlay = CARD_SAYS.slice(CARD_SAYS.indexOf('stories play'))
    expect(PLAY_STARTS_NO_RUN.endsWith(whereStoriesPlay)).toBe(true)
    expect(PLAY_STARTS_NO_RUN.length).toBeLessThanOrEqual(120)
  })

  it('plays the loops alone where the picture shows one: Play is lit, no run is made and nothing is said', () => {
    picture('with a loop')
    press('Space')
    expect([somethingPlays(), lit(), run().run, run().playing, toasts()]).toEqual([true, true, null, false, []])
  })

  it('pauses the loops at the next Space and stops them at Shift+P, and makes no run by either', () => {
    picture('with a loop')
    press('Space')
    press('Space')
    expect([somethingPlays(), lit(), run().run]).toEqual([false, false, null])
    press('Space')
    press('Shift+p')
    expect([somethingPlays(), lit(), run().run, toasts()]).toEqual([false, false, null, []])
  })

  it('plays the loops in the 3D view too', () => {
    picture('with a loop')
    useUI.setState({ viewMode: '3d' })
    press('Space')
    expect([somethingPlays(), lit(), run().run, toasts()]).toEqual([true, true, null, []])
  })

  it('says that motion is reduced where the system asks for less motion, and plays nothing', () => {
    picture('with a loop')
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    press('Space')
    expect([somethingPlays(), run().run, toasts()]).toEqual([false, null, [LESS_MOTION_HOLDS_LOOPS]])
  })

  it('plays a run the moment the mark is taken off, and none the moment it is set again', () => {
    picture('with no loop')
    setRunsAsFactory(true)
    press('Space')
    expect([run().run !== null, run().playing]).toEqual([true, true])
    inBuild(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
    setRunsAsFactory(false)
    useUI.setState({ toasts: [] })
    press('Space')
    expect([run().run, toasts()]).toEqual([null, [PLAY_STARTS_NO_RUN]])
  })
})

describe('the key Space on a drawing marked as a picture, where a run is on the stage or the view shows one as it opens', () => {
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

  it('keeps the loops travelling when a run comes onto the stage: Space pauses the loops, and the next Space plays the run', () => {
    picture('with a loop')
    press('Space')
    run().ensure()
    expect([useLoopsAlone.getState().playing, lit(), run().run !== null, run().playing]).toEqual([true, true, true, false])
    press('Space')
    expect([useLoopsAlone.getState().playing, lit(), run().playing]).toEqual([false, false, false])
    press('Space')
    expect([useLoopsAlone.getState().playing, run().playing, toasts()]).toEqual([false, true, []])
  })
})

describe('the key Space in Basic on a drawing marked as a picture', () => {
  it('plays the data flow, makes no run and says nothing: the mark has no say there', () => {
    picture('with no loop')
    useUI.setState({ appMode: 'basic' })
    press('Space')
    expect([useSim.getState().playing, run().run, toasts()]).toEqual([true, null, []])
  })
})

describe('every example that is marked as a picture, in Build with no run on the stage', () => {
  /** Presses Space on each marked example and says what came of it: its loops played alone, or the sentence was said once. */
  function pressedOnEach(): Record<'loops' | 'sentence', string[]> {
    const came: Record<'loops' | 'sentence', string[]> = { loops: [], sentence: [] }
    for (const { id } of SAMPLES) {
      const doc = loadSample(id) as ArchDocument
      if (!notMeantToRun(doc)) continue
      inBuild(doc)
      press('Space')
      const loops = useLoopsAlone.getState().playing
      expect([run().run, run().playing, toasts()], id).toEqual([null, false, loops ? [] : [PLAY_STARTS_NO_RUN]])
      came[loops ? 'loops' : 'sentence'].push(id)
      useLoopsAlone.setState({ playing: false })
    }
    return came
  }

  it('starts no run at Space: the loops of a failed run play alone, and the ticket line of a factory folder says the sentence', () => {
    const came = pressedOnEach()
    expect(came.loops.length + came.sentence.length).toBeGreaterThan(0)
    expect(came.loops).toContain('failed-run')
    expect(came.sentence).toContain('open-factory-ticket-line')
  })
})
