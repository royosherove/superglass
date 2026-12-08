import { describe, expect, it } from 'vitest'
import { FACTORY_LIMITS } from '../../model/validate'
import { formatMoney, formatRate, formatShare, formatSpan, parseMoney, parseRate, parseShare, parseSpan } from './index'
import { clean, held, readNumber } from './typed'

const MIN = 60
const HOUR = 3600
const DAY = 86_400

/** The steps of "Takes" (8.4): 1 s, 2, 5, 10, 20, 30 s, 1 min, 2, 5, 10, 15, 20, 30, 45 min, 1 h, 2, 4, 8 h, 1 day, 2, 3, 5 days, 1 week. */
const LADDER = [1, 2, 5, 10, 20, 30, MIN, 2 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 20 * MIN, 30 * MIN, 45 * MIN, HOUR, 2 * HOUR, 4 * HOUR, 8 * HOUR, DAY, 2 * DAY, 3 * DAY, 5 * DAY, 7 * DAY]

describe('parseSpan', () => {
  it.each([
    ['90s', 90],
    ['20 min', 20 * MIN],
    ['1.5h', 1.5 * HOUR],
    ['2 days', 2 * DAY],
    ['6m', 6 * MIN],
    ['1 week', 7 * DAY],
    ['20m', 20 * MIN],
    ['1.5 h', 1.5 * HOUR],
    ['2 d', 2 * DAY],
    ['45 Min', 45 * MIN],
    ['  3   hours ', 3 * HOUR],
    ['1 hr', HOUR],
    ['2 wks', 14 * DAY],
    ['50ms', 0.05],
    ['0.05 s', 0.05],
    ['1,5 h', 1.5 * HOUR],
    ['.5 h', 0.5 * HOUR],
    ['1 month', 30 * DAY],
  ])('reads %j', (text, seconds) => {
    expect(parseSpan(text)).toBe(seconds)
  })

  it('reads the four examples of the row "Takes" (8.4): 90s, 20 min, 1.5h, 2 days', () => {
    expect(['90s', '20 min', '1.5h', '2 days'].map((text) => parseSpan(text))).toEqual([90, 1200, 5400, 172_800])
  })

  it('reads several parts as their sum', () => {
    expect(parseSpan('1h 30m')).toBe(90 * MIN)
    expect(parseSpan('1 h 30 min')).toBe(90 * MIN)
    expect(parseSpan('1h30m')).toBe(90 * MIN)
    expect(parseSpan('2 days and 4 hours')).toBe(2 * DAY + 4 * HOUR)
    expect(parseSpan('1 h, 30 min')).toBe(90 * MIN)
    expect(parseSpan('an hour')).toBe(HOUR)
    expect(parseSpan('a day')).toBe(DAY)
  })

  it('reads a number alone as seconds, and 0 as 0', () => {
    expect(parseSpan('90')).toBe(90)
    expect(parseSpan('0')).toBe(0)
    expect(parseSpan('0 min')).toBe(0)
  })

  it('reads what 0 is called in a row back as 0: "for ever", "never", "Only when asked", "no limit"', () => {
    for (const words of ['for ever', 'forever', 'never', 'Only when asked', 'no limit', 'none']) expect(parseSpan(words)).toBe(0)
  })

  it('reads everything formatSpan says back as the same time', () => {
    for (const seconds of [0.05, 0.3, 1, 42, 59, 60, 90, 20 * MIN, 45 * MIN, HOUR, 2.5 * HOUR, 8 * HOUR, DAY, 3 * DAY, 7 * DAY, 30 * DAY, 366 * DAY]) {
      expect(parseSpan(formatSpan(seconds))).toBe(seconds)
    }
    for (const step of LADDER) expect(parseSpan(formatSpan(step))).toBe(step)
  })

  it('what formatSpan says of any time is read back as what it says: said again, the same words', () => {
    // What is said is rounded ("2.1 days"): read back and said again, it is the same words.
    for (const seconds of [0.004, 0.37, 7.77, 61, 100, 1234, 4321, 50_000, 181_440, 380_160, 1_000_000, 31_000_000]) {
      const said = formatSpan(seconds)
      const read = parseSpan(said)
      expect(read, said).not.toBeNull()
      expect(formatSpan(read ?? -1), said).toBe(said)
    }
  })

  it('holds a time to a year, which is 366 days', () => {
    expect(parseSpan('1 year')).toBe(FACTORY_LIMITS.seconds)
    expect(parseSpan('a year and a day')).toBe(FACTORY_LIMITS.seconds)
    expect(parseSpan('367 days')).toBe(FACTORY_LIMITS.seconds)
    expect(parseSpan('5 years')).toBe(FACTORY_LIMITS.seconds)
    expect(parseSpan('9999999999')).toBe(FACTORY_LIMITS.seconds)
    expect(parseSpan('2 h', HOUR)).toBe(HOUR)
  })

  it.each(['', '   ', 'abc', 'min', 'a', 'any', 'am', 'as', '-5', '-5 min', '70 %', '$0.9', '1 h 30', '5 parsecs', '1.2.3 h', '20 min!', 'NaN', 'Infinity', '1e3 s', '١٢ min'])(
    'answers null for %j',
    (text) => {
      expect(parseSpan(text)).toBeNull()
    },
  )

  it('answers null for what is not a text', () => {
    expect(parseSpan(undefined as unknown as string)).toBeNull()
    expect(parseSpan(12 as unknown as string)).toBeNull()
  })
})

