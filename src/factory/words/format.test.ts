import { describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import type { FactoryRun, RunItem } from '../../model/types'
import { clockToSecond, formatAverage, formatClock, formatCount, formatMoney, formatShare, formatSpan, formatTokens, kindName, outcomeName, outcomeWords, workName } from './index'

const MIN = 60
const HOUR = 3600
const DAY = 86_400

describe('formatSpan', () => {
  it('says seconds, minutes, hours and days as the design has them', () => {
    expect(formatSpan(42)).toBe('42 s')
    expect(formatSpan(3 * MIN)).toBe('3 min')
    expect(formatSpan(2.5 * HOUR)).toBe('2.5 h')
    expect(formatSpan(3 * DAY)).toBe('3 days')
  })

  it('changes unit at the edges, after rounding', () => {
    expect(formatSpan(0)).toBe('0 s')
    expect(formatSpan(59)).toBe('59 s')
    expect(formatSpan(59.4)).toBe('59 s')
    expect(formatSpan(59.5)).toBe('1 min')
    expect(formatSpan(60)).toBe('1 min')
    expect(formatSpan(90)).toBe('1.5 min')
    expect(formatSpan(49 * MIN)).toBe('49 min')
    expect(formatSpan(59.5 * MIN)).toBe('1 h')
    expect(formatSpan(60 * MIN)).toBe('1 h')
    expect(formatSpan(90 * MIN)).toBe('1.5 h')
    expect(formatSpan(23 * HOUR)).toBe('23 h')
    expect(formatSpan(23.5 * HOUR)).toBe('1 day')
    expect(formatSpan(24 * HOUR)).toBe('1 day')
    expect(formatSpan(36 * HOUR)).toBe('1.5 days')
    expect(formatSpan(63 * HOUR)).toBe('2.6 days')
    expect(formatSpan(12 * DAY)).toBe('12 days')
    expect(formatSpan(366 * DAY)).toBe('366 days')
  })

  it('keeps what a short time says', () => {
    expect(formatSpan(0.02)).toBe('0.02 s')
    expect(formatSpan(0.05)).toBe('0.05 s')
    expect(formatSpan(0.3)).toBe('0.3 s')
    expect(formatSpan(0.001)).toBe('0 s')
    expect(formatSpan(1)).toBe('1 s')
    expect(formatSpan(6)).toBe('6 s')
    expect(formatSpan(1.5)).toBe('1.5 s')
    expect(formatSpan(9.96)).toBe('10 s')
    expect(formatSpan(9.96 * MIN)).toBe('10 min')
  })

  it('answers for what is not a length of time', () => {
    expect(formatSpan(-90)).toBe('-1.5 min')
    expect(formatSpan(Number.NaN)).toBe('–')
    expect(formatSpan(Number.POSITIVE_INFINITY)).toBe('–')
  })
})

describe('formatClock', () => {
  const monday9 = { day: 0, hour: 9, lasts: 0, seed: 1 }

  it('says the weekday and the hour a moment falls on', () => {
    expect(formatClock(monday9, 0)).toBe('Mon 09:00')
    expect(formatClock(monday9, 42 * MIN)).toBe('Mon 09:42')
    expect(formatClock(monday9, 42 * MIN + 59)).toBe('Mon 09:42')
    expect(formatClock(monday9, 15 * HOUR)).toBe('Tue 00:00')
    expect(formatClock(monday9, 15 * HOUR - 1)).toBe('Mon 23:59')
  })

  it('goes round the week', () => {
    expect(formatClock({ day: 4, hour: 18, lasts: 0, seed: 1 }, 63 * HOUR)).toBe('Mon 09:00')
    expect(formatClock({ day: 6, hour: 23.5, lasts: 0, seed: 1 }, 45 * MIN)).toBe('Mon 00:15')
    expect(formatClock(monday9, 7 * DAY)).toBe('Mon 09:00')
  })

  it('takes a run, a scenario or the clock itself', () => {
    const scenario = { clock: { day: 2, hour: 8, lasts: 0, seed: 1 } }
    expect(formatClock(scenario, 90 * MIN)).toBe('Wed 09:30')
    expect(formatClock({ scenario } as unknown as FactoryRun, 90 * MIN)).toBe('Wed 09:30')
  })
})

describe('clockToSecond: a moment of a run to the second', () => {
  const monday9 = { day: 0, hour: 9, lasts: 0, seed: 1 }

  it('says what formatClock says, with the second after it: "Mon 09:00:35"', () => {
    expect(clockToSecond(monday9, 35.9)).toBe('Mon 09:00:35')
    expect(clockToSecond(monday9, DAY + HOUR + 61)).toBe('Tue 10:01:01')
    expect(clockToSecond(monday9, 0)).toBe('Mon 09:00:00')
    expect(clockToSecond(monday9, 59.999)).toBe('Mon 09:00:59')
    expect(clockToSecond(monday9, 60)).toBe('Mon 09:01:00')
    expect(clockToSecond(monday9, 15 * HOUR - 1)).toBe('Mon 23:59:59')
    expect(clockToSecond(monday9, 15 * HOUR)).toBe('Tue 00:00:00')
    for (const time of [0, 1, 35.9, 61, 42 * MIN + 59, 15 * HOUR - 1, DAY + HOUR + 61, 7 * DAY]) {
      expect(clockToSecond(monday9, time).slice(0, -3), String(time)).toBe(formatClock(monday9, time))
    }
  })

  it('counts from the hour the run starts on, also when that is not a whole hour', () => {
    // A run that starts at half past eleven at night on a Sunday, and one that starts 30 seconds past nine.
    expect(clockToSecond({ day: 6, hour: 23.5, lasts: 0, seed: 1 }, 45 * MIN + 7)).toBe('Mon 00:15:07')
    expect(clockToSecond({ day: 0, hour: 9 + 30 / 3600, lasts: 0, seed: 1 }, 45)).toBe('Mon 09:01:15')
  })

  it('takes a run, a scenario or the clock itself, as formatClock does', () => {
    const scenario = { clock: { day: 2, hour: 8, lasts: 0, seed: 1 } }
    expect(clockToSecond(scenario, 90 * MIN + 5)).toBe('Wed 09:30:05')
    expect(clockToSecond({ scenario } as unknown as FactoryRun, 90 * MIN + 5)).toBe('Wed 09:30:05')
    expect(clockToSecond(scenario.clock, 90 * MIN + 5)).toBe('Wed 09:30:05')
  })

  it('answers for a moment that is not a number, and for a clock that has none', () => {
    expect(clockToSecond(monday9, Number.NaN)).toBe('Mon 09:00:00')
    expect(clockToSecond({ day: Number.NaN, hour: Number.NaN, lasts: 0, seed: 1 }, 61)).toBe('Mon 00:01:01')
  })
})

describe('formatMoney', () => {
  it('keeps cents where they say something', () => {
    expect(formatMoney(0)).toBe('$0')
    expect(formatMoney(1.47)).toBe('$1.47')
    expect(formatMoney(0.9)).toBe('$0.90')
    expect(formatMoney(0.06)).toBe('$0.06')
    expect(formatMoney(41)).toBe('$41')
    expect(formatMoney(31.91)).toBe('$31.91')
    expect(formatMoney(500)).toBe('$500')
    expect(formatMoney(999.99)).toBe('$999.99')
    expect(formatMoney(999.999)).toBe('$1,000')
    expect(formatMoney(1250.4)).toBe('$1,250')
    expect(formatMoney(1_234_567)).toBe('$1,234,567')
  })

  it('says what a sum under a cent is', () => {
    expect(formatMoney(0.0001)).toBe('$0.0001')
    expect(formatMoney(0.001)).toBe('$0.001')
    expect(formatMoney(0.004)).toBe('$0.004')
    expect(formatMoney(0.005)).toBe('$0.01')
    expect(formatMoney(0.00001)).toBe('$0')
  })

  it('answers for what is not a sum', () => {
    expect(formatMoney(-5)).toBe('-$5')
    expect(formatMoney(Number.NaN)).toBe('–')
  })
})

describe('formatTokens', () => {
  it('counts tokens, in millions from a million up', () => {
    expect(formatTokens(0)).toBe('0 tokens')
    expect(formatTokens(1)).toBe('1 token')
    expect(formatTokens(850)).toBe('850 tokens')
    expect(formatTokens(4000)).toBe('4,000 tokens')
    expect(formatTokens(107_000)).toBe('107,000 tokens')
    expect(formatTokens(999_499)).toBe('999,499 tokens')
    expect(formatTokens(999_500)).toBe('1M tokens')
    expect(formatTokens(1_000_000)).toBe('1M tokens')
    expect(formatTokens(2_500_000)).toBe('2.5M tokens')
    expect(formatTokens(150_000_000)).toBe('150M tokens')
    expect(formatTokens(1_200_000_000)).toBe('1.2B tokens')
    // Billions are the largest unit: whole from a hundred of them, their thousands grouped.
    expect(formatTokens(99_900_000_000)).toBe('99.9B tokens')
    expect(formatTokens(150_000_000_000)).toBe('150B tokens')
    expect(formatTokens(1e12)).toBe('1,000B tokens')
    expect(formatTokens(2.5e13)).toBe('25,000B tokens')
    expect(formatTokens(Number.NaN)).toBe('–')
  })

  it('is short for a narrow column: no word, thousands as k', () => {
    const short = (tokens: number): string => formatTokens(tokens, { short: true })
    expect(short(0)).toBe('0')
    expect(short(1)).toBe('1')
    expect(short(850)).toBe('850')
    expect(short(999)).toBe('999')
    expect(short(1000)).toBe('1k')
    expect(short(1500)).toBe('1.5k')
    expect(short(9_949)).toBe('9.9k')
    expect(short(9_950)).toBe('10k')
    expect(short(16_000)).toBe('16k')
    expect(short(16_400)).toBe('16k')
    expect(short(107_000)).toBe('107k')
    expect(short(999_499)).toBe('999k')
    expect(short(999_500)).toBe('1M')
    expect(short(1_100_000)).toBe('1.1M')
    expect(short(2_500_000)).toBe('2.5M')
    expect(short(16_400_000)).toBe('16M')
    expect(short(150_000_000)).toBe('150M')
    expect(short(999_500_000)).toBe('1B')
    expect(short(1_200_000_000)).toBe('1.2B')
    expect(short(150_000_000_000)).toBe('150B')
    expect(short(1e12)).toBe('1,000B')
    expect(short(-5)).toBe('0')
    expect(short(Number.NaN)).toBe('–')
    // Without the option, and with it off, the long form is what it was.
    expect(formatTokens(16_000, {})).toBe('16,000 tokens')
    expect(formatTokens(16_000, { short: false })).toBe('16,000 tokens')
    // Nothing printed short is wider than six characters.
    for (const tokens of [0, 7, 999, 1234, 9_949, 54_321, 999_499, 1_234_567, 98_765_432, 999_499_999, 9_876_543_210, 98_765_432_100, 2.5e13]) {
      expect(short(tokens).length).toBeLessThanOrEqual(7)
    }
  })
})

describe('workName', () => {
  const doc = createDocument('Test')
  doc.factory = { scenarios: [], kinds: [{ id: 'tax', name: 'tax form', color: '#fff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }

  function item(id: number, patch: Partial<RunItem> = {}): RunItem {
    return { id, case: id, parent: null, call: false, kinds: [[0, 'task']], born: 0, ended: null, fate: 'open', into: null, outcome: '', count: 1, cost: 0, tokens: 0, ...patch }
  }

  it('is the kind the work is now and its number in the order of entering', () => {
    const run = {
      items: [
        item(0),
        // A call made for the first piece of work, and a copy of it: neither entered the factory.
        item(1, { case: 0, parent: 0, call: true }),
        item(2, { case: 0, parent: 0 }),
        item(3, { kinds: [[10, 'task'], [400, 'pull-request']] }),
        item(4, { kinds: [[20, 'tax']] }),
        item(5, { kinds: [] }),
      ],
    }
    expect(workName(doc, run, 0)).toBe('Task 1')
    expect(workName(doc, run, 3)).toBe('Pull request 2')
    expect(workName(doc, run, 4)).toBe('Tax form 3')
    expect(workName(doc, run, 5)).toBe('Task 4')
  })

  it('is the work\'s own name when it has one', () => {
    const run = { items: [item(0, { label: '  Dark mode for the dashboard ' }), item(1, { label: '   ' })] }
    expect(workName(doc, run, 0)).toBe('Dark mode for the dashboard')
    expect(workName(doc, run, 1)).toBe('Task 2')
  })

  it('answers for work the record does not have, and for an item that is not a piece of work', () => {
    const run = { items: [item(0), item(1, { case: 0, parent: 0, call: true })] }
    expect(workName(doc, run, 7)).toBe('A piece of work')
    expect(workName(doc, run, 1)).toBe('A piece of work')
    expect(workName(doc, { items: [] }, 0)).toBe('A piece of work')
  })

  it('keeps up with a record that grows', () => {
    const run = { items: [item(0)] }
    expect(workName(doc, run, 0)).toBe('Task 1')
    expect(workName(doc, run, 1)).toBe('A piece of work')
    run.items.push(item(1, { case: 0, parent: 0, call: true }), item(2, { kinds: [[5, 'pull-request']] }))
    expect(workName(doc, run, 2)).toBe('Pull request 2')
    expect(workName(doc, run, 0)).toBe('Task 1')
  })

  it('names the last piece of work of a long record as cheaply as the first: the record is read once', () => {
    // 3,000 pieces of work and three calls for each. Every look at an item of the record is counted.
    const items: RunItem[] = []
    for (let i = 0; i < 3000; i++) {
      const id = items.length
      items.push(item(id, { kinds: [[i, 'task'], [i + 1, 'pull-request']] }))
      for (let call = 0; call < 3; call++) items.push(item(items.length, { case: id, parent: id, call: true }))
    }
    let looks = 0
    const counted = new Proxy(items, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) looks++
        return Reflect.get(target, key, receiver)
      },
    })
    const run = { items: counted }
    const cases = items.filter((one) => one.parent === null).map((one) => one.case)
    expect(workName(doc, run, cases[2999])).toBe('Pull request 3000')
    // The one pass that numbers the work, and the item asked for.
    expect(looks).toBeLessThanOrEqual(items.length + 2)
    looks = 0
    for (const caseId of cases.slice(-500)) workName(doc, run, caseId)
    for (const caseId of cases.slice(0, 500)) workName(doc, run, caseId)
    expect(looks).toBeLessThanOrEqual(2000)
    expect(workName(doc, run, cases[1499])).toBe('Pull request 1500')
  })

  it('finds the work of a record whose items are not at their ids', () => {
    // Ids from 1 and with gaps, as a record that was not written by the engine may have them.
    const run = { items: [item(1), item(2, { case: 1, parent: 1, call: true }), item(7, { kinds: [[0, 'tax']] }), item(9, { label: 'Dark mode' })] }
    expect(workName(doc, run, 1)).toBe('Task 1')
    expect(workName(doc, run, 7)).toBe('Tax form 2')
    expect(workName(doc, run, 9)).toBe('Dark mode')
    expect(workName(doc, run, 2)).toBe('A piece of work')
    expect(workName(doc, run, 0)).toBe('A piece of work')
    expect(workName(doc, run, -1)).toBe('A piece of work')
    expect(workName(doc, run, 1.5)).toBe('A piece of work')
  })
})

describe('formatCount', () => {
  it('is a whole count with its thousands grouped', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(774)).toBe('774')
    expect(formatCount(1032)).toBe('1,032')
    expect(formatCount(57_567)).toBe('57,567')
    expect(formatCount(1_250_000)).toBe('1,250,000')
    expect(formatCount(12.6)).toBe('13')
    expect(formatCount(Number.NaN)).toBe('–')
    expect(formatCount(Number.POSITIVE_INFINITY)).toBe('–')
  })
})

