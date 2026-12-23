// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetApp } from '../commands/defs/testkit'
import { takeRunOff, useRun } from '../factory/runStore'
import { factoryDoc } from '../factory/engine/testkit'
import type { ArchDocument } from '../model/types'
import { ARRIVE_MS, edgeArrival, noteDocumentChange, resetLiveChanges } from '../scene/liveChanges'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { useLoopsAlone } from './loopsPlay'
import { flowsWouldPlay, wouldPlayAlone } from './playsAlone'
import { advanceFlow, endPlayingAlone, flowEngine, playAlone, syncFlowTopology, useSim, WAVE_BOUND_SECONDS, waveUnderWay } from './simStore'
import { docOf } from './testkit'

/*
 * What would play alone in AI factory, asked before Play is pressed: the flows where a connector carries data,
 * the loops where one would travel, and neither where a run is on the stage or a piece of work would take a step.
 */

/** A box that uses a database: a resource in use hands no work on, and data flows along it. */
function boxAndDatabase(): ArchDocument {
  const doc = docOf(
    [
      { id: 'box', label: 'Box', sim: { rate: 4 } },
      { id: 'data', x: 240, label: 'Database' },
    ],
    [{ id: 'uses', source: 'box', target: 'data' }],
  )
  doc.edges.uses.factory = { role: 'uses' }
  return doc
}

const onStage = (doc: ArchDocument): void => {
  resetApp(doc)
  useUI.setState({ appMode: 'factory', factoryView: 'build', viewMode: '2d', shownNodeIds: null })
}

beforeEach(() => onStage(boxAndDatabase()))

afterEach(() => {
  vi.unstubAllGlobals()
  endPlayingAlone()
  useRun.getState().pause()
  takeRunOff()
})

describe('whether the flows would play', () => {
  it('is yes where a shape sends along a connector that carries data', () => {
    expect(flowsWouldPlay()).toBe(true)
  })

  it('is no with no connector, with a connector whose data flow is off, and while the shape at one end is not shown', () => {
    const none = boxAndDatabase()
    delete none.edges.uses
    onStage(none)
    expect(flowsWouldPlay()).toBe(false)
    const off = boxAndDatabase()
    off.edges.uses.flow = { ...off.edges.uses.flow, enabled: false }
    onStage(off)
    expect(flowsWouldPlay()).toBe(false)
    onStage(boxAndDatabase())
    useUI.setState({ shownNodeIds: ['box'] })
    expect(flowsWouldPlay()).toBe(false)
    useUI.setState({ shownNodeIds: null })
    expect(flowsWouldPlay()).toBe(true)
  })
})

describe('whether Play would play alone, with no run made', () => {
  it('is yes on a box that uses a database, and on two shapes with a loop and no connector', () => {
    expect(wouldPlayAlone()).toBe(true)
    onStage(factoryDoc([{ id: 'a' }, { id: 'b' }], []))
    expect(wouldPlayAlone()).toBe(false)
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    expect(wouldPlayAlone()).toBe(true)
  })

  it('is no where the loops are all there is and less motion holds them', () => {
    onStage(factoryDoc([{ id: 'a' }, { id: 'b' }], []))
    useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion') }))
    expect(wouldPlayAlone()).toBe(false)
  })

  it('is no where a piece of work would take a step: Play makes a run there', () => {
    onStage(factoryDoc([{ id: 'a' }, { id: 'b' }], [{ id: 'a-b', from: 'a', to: 'b' }]))
    expect(wouldPlayAlone()).toBe(false)
  })

  it('is no while a run is on the stage, which Play then plays', () => {
    useRun.getState().stepForward()
    expect(useRun.getState().run).not.toBeNull()
    expect(wouldPlayAlone()).toBe(false)
    takeRunOff()
    expect(wouldPlayAlone()).toBe(true)
  })
})

