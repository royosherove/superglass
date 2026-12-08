import { describe, expect, it } from 'vitest'
import { markIn, namedTicks, sayValue, spread, valueTicks } from './ticks'

const HOUR = 3600
const DAY = 86_400

describe('valueTicks', () => {
  it('names zero, the top, and the half when the half is worth naming', () => {
    expect(valueTicks(150, 'count', 120)).toEqual([0, 75, 150])
    expect(valueTicks(200, 'count', 120)).toEqual([0, 100, 200])
    expect(valueTicks(10, 'count', 120)).toEqual([0, 5, 10])
    expect(valueTicks(2 * DAY, 'time', 120)).toEqual([0, DAY, 2 * DAY])
    expect(valueTicks(3 * HOUR, 'time', 120)).toEqual([0, 1.5 * HOUR, 3 * HOUR])
    expect(valueTicks(1000, 'money', 120)).toEqual([0, 500, 1000])
    expect(valueTicks(0.3, 'money', 120)).toEqual([0, 0.15, 0.3])
  })

  it('never names half a piece of work, half a cent, or a time that would be said rounded', () => {
    expect(valueTicks(1, 'count', 120)).toEqual([0, 1])
    expect(valueTicks(5, 'count', 120)).toEqual([0, 5])
    expect(valueTicks(2, 'count', 120)).toEqual([0, 1, 2])
    expect(valueTicks(0.01, 'money', 120)).toEqual([0, 0.01])
    // Half of 45 min is 22.5 min, which reads "23 min": not named.
    expect(valueTicks(45 * 60, 'time', 120)).toEqual([0, 45 * 60])
    expect(valueTicks(15 * 60, 'time', 120)).toEqual([0, 7.5 * 60, 15 * 60])
  })

  it('names fewer values on a low axis', () => {
    expect(valueTicks(200, 'count', 50)).toEqual([0, 200])
    expect(valueTicks(200, 'count', 20)).toEqual([200])
  })

  it('names every value there is room for when it is not told the room', () => {
    expect(valueTicks(200, 'count')).toEqual([0, 100, 200])
  })

  it('has zero alone on an axis with no top', () => {
    expect(valueTicks(0, 'count', 120)).toEqual([0])
    expect(valueTicks(Number.NaN, 'time', 120)).toEqual([0])
    expect(valueTicks(Number.POSITIVE_INFINITY, 'money', 120)).toEqual([0])
  })
})

describe('sayValue', () => {
  it('says a count whole, with its thousands apart', () => {
    expect(sayValue(146, 'count')).toBe('146')
    expect(sayValue(1250.4, 'count')).toBe('1,250')
    expect(sayValue(0, 'count')).toBe('0')
    expect(sayValue(3, 'count')).toBe('3')
  })

  it('says a small count that is not whole with one decimal', () => {
    expect(sayValue(2.4, 'count')).toBe('2.4')
    expect(sayValue(0.33, 'count')).toBe('0.3')
    expect(sayValue(2.98, 'count')).toBe('3')
    expect(sayValue(0.04, 'count')).toBe('0')
    expect(sayValue(51.6, 'count')).toBe('52')
  })

  it('says a time and a sum as the rest of the interface does', () => {
    expect(sayValue(32 * HOUR, 'time')).toBe('1.3 days')
    expect(sayValue(20 * 60, 'time')).toBe('20 min')
    expect(sayValue(0, 'time')).toBe('0 s')
    expect(sayValue(6.5, 'money')).toBe('$6.50')
    expect(sayValue(825, 'money')).toBe('$825')
    expect(sayValue(0, 'money')).toBe('$0')
  })

  it('says a dash for what is no number', () => {
    expect(sayValue(Number.NaN, 'count')).toBe('–')
    expect(sayValue(Number.NaN, 'time')).toBe('–')
    expect(sayValue(Number.NaN, 'money')).toBe('–')
  })
})

