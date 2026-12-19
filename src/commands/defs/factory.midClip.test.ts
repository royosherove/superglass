// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { directFlow, endsShort, takesWave, waveAgain } from '../../export/video'
import { takeRunOff, useRun } from '../../factory/runStore'
import { VIDEO_ENDS_HERE, VIDEO_GOES_ON } from '../../factory/words/midClip'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { flowStandsDown } from '../../sim/runtime'
import { advanceFlow, clipSendsWave, flowEngine, useSim } from '../../sim/simStore'
import { docOf } from '../../sim/testkit'
import { useUI } from '../../store/uiStore'
import { getCommand, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, toasts } from './testkit'

/*
 * The keys of the run bar in AI factory while a video of the tab films the flows of the drawing as a wave: Pause
 * and Back to the start end the video there, Play lets it go on, and one sentence says which.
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

const FRAME = 1 / 60
/** Seconds after which the one dot of the wave is still on the connector. */
const ON_ITS_WAY = 0.2
const lit = () => getCommand('run.toggle')!.checked?.()
const run = () => useRun.getState()
/** The dots of the data flow that the stage would draw now: none while the flow stands down. */
const dots = () => (flowStandsDown() ? 0 : flowEngine.packets.length)

/** A box that uses a database, in AI factory: no piece of work would take a step, and data flows along the connector. */
function boxAndDatabase(): void {
  const doc = docOf(
    [
      { id: 'box', label: 'Box', sim: { rate: 4 } },
      { id: 'data', x: 240, label: 'Database' },
    ],
    [{ id: 'uses', source: 'box', target: 'data' }],
  )
  doc.edges.uses.factory = { role: 'uses' }
  resetApp(doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null, toasts: [] })
}

/** The way back of the clip that is being filmed, taken where a row leaves one unmade. */
let made = () => {}

/** Begins a clip that films the wave, as the recorder does. */
function clipBegins(): void {
  const restore: Array<() => void> = []
  directFlow(true, restore)
  expect(takesWave(true, restore)).toBe(true)
  made = () => {
    for (const step of restore.splice(0).reverse()) step()
  }
}

/** The frames of the clip from `first` on, as the recorder steps them: the frame before which it ended short, or null where it filmed them all. */
function film(seconds: number, first: number): number | null {
  for (let index = first; index < first + Math.round(seconds / FRAME); index++) {
    if (endsShort(true, index)) return index
    waveAgain()
    advanceFlow(FRAME, true)
  }
  return null
}

afterEach(() => {
  made()
  if (lit()) press('Space')
  run().pause()
  takeRunOff()
  useLoopsAlone.setState({ playing: false })
  useUI.setState({ appMode: 'basic', viewMode: '2d' })
  useSim.getState().stop()
})

describe('the run bar while a video films the flows of the drawing as a wave', () => {
  it('Pause ends the video there: nothing plays, Play is not lit, the wave is not sent again, and one sentence says so', () => {
    boxAndDatabase()
    clipBegins()
    expect([film(ON_ITS_WAY, 0), lit(), dots(), clipSendsWave()]).toEqual([null, true, 1, true])
    press('Space')
    expect([lit(), dots(), clipSendsWave(), toasts()]).toEqual([false, 0, false, [VIDEO_ENDS_HERE]])
    expect([film(1, 12), lit(), dots()]).toEqual([12, false, 0])
    made()
    expect([lit(), dots(), run().run, toasts()]).toEqual([false, 0, null, [VIDEO_ENDS_HERE]])
  })

  it('Back to the start ends the video there as it ends the wave where none is filmed: the same sentence, and no run is made', () => {
    boxAndDatabase()
    clipBegins()
    film(ON_ITS_WAY, 0)
    press('Shift+P')
    expect([lit(), dots(), clipSendsWave(), run().run, toasts()]).toEqual([false, 0, false, null, [VIDEO_ENDS_HERE]])
    expect(film(1, 12)).toBe(12)
  })

  it('films one frame at the least where the pause comes before the first', () => {
    boxAndDatabase()
    clipBegins()
    press('Space')
    expect([film(1, 0), lit(), dots()]).toEqual([1, false, 0])
  })

  it('Play of a run that came onto the stage in mid clip plays it as always and says that the video goes on, which sends no wave beside the run', () => {
    boxAndDatabase()
    clipBegins()
    film(ON_ITS_WAY, 0)
    run().ensure()
    expect([run().run === null, lit(), dots(), clipSendsWave()]).toEqual([false, false, 0, false])
    press('Space')
    expect([run().playing, toasts()]).toEqual([true, [VIDEO_GOES_ON]])
    expect([film(0.5, 12), dots()]).toEqual([null, 0])
  })

  it('says nothing of a video where none is filmed: before one, and once it is made', () => {
    boxAndDatabase()
    press('Space')
    press('Space')
    press('Shift+P')
    clipBegins()
    film(ON_ITS_WAY, 0)
    made()
    press('Space')
    press('Space')
    press('Shift+P')
    expect([lit(), toasts()]).toEqual([false, []])
  })

  it('keeps each sentence within the status line, with no key in it', () => {
    for (const sentence of [VIDEO_ENDS_HERE, VIDEO_GOES_ON]) expect(sentence.length).toBeLessThanOrEqual(120)
  })
})