describe('what is asked while a connector still draws itself in', () => {
  /** The moment the connector comes, in the clock of the stage. */
  const CAME = 90_000
  const MOMENTS = [CAME, CAME + ARRIVE_MS / 2, CAME + ARRIVE_MS + 1]

  afterEach(() => {
    resetLiveChanges()
    vi.restoreAllMocks()
  })

  /**
   * A kiln and a shelf that stay out of a run, and a connector that comes between them by a change that is no
   * drag, noted as the app notes it. What the two questions answer at the moment it comes, in the middle of its
   * arrival and after it, with how far the connector has drawn itself at each.
   */
  function askedWhileItComes(flow: 'data flows' | 'data flow off', stage: () => void = () => {}): { drawn: boolean[]; flows: boolean[]; alone: boolean[] } {
    const now = vi.spyOn(performance, 'now').mockReturnValue(CAME)
    onStage(docOf([{ id: 'kiln', concept: 'threat-process' }, { id: 'shelf', x: 240, concept: 'threat-data-store' }]))
    stage()
    const before = useDoc.getState().doc
    const fires = useDoc.getState().addEdge({ source: 'kiln', target: 'shelf', ...(flow === 'data flow off' ? { flow: { enabled: false } } : {}) })!
    noteDocumentChange(before, useDoc.getState().doc, { now: CAME, animate: true })
    const asked = MOMENTS.map((moment) => {
      now.mockReturnValue(moment)
      return [edgeArrival(fires) >= 1, flowsWouldPlay(), wouldPlayAlone()]
    })
    return { drawn: asked.map((at) => at[0]), flows: asked.map((at) => at[1]), alone: asked.map((at) => at[2]) }
  }

  it('the flows would play, and Play would play alone, from the moment the connector comes: the answer is the one that holds once it stands', () => {
    expect(askedWhileItComes('data flows')).toEqual({ drawn: [false, false, true], flows: [true, true, true], alone: [true, true, true] })
  })

  it('a connector that comes on a hidden layer, with its data flow off, or with the shape at one end not among those shown plays nothing, at no moment of its arrival', () => {
    const NO = { drawn: [false, false, true], flows: [false, false, false], alone: [false, false, false] }
    expect(askedWhileItComes('data flows', () => useDoc.getState().updateLayer(useDoc.getState().doc.layers[0].id, { visible: false })), 'a hidden layer').toEqual(NO)
    expect(askedWhileItComes('data flow off'), 'its data flow off').toEqual(NO)
    expect(askedWhileItComes('data flows', () => useUI.setState({ shownNodeIds: ['kiln'] })), 'one end not shown').toEqual(NO)
  })
})

describe('what plays alone ends when nothing is left that could play', () => {
  const alone = () => ({ ...useLoopsAlone.getState(), dots: useSim.getState().playing })
  const ENDED = { playing: false, flows: false, dots: false }

  it('the flows end with the last connector that carries data: deleted, its data flow turned off, or the shape at one end no longer shown', () => {
    const changes: [string, () => void][] = [
      ['deleted', () => useDoc.getState().apply((draft) => void delete draft.edges.uses)],
      ['its data flow off', () => useDoc.getState().updateEdge('uses', { flow: { enabled: false } })],
      ['one end not shown', () => useUI.setState({ shownNodeIds: ['box'] })],
    ]
    for (const [name, change] of changes) {
      onStage(boxAndDatabase())
      expect([playAlone(), alone()], name).toEqual([null, { playing: true, flows: true, dots: true }])
      change()
      expect(alone(), name).toEqual(ENDED)
    }
  })

  it('the flows play on through a change that leaves a connector carrying data', () => {
    playAlone()
    useDoc.getState().updateNode('box', { label: 'Another name' })
    useDoc.getState().apply((draft) => {
      draft.name = 'Another drawing name'
    })
    expect(alone()).toEqual({ playing: true, flows: true, dots: true })
  })

  it('the loops end with the last loop that would travel', () => {
    onStage(factoryDoc([{ id: 'a' }, { id: 'b' }], []))
    const loop = useDoc.getState().addHomeLoop({ home: 'a', end: 'b' })!
    expect([playAlone(), alone()]).toEqual([null, { playing: true, flows: false, dots: false }])
    useDoc.getState().removeHomeLoop(loop)
    expect(alone()).toEqual(ENDED)
  })

  it('where the flows and a loop play, the dots leave with the last connector that carries data and the loop travels on', () => {
    const loop = useDoc.getState().addHomeLoop({ home: 'box', end: 'data' })!
    expect([playAlone(), alone()]).toEqual([null, { playing: true, flows: true, dots: true }])
    useDoc.getState().apply((draft) => void delete draft.edges.uses)
    expect(alone()).toEqual({ playing: true, flows: false, dots: false })
    useDoc.getState().removeHomeLoop(loop)
    expect(alone()).toEqual(ENDED)
  })
})

