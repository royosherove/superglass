import { beforeEach, describe, expect, it } from 'vitest'
import { advanceFlow, flowEngine, useSim } from '../sim/simStore'
import { docOf, snapshot as packetsOf } from '../sim/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { directFlow } from './video'

/** What a clip does to the data flow, and what it leaves behind (finding flow-9). */

const STEP = 1 / 30

/** Client to Route to Database: a source that sends four packets a second down two connectors. */
function flowDoc() {
  return docOf(
    [
      { id: 'a', x: 0, label: 'Client', sim: { rate: 4 } },
      { id: 'b', x: 400, label: 'Route', sim: { delay: 0.1 } },
      { id: 'c', x: 800, label: 'Database' },
    ],
    [
      { id: 'ab', source: 'a', target: 'b' },
      { id: 'bc', source: 'b', target: 'c' },
    ],
  )
}

/** Steps the scene's clock the way the recorder does: exact, fixed steps. */
function run(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) advanceFlow(STEP, true)
}

function state() {
  return { stats: { ...flowEngine.stats }, packets: packetsOf(flowEngine.packets) }
}

/** A clip of `seconds` with the data flow shown (or frozen): returns the run as the last frame saw it. */
function record(seconds: number, flow = true) {
  const restore: Array<() => void> = []
  directFlow(flow, restore)
  const playing = useSim.getState().playing
  run(seconds)
  const end = { ...state(), playing }
  for (const step of restore.reverse()) step()
  return end
}

beforeEach(() => {
  // The data flow belongs to the Basic interface: a clip there records it.
  useUI.getState().setAppMode('basic')
  useDoc.getState().setDocument(flowDoc())
  useSim.getState().stop()
})

describe('directFlow', () => {
  it('puts a paused run back at the instant it was paused at, packets and counts', () => {
    useSim.getState().play()
    run(2)
    useSim.getState().pause()
    const paused = state()
    expect(paused.stats.time).toBeCloseTo(2, 5)
    expect(paused.packets.length).toBeGreaterThan(0)

    const clip = record(3)
    // The clip did show the run moving on…
    expect(clip.playing).toBe(true)
    expect(clip.stats.time).toBeCloseTo(5, 5)
    expect(clip.stats.emitted).toBeGreaterThan(paused.stats.emitted)
    // …and the stage is as it was paused: the same packets in the same places, the same counts, the same readout.
    expect(useSim.getState().playing).toBe(false)
    expect(state()).toEqual(paused)
    expect(useSim.getState().stats.time).toBe(paused.stats.time)
    expect(useSim.getState().stats.delivered).toBe(paused.stats.delivered)
    expect(useSim.getState().stats.inFlight).toBe(paused.stats.inFlight)
  })

  it('records the same clip twice from the same pause', () => {
    useSim.getState().play()
    run(2)
    useSim.getState().pause()
    const paused = state()
    const first = record(3)
    const second = record(3)
    expect(second).toEqual(first)
    expect(state()).toEqual(paused)
    // And the run carries on from the pause, not from the end of a clip, when the user plays it again.
    useSim.getState().play()
    run(STEP)
    expect(flowEngine.stats.time).toBeCloseTo(paused.stats.time + STEP, 5)
  })

  it('starts a stopped run for the clip and clears it again afterwards', () => {
    const clip = record(2)
    expect(clip.playing).toBe(true)
    // It opens with packets already on their way.
    expect(clip.stats.time).toBeGreaterThan(2)
    expect(useSim.getState().playing).toBe(false)
    expect(flowEngine.stats.time).toBe(0)
    expect(flowEngine.stats.inFlight).toBe(0)
    expect(record(2)).toEqual(clip)
  })

  it('holds a playing run still for a clip without data flow, and lets it play on afterwards', () => {
    useSim.getState().play()
    run(1)
    const before = state()
    const clip = record(2, false)
    expect(clip.playing).toBe(false)
    expect({ stats: clip.stats, packets: clip.packets }).toEqual(before)
    expect(useSim.getState().playing).toBe(true)
  })

  it('leaves a paused run alone in a clip without data flow', () => {
    useSim.getState().play()
    run(1)
    useSim.getState().pause()
    const before = state()
    record(2, false)
    expect(state()).toEqual(before)
    expect(useSim.getState().playing).toBe(false)
  })

  it('leaves the data flow alone in the AI factory interface, where it stands down', () => {
    useUI.getState().setAppMode('factory')
    try {
      const restore: Array<() => void> = []
      directFlow(true, restore)
      expect(useSim.getState().playing).toBe(false)
      expect(flowEngine.stats.time).toBe(0)
      expect(restore).toEqual([])

      // And a run Basic left paused is not played on, stepped or put back: it is not this interface's.
      useUI.getState().setAppMode('basic')
      useSim.getState().play()
      run(1)
      useSim.getState().pause()
      const paused = state()
      useUI.getState().setAppMode('factory')
      directFlow(true, restore)
      directFlow(false, restore)
      expect(restore).toEqual([])
      expect(useSim.getState().playing).toBe(false)
      expect(state()).toEqual(paused)
    } finally {
      useUI.getState().setAppMode('basic')
    }
  })
})
