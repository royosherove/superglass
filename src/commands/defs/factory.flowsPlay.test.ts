// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest'
import { takeRunOff, useRun } from '../../factory/runStore'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'
import { ARRIVE_MS, noteDocumentChange, resetLiveChanges } from '../../scene/liveChanges'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { flowIsAnimating, somethingPlays } from '../../sim/pulse'
import { flowStandsDown } from '../../sim/runtime'
import { advanceFlow, flowEngine, useSim, WAVE_BOUND_SECONDS } from '../../sim/simStore'
import { docOf, snapshot } from '../../sim/testkit'
import { useDoc } from '../../store/docStore'
import { setBreakpoints } from '../../store/runDebug'
import { useUI } from '../../store/uiStore'
import { getCommand, installHotkeys } from '../registry'
import { registerAllCommands } from './index'
import { press, resetApp, toasts } from './testkit'

/*
 * The key Space in AI factory where no piece of work would take a step and a connector carries data: the flows
 * of the drawing play alone with no run made, as one wave of dots that ends by itself; a Sankey plays as Basic
 * plays it. The run that Basic keeps is set aside for as long as they play and is put back as it was.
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
/** Seconds after which the one dot of the wave is still on the connector of `boxAndDatabase`. */
const ON_ITS_WAY = 0.2
/** Seconds after which that wave is over: the dot has arrived and the pulse of its arrival has faded. */
const WAVE_PASSED = 3
const lit = () => getCommand('run.toggle')!.checked?.()
const run = () => useRun.getState()
/** The dots of the data flow that the stage would draw now: none while the flow stands down. */
const dots = () => (flowStandsDown() ? 0 : flowEngine.packets.length)
/** The engine's whole run as it stands: the packets and where they are, every count, and what the readout says. */
const flowRun = () => ({ packets: snapshot(flowEngine.packets), stats: flowEngine.stats, dwelling: [...flowEngine.dwelling()], readout: useSim.getState().stats })

/** What the scene's clock does while it is mounted: one call a frame, for this many seconds. */
function frames(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) advanceFlow(FRAME, true)
}

/**
 * A box that uses a database: the connector is a resource in use, which hands no work on, so no piece of work
 * would take a step; data flows along it all the same. With one loop where asked.
 */
function boxAndDatabase(loop: 'with a loop' | 'with no loop' = 'with no loop'): ArchDocument {
  const doc = docOf(
    [
      { id: 'box', label: 'Box', sim: { rate: 4 } },
      { id: 'data', x: 240, label: 'Database' },
    ],
    [{ id: 'uses', source: 'box', target: 'data' }],
  )
  doc.edges.uses.factory = { role: 'uses' }
  resetApp(doc)
  if (loop === 'with a loop') useDoc.getState().addHomeLoop({ home: 'box', end: 'data' })
  return useDoc.getState().doc
}

/** Lays the drawing on the stage in the interface named, in the flat view, with nothing said yet. */
function onStage(appMode: 'factory' | 'basic'): void {
  useUI.setState({ appMode, factoryView: 'build', viewMode: '2d', shownNodeIds: null, toasts: [] })
}

/** Plays Basic's data flow for two seconds and pauses it: the run that Basic keeps, with packets on the connector. */
function basicPlayedAndPaused(): void {
  onStage('basic')
  useSim.getState().play()
  frames(2)
  useSim.getState().pause()
}

afterEach(() => {
  vi.unstubAllGlobals()
  if (lit()) press('Space')
  run().pause()
  takeRunOff()
  useLoopsAlone.setState({ playing: false })
  useUI.setState({ appMode: 'basic', viewMode: '2d' })
  useSim.getState().stop()
})

describe('the run that Basic keeps, where the flows played alone in AI factory meanwhile', () => {
  it('is as it was once they end: paused, with every packet where it stood and every count', () => {
    boxAndDatabase()
    basicPlayedAndPaused()
    const kept = flowRun()
    expect(kept.packets.length).toBeGreaterThan(1)
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    expect(flowRun()).not.toEqual(kept)
    press('Space')
    expect(flowRun()).toEqual(kept)
    onStage('basic')
    expect([flowRun(), useSim.getState().playing]).toEqual([kept, false])
  })

  it('is as it was when Basic comes back while they still play', () => {
    boxAndDatabase()
    basicPlayedAndPaused()
    const kept = flowRun()
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    onStage('basic')
    expect([flowRun(), useSim.getState().playing, useLoopsAlone.getState().playing]).toEqual([kept, false, false])
  })

  it('goes on as it would have gone on with no flows played in between', () => {
    const playedOn = (between: () => void) => {
      boxAndDatabase()
      basicPlayedAndPaused()
      between()
      onStage('basic')
      useSim.getState().play()
      frames(1.5)
      useSim.getState().pause()
      const { packets, stats } = flowRun()
      useSim.getState().stop()
      return { packets, stats }
    }
    const straight = playedOn(() => {})
    const withFlowsBetween = playedOn(() => {
      onStage('factory')
      press('Space')
      frames(ON_ITS_WAY)
      press('Space')
    })
    expect(withFlowsBetween).toEqual(straight)
  })

  it('is still nothing where Basic had played nothing', () => {
    boxAndDatabase()
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    press('Space')
    expect([flowEngine.pristine, useSim.getState().playing]).toEqual([true, false])
  })
})

