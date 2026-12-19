import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The store reads routes through the real router; straight ones stand in, so the rows only test the flow.
vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return { getRoutes: straightRoutes }
})

import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { FlowEngine } from './engine'
import { useLoopsAlone } from './loopsPlay'
import { advanceFlow, endPlayingAlone, flowEngine, playAlone, useSim, WAVE_BOUND_SECONDS } from './simStore'
import { docOf, snapshot, straightRoutes } from './testkit'
import { buildTopology } from './topology'

/*
 * ONE WAVE IN THE PLACE OF THE TRAFFIC (`FlowEngine.startWave`), and how the store ends it where the flows of a
 * drawing play alone in AI factory. Every connector is 240 units long: one second at the default speed.
 */

const FRAME = 1 / 60

type Pair = readonly [from: ID, to: ID]

/** Shapes in a row, 240 units apart in the order in which they are first named, and a connector for each pair. */
function drawing(pairs: readonly Pair[], maxPackets?: number): ArchDocument {
  const ids = [...new Set(pairs.flat())]
  const doc = docOf(
    ids.map((id, at) => ({ id, x: at * 240, label: id })),
    pairs.map(([source, target]) => ({ id: `${source}>${target}`, source, target })),
  )
  if (maxPackets !== undefined) doc.settings.sim.maxPackets = maxPackets
  return doc
}

interface Played {
  /** How many dots each connector carried. */
  carried: Record<ID, number>
  /** The seconds of play until the wave was over; undefined where it was not within the seconds given. */
  seconds: number | undefined
  /** The most dots alive at one moment. */
  most: number
  engine: FlowEngine
}

/** Plays one wave on a drawing, a frame at a time, for `atMost` seconds or until it is over. */
function wave(doc: ArchDocument, atMost = 30): Played {
  const engine = new FlowEngine()
  engine.restart(buildTopology(doc, straightRoutes(doc)))
  engine.startWave()
  // A dot keeps its id from one connector to the next, so a ride is a dot and the connector it is on.
  const rides = new Map<string, ID>()
  let most = 0
  let frame = 0
  for (; frame < atMost / FRAME && !engine.waveOver; frame++) {
    engine.step(FRAME)
    for (const packet of engine.packets) rides.set(`${packet.id} on ${packet.edgeId}`, packet.edgeId)
    most = Math.max(most, engine.inFlight)
  }
  const carried: Record<ID, number> = {}
  for (const edgeId of rides.values()) carried[edgeId] = (carried[edgeId] ?? 0) + 1
  return { carried, seconds: engine.waveOver ? frame * FRAME : undefined, most, engine }
}

/** Every connector of the drawing with the count 1. */
const eachOnce = (doc: ArchDocument): Record<ID, number> => Object.fromEntries(Object.keys(doc.edges).map((id) => [id, 1]))

