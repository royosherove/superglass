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
import { advanceFlow, flowEngine, snapshotFlow, useSim } from '../sim/simStore'
import { docOf, snapshot } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import type { Replay } from './player'
import { beginTake } from './recorder'
import { FLOW_FRAME, flowNow } from './replayTestkit'
import { countAt, TAKE_MOST_MS } from './take'
import type { Take, TakeFlow } from './take'
import { taken, written } from './takeWrittenTestkit'

/** A frame of the rows: this many milliseconds of the take, and of the flow. */
const FRAME_MS = FLOW_FRAME * 1000
const POSE: CameraPose = { position: [0, 40, 0], target: [0, 0, 0], projection: 'orthographic', zoom: 1 }
/** The longest take, with the second that is taken for the frame that ended it. */
const LONGEST_MS = TAKE_MOST_MS + 1000

/** A pottery: the kiln sends five pots a second to the glazer, which holds each a moment and sends it to the rack; the cart brings three a second. */
function pottery(): ArchDocument {
  return docOf(
    [
      { id: 'kiln', x: 0, label: 'Kiln', sim: { rate: 5 } },
      { id: 'glazer', x: 260, label: 'Glazer', sim: { delay: 0.12 } },
      { id: 'rack', x: 520, label: 'Rack' },
      { id: 'cart', x: 780, label: 'Cart', sim: { rate: 3 } },
    ],
    [
      { id: 'fired', source: 'kiln', target: 'glazer' },
      { id: 'glazed', source: 'glazer', target: 'rack' },
      { id: 'carted', source: 'cart', target: 'rack' },
    ],
  )
}

const sim = () => useSim.getState()
const onStage = (): FlowPacket[] => snapshot(flowEngine.packets)
const stageFrames = (count: number): void => {
  for (let frame = 0; frame < count; frame += 1) advanceFlow(FLOW_FRAME, true)
}

/**
 * Records a take of `frames` frames with a clock of the row's own. Before a frame, `asks` does what a person
 * does then; the recorder looks, and the flow moves on by the frame. Says the take and the packets after each frame.
 */
function recorded(frames: number, asks: Record<number, () => void>): { take: Take; flowed: FlowPacket[][] } {
  let ms = 0
  const taking = beginTake(() => ms)
  const flowed: FlowPacket[][] = []
  for (let frame = 0; frame < frames; frame += 1) {
    asks[frame]?.()
    taking.look()
    advanceFlow(FLOW_FRAME, true)
    ms += FRAME_MS
    flowed.push(onStage())
  }
  return { take: taking.end(), flowed }
}

/**
 * The day at the pottery, by the frame at which each thing is asked: the flow is played after the press, paused,
 * sent one pot that travels alone, played on, stopped and played anew. The drawing is not changed.
 */
const DAY: Record<number, () => void> = {
  2: () => sim().play(),
  30: () => sim().pause(),
  34: () => sim().burst(['kiln']),
  44: () => sim().play(),
  60: () => sim().stop(),
  66: () => sim().play(),
}
const DAY_FRAMES = 90
/**
 * Moments of the day, in frames after the press, none of them at a frame at which a control was asked: the
 * stage then holds what flowed after the frame before. FIVE holds five packets, PAUSED lies in the pause, ALONE
 * while the pot that was sent alone travels, ON after Play, STOPPED after Stop, ANEW in the flow played anew.
 */
const AT = { FIVE: 12, PAUSED: 32, ALONE: 38, ON: 52, STOPPED: 63, ANEW: 80 } as const
const held = (flowed: FlowPacket[][], frame: number): FlowPacket[] => flowed[frame - 1]

/** The same packets by their ids on the same connectors, each within a millionth of its connector of where it was. */
function expectThePackets(now: FlowPacket[], then: FlowPacket[]): void {
  const places = (packets: FlowPacket[]): string[] => packets.map((packet) => `${packet.id} on ${packet.edgeId}`).sort()
  expect(places(now)).toEqual(places(then))
  const was = new Map(then.map((packet) => [packet.id, packet.t]))
  for (const packet of now) expect(Math.abs(packet.t - (was.get(packet.id) ?? Number.NaN)), `packet ${packet.id}`).toBeLessThan(1e-6)
}

let clock = 0
let frames: FrameRequestCallback[] = []
let ended = 0
let begun: Replay[] = []

/** The next frame of the page. */
function pageFrame(): void {
  frames.shift()?.(0)
}

function begin(take: Take): Replay {
  const replay = play(take, { now: () => clock, ended: () => void (ended += 1) })
  if (!replay) throw new Error('the replay did not begin')
  begun.push(replay)
  return replay
}

/** The replay is pulled to a moment, and the frame of the page that lays it passes. */
function pulled(replay: Replay, frame: number): FlowPacket[] {
  replay.pull(frame * FRAME_MS)
  pageFrame()
  return onStage()
}

