import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../geometry/routing', async () => {
  const { straightRoutes } = await import('./testkit')
  return { getRoutes: straightRoutes }
})

import { workStill } from '../factory/workShown'
import { beatAt } from '../runDebug/working'
import type { WorkingLook } from '../runDebug/working'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { flowBeat, flowWorking } from './dwell'
import { nodeWorking, workingBeat } from './pulse'
import { advanceFlow, flowEngine, setFlowSpeed, useSim } from './simStore'
import { docOf } from './testkit'

/**
 * The ring of a shape that holds a dot of Basic's data flow (the brief's rule 9), on a flow of three shapes:
 * Client sends a dot every two seconds, Route holds each for 0.3 s and passes it on, Database takes it for good.
 */

const FRAME = 1 / 60
/** The figures a person sees: a ring fades through 0.6 s of watching, from a little over half; a beat lasts 1.2 s; three beats play at rest. */
const LEAST = 0.6
const AFTER = 0.55
const BEAT = 1.2
const REST_BEATS = 3
const WHOLE: WorkingLook = { own: false, strength: 1, beats: true }
const FAINT: WorkingLook = { own: false, strength: AFTER, beats: false }

const SHAPES = ['a', 'b', 'c']

/** One frame as the scene draws it: the flow takes its step, then every shape asks for its ring. */
function frame(): void {
  advanceFlow(FRAME)
  for (const id of SHAPES) flowWorking(id)
}

function frames(seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) frame()
}

/** Draws frame by frame until something is so; fails where it never is. */
function until(what: string, so: () => boolean): void {
  for (let i = 0; i < 1200; i++) {
    if (so()) return
    frame()
  }
  throw new Error(`Never: ${what}`)
}

/** The flow of three shapes on the stage, stopped: Client sends `rate` dots a second and Route holds each for `dwell` seconds. */
function openFlow(dwell = 0.3, rate = 0.5): void {
  useDoc.getState().setDocument(
    docOf(
      [
        { id: 'a', x: 0, label: 'Client', sim: { rate } },
        { id: 'b', x: 240, label: 'Route', sim: { delay: dwell } },
        { id: 'c', x: 480, label: 'Database' },
      ],
      [
        { id: 'ab', source: 'a', target: 'b' },
        { id: 'bc', source: 'b', target: 'c' },
      ],
    ),
  )
  setFlowSpeed(1)
  useSim.getState().stop()
  frame()
}

const holdsDot = (id: string): boolean => flowEngine.dwelling().has(id)
const untilRouteHolds = (): void => until('Route holds a dot', () => holdsDot('b'))
const untilDatabaseTakes = (): void => until('a dot is delivered to Database', () => flowEngine.arrivedAt('c') !== undefined)

beforeEach(() => {
  useUI.getState().setAppMode('basic')
  openFlow()
})

afterEach(() => {
  workStill(false)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a shape that holds a dot', () => {
  it('wears the whole ring that beats for as long as the dot dwells; the shapes that hold none wear none', () => {
    useSim.getState().play()
    expect(flowWorking('b')).toBeUndefined()
    untilRouteHolds()
    expect(flowWorking('b')).toEqual(WHOLE)
    expect(flowWorking('a')).toBeUndefined()
    expect(flowWorking('c')).toBeUndefined()
    frames(0.2)
    expect(holdsDot('b')).toBe(true)
    expect(flowWorking('b')).toEqual(WHOLE)
  })

  it('is shown at work until one whole beat after the dot came into it, whole and beating, though the dot dwells a third of a second; then it keeps the faint ring, which never beats, for 0.6 s of watching', () => {
    // One dot every five seconds: the next one comes long after this one's ring has gone.
    openFlow(0.3, 0.2)
    useSim.getState().play()
    untilRouteHolds()
    // The frame the dot came in is the first of the beat it is shown for.
    let shown = 0
    let left = 0
    for (; shown < Math.round(BEAT / FRAME) - 1; shown++) {
      expect(flowWorking('b'), `frame ${shown}`).toEqual(WHOLE)
      if (!holdsDot('b')) left++
      frame()
    }
    // The dot left long before the beat was over.
    expect(left).toBeGreaterThan(Math.round(0.6 / FRAME))
    expect(holdsDot('b')).toBe(false)
    frames(2 * FRAME)
    // The beat is over: the faint ring begins there, and not where the dot left.
    expect(flowWorking('b')).toEqual({ ...FAINT, strength: expect.closeTo(AFTER, 1) })
    frames(LEAST / 2)
    expect(flowWorking('b')?.strength).toBeCloseTo(AFTER / 2, 1)
    expect(flowWorking('b')?.beats).toBe(false)
    frames(LEAST / 2 + 3 * FRAME)
    expect(flowWorking('b')).toBeUndefined()
  })

  it('at a pause nothing is left of the beat a dot is shown for, and it does not come back when the flow plays on', () => {
    useSim.getState().play()
    untilRouteHolds()
    until('the dot has left Route', () => !holdsDot('b'))
    expect(flowWorking('b')).toEqual(WHOLE)
    useSim.getState().pause()
    frame()
    expect(flowWorking('b')).toBeUndefined()
  })
})

