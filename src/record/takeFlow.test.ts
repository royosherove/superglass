// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Straight routes stand in for the router, so the rows hold the flow and not the way of a connector.
vi.mock('../geometry/routing', async (original) => {
  const { straightRoutes } = await import('../sim/testkit')
  return { ...(await original<typeof import('../geometry/routing')>()), getRoutes: straightRoutes }
})

import type { ArchDocument, CameraPose } from '../model/types'
import { bridge } from '../scene/bridge'
import type { CameraApi } from '../scene/bridge'
import type { FlowPacket } from '../sim/engine'
import { swapParkedRuns } from '../sim/runtime'
import { advanceFlow, flowEngine, setFlowSpeed, snapshotFlow, useSim } from '../sim/simStore'
import type { FlowSnapshot } from '../sim/simStore'
import { docOf, snapshot } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import { beginTake } from './recorder'
import { FLOW_FRAME, flowNow } from './replayTestkit'
import { TAKE_CONTROLS_MOST } from './take'
import type { Take } from './take'

/** A frame of the rows: this many milliseconds of the take, and of the flow. */
const FRAME_MS = FLOW_FRAME * 1000
const POSE: CameraPose = { position: [0, 40, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }

/** Mill, press and store in a row: the mill sends four packets a second. `most` is the drawing's limit of packets. */
function works(most?: number): ArchDocument {
  const doc = docOf(
    [
      { id: 'mill', x: 0, label: 'Mill', sim: { rate: 4 } },
      { id: 'press', x: 240, label: 'Press', sim: { delay: 0.1 } },
      { id: 'store', x: 480, label: 'Store' },
    ],
    [
      { id: 'milled', source: 'mill', target: 'press' },
      { id: 'pressed', source: 'press', target: 'store' },
    ],
  )
  if (most !== undefined) doc.settings.sim.maxPackets = most
  return doc
}

const flows = (seconds: number): void => {
  for (let frame = 0; frame < Math.round(seconds / FLOW_FRAME); frame += 1) advanceFlow(FLOW_FRAME, true)
}
const sim = () => useSim.getState()
const onStage = (): FlowPacket[] => snapshot(flowEngine.packets)

/**
 * Records a take of `frames` frames with a clock of the row's own. Before a frame, `asks` does what a person
 * does then; the recorder looks, and the flow moves on by the frame. Says the take and the packets after each frame.
 */
function recorded(frames: number, asks: Record<number, () => void>): { take: Take; flowed: FlowPacket[][] } {
  let clock = 0
  const taking = beginTake(() => clock)
  const flowed: FlowPacket[][] = []
  for (let frame = 0; frame < frames; frame += 1) {
    asks[frame]?.()
    taking.look()
    advanceFlow(FLOW_FRAME, true)
    clock += FRAME_MS
    flowed.push(onStage())
  }
  return { take: taking.end(), flowed }
}

/** Shows `take` frame by frame as a film does, the stage's clock stepping the flow, and says the packets after each frame. */
function shown(take: Take, frames: number): FlowPacket[][] {
  const replay = play(take, { stepped: true })
  if (!replay) throw new Error('the replay did not begin')
  const seen: FlowPacket[][] = []
  for (let frame = 0; frame < frames; frame += 1) {
    replay.at(frame * FRAME_MS)
    advanceFlow(FLOW_FRAME, true)
    seen.push(onStage())
  }
  replay.end()
  return seen
}

/** The runs that are set aside for the other diagrams of the drawing. */
function setAside(): Map<string, FlowSnapshot> {
  const runs = swapParkedRuns(new Map())
  swapParkedRuns(runs)
  return runs
}

beforeEach(() => {
  bridge.camera = { getPose: () => POSE, setPose: () => Promise.resolve(), setInputEnabled: () => undefined } as unknown as CameraApi
  vi.stubGlobal('requestAnimationFrame', () => 0)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective', toasts: [] })
  useDoc.getState().setDocument(works())
  sim().stop()
  swapParkedRuns(new Map())
})

afterEach(() => {
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  useUI.setState({ exporting: false })
  bridge.camera = null
  vi.unstubAllGlobals()
})

describe('what a take holds of the data flow', () => {
  it('notes Play, Pause, Stop and a burst with their milliseconds as they were asked of the store, by whatever way, and nothing where nothing changed', () => {
    let clock = 0
    const found = { play: sim().play, pause: sim().pause, stop: sim().stop, burst: sim().burst }
    const taking = beginTake(() => clock)
    const at = (ms: number, ask: () => void): void => {
      clock = ms
      ask()
    }
    at(50, () => sim().stop())
    at(100, () => sim().play())
    at(150, () => sim().play())
    at(200, () => sim().toggle())
    at(250, () => sim().pause())
    at(300, () => sim().burst(['mill']))
    at(350, () => sim().toggle())
    at(400, () => sim().burst())
    at(500, () => sim().stop())
    at(550, () => sim().stop())
    const flow = taking.end().flow
    expect(flow).toEqual({
      run: null,
      playing: false,
      controls: [
        { ms: 100, is: { kind: 'play' } },
        { ms: 200, is: { kind: 'pause' } },
        { ms: 300, is: { kind: 'burst', from: ['mill'], alone: true } },
        { ms: 350, is: { kind: 'play' } },
        { ms: 400, is: { kind: 'burst', from: [], alone: false } },
        { ms: 500, is: { kind: 'stop' } },
      ],
    })
    // After Stop of the take the store has its own four again, and nothing more is noted.
    expect({ play: sim().play, pause: sim().pause, stop: sim().stop, burst: sim().burst }).toEqual(found)
    sim().play()
    expect(flow?.controls.length).toBe(6)
  })

  it('notes no Play that the store refused', () => {
    useDoc.getState().setDocument(docOf([{ id: 'mill' }, { id: 'press', x: 240 }]))
    const taking = beginTake(() => 0)
    sim().play()
    expect([sim().playing, taking.end().flow?.controls]).toEqual([false, []])
  })

  it('holds the run as it stood at the press where the flow had run, and whether it played; and no packet of the time after it', () => {
    sim().play()
    flows(2)
    const pressed = flowNow()
    const { take } = recorded(20, {})
    expect([take.flow?.playing, take.flow?.controls]).toEqual([true, []])
    expect({ ...take.flow?.run, topology: null }).toEqual(pressed.run)
    expect(pressed.run.flights.length).toBeGreaterThan(0)
    // The flow went on for a second: the run of the take is still the run at the press.
    expect(flowNow().run).not.toEqual(pressed.run)
  })

  it('is bound by counting: the run at the press holds no more packets than the drawing lets flow, and a take with as many controls as it may hold is full', () => {
    useDoc.getState().setDocument(works(5))
    sim().play()
    flows(30)
    let clock = 0
    const taking = beginTake(() => clock)
    const run = taking.end().flow?.run
    expect(run?.flights.length).toBeGreaterThan(0)
    expect((run?.flights.length ?? 0) + (run?.waits.length ?? 0)).toBeLessThanOrEqual(5 + flowEngine.topology.nodes.size)

    const long = beginTake(() => clock)
    for (let ask = 0; ask < TAKE_CONTROLS_MOST - 1; ask += 1) sim().toggle()
    clock = 1_000
    expect(long.look()).toBe(false)
    sim().toggle()
    sim().toggle()
    expect(long.look()).toBe(true)
    expect(long.end().flow?.controls.length).toBe(TAKE_CONTROLS_MOST)
  })
})

describe('the data flow in a replay and in a film', () => {
  /** The flow ran for a second before the press. In the take it is paused, sent a burst, played on at twice the speed, loses a connector, is stopped and played anew. */
  const asks: Record<number, () => void> = {
    4: () => sim().pause(),
    6: () => sim().burst(['press']),
    10: () => sim().toggle(),
    14: () => setFlowSpeed(2),
    20: () => useDoc.getState().apply((draft) => void delete draft.edges.pressed),
    26: () => sim().stop(),
    30: () => sim().play(),
  }
  const FRAMES = 40
  const on = (packets: FlowPacket[], edge: string): number => packets.filter((packet) => packet.edgeId === edge).length

  it('shows the packets as they flowed at every frame of the take, twice the same, whatever the flow of the person does at that hour', () => {
    sim().play()
    flows(1)
    const { take, flowed } = recorded(FRAMES, asks)
    // What flowed: packets stood while it was paused, the burst travelled alone, the connector took its packets with it, Stop cleared the stage.
    expect(flowed[3].length).toBeGreaterThan(0)
    expect(flowed[5]).toEqual(flowed[4])
    expect(flowed[7]).not.toEqual(flowed[5])
    expect([on(flowed[19], 'pressed') > 0, on(flowed[20], 'pressed'), flowed[26].length, flowed[35].length > 0]).toEqual([true, 0, 0, true])

    // The person goes on: their own flow is another by the time of each replay.
    useDoc.getState().undo()
    sim().stop()
    const first = shown(take, FRAMES)
    sim().play()
    flows(3)
    sim().pause()
    const theirs = flowNow()
    const second = shown(take, FRAMES)
    expect(first).toEqual(flowed)
    expect(second).toEqual(flowed)
    expect(flowNow()).toEqual(theirs)
  })

  it('starts the flow of the take again at the press where an earlier moment is asked for', () => {
    sim().play()
    flows(1)
    const { take, flowed } = recorded(FRAMES, asks)
    const replay = play(take, { stepped: true })
    replay?.at(35 * FRAME_MS)
    expect(sim().playing).toBe(true)
    replay?.at(5 * FRAME_MS)
    expect(sim().playing).toBe(false)
    replay?.at(0)
    advanceFlow(FLOW_FRAME, true)
    expect(onStage()).toEqual(flowed[0])
    replay?.end()
  })

  it('starts the flow of the take again at the press where a moment is asked anew, though nothing was asked of the flow in between: the packets that a later moment took with their connector are on their way again', () => {
    sim().play()
    flows(1)
    // A connector that holds a packet at the press is taken out of the drawing in the middle of the take.
    const held = onStage()[0].edgeId
    const { take, flowed } = recorded(FRAMES, { 20: () => useDoc.getState().apply((draft) => void delete draft.edges[held]) })
    expect([take.flow?.controls, on(flowed[0], held) > 0, on(flowed[20], held)]).toEqual([[], true, 0])
    const replay = play(take, { stepped: true })
    replay?.at(30 * FRAME_MS)
    replay?.at(0, true)
    advanceFlow(FLOW_FRAME, true)
    expect(onStage()).toEqual(flowed[0])
    replay?.end()
  })

  it('shows no flow in a take that holds none: nothing moves on the stage, and the flow of the person plays on after it from where it stood', () => {
    sim().play()
    flows(2)
    const theirs = flowNow()
    const { take } = recorded(4, {})
    const before: Take = { ...take, flow: undefined }
    sim().stop()
    sim().play()
    flows(2)
    expect(shown(before, 6)).toEqual([[], [], [], [], [], []])
    expect(flowNow()).toEqual(theirs)
  })

  it.each<[string, (end: () => void) => void]>([
    ['its end', (end) => end()],
    ['a key', () => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }))],
    ['a move between diagrams that begins', () => useUI.setState({ diagramTransition: {} as never })],
    ['a step that somebody else lays on the drawing', () => useDoc.getState().commit()],
  ])('gives the flow of the person back after %s: playing or not, at its own time, its packets where they were, and the runs set aside for their other diagrams', (_way, out) => {
    for (const playing of [true, false]) {
      useUI.setState({ diagramTransition: null })
      sim().stop()
      const { take } = recorded(12, { 0: () => sim().play(), 6: () => sim().stop(), 8: () => sim().burst() })
      sim().stop()
      sim().play()
      flows(1.5)
      if (!playing) sim().pause()
      const kept = snapshotFlow()
      swapParkedRuns(new Map([['inner', kept]]))
      const theirs = flowNow()
      const replay = play(take, { stepped: true })
      for (const frame of [0, 3, 7, 9]) {
        replay?.at(frame * FRAME_MS)
        advanceFlow(FLOW_FRAME, true)
      }
      expect(flowNow()).not.toEqual(theirs)
      out(() => replay?.end())
      expect(replay?.at(0)).toBe(false)
      expect(flowNow()).toEqual(theirs)
      expect([...setAside()]).toEqual([['inner', kept]])
      expect(setAside().get('inner')).toBe(kept)
    }
  })

  it('leaves the flow of another drawing that came to the stage as that drawing has it', () => {
    const { take } = recorded(6, { 0: () => sim().play() })
    sim().play()
    flows(1)
    const replay = play(take, { stepped: true })
    replay?.at(100)
    useDoc.getState().setDocument(works())
    expect(replay?.at(0)).toBe(false)
    expect([sim().playing, flowEngine.pristine, setAside().size]).toEqual([false, true, 0])
  })
})