describe('parseMoney', () => {
  it.each([
    ['$0.9', 0.9],
    ['$0.90', 0.9],
    ['0.9', 0.9],
    ['$ 1,250', 1250],
    ['1250', 1250],
    ['0.9 $', 0.9],
    ['90c', 0.9],
    ['90 cents', 0.9],
    ['1.5k', 1500],
    ['$1.5k', 1500],
    ['5 dollars', 5],
    ['usd 12', 12],
    ['$0.0001', 0.0001],
    ['0', 0],
    ['$0', 0],
    ['no limit', 0],
    ['nothing', 0],
  ])('reads %j', (text, dollars) => {
    expect(parseMoney(text)).toBe(dollars)
  })

  it('reads the sums of the rows "Costs", "Costs an hour" and "May spend" (8.4): $0.90, $0.50, $500', () => {
    expect(['$0.90', '$0.50', '$500'].map((text) => parseMoney(text))).toEqual([0.9, 0.5, 500])
  })

  it('reads a row’s whole text typed back: "$0.90 a visit", "$0.50 an hour", "$500 in a run", "$1.76 each"', () => {
    expect(['$0.90 a visit', '$0.50 an hour', '$500 in a run', '$1.76 each', '90c a visit'].map((text) => parseMoney(text))).toEqual([0.9, 0.5, 500, 1.76, 0.9])
    // Only what a row says after its sum: any other word is not money.
    for (const text of ['$0.90 a day', '$0.90 visit', 'a visit', '$0.90 an hour an hour', '20 min a visit']) expect(parseMoney(text), text).toBeNull()
  })

  it('reads everything formatMoney says back as the same sum', () => {
    for (const dollars of [0, 0.0001, 0.01, 0.06, 0.3, 0.9, 1.47, 41, 500, 1250, 1_000_000]) expect(parseMoney(formatMoney(dollars))).toBe(dollars)
  })

  it('what formatMoney says of any sum is read back as what it says: said again, the same words', () => {
    for (const dollars of [0.00037, 0.004, 0.126, 6.504, 31.519, 999.99, 1249.6, 57_567.2]) {
      const said = formatMoney(dollars)
      const read = parseMoney(said)
      expect(read, said).not.toBeNull()
      expect(formatMoney(read ?? -1), said).toBe(said)
    }
  })

  it('holds a sum to what a file holds, and to what the row holds', () => {
    expect(parseMoney('$9,999,999,999,999')).toBe(FACTORY_LIMITS.money)
    expect(parseMoney('700', 500)).toBe(500)
  })

  it.each(['', 'abc', '-5', '$-5', '-$5', '20 min', '20m', '1.5 h', '2 d', '70 %', '$', '$90c', '$5$', '1,2,3', 'five'])('answers null for %j', (text) => {
    expect(parseMoney(text)).toBeNull()
  })

  it('answers null for what is not a text', () => {
    expect(parseMoney(undefined as unknown as string)).toBeNull()
    expect(parseMoney(0.9 as unknown as string)).toBeNull()
  })
})