/** What the simulation is handed from here: how often it is called, and the seconds in all. */
function handed(): { calls: () => number; seconds: () => number } {
  const doors = [vi.spyOn(flowEngine, 'step'), vi.spyOn(flowEngine, 'stepLive')]
  return {
    calls: () => doors.reduce((sum, door) => sum + door.mock.calls.length, 0),
    seconds: () => doors.reduce((sum, door) => sum + door.mock.calls.reduce((time, [seconds]) => time + seconds, 0), 0),
  }
}

beforeEach(() => {
  clock = 0
  frames = []
  ended = 0
  begun = []
  bridge.camera = { getPose: () => POSE, setPose: () => Promise.resolve(), setInputEnabled: () => undefined } as unknown as CameraApi
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame))
  vi.stubGlobal('cancelAnimationFrame', () => void (frames = []))
  useUI.setState({ appMode: 'basic', record: true, presenting: false, exporting: false, diagramTransition: null, viewMode: '2d', projection: 'perspective', toasts: [] })
  useDoc.getState().setDocument(pottery())
  sim().stop()
  swapParkedRuns(new Map())
})

afterEach(() => {
  for (const replay of begun.splice(0)) replay.end()
  if (useDoc.getState().inGesture()) useDoc.getState().cancel()
  useUI.setState({ exporting: false })
  bridge.camera = null
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a replay that is pulled shows the data flow of that moment', () => {
  it('holds after each pull the packets that flowed then, by their ids, connectors and places: back and forward, standing and running', () => {
    const { take, flowed } = recorded(DAY_FRAMES, DAY)
    expect([held(flowed, AT.FIVE).length, held(flowed, AT.PAUSED).length > 0, held(flowed, AT.STOPPED).length]).toEqual([5, true, 0])
    expect(held(flowed, AT.PAUSED)).toEqual(held(flowed, AT.PAUSED - 1))
    const replay = begin(take)
    const moments: Array<[frame: number, stands: boolean]> = [
      [AT.ON, true],
      [AT.FIVE, true],
      [AT.ANEW, false],
      [AT.PAUSED, false],
      [AT.STOPPED, true],
      [AT.ALONE, false],
    ]
    for (const [frame, stands] of moments) {
      if (stands) replay.stand()
      else replay.goOn()
      expectThePackets(pulled(replay, frame), held(flowed, frame))
    }
    expect(ended).toBe(0)
  })

  it('shows the same at one moment whatever came before: a look that ran past it, a pull back, a pull forward, and two other pulls in the same frame', () => {
    const { take, flowed } = recorded(DAY_FRAMES, DAY)
    const there = held(flowed, AT.ON)
    const replay = begin(take)
    for (let frame = 1; frame <= AT.ANEW; frame += 1) {
      clock = frame * FRAME_MS
      pageFrame()
      stageFrames(1)
    }
    expectThePackets(pulled(replay, AT.ON), there)
    pulled(replay, AT.ANEW)
    expectThePackets(pulled(replay, AT.ON), there)
    pulled(replay, AT.FIVE)
    expectThePackets(pulled(replay, AT.ON), there)
    replay.pull(AT.ANEW * FRAME_MS)
    replay.pull(AT.FIVE * FRAME_MS)
    expectThePackets(pulled(replay, AT.ON), there)
  })

  it.each([
    ['the flow plays', AT.ON],
    ['a packet travels alone', AT.ALONE],
  ])('moves those very packets on where the look runs on after the pull: one frame of the stage later they are where the take had them one frame later (%s)', (_, frame) => {
    const { take, flowed } = recorded(DAY_FRAMES, DAY)
    const replay = begin(take)
    pulled(replay, frame)
    stageFrames(1)
    expect(flowed[frame]).not.toEqual(held(flowed, frame))
    expectThePackets(onStage(), flowed[frame])
  })

  it('moves no packet of the traffic while the look stands after the pull, and the readout of the flow counts the packets of the moment', () => {
    const { take, flowed } = recorded(DAY_FRAMES, DAY)
    const replay = begin(take)
    replay.stand()
    const there = pulled(replay, AT.FIVE)
    expectThePackets(there, held(flowed, AT.FIVE))
    expect(sim().stats.inFlight).toBe(5)
    stageFrames(10)
    expect(onStage()).toEqual(there)
  })

  const still: Array<[string, TakeFlow | undefined]> = [
    ['holds nothing of the flow', undefined],
    ['holds a flow that never played', { run: null, playing: false, controls: [] }],
  ]
  it.each(still)('lays no packet and hands the simulation no time in a take that %s', (_, flow) => {
    const { take } = recorded(DAY_FRAMES, {})
    const replay = begin({ ...take, flow })
    const time = handed()
    for (const frame of [AT.ON, AT.FIVE, AT.ANEW]) expect(pulled(replay, frame)).toEqual([])
    expect([time.calls(), ended]).toEqual([0, 0])
  })

  it.each([
    ['plays', true],
    ['stands', false],
  ])('leaves the flow of the person as it was, with the runs that are set aside for their other diagrams, after it was pulled back and forward (their flow %s)', (_, playing) => {
    const { take } = recorded(DAY_FRAMES, DAY)
    sim().stop()
    sim().play()
    stageFrames(25)
    const aside = new Map([['cellar', snapshotFlow()]])
    stageFrames(9)
    if (!playing) sim().pause()
    swapParkedRuns(aside)
    const theirs = flowNow()
    expect(theirs.run.flights.length).toBeGreaterThan(0)
    const replay = begin(take)
    for (const frame of [AT.ANEW, AT.FIVE, AT.ON]) pulled(replay, frame)
    replay.stand()
    for (const frame of [AT.PAUSED, AT.ALONE]) pulled(replay, frame)
    replay.end()
    expect(flowNow()).toEqual(theirs)
    const kept = swapParkedRuns(new Map())
    expect([...kept.keys()]).toEqual(['cellar'])
    expect(kept.get('cellar')).toEqual(aside.get('cellar'))
  })

  it('is pulled to the same packets in a take that was written and read back as in the take in hand', () => {
    const { take, flowed } = recorded(DAY_FRAMES, DAY)
    const replay = begin(taken(written(take)))
    for (const frame of [AT.ON, AT.FIVE, AT.ALONE, AT.STOPPED]) expectThePackets(pulled(replay, frame), held(flowed, frame))
    expect(ended).toBe(0)
  })

  it('is exact before a connector is taken out in the middle of the take; past it nothing throws and no packet lies on the connector that the moment does not have', () => {
    const raised = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const CUT = 40
    const { take, flowed } = recorded(DAY_FRAMES, { 2: DAY[2], [CUT]: () => useDoc.getState().apply((draft) => void delete draft.edges.glazed) })
    expect(held(flowed, CUT - 6).some((packet) => packet.edgeId === 'glazed')).toBe(true)
    const replay = begin(take)
    for (const stands of [true, false]) {
      if (stands) replay.stand()
      else replay.goOn()
      expectThePackets(pulled(replay, CUT - 6), held(flowed, CUT - 6))
      const past = pulled(replay, CUT + 20)
      expect([past.length > 0, past.filter((packet) => packet.edgeId === 'glazed')]).toEqual([true, []])
    }
    expect([ended, raised.mock.calls]).toEqual([0, []])
  })
})

