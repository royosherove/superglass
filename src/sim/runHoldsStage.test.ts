// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAllCommands } from '../commands/defs/index'
import { press, resetApp } from '../commands/defs/testkit'
import { installHotkeys } from '../commands/registry'
import { factoryDoc } from '../factory/engine/testkit'
import { takeRunOff, useRun } from '../factory/runStore'
import type { RunState } from '../factory/runStore'
import type { ArchDocument } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useLoopsAlone } from './loopsPlay'
import { wouldPlayAlone } from './playsAlone'
import { runHoldsStage } from './runHoldsStage'
import { advanceFlow, clipSendsWave, endPlayingAlone, flowEngine, playAlone, waveFilmedByClip } from './simStore'
import { docOf } from './testkit'

/*
 * Which run has the stage: one that counts a step or holds a piece of work. An empty run leaves Play to the flows
 * and the loops of the drawing, as if no run stood; a run with a step, and a run whose work stays where it
 * started, keep Play for themselves, and no dot of the data flow is sent beside them.
 */

vi.mock('../export', async () => (await import('../commands/defs/standIns')).exportStandIn())
vi.mock('../persistence', async () => (await import('../commands/defs/standIns')).persistenceStandIn())
vi.mock('../scene/interaction', async () => (await import('../commands/defs/standIns')).interactionStandIn())

let uninstall = () => {}

beforeAll(() => {
  registerAllCommands()
  uninstall = installHotkeys(window)
})
afterAll(() => uninstall())

/** Two shapes that stay out of a run, joined by one connector that carries data: no piece of work would take a step, and a run of them is empty. */
const sorterAndLedger = (): ArchDocument =>
  docOf(
    [
      { id: 'sorter', label: 'Sorter', concept: 'threat-process' },
      { id: 'ledger', x: 240, label: 'Ledger', concept: 'threat-data-store' },
    ],
    [{ id: 'files', source: 'sorter', target: 'ledger' }],
  )

/** The same two on the drawing of these boxes and hand-offs, a row behind them. */
function beside(boxes: readonly string[], handOffs: readonly [string, string][]): ArchDocument {
  const doc = factoryDoc(boxes.map((id) => ({ id })), handOffs.map(([from, to]) => ({ id: `${from}-${to}`, from, to })))
  const { nodes, edges } = sorterAndLedger()
  for (const shape of Object.values(nodes)) doc.nodes[shape.id] = { ...shape, layerId: doc.groundLayerId, position: { ...shape.position, z: 400 } }
  Object.assign(doc.edges, edges)
  return doc
}

/** Beside a box that nothing joins: work comes to Mill and stays there, so a run counts no step and holds pieces of work. */
const besideAMill = (): ArchDocument => beside(['mill'], [])

/** Beside two boxes joined by a hand-off: a piece of work takes one step from Mill to Press. */
const besideAHandOff = (): ArchDocument => beside(['mill', 'press'], [['mill', 'press']])

function onStage(doc: ArchDocument): void {
  resetApp(doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null, toasts: [] })
}

/** The drawing on the stage in AI factory, with a run put there as presenting puts it. */
function presented(doc: ArchDocument): void {
  onStage(doc)
  useRun.getState().ensure()
}

const run = () => useRun.getState()
/** The steps that the run counts and the pieces of work that it holds. */
const counts = () => [run().beats > 0, (run().run?.items.length ?? 0) > 0]
const said = () => useUI.getState().toasts.map(({ message }) => message)
/** The dots on the connectors once the stage has drawn one frame. */
function dotsAfterAFrame(): number {
  advanceFlow(1 / 30, true)
  return flowEngine.packets.length
}

let clipMade = () => {}

afterEach(() => {
  clipMade()
  clipMade = () => {}
  endPlayingAlone()
  run().pause()
  takeRunOff()
  useUI.setState({ appMode: 'basic', viewMode: '2d' })
})

describe('which run has the stage', () => {
  it('is none where no run stands, and none where the run is empty: no step and no piece of work', () => {
    onStage(sorterAndLedger())
    expect([run().run, runHoldsStage()]).toEqual([null, false])
    run().ensure()
    expect([run().run !== null, counts(), runHoldsStage()]).toEqual([true, [false, false], false])
  })

  it('is the run that counts a step, and the run that holds a piece of work and counts no step, read from the state that it is handed', () => {
    presented(besideAHandOff())
    expect([counts(), runHoldsStage()]).toEqual([[true, true], true])
    presented(besideAMill())
    expect([counts(), runHoldsStage()]).toEqual([[false, true], true])
    const held = run().run!
    expect([runHoldsStage({ run: { ...held, items: [] }, beats: 0 }), runHoldsStage({ run: { ...held, items: [] }, beats: 1 }), runHoldsStage({ run: null, beats: 3 })]).toEqual([false, true, false])
  })
})

