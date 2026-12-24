import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pageRate, steadyNow } from './rate'

describe('how many stretches a page may hand over in a minute', () => {
  it('refuses the one past the bound and takes the next when the oldest is a minute old', () => {
    const rate = pageRate(2)
    expect(rate.over('a', 0)).toBe(false)
    expect(rate.over('a', 1000)).toBe(false)
    expect(rate.over('a', 2000)).toBe(true)
    expect(rate.over('b', 2000)).toBe(false)
    expect(rate.over('a', 60_000)).toBe(false)
  })

  it('keeps no row of a page that handed nothing over for a minute, however many names it has seen', () => {
    const rate = pageRate(2)
    for (let load = 0; load < 500; load++) rate.over(`page-${load}`, load * 1000)
    expect(rate.pages()).toBe(60)
    rate.over('the last', 600_000)
    expect(rate.pages()).toBe(1)
  })

  it('says how long until a page is taken again: until its oldest time is a minute old, and nought where it is taken now', () => {
    const rate = pageRate(2)
    expect(rate.wait('a', 0)).toBe(0)
    rate.over('a', 0)
    rate.over('a', 1000)
    expect([rate.wait('a', 2000), rate.wait('b', 2000), rate.wait('a', 59_999), rate.wait('a', 60_000)]).toEqual([58_000, 0, 1, 0])
    expect(rate.over('a', 60_000)).toBe(false)
    expect(rate.wait('a', 60_500)).toBe(500)
  })

  it('keeps at most as many times as its bound under one name, however often it is asked', () => {
    const rate = pageRate(30)
    let taken = 0
    for (let asking = 0; asking < 10_000; asking++) if (!rate.over('every page', asking * 7)) taken++
    expect([rate.pages(), rate.times(), taken]).toEqual([1, 30, 60])
  })
})

const MINUTE = 60_000

/** Numbers from nought up to one, the same at every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
}

/** A count that is full: as many askings as its bound, all at one time of the clock. */
function full(aMinute: number, at: number) {
  const rate = pageRate(aMinute)
  for (let asking = 0; asking < aMinute; asking++) rate.over('desk', at)
  return rate
}

describe('a clock that is set back', () => {
  const NOON = 43_200_000
  const steps: [string, number[]][] = [
    ['an hour', [-3_600_000]],
    ['a second', [-1_000]],
    ['forth and back as a saw', Array.from({ length: 400 }, (_, at) => (at % 2 === 0 ? 5_000 : -9_000 * (1 + (at % 7))))],
  ]
  it.each(steps)('never makes a full count say a wait of more than a minute, nor keep more times than its bound: %s', (_what, moves) => {
    const rate = full(30, NOON)
    let clock = NOON
    const waits: number[] = []
    const kept: number[] = []
    for (const move of moves) {
      clock += move
      rate.over('desk', clock)
      waits.push(rate.wait('desk', clock))
      kept.push(rate.times())
    }
    expect(Math.max(...waits)).toBeLessThanOrEqual(MINUTE)
    expect(Math.max(...kept)).toBe(30)
  })

  it('says a wait of a minute at the most where it is asked for the wait alone', () => {
    const rate = full(2, NOON)
    expect([rate.wait('desk', NOON - 3_600_000), rate.wait('desk', NOON - 3_600_000 + 20_000), rate.wait('desk', NOON - 3_600_000 + MINUTE)]).toEqual([MINUTE, 40_000, 0])
  })

  it('takes a page again one minute after the first asking that follows the step back, though it is asked every second meanwhile', () => {
    const rate = full(30, NOON)
    const first = NOON - 3_600_000
    let after = 0
    while (after < 2 * 3_600_000 && rate.over('desk', first + after)) after += 1_000
    expect(after).toBe(MINUTE)
  })

  it('drops a page that is not asked again one minute after the first asking of any page that follows the step back', () => {
    const rate = full(2, NOON)
    const first = NOON - 3_600_000
    rate.over('another desk', first)
    expect(rate.pages()).toBe(2)
    rate.over('another desk', first + MINUTE)
    expect(rate.pages()).toBe(1)
  })

  it('never takes more than its bound in any sixty seconds of true time, where the clock steps back alone: seeded steps among seeded askings', () => {
    const random = seeded(99)
    const rate = pageRate(5)
    /** The true time only grows; the clock is the true time less what it was set back by. */
    let trueTime = 0
    let back = 0
    const taken: number[] = []
    for (let asking = 0; asking < 20_000; asking++) {
      trueTime += Math.floor(random() * 4_000)
      if (random() < 0.05) back += Math.floor(random() * 150_000)
      if (!rate.over('desk', NOON + trueTime - back)) taken.push(trueTime)
    }
    const tooSoon = taken.filter((at, nth) => nth >= 5 && at - taken[nth - 5] < MINUTE)
    expect(tooSoon).toEqual([])
    expect(taken.length).toBeGreaterThan(1_000)
  })
})