describe('one wave', () => {
  it('carries on both ways at a fork, whatever the routing of the shape', () => {
    const doc = drawing([['start', 'fork'], ['fork', 'left'], ['fork', 'right']])
    const { carried, seconds, engine } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect([engine.handledBy('left'), engine.handledBy('right')]).toEqual([1, 1])
    expect(seconds).toBeLessThan(4)
  })

  it('sends one dot from every start and none after it', () => {
    const doc = drawing([['one', 'end'], ['two', 'end']])
    const { carried, engine } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect(engine.stats.emitted).toBe(2)
  })

  it('passes the first dot on at a join and ends the later ones there', () => {
    const doc = drawing([['near', 'join'], ['far', 'mid'], ['mid', 'join'], ['join', 'end']])
    const { carried, engine } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect([engine.handledBy('join'), engine.handledBy('end'), engine.stats.delivered]).toEqual([2, 1, 2])
  })

  it('ends in a ring that a start feeds: the dot goes round once', () => {
    const doc = drawing([['start', 'a'], ['a', 'b'], ['b', 'c'], ['c', 'a']])
    const { carried, seconds } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect(seconds).toBeLessThan(8)
  })

  it('ends in a ring that nothing feeds: its starter sends, and the dot ends where it comes home', () => {
    const doc = drawing([['a', 'b'], ['b', 'c'], ['c', 'a']])
    const { carried, seconds } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect(seconds).toBeLessThan(7)
  })

  it('carries a request and its reply once each', () => {
    const doc = drawing([['client', 'api'], ['api', 'data'], ['data', 'api'], ['api', 'client']])
    const { carried, seconds } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect(seconds).toBeLessThan(6)
  })

  it('is not over while the pulse of the last arrival fades', () => {
    const engine = new FlowEngine()
    const doc = drawing([['a', 'b']])
    engine.restart(buildTopology(doc, straightRoutes(doc)))
    engine.startWave()
    for (let frame = 0; engine.stats.delivered === 0 && frame < 120; frame++) engine.step(FRAME)
    expect([engine.stats.delivered, engine.inFlight, engine.waveOver]).toEqual([1, 0, false])
    for (let frame = 0; frame < 60; frame++) engine.step(FRAME)
    expect(engine.waveOver).toBe(true)
  })

  it('keeps to the packet limit: a dot that finds no room leaves its shape once there is room', () => {
    const doc = drawing(
      [['from0', 'to0'], ['from0', 'also'], ['to0', 'on1'], ['to0', 'on2'], ...Array.from({ length: 29 }, (_, n): Pair => [`from${n + 1}`, `to${n + 1}`])],
      10,
    )
    const { carried, most, seconds } = wave(doc)
    expect(carried).toEqual(eachOnce(doc))
    expect(most).toBeLessThanOrEqual(10)
    expect(seconds).toBeDefined()
  })

  it('is over in 5,000 connectors that each leave a shape of their own, 400 dots at a time', () => {
    const doc = drawing(Array.from({ length: 5000 }, (_, n): Pair => [`from${n}`, `to${n}`]))
    const { most, seconds, engine } = wave(doc)
    expect([engine.stats.emitted, engine.stats.delivered, most]).toEqual([5000, 5000, 400])
    expect(seconds).toBeLessThan(15)
  })

  it('leaves the traffic as it was: after a reset the engine plays what an engine that sent no wave plays', () => {
    const doc = drawing([['start', 'fork'], ['fork', 'left'], ['fork', 'right'], ['right', 'start']])
    const { engine } = wave(doc)
    engine.reset()
    const fresh = new FlowEngine()
    fresh.restart(engine.topology)
    for (let frame = 0; frame < 600; frame++) {
      engine.step(FRAME)
      fresh.step(FRAME)
    }
    expect(engine.waveOver).toBe(false)
    expect(snapshot(engine.packets).length).toBeGreaterThan(1)
    expect({ packets: snapshot(engine.packets), stats: engine.stats }).toEqual({ packets: snapshot(fresh.packets), stats: fresh.stats })
  })
})

describe('the flows that play alone in AI factory', () => {
  /** What the scene's clock does while it is mounted: one call a frame, for this many seconds. */
  const frames = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) advanceFlow(FRAME, true)
  }
  const alone = () => useLoopsAlone.getState()

  function onStage(doc: ArchDocument): void {
    useUI.setState({ appMode: 'factory', shownNodeIds: null })
    useDoc.getState().setDocument(doc)
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    endPlayingAlone()
    useUI.setState({ appMode: 'basic' })
    useSim.getState().stop()
    vi.useRealTimers()
  })

  it('end by themselves once the wave has passed: nothing plays, and the next call plays the wave from the start', () => {
    onStage(drawing([['start', 'fork'], ['fork', 'left'], ['fork', 'right']]))
    expect(playAlone()).toBeNull()
    frames(1.5)
    expect([alone(), useSim.getState().playing, flowEngine.packets.length]).toEqual([{ playing: true, flows: true }, true, 2])
    frames(2.5)
    expect([alone(), useSim.getState().playing, flowEngine.pristine]).toEqual([{ playing: false, flows: false }, false, true])
    expect(playAlone()).toBeNull()
    frames(0.5)
    expect([alone(), flowEngine.packets.length]).toEqual([{ playing: true, flows: true }, 1])
  })

  it(`are ended at ${WAVE_BOUND_SECONDS} seconds of play where the wave has not passed: a chain of 5,000 connectors`, () => {
    const chain = Array.from({ length: 5000 }, (_, n): Pair => [`s${n}`, `s${n + 1}`])
    onStage(drawing(chain))
    playAlone()
    frames(WAVE_BOUND_SECONDS - 1)
    expect([alone().flows, flowEngine.inFlight]).toEqual([true, 1])
    frames(1 + FRAME)
    expect([alone(), useSim.getState().playing, flowEngine.pristine]).toEqual([{ playing: false, flows: false }, false, true])
  })

  it('are ended at the same count of seconds whatever the speed of the drawing', () => {
    const doc = drawing(Array.from({ length: 5000 }, (_, n): Pair => [`s${n}`, `s${n + 1}`]))
    doc.settings.sim.speed = 0.25
    onStage(doc)
    playAlone()
    frames(WAVE_BOUND_SECONDS - 1)
    expect(alone().flows).toBe(true)
    frames(1 + FRAME)
    expect(alone().flows).toBe(false)
  })
})