describe('parseShare', () => {
  it.each([
    ['70%', 0.7],
    ['70', 0.7],
    ['0.7', 0.7],
    ['70 %', 0.7],
    ['70 percent', 0.7],
    ['0.5%', 0.005],
    ['100', 1],
    ['100%', 1],
    ['1', 1],
    ['0', 0],
    ['0%', 0],
    ['2%', 0.02],
    ['12,5%', 0.125],
    ['never', 0],
    ['always', 1],
  ])('reads %j', (text, share) => {
    expect(parseShare(text)).toBeCloseTo(share, 9)
  })

  it('reads the shares of the rows "Makes it flawed", "Catches flawed work" and "Crashes" (8.4): 10%, 50%, 2%', () => {
    expect(['10%', '50%', '2%'].map((text) => parseShare(text))).toEqual([0.1, 0.5, 0.02])
  })

  it('reads a row’s whole text typed back: "10% of visits", "2% of visits", "In 100% of visits"', () => {
    expect(['10% of visits', '2% of visits', 'In 100% of visits', '1 in 3 of visits'].map((text) => parseShare(text))).toEqual([0.1, 0.02, 1, 0.333333])
    for (const text of ['of visits', '10% of work', 'in of visits', '10% of visits of visits']) expect(parseShare(text), text).toBeNull()
  })

  it('reads "1 in 3" as a third', () => {
    expect(parseShare('1 in 3')).toBeCloseTo(1 / 3, 5)
    expect(parseShare('1/4')).toBe(0.25)
    expect(parseShare('2 of 5')).toBe(0.4)
    expect(parseShare('1 in 0')).toBeNull()
  })

  it('never gives more than the whole', () => {
    expect(parseShare('150%')).toBe(1)
    expect(parseShare('250')).toBe(1)
    expect(parseShare('5 in 3')).toBe(1)
  })

  it('reads everything formatShare says back as the same share', () => {
    for (const share of [0, 0.01, 0.02, 0.1, 0.3, 0.5, 0.7, 0.83, 0.98, 1]) expect(parseShare(formatShare(share))).toBeCloseTo(share, 9)
    // What is said is rounded ("83%"): read back and said again, it is the same words.
    for (const share of [0.004, 0.126, 0.3333, 0.825, 0.999]) expect(formatShare(parseShare(formatShare(share)) ?? -1)).toBe(formatShare(share))
  })

  it.each(['', 'abc', '-5', '-5%', '20 min', '20m', '1.5 h', '2 d', 'no limit', '$0.9', '%', '70%%', 'seventy'])('answers null for %j', (text) => {
    expect(parseShare(text)).toBeNull()
  })

  it('answers null for what is not a text', () => {
    expect(parseShare(undefined as unknown as string)).toBeNull()
    expect(parseShare(0.7 as unknown as string)).toBeNull()
  })
})

