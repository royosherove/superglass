// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOTS_UP_TO } from '../../hoverFlow/large'
import { useLoopsAlone } from '../../sim/loopsPlay'
import { flowEngine } from '../../sim/runtime'
import { useSim } from '../../sim/simStore'
import { switchMotionHeld, useMotionHeld } from '../../store/motionHeld'
import { useUI } from '../../store/uiStore'
import { SLOW_FRAME_MS, TURN_RESTS_MS } from '../miniature/measures'
import { nextStepIn } from '../miniature/motion'
import { MARCH_SLOW_FRAME_MS, MARCH_SPEED, marchedInto, marchedMs, marchStands, marchStep, marchStepIn, pageHoldsStill } from './march'
import type { MarchStands } from './march'
import { madeSteps } from './marchTestkit'

/** A drawing of so many connectors. */
const drawing = (count: number) => ({ edges: Object.fromEntries(Array.from({ length: count }, (_, i) => [`e${i}`, {}])) })
const SMALL = drawing(3)

/** What each reason of the moment is made by, and what takes it away again. */
const MADE: Record<Exclude<MarchStands, 'picture' | 'large' | 'slow' | 'resting'>, { make: () => void; end: () => void }> = {
  'less motion': {
    make: () => vi.stubGlobal('matchMedia', () => ({ matches: true })),
    end: () => vi.unstubAllGlobals(),
  },
  held: {
    make: () => void switchMotionHeld(),
    end: () => useMotionHeld.setState({ held: false }),
  },
  hidden: {
    make: () => vi.spyOn(document, 'hidden', 'get').mockReturnValue(true),
    end: () => vi.restoreAllMocks(),
  },
  plays: {
    make: () => useSim.setState({ playing: true }),
    end: () => useSim.setState({ playing: false }),
  },
  paused: {
    make: () => vi.spyOn(flowEngine, 'pristine', 'get').mockReturnValue(false),
    end: () => vi.restoreAllMocks(),
  },
}

beforeEach(() => {
  useUI.setState({ appMode: 'basic', exporting: false })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  useSim.setState({ playing: false })
  useLoopsAlone.setState({ playing: false, flows: false })
  useMotionHeld.setState({ held: false })
  useUI.setState({ appMode: 'factory' })
})

describe('the sum of the march', () => {
  it('adds what passed since the step before, and a slow frame at the most', () => {
    const before = marchedMs()
    marchStep(16)
    expect(marchedMs() - before).toBe(16)
    marchStep(SLOW_FRAME_MS + 1)
    expect(marchedMs() - before).toBe(16 + SLOW_FRAME_MS)
    marchStep(60_000)
    expect(marchedMs() - before).toBe(16 + 2 * SLOW_FRAME_MS)
  })

  it.each([-1, -60_000, Number.NaN, 0])('adds nothing for a span of %s', (span) => {
    const before = marchedMs()
    marchStep(span)
    expect(marchedMs()).toBe(before)
  })

  it('asks its next step at the pace of the small model', () => {
    for (const took of [0, 1, 4, 9.5, 10, 16, 30, 50, 120]) expect(marchStepIn(took)).toBe(nextStepIn(took))
  })

  it('hands a line less than one period however long the drawing was open', () => {
    const period = 17.5
    // A day of steps, each as long as a step may be.
    for (let step = 0; step < (24 * 3600 * 1000) / SLOW_FRAME_MS; step++) marchStep(SLOW_FRAME_MS)
    const at = marchedInto(period)
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBeLessThan(period)
    marchStep(10)
    // The next step moves the dashes on by what ten milliseconds are, or by that less one period.
    const moved = (marchedInto(period) - at + period) % period
    expect(moved).toBeCloseTo((10 * MARCH_SPEED) / 1000, 6)
  })

  it.each([0, -3, Number.NaN, Number.POSITIVE_INFINITY])('hands a line of period %s nothing', (period) => {
    expect(marchedInto(period)).toBe(0)
  })
})

describe('whether the lines of a page stand for as long as it is open', () => {
  afterEach(() => window.history.replaceState(null, '', '/'))

  it.each([
    ['?ui=0', true],
    ['?sample=tiny&ui=0&mode=2d', true],
    ['', false],
    ['?ui=1', false],
    ['?sample=tiny', false],
    ['?quiet=0', false],
  ])('a page opened with the address %j: %s', (address, still) => {
    window.history.replaceState(null, '', `/${address}`)
    expect(pageHoldsStill()).toBe(still)
  })
})

describe('whether the lines move at this moment', () => {
  it('moves where nothing holds it', () => {
    expect(marchStands('demand', SMALL)).toBeNull()
  })

  it('stands while a picture or a film is made', () => {
    expect(marchStands('never', SMALL)).toBe('picture')
  })

  it.each(Object.keys(MADE) as (keyof typeof MADE)[])('stands by %s and moves again when it ends', (reason) => {
    MADE[reason].make()
    expect(marchStands('demand', SMALL)).toBe(reason)
    MADE[reason].end()
    expect(marchStands('demand', SMALL)).toBeNull()
  })

  it('moves on a drawing of as many connectors as the dots move on and stands on one more', () => {
    expect(marchStands('demand', drawing(DOTS_UP_TO))).toBeNull()
    expect(marchStands('demand', drawing(DOTS_UP_TO + 1))).toBe('large')
  })

  it('stands while a run or the loops play where the data flow stands down, and moves at Pause', () => {
    useUI.setState({ appMode: 'factory' })
    vi.spyOn(flowEngine, 'pristine', 'get').mockReturnValue(false)
    expect(marchStands('demand', SMALL)).toBeNull()
    useLoopsAlone.setState({ playing: true })
    expect(marchStands('demand', SMALL)).toBe('plays')
  })

  it('says the first reason that holds, in one order', () => {
    const large = drawing(DOTS_UP_TO + 1)
    for (const reason of Object.keys(MADE) as (keyof typeof MADE)[]) MADE[reason].make()
    const said: (MarchStands | null)[] = [marchStands('never', large), marchStands('demand', large)]
    vi.unstubAllGlobals()
    said.push(marchStands('demand', large))
    MADE.held.end()
    said.push(marchStands('demand', large))
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    said.push(marchStands('demand', large), marchStands('demand', SMALL))
    useSim.setState({ playing: false })
    said.push(marchStands('demand', SMALL))
    expect(said).toEqual(['picture', 'less motion', 'held', 'hidden', 'large', 'plays', 'paused'])
    // The two that the steps of the driver hold: slow steps right behind a large drawing, the rest last.
    const { stage, frame, due } = madeSteps()
    frame(MARCH_SLOW_FRAME_MS + 1)
    frame(MARCH_SLOW_FRAME_MS + 1)
    useSim.setState({ playing: true })
    const held: (MarchStands | null)[] = [marchStands('demand', large), marchStands('demand', SMALL)]
    due()
    held.push(marchStands('demand', SMALL))
    frame()
    due(stage.at + TURN_RESTS_MS)
    useSim.setState({ playing: false })
    held.push(marchStands('demand', SMALL))
    vi.restoreAllMocks()
    held.push(marchStands('demand', SMALL))
    expect(held).toEqual(['large', 'slow', 'plays', 'paused', 'resting'])
  })
})
