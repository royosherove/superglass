import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { packArtwork } from '../../art/registry'
import { buildRelief } from '../../art/relief'
import type { Relief } from '../../art/relief'
import { artOutlines, outlinesKnown } from './artOutline'
import { TRACE_TURN_MS, traceAhead, tracesWaiting } from './traceAhead'

/** A relief of its own for every call: nothing has traced it. */
function picture(id = 'tiles/planning'): Relief {
  const art = packArtwork(id)
  if (!art) throw new Error(`No picture ${id}`)
  return buildRelief(art, { width: art.width, depth: art.depth, height: art.height ?? 20 })
}

/** One turn of the page's event loop: a turn of tracing that was booked has run. */
function later(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

async function idle(): Promise<void> {
  while (tracesWaiting() > 0) await later()
}

/** Makes every look at the clock find it this many milliseconds on: a turn then has time for one picture. */
function slowClock(step: number): void {
  let time = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (time += step))
}

beforeEach(async () => {
  await idle()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('tracing pictures ahead', () => {
  it('traces nothing in the call: the picture waits for a turn, and is remembered after it', async () => {
    const relief = picture()
    traceAhead(relief)
    expect(outlinesKnown(relief)).toBeUndefined()
    expect(tracesWaiting()).toBe(1)
    await idle()
    expect(tracesWaiting()).toBe(0)
    // Remembered where everybody asks: the very outlines.
    const known = outlinesKnown(relief)
    expect(known?.length).toBeGreaterThan(0)
    expect(artOutlines(relief)).toBe(known)
  })

  it('lists a picture once however often it is asked for, and not at all once it is traced', async () => {
    const relief = picture()
    traceAhead(relief)
    traceAhead(relief)
    traceAhead(relief, () => {})
    expect(tracesWaiting()).toBe(1)
    await idle()
    traceAhead(relief)
    traceAhead(relief, () => {})
    expect(tracesWaiting()).toBe(0)
  })

  it('takes at least one picture a turn and stops when its time is gone, so no turn is long', async () => {
    slowClock(TRACE_TURN_MS)
    const reliefs = [picture('tiles/alarm'), picture('tiles/batch'), picture('tiles/budget')]
    for (const relief of reliefs) traceAhead(relief)
    await later()
    expect(reliefs.map((relief) => !!outlinesKnown(relief))).toEqual([true, false, false])
    await later()
    expect(reliefs.map((relief) => !!outlinesKnown(relief))).toEqual([true, true, false])
    await later()
    expect(reliefs.map((relief) => !!outlinesKnown(relief))).toEqual([true, true, true])
    expect(tracesWaiting()).toBe(0)
  })

  it('takes several pictures in a turn that has the time', async () => {
    // The clock stands still: the turn's time is never gone.
    vi.spyOn(performance, 'now').mockReturnValue(0)
    const reliefs = [picture('tiles/alarm'), picture('tiles/batch'), picture('tiles/budget')]
    for (const relief of reliefs) traceAhead(relief)
    await later()
    expect(reliefs.every((relief) => !!outlinesKnown(relief))).toBe(true)
  })

  it('takes the pictures something on the stage waits for first, and tells whoever waits, once, after the turn', async () => {
    slowClock(TRACE_TURN_MS)
    const [first, second, shown] = [picture('tiles/alarm'), picture('tiles/batch'), picture('tiles/budget')]
    const draw = vi.fn()
    const other = vi.fn()
    traceAhead(first)
    traceAhead(second)
    // Asked for ahead, and then something is drawn without it: it moves to the front.
    traceAhead(shown)
    traceAhead(shown, draw)
    traceAhead(shown, draw)
    traceAhead(shown, other)
    expect(tracesWaiting()).toBe(3)
    // Not before the call returns.
    expect(draw).not.toHaveBeenCalled()
    await later()
    expect([first, second, shown].map((relief) => !!outlinesKnown(relief))).toEqual([false, false, true])
    expect(draw).toHaveBeenCalledTimes(1)
    expect(other).toHaveBeenCalledTimes(1)
    await idle()
    expect([first, second].every((relief) => !!outlinesKnown(relief))).toBe(true)
    expect(draw).toHaveBeenCalledTimes(1)
  })

  it('tells whoever waits also when someone else traced the picture meanwhile', async () => {
    const relief = picture()
    const draw = vi.fn()
    traceAhead(relief, draw)
    const traced = artOutlines(relief)
    await idle()
    expect(draw).toHaveBeenCalledTimes(1)
    expect(outlinesKnown(relief)).toBe(traced)
  })

  describe('in a browser that says when it is idle', () => {
    let turns: Array<{ run: (deadline: IdleDeadline) => void; timeout: number | undefined }>

    beforeEach(() => {
      turns = []
      vi.stubGlobal('requestIdleCallback', (run: (deadline: IdleDeadline) => void, options?: IdleRequestOptions) => {
        turns.push({ run, timeout: options?.timeout })
        return turns.length
      })
    })

    it('waits for an idle moment, and not for ever on a page that has none', () => {
      const timers = vi.spyOn(globalThis, 'setTimeout')
      traceAhead(picture())
      traceAhead(picture('tiles/alarm'))
      // One turn is booked for all that waits, with the browser, and with a limit to the wait.
      expect(turns).toHaveLength(1)
      expect(turns[0].timeout).toBeGreaterThan(0)
      expect(turns[0].timeout).toBeLessThanOrEqual(1000)
      expect(timers).not.toHaveBeenCalled()
      turns[0].run({ didTimeout: false, timeRemaining: () => 50 })
      expect(tracesWaiting()).toBe(0)
      expect(turns).toHaveLength(1)
    })

    it('traces for as long as the browser says it is idle, and books the next turn for the rest', () => {
      const reliefs = [picture('tiles/alarm'), picture('tiles/batch'), picture('tiles/budget')]
      for (const relief of reliefs) traceAhead(relief)
      // Idle for two looks at the time, then not.
      let looks = 0
      turns[0].run({ didTimeout: false, timeRemaining: () => (++looks < 2 ? 20 : 0) })
      expect(reliefs.map((relief) => !!outlinesKnown(relief))).toEqual([true, true, false])
      expect(turns).toHaveLength(2)
      turns[1].run({ didTimeout: false, timeRemaining: () => 0 })
      expect(tracesWaiting()).toBe(0)
      expect(turns).toHaveLength(2)
    })

    it('takes a short turn of its own when the page was never idle within the wait', () => {
      slowClock(TRACE_TURN_MS)
      const reliefs = [picture('tiles/alarm'), picture('tiles/batch')]
      for (const relief of reliefs) traceAhead(relief)
      // The browser gives up waiting: it says it has no time, whatever it is asked.
      turns[0].run({ didTimeout: true, timeRemaining: () => 0 })
      expect(reliefs.map((relief) => !!outlinesKnown(relief))).toEqual([true, false])
      turns[1].run({ didTimeout: true, timeRemaining: () => 0 })
      expect(tracesWaiting()).toBe(0)
    })

    it('goes on to the other pictures after one that cannot be traced, and still tells who waits', () => {
      const broken = {} as Relief
      const good = picture()
      const draw = vi.fn()
      traceAhead(broken)
      traceAhead(good, draw)
      // What is waited for goes first, in the same turn as long as there is time; the broken one stops its turn.
      expect(() => turns[0].run({ didTimeout: false, timeRemaining: () => 50 })).toThrow()
      expect(outlinesKnown(good)?.length).toBeGreaterThan(0)
      expect(draw).toHaveBeenCalledTimes(1)
      expect(tracesWaiting()).toBe(0)
      // Asked again, the broken picture throws again, where it is asked.
      const another = picture('tiles/alarm')
      traceAhead(broken)
      traceAhead(another)
      expect(() => turns[turns.length - 1].run({ didTimeout: false, timeRemaining: () => 50 })).toThrow()
      expect(tracesWaiting()).toBe(1)
      turns[turns.length - 1].run({ didTimeout: false, timeRemaining: () => 50 })
      expect(outlinesKnown(another)?.length).toBeGreaterThan(0)
    })
  })
})