describe('parseRate: a rate as it is typed, as the time between two arrivals', () => {
  it.each([
    ['2 an hour', 30 * MIN],
    ['10 a day', 2.4 * HOUR],
    ['1 an hour', HOUR],
    ['1 a day', DAY],
    ['1 a week', 7 * DAY],
    ['3 per minute', 20],
    ['2 every hour', 30 * MIN],
    ['4/h', 15 * MIN],
    ['4 / hour', 15 * MIN],
    ['  2   An  Hour ', 30 * MIN],
    ['0.5 a day', 2 * DAY],
    ['.5 a day', 2 * DAY],
    ['1,5 an hour', 40 * MIN],
    ['1,250 a day', 69.12],
    ['60,000 a day', 1.44],
    ['30 a min', 2],
    ['2 a s', 0.5],
  ])('reads %j', (text, seconds) => {
    expect(parseRate(text)).toBe(seconds)
  })

  it('reads the two rates of the row "Every" (8.4): "2 an hour", "10 a day"', () => {
    expect(['2 an hour', '10 a day'].map((text) => parseRate(text))).toEqual([1800, 8640])
  })

  it('reads none in any time as 0, which the row reads as "Only when asked"', () => {
    expect(parseRate('0 a day')).toBe(0)
    expect(parseRate('0 an hour')).toBe(0)
    expect(parseRate(formatRate(0, DAY))).toBe(0)
  })

  it('reads everything formatRate says back: said again in the same unit, the same words', () => {
    const cases: ReadonlyArray<readonly [count: number, over: number, unit: 'hour' | 'day']> = [
      [54, DAY, 'day'],
      [72, DAY, 'day'],
      [24, DAY, 'day'],
      [5.8, HOUR, 'hour'],
      [2.5, HOUR, 'hour'],
      [1, HOUR, 'hour'],
      [2, HOUR, 'hour'],
      [10, DAY, 'day'],
      [1, DAY, 'day'],
      [60_000, DAY, 'day'],
      [1250, DAY, 'day'],
      [1, 2 * DAY, 'day'],
      [1, 30 * DAY, 'day'],
      [704, 5 * DAY, 'day'],
      [437, 5 * DAY, 'hour'],
      [0, DAY, 'day'],
    ]
    for (const [count, over, unit] of cases) {
      const said = formatRate(count, over, unit)
      const every = parseRate(said)
      expect(every, said).not.toBeNull()
      // One arrival in that time, said in the same unit, is the rate that was read.
      expect(formatRate(1, every ?? -1, unit), said).toBe(said)
    }
    // The four rates of the menu beside "Every" are the times they stand for, to the second.
    expect([formatRate(1, HOUR, 'hour'), formatRate(2, HOUR, 'hour'), formatRate(10, DAY, 'day'), formatRate(1, DAY, 'day')].map((said) => parseRate(said))).toEqual([HOUR, 30 * MIN, 2.4 * HOUR, DAY])
  })

  it('never reads a rate above nothing as none, and holds the time to a year', () => {
    expect(parseRate('9,000,000 a s')).toBe(0.001)
    expect(parseRate('1 a year')).toBe(FACTORY_LIMITS.seconds)
    expect(parseRate('0.001 a day')).toBe(FACTORY_LIMITS.seconds)
  })

  it('a time is not a rate, and a rate is not a time: each text has one reader', () => {
    for (const text of ['20 min', 'an hour', 'a day', '90', '1 h 30 min', '2 hours']) {
      expect(parseRate(text), text).toBeNull()
      expect(parseSpan(text), text).not.toBeNull()
    }
    for (const text of ['2 an hour', '10 a day', '3 per minute', '4/h']) {
      expect(parseSpan(text), text).toBeNull()
      expect(parseRate(text), text).not.toBeNull()
    }
  })

  it.each(['', '   ', 'abc', '2', '2 an', 'an hour', '2 a fortnight', '2 a parsec', '-2 an hour', '2 an hour!', '1.2.3 a day', '1,2,3 a day', '2 a 3', '2 am', '2 a day a day', '$2 an hour', '2% a day'])(
    'answers null for %j',
    (text) => {
      expect(parseRate(text)).toBeNull()
    },
  )

  it('answers null for what is not a text', () => {
    expect(parseRate(undefined as unknown as string)).toBeNull()
    expect(parseRate(2 as unknown as string)).toBeNull()
  })
})

describe('what the readers share (typed.ts)', () => {
  it('tidies a text: lower case, one space between words, none at the ends', () => {
    expect(clean('  20   MIN ')).toBe('20 min')
    expect(clean(12 as unknown as string)).toBe('')
  })

  it('reads a number as people write one, and nothing else', () => {
    expect(readNumber('12')).toBe(12)
    expect(readNumber('1.5')).toBe(1.5)
    expect(readNumber('.5')).toBe(0.5)
    expect(readNumber('1,250')).toBe(1250)
    expect(readNumber('1,250.5')).toBe(1250.5)
    expect(readNumber('1,5')).toBe(1.5)
    for (const text of ['', '-5', '1.2.3', '1,2,3', '1e3', 'NaN', 'Infinity', '١٢']) expect(readNumber(text), text).toBeNull()
  })

  it('holds a value to the most a row holds, never below nothing, without the dust of fractions', () => {
    expect(held(0.1 + 0.2, 1, 6)).toBe(0.3)
    expect(held(700, 500, 6)).toBe(500)
    expect(held(-3, 500, 6)).toBe(0)
    expect(held(2.5, 10, 0)).toBe(3)
  })
})