describe('the key Space in AI factory where no piece of work would take a step and a connector carries', () => {
  it('sends dots along the connector: Play is lit, the stage keeps drawing, no run is made, nothing is said, nothing can be undone', () => {
    boxAndDatabase()
    onStage('factory')
    const steps = useDoc.getState().past.length
    press('Space')
    frames(ON_ITS_WAY)
    expect(dots()).toBeGreaterThan(0)
    expect([somethingPlays(), lit(), flowIsAnimating()]).toEqual([true, true, true])
    expect([run().run, run().playing, toasts()]).toEqual([null, false, []])
    expect(useDoc.getState().past).toHaveLength(steps)
  })

  /** Two shapes that stay out of a run and a connector between them that is half drawn in; the answer lets it stand. */
  function connectorHalfDrawn(): { stands: () => void } {
    const CAME = 80_000
    const now = vi.spyOn(performance, 'now').mockReturnValue(CAME)
    onTestFinished(() => {
      now.mockRestore()
      resetLiveChanges()
    })
    resetApp(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }]))
    onStage('factory')
    const before = useDoc.getState().doc
    useDoc.getState().addEdge({ source: 'kiln', target: 'shelf' })
    noteDocumentChange(before, useDoc.getState().doc, { now: CAME, animate: true })
    now.mockReturnValue(CAME + ARRIVE_MS / 2)
    return { stands: () => void now.mockReturnValue(CAME + ARRIVE_MS + 1) }
  }

  it('pressed while the connector between two shapes that stay out of a run still draws itself in, is kept: Play is lit at once, no run is made, nothing is said, no dot leaves while the connector draws itself in, and the dot leaves in the first frame in which the connector stands', () => {
    const connector = connectorHalfDrawn()
    press('Space')
    frames(ON_ITS_WAY)
    expect([lit(), dots(), run().run, toasts()]).toEqual([true, 0, null, []])
    connector.stands()
    advanceFlow(FRAME, true)
    expect([lit(), dots(), run().run, toasts()]).toEqual([true, 1, null, []])
  })

  it('pressed a second time while that connector still draws itself in, takes the kept press back: Play is dark, and no dot leaves once the connector stands', () => {
    const connector = connectorHalfDrawn()
    press('Space')
    press('Space')
    expect(lit()).toBe(false)
    connector.stands()
    frames(ON_ITS_WAY)
    expect([lit(), dots(), run().run, toasts()]).toEqual([false, 0, null, []])
  })

  it('keeps the press through a change of the drawing that leaves the connector: a shape that comes meanwhile takes nothing back', () => {
    const connector = connectorHalfDrawn()
    press('Space')
    useDoc.getState().addNode({ layerId: useDoc.getState().doc.layers[0].id, x: 480, label: 'Crate', concept: 'threat-data-store' })
    expect(lit()).toBe(true)
    connector.stands()
    advanceFlow(FRAME, true)
    expect([lit(), dots()]).toEqual([true, 1])
  })

  it('takes the kept press back where the connector leaves before it stands: Play is dark and nothing is said', () => {
    connectorHalfDrawn()
    press('Space')
    useDoc.getState().undo()
    frames(ON_ITS_WAY)
    expect([lit(), dots(), somethingPlays(), toasts()]).toEqual([false, 0, false, []])
  })

  it('takes the dots away at the next Space, and plays them from the start at the one after', () => {
    boxAndDatabase()
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    press('Space')
    expect([dots(), somethingPlays(), lit(), flowIsAnimating()]).toEqual([0, false, false, false])
    press('Space')
    expect([somethingPlays(), lit(), flowEngine.stats.time]).toEqual([true, true, 0])
    frames(ON_ITS_WAY)
    expect(dots()).toBeGreaterThan(0)
    expect([run().run, toasts()]).toEqual([null, []])
  })

  it('takes them away at Shift+P, and makes no run by that', () => {
    boxAndDatabase()
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    press('Shift+p')
    expect([dots(), somethingPlays(), lit(), run().run, toasts()]).toEqual([0, false, false, null, []])
  })

  it('plays them in the 3D view too, and through a turn of the view', () => {
    boxAndDatabase()
    onStage('factory')
    useUI.setState({ viewMode: '3d' })
    press('Space')
    frames(ON_ITS_WAY / 2)
    useUI.getState().setViewMode('2d')
    frames(ON_ITS_WAY / 2)
    expect(dots()).toBeGreaterThan(0)
    expect([somethingPlays(), lit(), run().run, toasts()]).toEqual([true, true, null, []])
  })

  it('plays them together with the loops where the drawing shows a loop', () => {
    boxAndDatabase('with a loop')
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    expect(dots()).toBeGreaterThan(0)
    expect([somethingPlays(), lit(), run().run, toasts()]).toEqual([true, true, null, []])
    press('Space')
    expect([dots(), somethingPlays(), lit()]).toEqual([0, false, false])
  })

  it('plays them where the system asks for less motion, as Basic does, and says nothing', () => {
    boxAndDatabase('with a loop')
    onStage('factory')
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    press('Space')
    frames(ON_ITS_WAY)
    expect(dots()).toBeGreaterThan(0)
    expect([lit(), run().run, toasts()]).toEqual([true, null, []])
  })

  it('does not stop them at a shape that has a breakpoint: no run is there to stop, and the arrival fades as always', () => {
    const doc = boxAndDatabase()
    onStage('factory')
    setBreakpoints(doc, ['data'], true)
    press('Space')
    for (let frame = 0; flowEngine.stats.delivered === 0 && frame < 120; frame++) advanceFlow(FRAME, true)
    setBreakpoints(doc, ['data'], false)
    expect([flowEngine.stats.delivered, somethingPlays(), lit()]).toEqual([1, true, true])
  })

  it('takes them away when a run comes onto the stage, and the next Space plays that run', () => {
    boxAndDatabase()
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    run().ensure()
    expect([dots(), lit(), run().playing]).toEqual([0, false, false])
    press('Space')
    frames(ON_ITS_WAY)
    expect([dots(), flowEngine.pristine, run().playing, toasts()]).toEqual([0, true, true, []])
  })

  it('takes them away when another drawing is opened', () => {
    boxAndDatabase()
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    useDoc.getState().setDocument(docOf([{ id: 'other' }]))
    expect([dots(), somethingPlays(), lit(), flowEngine.pristine, useSim.getState().stats.inFlight]).toEqual([0, false, false, true, 0])
  })
})