describe('the last shape of a flow, where a dot is delivered and never dwells', () => {
  it('wears the faint ring for 0.6 s of watching from the arrival', () => {
    useSim.getState().play()
    untilDatabaseTakes()
    expect(holdsDot('c')).toBe(false)
    expect(flowWorking('c')).toEqual(FAINT)
    frames(LEAST / 2)
    expect(holdsDot('c')).toBe(false)
    expect(flowWorking('c')).toEqual({ ...FAINT, strength: expect.closeTo(AFTER / 2, 6) })
    frames(LEAST / 2 + FRAME)
    expect(flowWorking('c')).toBeUndefined()
  })

  it('fades by the watching done, whatever the speed the flow runs at', () => {
    setFlowSpeed(4)
    useSim.getState().play()
    untilDatabaseTakes()
    expect(flowWorking('c')).toEqual(FAINT)
    // 0.3 s of watching is 1.2 s of the flow's own clock: by that clock the ring would be long gone.
    frames(LEAST / 2)
    expect(flowWorking('c')?.strength).toBeCloseTo(AFTER / 2, 6)
  })
})

describe('at rest', () => {
  it('paused, a shape that holds a dot still wears the ring; nothing is left of a ring that was fading', () => {
    useSim.getState().play()
    untilRouteHolds()
    useSim.getState().pause()
    frame()
    expect(flowWorking('b')).toEqual(WHOLE)
    useSim.getState().play()
    untilDatabaseTakes()
    expect(flowWorking('c')).toEqual(FAINT)
    useSim.getState().pause()
    frame()
    expect(flowWorking('c')).toBeUndefined()
  })

  it('stopped, no shape wears a ring, and nothing of the run before shows when the flow plays again', () => {
    useSim.getState().play()
    untilDatabaseTakes()
    useSim.getState().stop()
    frame()
    for (const id of SHAPES) expect(flowWorking(id)).toBeUndefined()
    useSim.getState().play()
    advanceFlow(FRAME)
    for (const id of SHAPES) expect(flowWorking(id)).toBeUndefined()
  })

  it('a dot that is delivered while the flow is paused leaves no ring, also when the flow plays on', () => {
    useSim.getState().burst(['a'])
    until('the dot of the burst is delivered to Database', () => flowEngine.arrivedAt('c') !== undefined)
    expect(useSim.getState().playing).toBe(false)
    expect(flowWorking('c')).toBeUndefined()
    useSim.getState().play()
    advanceFlow(FRAME)
    expect(flowWorking('c')).toBeUndefined()
  })
})

describe('a dot that travels by itself while the flow rests (a burst, a live event)', () => {
  const untilNothingTravels = (): void => until('nothing travels by itself any more', () => flowEngine.freeInFlight === 0)

  it('rings the shape it passes through', () => {
    useSim.getState().burst(['a'])
    untilRouteHolds()
    expect(useSim.getState().playing).toBe(false)
    expect(flowWorking('b')).toEqual(WHOLE)
  })

  it('leaves the ring of a shape whose dot the pause holds whole, all the while it passes', () => {
    useSim.getState().play()
    untilRouteHolds()
    useSim.getState().pause()
    frame()
    useSim.getState().burst(['a'])
    until('the dot of the burst is delivered to Database', () => {
      expect(flowWorking('b')).toEqual(WHOLE)
      return flowEngine.freeInFlight === 0
    })
    expect(holdsDot('b')).toBe(true)
  })

  it('is not there to stay either where it is in a shape at the moment the flow is paused, and leaves no ring behind', () => {
    // Client's own first dot is minutes away: the one dot on the stage is the live event's.
    openFlow(0.3, 0.001)
    useSim.getState().play()
    flowEngine.inject('a')
    untilRouteHolds()
    useSim.getState().pause()
    frame()
    expect(holdsDot('b')).toBe(true)
    expect(flowWorking('b')).toEqual(WHOLE)
    untilNothingTravels()
    expect(flowWorking('b')).toBeUndefined()
  })

  it('has the rings beat anew when it comes into a shape that held none: every burst beats, not the first alone', () => {
    let now = 50_000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    // The flow has played and rests.
    useSim.getState().play()
    frame()
    useSim.getState().stop()
    frame()
    useSim.getState().burst(['a'])
    untilRouteHolds()
    expect(flowBeat()).toBeLessThan(1)
    // Long after, the beats of that rest are over.
    now += BEAT * REST_BEATS * 1000
    expect(flowBeat()).toBe(1)
    untilNothingTravels()
    useSim.getState().burst(['a'])
    untilRouteHolds()
    expect(flowBeat()).toBeLessThan(1)
    now += (BEAT / 2) * 1000
    expect(flowBeat()).toBeCloseTo(0, 6)
  })
})