describe('a write of the run store while no dot plays alone', () => {
  it('asks nothing of the run: a stand-in that is no whole record, as rows of other folders lay one, comes and goes without a fault', () => {
    onStage(sorterAndLedger())
    const standIn = { scenario: { starts: [] } } as unknown as RunState['run']
    expect(() => useRun.setState({ run: standIn })).not.toThrow()
    expect(() => useRun.setState({ run: null })).not.toThrow()
  })
})

describe('an empty run, on two shapes that stay out of a run and one connector', () => {
  it('leaves Play to the flows: Play would play alone, and played alone it sends a dot and no run plays', () => {
    presented(sorterAndLedger())
    expect(wouldPlayAlone()).toBe(true)
    expect([playAlone(), useLoopsAlone.getState(), dotsAfterAFrame() >= 1, run().playing]).toEqual([null, { playing: true, flows: true }, true, false])
  })

  it('the key of Play leaves a dot on the connector after one frame and says no sentence; the next press takes the dots away', () => {
    presented(sorterAndLedger())
    press('Space')
    expect([dotsAfterAFrame() >= 1, said(), run().playing, run().run !== null]).toEqual([true, [], false, true])
    press('Space')
    expect([useLoopsAlone.getState().playing, flowEngine.packets.length, said()]).toEqual([false, 0, []])
  })

  it('a step key makes it, and Play then sends a dot all the same', () => {
    onStage(sorterAndLedger())
    run().stepForward()
    expect([run().run !== null, counts()]).toEqual([true, [false, false]])
    press('Space')
    expect([dotsAfterAFrame() >= 1, said(), run().playing]).toEqual([true, [], false])
  })

  it('a clip that films the wave sends it there', () => {
    presented(sorterAndLedger())
    clipMade = waveFilmedByClip()
    expect(clipSendsWave()).toBe(true)
  })

  it('coming onto the stage while the dots play, it leaves them; the run that holds work, which a step key then makes of the drawing, takes them away', () => {
    onStage(besideAMill())
    useDoc.getState().apply((draft) => void delete draft.nodes.mill)
    playAlone()
    run().ensure()
    expect([runHoldsStage(), useLoopsAlone.getState().flows, dotsAfterAFrame() >= 1]).toEqual([false, true, true])
    useDoc.getState().undo()
    run().stepForward()
    expect([counts(), runHoldsStage(), useLoopsAlone.getState().flows]).toEqual([[false, true], true, false])
  })
})

describe('a run that holds pieces of work and counts no step, on the same two shapes beside a box that nothing joins', () => {
  it('keeps Play: Play would not play alone, played alone no dot is sent, and a clip sends no wave', () => {
    presented(besideAMill())
    expect([counts(), wouldPlayAlone()]).toEqual([[false, true], false])
    clipMade = waveFilmedByClip()
    expect([playAlone(), useLoopsAlone.getState().flows, dotsAfterAFrame(), clipSendsWave()]).toEqual(['none', false, 0, false])
  })

  it('the key of Play plays the run, sends no dot and says no sentence; with no run made the same key sends a dot there', () => {
    presented(besideAMill())
    press('Space')
    expect([run().playing, useLoopsAlone.getState(), dotsAfterAFrame(), said()]).toEqual([true, { playing: false, flows: false }, 0, []])
    run().pause()
    takeRunOff()
    press('Space')
    expect([run().run, dotsAfterAFrame() >= 1]).toEqual([null, true])
  })

  it('coming onto the stage while the dots play, it takes them away', () => {
    onStage(besideAMill())
    playAlone()
    expect([useLoopsAlone.getState().flows, dotsAfterAFrame() >= 1]).toEqual([true, true])
    run().ensure()
    expect([counts(), useLoopsAlone.getState().flows]).toEqual([[false, true], false])
  })
})

describe('a run with one step, on the same two shapes beside a hand-off', () => {
  it('keeps Play: Play would not play alone, played alone no dot is sent, and a clip sends no wave', () => {
    presented(besideAHandOff())
    expect(wouldPlayAlone()).toBe(false)
    clipMade = waveFilmedByClip()
    expect([playAlone(), useLoopsAlone.getState().flows, dotsAfterAFrame(), clipSendsWave()]).toEqual(['none', false, 0, false])
  })

  it('the key of Play plays the run, sends no dot and says no sentence', () => {
    presented(besideAHandOff())
    press('Space')
    expect([run().playing, useLoopsAlone.getState(), dotsAfterAFrame(), said()]).toEqual([true, { playing: false, flows: false }, 0, []])
  })
})