describe('what one pull asks of the simulation', () => {
  it('calls it once for each control up to the moment and once more at the most, and hands it the time of the moment', () => {
    const { take } = recorded(DAY_FRAMES, DAY)
    const controls = take.flow?.controls ?? []
    const replay = begin(take)
    replay.stand()
    for (const frame of [AT.ANEW, AT.PAUSED, AT.FIVE]) {
      const time = handed()
      pulled(replay, frame)
      expect(time.calls()).toBeLessThanOrEqual(countAt(controls, frame * FRAME_MS) + 1)
      expect(time.seconds()).toBeLessThanOrEqual(frame * FLOW_FRAME + 1e-9)
      vi.restoreAllMocks()
    }
  })

  it('hands it no more time than the longest take, whatever length and whatever times a take in hand says', () => {
    const { take } = recorded(4, { 2: DAY[2] })
    const hours = 3 * 60 * 60 * 1000
    const late: Take = {
      ...take,
      length: hours,
      flow: { run: null, playing: true, controls: [{ ms: -500, is: { kind: 'pause' } }, { ms: hours / 2, is: { kind: 'play' } }, { ms: hours / 3, is: { kind: 'burst', from: [], alone: false } }] },
    }
    const replay = begin(late)
    replay.stand()
    const time = handed()
    pulled(replay, hours / FRAME_MS)
    expect(time.calls()).toBeLessThanOrEqual(4)
    expect(time.seconds()).toBeLessThanOrEqual(LONGEST_MS / 1000)
    expect(ended).toBe(0)
  })

  /** One pull walks ten minutes of the flow: a bound of its own, in milliseconds, for a machine that is busy. */
  const LONGEST_PULL_BOUND = 90_000
  it(
    'lays a take of the longest length to its end in one call',
    () => {
      const { take } = recorded(4, {})
      const longest: Take = { ...take, length: LONGEST_MS, flow: { run: null, playing: true, controls: [] } }
      const replay = begin(longest)
      replay.stand()
      const time = handed()
      const there = pulled(replay, LONGEST_MS / FRAME_MS)
      expect([time.calls(), time.seconds()]).toEqual([1, LONGEST_MS / 1000])
      expect(there.length).toBeGreaterThan(0)
      expect(sim().stats.emitted).toBeGreaterThan(8 * 600)
      },
    LONGEST_PULL_BOUND,
  )
})