describe('namedTicks', () => {
  const week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((label, day) => ({ at: day * DAY, label }))

  it('names every tick when there is room, but not one whose name would run past the end', () => {
    // 5 days on 300 px: a day is 60 px, a name of three letters 19.5 px. "Sat" starts at the very end.
    expect(namedTicks(week, 5 * DAY, 300)).toEqual([0, 1, 2, 3, 4])
  })

  it('names every second or every third one when the names would run into each other', () => {
    // A day is 24 px: "Mon" and its gap need 26. Then a day is 12 px.
    expect(namedTicks(week, 5 * DAY, 120)).toEqual([0, 2, 4])
    expect(namedTicks(week, 5 * DAY, 60)).toEqual([0, 3])
  })

  it('starts each name at its tick, in the width of its letters', () => {
    const hours = ['09:00', '12:00', '15:00'].map((label, i) => ({ at: i * 3 * HOUR, label }))
    // 8 hours on 160 px: three hours are 60 px, "09:00" is 5 letters of 10 px and a gap of 10. "15:00" would
    // end at 170 px, past the end; on 200 px it ends at the end.
    expect(namedTicks(hours, 8 * HOUR, 160, 10)).toEqual([0, 1])
    expect(namedTicks(hours, 8 * HOUR, 200, 10)).toEqual([0, 1, 2])
  })

  it('names nothing on an axis with no length or no width', () => {
    expect(namedTicks(week, 0, 300)).toEqual([])
    expect(namedTicks(week, 5 * DAY, 0)).toEqual([])
    expect(namedTicks([], 5 * DAY, 300)).toEqual([])
  })
})

describe('spread', () => {
  it('leaves labels where they want to be when they do not meet', () => {
    expect(spread([10, 60, 30], 12, 100)).toEqual([10, 60, 30])
  })

  it('pushes labels that would overlap apart, in the order of where they want to be', () => {
    expect(spread([40, 42, 44], 12, 100)).toEqual([40, 52, 64])
    expect(spread([44, 40, 42], 12, 100)).toEqual([64, 40, 52])
  })

  it('keeps every label inside the room', () => {
    expect(spread([-5, 200], 12, 100)).toEqual([0, 88])
    // Three at the foot: the last stands on the foot and the others stack above it.
    expect(spread([95, 96, 97], 12, 100)).toEqual([64, 76, 88])
  })

  it('keeps the order of two labels that want the same place', () => {
    expect(spread([50, 50], 12, 100)).toEqual([50, 62])
  })

  it('spreads them evenly, overlapping, when the room is too small for all', () => {
    expect(spread([5, 6, 7, 8], 12, 30)).toEqual([0, 6, 12, 18])
    expect(spread([5], 12, 6)).toEqual([0])
  })

  it('has nothing to place for no labels', () => {
    expect(spread([], 12, 100)).toEqual([])
  })
})

describe('markIn', () => {
  const marks = [
    { at: 1.5 * DAY, say: 'Reviewers: 1 person, now 2' },
    { at: 4 * DAY, say: 'The budget is spent' },
  ]

  it('finds the mark that falls in a slice of the axis', () => {
    // Four days in four slices: a day and a half in is the second slice.
    expect(markIn(marks, 4 * DAY, 1, 4)?.say).toBe('Reviewers: 1 person, now 2')
    expect(markIn(marks, 4 * DAY, 0, 4)).toBeUndefined()
    expect(markIn(marks, 4 * DAY, 2, 4)).toBeUndefined()
    // In 120 slices of 48 minutes it is the 46th.
    expect(markIn(marks, 4 * DAY, 45, 120)?.say).toBe('Reviewers: 1 person, now 2')
    expect(markIn(marks, 4 * DAY, 44, 120)).toBeUndefined()
  })

  it('counts a mark at the very end for the last slice', () => {
    expect(markIn(marks, 4 * DAY, 3, 4)?.say).toBe('The budget is spent')
  })

  it('finds nothing on an axis with no length or no slices', () => {
    expect(markIn(marks, 0, 0, 4)).toBeUndefined()
    expect(markIn(marks, 4 * DAY, 0, 0)).toBeUndefined()
    expect(markIn([], 4 * DAY, 0, 4)).toBeUndefined()
  })
})
