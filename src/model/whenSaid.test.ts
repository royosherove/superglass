import { describe, expect, it } from 'vitest'
import { dayWithYear, whenSaid } from './whenSaid'

describe('when something happened, as a person says it', () => {
  // Local times throughout: the words are those of the clock on the person's wall.
  const now = new Date(2026, 10, 24, 15, 30, 0)
  const at = (...time: [year: number, month: number, day: number, hour: number, minute: number, second?: number]): string => new Date(...time).toISOString()

  it('says "just now" of the last minute', () => {
    expect(whenSaid(at(2026, 10, 24, 15, 29, 1), now)).toBe('just now')
    expect(whenSaid(now.toISOString(), now)).toBe('just now')
  })

  it('says the hour and the minute of earlier the same day, two figures each', () => {
    expect(whenSaid(at(2026, 10, 24, 15, 29, 0), now)).toBe('15:29')
    expect(whenSaid(at(2026, 10, 24, 7, 5), now)).toBe('07:05')
  })

  it('says the day and the month of another day', () => {
    expect(whenSaid(at(2026, 10, 23, 23, 59), now)).toBe('23 Nov')
    expect(whenSaid(at(2026, 0, 2, 9, 0), now)).toBe('2 Jan')
  })

  it('says a day with its year in the same spelling of the month', () => {
    expect(dayWithYear(new Date(2025, 8, 24, 7, 10))).toBe('24 Sep 2025')
    expect(dayWithYear(new Date(2027, 5, 2, 23, 59))).toBe('2 Jun 2027')
  })

  it('says nothing of a stamp that is no time', () => {
    expect(whenSaid('', now)).toBe('')
    expect(whenSaid('not a time', now)).toBe('')
  })
})