describe('what is asked and what ends, beside a wave of dots', () => {
  const alone = () => ({ ...useLoopsAlone.getState(), dots: useSim.getState().playing, wave: waveUnderWay() })
  const WAVE = { playing: true, flows: true, dots: true, wave: true }
  const ENDED = { playing: false, flows: false, dots: false, wave: false }
  /** The frames of the stage, a thirtieth of a second each. */
  const frames = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 30); i++) advanceFlow(1 / 30, true)
  }
  const carrying = () => [...new Set(flowEngine.packets.map((packet) => packet.edgeId))].sort()
  /** What Basic keeps once the stage has read the drawing: its graph, and no dot sent yet. */
  const keptByBasic = () => {
    syncFlowTopology()
    return flowEngine.snapshot()
  }

  it('a wave that ended by itself leaves every answer as before it was sent: the flows would play, Play would play alone, nothing plays, and the run that Basic keeps is back; the next play is a wave again', () => {
    const kept = keptByBasic()
    expect([playAlone(), alone()]).toEqual([null, WAVE])
    frames(WAVE_BOUND_SECONDS / 2)
    expect([alone(), flowsWouldPlay(), wouldPlayAlone(), flowEngine.snapshot()]).toEqual([ENDED, true, true, kept])
    expect([playAlone(), alone()]).toEqual([null, WAVE])
  })

  it('the last connector deleted in the middle of a wave takes the wave with it, and no later frame ends anything a second time; put back, nothing plays by itself and a play is a wave again', () => {
    playAlone()
    frames(0.2)
    expect(carrying()).toEqual(['uses'])
    useDoc.getState().apply((draft) => void delete draft.edges.uses)
    expect([alone(), flowEngine.packets.length, flowsWouldPlay(), wouldPlayAlone()]).toEqual([ENDED, 0, false, false])
    frames(WAVE_BOUND_SECONDS + 1)
    expect(alone()).toEqual(ENDED)
    useDoc.getState().undo()
    frames(1)
    expect([alone(), flowEngine.packets.length, flowsWouldPlay(), wouldPlayAlone()]).toEqual([ENDED, 0, true, true])
    expect([playAlone(), alone()]).toEqual([null, WAVE])
  })

  it('one of two connectors deleted in the middle of a wave takes its dot alone: the wave goes on along the other and ends by itself', () => {
    const doc = boxAndDatabase()
    const two = docOf(
      [...Object.values(doc.nodes).map(({ id, label, sim }) => ({ id, label, sim, x: id === 'data' ? 240 : 0 })), { id: 'cache', x: 2400, label: 'Cache' }],
      [
        { id: 'uses', source: 'box', target: 'data' },
        { id: 'far', source: 'box', target: 'cache' },
      ],
    )
    for (const edge of Object.values(two.edges)) edge.factory = { role: 'uses' }
    onStage(two)
    playAlone()
    frames(0.2)
    expect(carrying()).toEqual(['far', 'uses'])
    useDoc.getState().apply((draft) => void delete draft.edges.uses)
    expect([alone(), carrying()]).toEqual([WAVE, ['far']])
    frames(WAVE_BOUND_SECONDS / 2)
    expect([alone(), flowsWouldPlay()]).toEqual([ENDED, true])
  })

  it('a wave that the bound cuts leaves the answers of one that ended by itself: the dots are gone, the flows would still play, and a play is a wave from the start', () => {
    // A chain too long to be played to its end within the bound: 400 connectors of 400 units each.
    const shapes = Array.from({ length: 401 }, (_, i) => ({ id: `s${i}`, x: i * 400, sim: { delay: 0.1 } }))
    const chain = docOf(shapes, shapes.slice(1).map((shape, i) => ({ id: `e${i}`, source: `s${i}`, target: shape.id })))
    for (const edge of Object.values(chain.edges)) edge.factory = { role: 'uses' }
    onStage(chain)
    const kept = keptByBasic()
    playAlone()
    frames(WAVE_BOUND_SECONDS - 1)
    expect([alone(), flowEngine.packets.length, carrying().includes('e0')]).toEqual([WAVE, 1, false])
    frames(1 + 2 / 30)
    expect([alone(), flowsWouldPlay(), wouldPlayAlone(), flowEngine.snapshot()]).toEqual([ENDED, true, true, kept])
    playAlone()
    frames(0.2)
    expect([alone(), carrying()]).toEqual([WAVE, ['e0']])
  })
})
