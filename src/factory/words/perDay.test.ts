import { describe, expect, it } from 'vitest'
import type { FactoryRun } from '../../model/types'
import { aDayFigure, donePerDay, workingDays } from './perDay'

const HOUR = 3600
const OFFICE = { from: 9, to: 17, weekends: false }
/** A run that began on a Monday at nine, lasted so long and got so many done. */
const run = (ended: number, done: number): FactoryRun => ({ scenario: { clock: { day: 0, hour: 9, lasts: 0, seed: 1 } }, ended, totals: { done } }) as unknown as FactoryRun

describe('done a day: the one rule (words/perDay.ts)', () => {
  it('one working day of eight office hours is one day: 11 done are "11 a day", not "1.4 an hour"', () => {
    expect(workingDays(run(8 * HOUR, 11), OFFICE)).toBe(1)
    expect(donePerDay(run(8 * HOUR, 11), OFFICE)).toBe('11 a day')
  })

  it('two working days: Monday at nine to Tuesday at five', () => {
    expect(workingDays(run(32 * HOUR, 22), OFFICE)).toBe(2)
    expect(donePerDay(run(32 * HOUR, 22), OFFICE)).toBe('11 a day')
  })

  it('a week with a weekend is five working days, and seven where the office works weekends', () => {
    expect(workingDays(run(7 * 24 * HOUR, 110), OFFICE)).toBe(5)
    expect(donePerDay(run(7 * 24 * HOUR, 110), OFFICE)).toBe('22 a day')
    expect(workingDays(run(7 * 24 * HOUR, 110), { ...OFFICE, weekends: true })).toBe(7)
  })

  it('a run is never less than one working day: an hour of it does not make 3 done "24 a day"', () => {
    expect(donePerDay(run(HOUR, 3), OFFICE)).toBe('3 a day')
  })

  it('the figure alone, for a sentence that says "a working day" itself', () => {
    expect(aDayFigure(704, 5)).toBe('141')
    expect(aDayFigure(5, 2)).toBe('2.5')
  })
})