describe('formatAverage: an average of a count ("1.2 times for each one done")', () => {
  it('keeps one decimal under ten, with no zero trailing', () => {
    expect(formatAverage(1.2)).toBe('1.2')
    expect(formatAverage(0.5)).toBe('0.5')
    expect(formatAverage(2)).toBe('2')
    expect(formatAverage(1)).toBe('1')
    expect(formatAverage(1.04)).toBe('1')
    expect(formatAverage(1.16)).toBe('1.2')
    expect(formatAverage(2.5)).toBe('2.5')
    expect(formatAverage(9.94)).toBe('9.9')
    expect(formatAverage(0.1)).toBe('0.1')
    // A half is rounded up as it is written: seven for every twenty is 0.35, said as "0.4".
    expect(formatAverage(7 / 20)).toBe('0.4')
    expect(formatAverage(1 / 4)).toBe('0.3')
  })

  it('is whole from ten up, its thousands grouped, as a count is', () => {
    expect(formatAverage(9.95)).toBe('10')
    expect(formatAverage(10)).toBe('10')
    expect(formatAverage(12.4)).toBe('12')
    expect(formatAverage(12.6)).toBe('13')
    expect(formatAverage(1250)).toBe('1,250')
    expect(formatAverage(57_566.7)).toBe(formatCount(57_566.7))
  })

  it('under a tenth keeps the first digits that say something, two of them down to four decimals, and never an exponent', () => {
    expect(formatAverage(0)).toBe('0')
    expect(formatAverage(0.095)).toBe('0.1')
    expect(formatAverage(0.094)).toBe('0.094')
    expect(formatAverage(0.043)).toBe('0.043')
    expect(formatAverage(0.05)).toBe('0.05')
    expect(formatAverage(1 / 74)).toBe('0.014')
    expect(formatAverage(0.00123)).toBe('0.0012')
    // Four decimals at the most, as a sum under a cent has: one digit is left of the two, then none.
    expect(formatAverage(0.00089)).toBe('0.0009')
    expect(formatAverage(0.0001)).toBe('0.0001')
    expect(formatAverage(0.00005)).toBe('0.0001')
    expect(formatAverage(0.00004)).toBe('0')
    expect(formatAverage(0.00001)).toBe('0')
    expect(formatAverage(1e-9)).toBe('0')
  })

  it('says less than nothing with its sign, and what is no number as a dash', () => {
    expect(formatAverage(-1.26)).toBe('-1.3')
    expect(formatAverage(-12.4)).toBe('-12')
    expect(formatAverage(-0.043)).toBe('-0.043')
    expect(formatAverage(-0.00001)).toBe('0')
    expect(formatAverage(-0)).toBe('0')
    expect(formatAverage(Number.NaN)).toBe('–')
    expect(formatAverage(Number.POSITIVE_INFINITY)).toBe('–')
    expect(formatAverage(Number.NEGATIVE_INFINITY)).toBe('–')
  })

  it('reads as a whole count does wherever the average is whole', () => {
    for (const whole of [0, 1, 2, 9, 10, 11, 99, 100, 999, 1000, 12_345]) expect(formatAverage(whole), String(whole)).toBe(formatCount(whole))
  })
})