describe('what the engine notes of an arrival', () => {
  it('is its clock as the step that carried the dot there ended, for a dot that dwells and for one that is delivered', () => {
    useSim.getState().play()
    expect(flowEngine.arrivedAt('b')).toBeUndefined()
    untilRouteHolds()
    expect(flowEngine.arrivedAt('b')).toBe(flowEngine.stats.time)
    untilDatabaseTakes()
    expect(flowEngine.arrivedAt('c')).toBe(flowEngine.stats.time)
    // Nothing arrives at the shape that sends.
    expect(flowEngine.arrivedAt('a')).toBeUndefined()
  })

  it('is gone with the run: after a stop, and when a run that was set aside is put back', () => {
    useSim.getState().play()
    untilRouteHolds()
    const aside = flowEngine.snapshot()
    untilDatabaseTakes()
    flowEngine.restore(aside)
    expect(flowEngine.arrivedAt('b')).toBeUndefined()
    expect(flowEngine.arrivedAt('c')).toBeUndefined()
    untilDatabaseTakes()
    useSim.getState().stop()
    expect(flowEngine.arrivedAt('c')).toBeUndefined()
  })
})

describe('reading the flow', () => {
  it('asks the engine which shapes hold a dot once for each step of the flow, however many shapes ask', () => {
    useSim.getState().play()
    untilRouteHolds()
    const asked = vi.spyOn(flowEngine, 'dwelling')
    for (let round = 0; round < 3; round++) for (const id of SHAPES) flowWorking(id)
    flowBeat()
    expect(asked).toHaveBeenCalledTimes(0)
    advanceFlow(FRAME)
    for (let round = 0; round < 3; round++) for (const id of SHAPES) flowWorking(id)
    expect(asked).toHaveBeenCalledTimes(1)
  })
})

describe('the beat of the rings in Basic', () => {
  it('goes by the watching done while the flow plays: 1.2 s a beat, frame for frame', () => {
    useSim.getState().play()
    untilRouteHolds()
    const first = flowBeat()
    frames(BEAT / 2)
    // Half a beat later it is as far from the middle on the other side.
    expect(flowBeat()).toBeCloseTo(1 - first, 6)
    frames(BEAT / 2)
    expect(flowBeat()).toBeCloseTo(first, 6)
    expect(beatAt(0)).toBe(1)
  })

  it('plays three beats by the wall clock once the flow rests, and then stands at 1', () => {
    let now = 50_000
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const wall = (seconds: number): void => {
      now += seconds * 1000
    }
    useSim.getState().play()
    untilRouteHolds()
    useSim.getState().pause()
    frame()
    expect(flowBeat()).toBeLessThan(1)
    wall(BEAT / 2)
    expect(flowBeat()).toBeCloseTo(0, 6)
    wall(BEAT * (REST_BEATS - 0.5) - 0.01)
    expect(flowBeat()).toBeLessThan(1)
    wall(0.02)
    expect(flowBeat()).toBe(1)
    wall(60)
    expect(flowBeat()).toBe(1)
  })

  it('stands at 1 at once where less motion is asked for, and in a single picture', () => {
    useSim.getState().play()
    untilRouteHolds()
    frames(BEAT / 4)
    expect(flowBeat()).toBeLessThan(1)
    workStill(true)
    expect(flowBeat()).toBe(1)
    workStill(false)
    expect(flowBeat()).toBeLessThan(1)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    expect(flowBeat()).toBe(1)
  })
})

describe('the one function the shapes read in both interfaces', () => {
  it('answers from the data flow in Basic, and from the run in AI factory, where the flow stands down', () => {
    useSim.getState().play()
    untilRouteHolds()
    expect(nodeWorking('b')).toEqual(WHOLE)
    expect(workingBeat()).toBe(flowBeat())
    useUI.getState().setAppMode('factory')
    // No run is on the stage: no shape is at work there, whatever the flow holds.
    expect(holdsDot('b')).toBe(true)
    expect(nodeWorking('b')).toBeUndefined()
  })
})
