import { afterEach, describe, expect, it, vi } from 'vitest'
import { quickestAndLast, quickestOf } from './time'

/** The clock as a list of readings: each run reads it twice, as it begins and as it ends. */
function clockReads(...readings: number[]): void {
  const left = [...readings]
  vi.spyOn(performance, 'now').mockImplementation(() => {
    const next = left.shift()
    if (next === undefined) throw new Error('the clock was read more often than the runs need')
    return next
  })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('quickestOf: the quickest of several runs, in ms', () => {
  it('answers the least of the runs, wherever it stands among them, and counts no time between two runs', () => {
    // Three runs of 7, 2 and 5 ms, with 3 and 8 ms between them.
    clockReads(0, 7, 10, 12, 20, 25)
    expect(quickestOf(3, () => {})).toBe(2)
    clockReads(0, 2, 10, 17, 20, 25)
    expect(quickestOf(3, () => {})).toBe(2)
    clockReads(0, 7, 10, 15, 20, 22)
    expect(quickestOf(3, () => {})).toBe(2)
  })

  it('answers the one run\'s time when it is asked for one', () => {
    clockReads(100, 104.5)
    expect(quickestOf(1, () => {})).toBe(4.5)
  })

  it('runs the work exactly that many times, each told its number from 0', () => {
    const told: number[] = []
    quickestOf(5, (run) => told.push(run))
    expect(told).toEqual([0, 1, 2, 3, 4])
  })

  it.each([0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])('refuses %s runs, and does not run the work', (runs) => {
    let ran = 0
    // The work gives up by itself: were runs without end taken, the test would fail and not run for ever.
    const work = (): void => {
      if (++ran > 3) throw new Error('the work was run')
    }
    expect(() => quickestOf(runs, work)).toThrow(`A time is read of one run or more, not of ${runs}.`)
    expect(ran).toBe(0)
  })

  it('refuses work that answers a promise, at its first run: it is not over when its time is read', () => {
    let ran = 0
    const later = async (): Promise<void> => {
      ran++
    }
    expect(() => quickestOf(5, later)).toThrow('The work answered a promise')
    expect(ran).toBe(1)
  })

  it('refuses a clock that stood still while the work ran, as under fake timers: such a time holds no bound', () => {
    clockReads(40, 40, 40, 40)
    expect(() => quickestOf(2, () => {})).toThrow('The clock stood still')
  })
})

describe('quickestAndLast: the quickest time, with what the last run answered', () => {
  it('answers what the LAST run answered beside the least time, though another run was the quickest', () => {
    clockReads(0, 2, 10, 17, 20, 25)
    expect(quickestAndLast(3, (run) => `answer ${run}`)).toEqual({ ms: 2, last: 'answer 2' })
  })

  it('refuses a number of runs under 1 as quickestOf does', () => {
    expect(() => quickestAndLast(0, () => 1)).toThrow('A time is read of one run or more, not of 0.')
  })
})