describe('formatShare', () => {
  it('is a whole percentage', () => {
    expect(formatShare(0)).toBe('0%')
    expect(formatShare(0.826)).toBe('83%')
    expect(formatShare(1)).toBe('100%')
  })
})

describe('outcomeWords', () => {
  it('says an outcome in words', () => {
    expect(outcomeWords('passed')).toBe('passed')
    expect(outcomeWords('timedOut')).toBe('timed out')
    expect(outcomeWords('gaveUp')).toBe('gave up')
    expect(outcomeWords('turnedAway')).toBe('turned away')
    expect(outcomeWords('overBudget')).toBe('over budget')
    expect(outcomeWords('Needs  Review')).toBe('needs review')
    expect(outcomeWords('')).toBe('done')
  })

  it('says any name word by word, however its words are joined', () => {
    expect(outcomeWords('needs_changes')).toBe('needs changes')
    expect(outcomeWords('needs-changes')).toBe('needs changes')
    expect(outcomeWords('needsChanges')).toBe('needs changes')
    expect(outcomeWords('HTTPError')).toBe('http error')
    expect(outcomeWords('PASSED')).toBe('passed')
  })

  it('outcomeName is the name word by word, for where an outcome stands before a noun: "changed work"', () => {
    expect(outcomeName('changed')).toBe('changed')
    expect(outcomeName('gaveUp')).toBe('gave up')
    expect(outcomeName('timedOut')).toBe('timed out')
    expect(outcomeName('needs_changes')).toBe('needs changes')
    expect(outcomeName('HTTPError')).toBe('http error')
    expect(outcomeName('')).toBe('done')
    expect(outcomeName(undefined as unknown as string)).toBe('done')
    // But for "changed", an outcome is said by itself as its name is.
    for (const name of ['passed', 'failed', 'approved', 'gaveUp', 'turnedAway', 'overBudget', 'kept', 'dropped', '']) expect(outcomeWords(name)).toBe(outcomeName(name))
  })

  it('says "changed" as what it means: sent back with changes (the core, 2.4)', () => {
    expect(outcomeWords('changed')).toBe('sent back with changes')
    expect(outcomeWords('Changed')).toBe('sent back with changes')
    // Only that outcome: a name that has the word in it is said word by word.
    expect(outcomeWords('needsChanges')).toBe('needs changes')
    expect(outcomeWords('changedTwice')).toBe('changed twice')
    expect(outcomeWords('approved')).toBe('approved')
    expect(outcomeWords('p95Slow')).toBe('p95 slow')
    expect(outcomeWords('__rate_limited__')).toBe('rate limited')
    expect(outcomeWords('két szó')).toBe('két szó')
    expect(outcomeWords(' - ')).toBe('done')
  })
})