describe('the wave of dots in AI factory', () => {
  it('ends by itself once the connector has carried its dot: Play goes dark, nothing is said, and the next Space plays it again', () => {
    boxAndDatabase()
    onStage('factory')
    press('Space')
    frames(WAVE_PASSED)
    expect([dots(), somethingPlays(), lit(), flowIsAnimating()]).toEqual([0, false, false, false])
    expect([run().run, toasts(), flowEngine.pristine]).toEqual([null, [], true])
    press('Space')
    frames(ON_ITS_WAY)
    expect([dots(), lit(), flowEngine.stats.emitted]).toEqual([1, true, 1])
  })

  it('leaves the run that Basic keeps as it was when it ends by itself', () => {
    boxAndDatabase()
    basicPlayedAndPaused()
    const kept = flowRun()
    onStage('factory')
    press('Space')
    frames(WAVE_PASSED)
    expect([flowRun(), lit()]).toEqual([kept, false])
  })

  it('lets a loop travel on when the dots have left: Play stays lit until the next Space', () => {
    boxAndDatabase('with a loop')
    onStage('factory')
    press('Space')
    frames(WAVE_PASSED)
    expect([dots(), useLoopsAlone.getState(), lit()]).toEqual([0, { playing: true, flows: false }, true])
    press('Space')
    expect([somethingPlays(), lit()]).toEqual([false, false])
  })

  it('ends where the system asks for less motion too: the loops are held, so Play goes dark', () => {
    boxAndDatabase('with a loop')
    onStage('factory')
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    press('Space')
    frames(WAVE_PASSED)
    expect([dots(), lit(), toasts()]).toEqual([0, false, []])
  })
})

describe('the dots that play alone in AI factory where a band of a Sankey plays', () => {
  it('are the dots that Basic plays on the same drawing, by its amounts, on and on: the same packets at the same places', () => {
    /** The Sankey example with its bands as resources in use, so that no piece of work would take a step. */
    const sankey = (): void => {
      const doc = loadSample('household-budget') as ArchDocument
      for (const edge of Object.values(doc.edges)) edge.factory = { role: 'uses' }
      resetApp(doc)
    }
    sankey()
    onStage('basic')
    useSim.getState().play()
    frames(4)
    const { packets, stats } = flowRun()
    useSim.getState().stop()
    sankey()
    onStage('factory')
    press('Space')
    frames(4)
    expect(packets.length).toBeGreaterThan(3)
    expect([run().run, useLoopsAlone.getState().flows]).toEqual([null, true])
    expect({ packets: flowRun().packets, stats: flowRun().stats }).toEqual({ packets, stats })
    frames(WAVE_BOUND_SECONDS)
    expect([dots() > 3, lit(), useLoopsAlone.getState().flows]).toEqual([true, true, true])
  })
})

describe('the key Space in AI factory where a piece of work would take a step', () => {
  it('plays the run as before: no dot of the data flow moves', () => {
    resetApp(docOf([{ id: 'a' }, { id: 'b', x: 240 }], [{ id: 'ab', source: 'a', target: 'b' }]))
    onStage('factory')
    press('Space')
    frames(ON_ITS_WAY)
    expect([dots(), flowEngine.pristine, run().run !== null, run().playing]).toEqual([0, true, true, true])
  })
})