/** The count of a minute as it was reckoned before a time later than now counted as now: the yardstick of the row below. */
function pageRateBefore(aMinute: number) {
  const handed = new Map<string, number[]>()
  const recentOf = (page: string, now: number): number[] => (handed.get(page) ?? []).filter((at) => now - at < MINUTE)
  return {
    pages: () => handed.size,
    times: () => [...handed.values()].reduce((sum, times) => sum + times.length, 0),
    over(page: string, now: number) {
      for (const [name, times] of handed) if (now - times[times.length - 1] >= MINUTE) handed.delete(name)
      const recent = recentOf(page, now)
      if (recent.length >= aMinute) return true
      handed.set(page, [...recent, now])
      return false
    },
    wait(page: string, now: number) {
      const recent = recentOf(page, now)
      return recent.length >= aMinute ? MINUTE - (now - recent[0]) : 0
    },
  }
}

describe('a clock that never goes back', () => {
  it('is answered as it was reckoned before: ten thousand seeded askings under seeded names, over and wait the same, each', () => {
    const random = seeded(2_837)
    const [now, before] = [pageRate(4), pageRateBefore(4)]
    let clock = 0
    let differ = 0
    let refused = 0
    for (let asking = 0; asking < 10_000; asking++) {
      clock += random() < 0.2 ? 0 : Math.floor(random() * 9_000)
      const name = `desk-${Math.floor(random() * 6)}`
      const [waitNow, waitBefore] = [now.wait(name, clock), before.wait(name, clock)]
      const [overNow, overBefore] = random() < 0.8 ? [now.over(name, clock), before.over(name, clock)] : [false, false]
      if (waitNow !== waitBefore || overNow !== overBefore || now.pages() !== before.pages() || now.times() !== before.times()) differ++
      if (overNow) refused++
    }
    expect(differ).toBe(0)
    expect(refused).toBeGreaterThan(500)
  })
})

describe('a clock that only goes forth', () => {
  it.each([
    [30, 7],
    [6, 11],
    [80, 13],
  ])('lets its bound of %i through in the fullest sixty seconds, and never one more: 100,000 seeded askings', (aMinute, seed) => {
    const random = seeded(seed)
    const rate = pageRate(aMinute)
    let clock = 0
    const taken: number[] = []
    for (let asking = 0; asking < 100_000; asking++) {
      clock += Math.floor(random() * (random() < 0.02 ? 90_000 : 400))
      if (!rate.over('desk', clock)) taken.push(clock)
    }
    // Every sixty seconds that begin with an asking that was taken: the fullest of all begins with one.
    let most = 0
    for (let first = 0, past = 0; first < taken.length; first++) {
      while (past < taken.length && taken[past] - taken[first] < MINUTE) past++
      most = Math.max(most, past - first)
    }
    expect(most).toBe(aMinute)
    expect(taken.length).toBeGreaterThan(20 * aMinute)
  })

  it('is the clock of the voice service: whole milliseconds that never go back, read 10,000 times', () => {
    const read = Array.from({ length: 10_000 }, steadyNow)
    expect(read.filter((at, nth) => !Number.isInteger(at) || at < 0 || (nth > 0 && at < read[nth - 1]))).toEqual([])
  })

  it('is the only clock that a count is written with: neither the count nor the road of speech names the date', () => {
    const named = ['./rate.ts', '../aloud/routes.ts'].filter((file) => /\bDate\b/.test(readFileSync(new URL(file, import.meta.url), 'utf8')))
    expect(named).toEqual([])
  })
})