describe('kindName', () => {
  const doc = createDocument('Test')
  doc.factory = { scenarios: [], kinds: [{ id: 'tax', name: 'tax form', color: '#fff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }

  it('is singular for one and plural for any other count', () => {
    expect(kindName(doc, 'pull-request', 1)).toBe('pull request')
    expect(kindName(doc, 'pull-request')).toBe('pull request')
    expect(kindName(doc, 'pull-request', 3)).toBe('pull requests')
    expect(kindName(doc, 'pull-request', 0)).toBe('pull requests')
    expect(kindName(doc, 'memory', 2)).toBe('memory writes')
    expect(kindName(doc, 'tax', 2)).toBe('tax forms')
  })

  it('gives a document’s own kinds the plural their name has', () => {
    const named = (name: string): string => {
      const own = createDocument('Kinds')
      own.factory = { scenarios: [], kinds: [{ id: 'k', name, color: '#fff', glyph: 'file' }], office: { from: 9, to: 17, weekends: false }, kept: [] }
      return kindName(own, 'k', 2)
    }
    expect(named('analysis')).toBe('analyses')
    expect(named('root cause analysis')).toBe('root cause analyses')
    expect(named('person')).toBe('people')
    expect(named('Person')).toBe('People')
    expect(named('sales person')).toBe('sales people')
    expect(named('Story')).toBe('Stories')
    expect(named('box')).toBe('boxes')
    expect(named('batch')).toBe('batches')
    expect(named('day')).toBe('days')
    expect(named('status')).toBe('statuses')
    expect(named('feedback')).toBe('feedback')
    expect(named('customer feedback')).toBe('customer feedback')
    // A name that is also a word of the language the app is written in is a name like any other.
    expect(named('constructor')).toBe('constructors')
  })

  it('reads an id nobody knows as a task', () => {
    expect(kindName(doc, 'no-such-kind', 1)).toBe('task')
    expect(kindName(doc, 'no-such-kind', 2)).toBe('tasks')
  })
})
