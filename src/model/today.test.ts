import { describe, expect, it } from 'vitest'
import { givesToday, readToday, setToday, tidyToday, TODAY_LIMITS, todayOf } from './today'
import type { Today } from './today'
import { cleanText } from './line'
import { regionFlag } from './testing/tagBlock'
import { markOf, MARKS_THAT_GO, withMarksThatGo } from './testing/unseenMarks'
import { FACTORY_LIMITS } from './validate'

const KEPT = [{ id: 'k1' }]
const read = (raw: unknown): { today: Today | undefined; notes: string[] } => {
  const notes: string[] = []
  return { today: readToday(raw, KEPT, (note) => notes.push(note)).today, notes }
}

describe('the numbers of today (model/today.ts)', () => {
  it('a time of today may be as long as a time of a run, and no longer', () => {
    expect(TODAY_LIMITS.leadTime).toBe(FACTORY_LIMITS.seconds)
    expect(TODAY_LIMITS.peopleTime).toBe(FACTORY_LIMITS.seconds)
  })

  it('reads what a file says as it was kept, with no warning', () => {
    const whole: Today = { leadTime: 777_600, perDay: 3, costPerDone: 410, peopleTime: 21_600, personHour: 80, from: 'the delivery lead of Northwind', kept: 'k1', workingDays: 220 }
    expect(read(whole)).toEqual({ today: whole, notes: [] })
  })

  it('an old file has no field, and nothing is said of it', () => {
    expect(read(undefined)).toEqual({ today: undefined, notes: [] })
    expect(todayOf(undefined)).toEqual({})
  })

  it('leaves out a number that is none, nothing, under nothing or past its limit, and says which', () => {
    const { today, notes } = read({ leadTime: 'nine days', perDay: 0, costPerDone: -4, peopleTime: TODAY_LIMITS.peopleTime + 1, personHour: Number.NaN, workingDays: 220 })
    expect(today).toEqual({ workingDays: 220 })
    expect(notes).toHaveLength(5)
    expect(notes[0]).toBe('The numbers of today: "A change takes" was no number over 0 within its limit: left out.')
  })

  it('leaves out a kept run the file does not hold, and says so', () => {
    const { today, notes } = read({ perDay: 3, kept: 'gone' })
    expect(today).toEqual({ perDay: 3 })
    expect(notes).toEqual(['The numbers of today named a kept run that this file does not hold: left out.'])
  })

  it('what is no object is left out with a warning, and never thrown at', () => {
    expect(read([3]).notes).toEqual(['The numbers of today were no object: left out.'])
    expect(read('9 days').today).toBeUndefined()
  })

  it('keeps the name as one line of 120 characters at the most, and working days whole', () => {
    expect(tidyToday({ from: `  the lead\n of delivery ${'x'.repeat(200)}`, workingDays: 219.6 })).toEqual({ from: `the lead of delivery ${'x'.repeat(99)}`, workingDays: 220 })
  })

  it('keeps in the name none of the marks that a text of a diagram loses, and of the others what a line keeps', () => {
    for (const mark of MARKS_THAT_GO) expect(tidyToday({ from: `the lead of North${mark}wind` })).toEqual({ from: 'the lead of Northwind' })
    for (const mark of [0x202e, 0x2066, 0x200b].map(markOf)) expect(tidyToday({ from: `North${mark}wind` })).toEqual({ from: cleanText(`North${mark}wind`, 'line') })
    expect(tidyToday({ from: `North${markOf(0x85)}wind` })).toEqual({ from: 'North wind' })
    for (const feed of [0x0b, 0x0c].map(markOf)) expect(tidyToday({ from: `North${feed}wind` })).toEqual({ from: 'North wind' })
  })

  it('leaves a flag written with tag letters out of the name whole where the limit would cut it', () => {
    expect(tidyToday({ from: `${'x'.repeat(115)}${regionFlag('gbwls')}` })).toEqual({ from: 'x'.repeat(115) })
  })

  it('keeps the name the second time as it kept it the first, to the letter, and says nothing of it then', () => {
    for (const from of [withMarksThatGo(' the lead of North', 'wind '), `${'x'.repeat(115)}${regionFlag('gbeng')}`, `a ${markOf(0x07)}\r\n${markOf(0x1b)} b\t${markOf(0x2028)}c`, `a${markOf(0xdb40)}${markOf(0x1b)}${markOf(0xdc41)}b`]) {
      const once = tidyToday({ perDay: 3, from })
      expect(tidyToday(once ?? {})).toEqual(once)
      expect(read(once)).toEqual({ today: once, notes: [] })
    }
  })

  it('says of a name of a file that held such marks one line among the repairs, with none of its words', () => {
    expect(read({ perDay: 3, from: withMarksThatGo('the lead of North', 'wind') })).toEqual({
      today: { perDay: 3, from: 'the lead of Northwind' },
      notes: ['The numbers of today: "Who gave these numbers" contained control characters, which were removed.'],
    })
  })

  it('nothing typed leaves no field in the file', () => {
    const factory: { today?: Today } = { today: { perDay: 3 } }
    setToday(factory, { from: '   ' })
    expect('today' in factory).toBe(false)
  })

  it('a page needs one of the four numbers or a kept run: a price an hour or a name alone gives none', () => {
    expect(givesToday({ personHour: 80, from: 'someone', workingDays: 220 })).toBe(false)
    expect(givesToday({ peopleTime: 3600 })).toBe(true)
    expect(givesToday({ kept: 'k1' })).toBe(true)
  })
})
