import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { inTheHostsCheck, processorMs, quickestAndLast, quickestOf, roomFor, steadyMs } from './time'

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

describe('a clock that the caller hands over', () => {
  it('is read in place of the wall\'s clock, as a run begins and as it ends', () => {
    // The wall's clock has no reading to give: a look at it fails the test.
    clockReads()
    const readings = [0, 7, 10, 12, 20, 25]
    expect(quickestOf(3, () => {}, () => readings.shift() ?? Number.NaN)).toBe(2)
    expect(readings).toEqual([])
  })
})

describe('processorMs: the time that this process has had on a processor', () => {
  /** Stands still for that many ms of the wall's clock and uses no processor. */
  const wait = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

  it('stands nearly still while the process waits, where the wall\'s clock goes on', () => {
    expect(quickestOf(3, () => wait(50))).toBeGreaterThan(45)
    expect(quickestOf(3, () => wait(50), processorMs)).toBeLessThan(25)
  })

  it('goes on while the process works', () => {
    const began = processorMs()
    const until = performance.now() + 20
    while (performance.now() < until);
    expect(processorMs() - began).toBeGreaterThan(0)
  })
})

describe('steadyMs: the clock for two times that are held against each other', () => {
  it('is the wall\'s clock on Windows, where the processor\'s moves in steps too large for a quick run', () => {
    clockReads(41.5)
    expect(steadyMs('win32')).toBe(41.5)
  })

  it('is the processor\'s clock on another system: the wall\'s is not read', () => {
    clockReads()
    expect(steadyMs('linux')).toBeGreaterThan(0)
    expect(steadyMs('darwin')).toBeGreaterThan(0)
  })
})

describe('itByTheClock: a row whose bound only a clock can hold', () => {
  it('is skipped where the variable CI is set to anything, and runs where it is not set or empty', () => {
    expect(['true', '1'].map((ci) => inTheHostsCheck(ci))).toEqual([true, true])
    expect(inTheHostsCheck('')).toBe(false)
  })

  // The host's runner sets CI by itself for every step; a workflow that named the variable could take it away.
  it('is skipped in every check of the host: no workflow names the variable CI', () => {
    const workflows = fileURLToPath(new URL('../../.github/workflows', import.meta.url))
    const files = readdirSync(workflows).filter((file) => file.endsWith('.yml'))
    expect(files).toContain('check.yml')
    expect(files.filter((file) => /^\s*CI\s*:/m.test(readFileSync(join(workflows, file), 'utf8')))).toEqual([])
  })
})

describe('roomFor: the bound of a row that is heavy by what it works out', () => {
  it('is four times the slowest measure in ms, the measure counted in whole seconds upwards', () => {
    expect([1, 63, 65.3, 0.2].map((seconds) => roomFor(seconds))).toEqual([4_000, 252_000, 264_000, 4_000])
  })

  it('refuses a measure that is no time: nothing, less than nothing, no number and no end', () => {
    for (const seconds of [0, -3, Number.NaN, Infinity]) expect(() => roomFor(seconds)).toThrow('A bound is four times a measure of some seconds')
  })
})
