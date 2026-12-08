import { describe, expect, it } from 'vitest'
import { FACTORY_LIMITS } from '../../model/validate'
import { factory } from '../engine/testkit'
import * as words from '../words'
import { formatMoney, formatSpan, formatTokens } from '../words'
import { doerWords, parseCount, parseMoney, parseShare, parseSpan, roleSentence, roleWords, SPAN_LADDER, START_VARIES_WORDS, VARIES_WORDS, variesWords } from './words'

const MIN = 60
const HOUR = 3600
const DAY = 86_400

describe('SPAN_LADDER', () => {
  it('is the steps of "Takes", as the design lists them', () => {
    expect(SPAN_LADDER.map(formatSpan)).toEqual([
      '1 s',
      '2 s',
      '5 s',
      '10 s',
      '20 s',
      '30 s',
      '1 min',
      '2 min',
      '5 min',
      '10 min',
      '15 min',
      '20 min',
      '30 min',
      '45 min',
      '1 h',
      '2 h',
      '4 h',
      '8 h',
      '1 day',
      '2 days',
      '3 days',
      '5 days',
      '7 days',
    ])
  })

  it('only goes up, and stays inside what a file holds', () => {
    for (let i = 1; i < SPAN_LADDER.length; i++) expect(SPAN_LADDER[i]).toBeGreaterThan(SPAN_LADDER[i - 1])
    expect(SPAN_LADDER[SPAN_LADDER.length - 1]).toBe(7 * DAY)
    expect(SPAN_LADDER[SPAN_LADDER.length - 1]).toBeLessThanOrEqual(FACTORY_LIMITS.seconds)
    expect(Object.isFrozen(SPAN_LADDER)).toBe(true)
  })
})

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

  it('reads what 0 is called in a row back as 0', () => {
    for (const words of ['for ever', 'forever', 'never', 'Only when asked', 'no limit']) expect(parseSpan(words)).toBe(0)
  })

  it('reads everything formatSpan says back as the same time', () => {
    for (const seconds of [0.05, 0.3, 1, 42, 59, 60, 90, 20 * MIN, 45 * MIN, HOUR, 2.5 * HOUR, 8 * HOUR, DAY, 3 * DAY, 7 * DAY, 30 * DAY, 366 * DAY]) {
      expect(parseSpan(formatSpan(seconds))).toBe(seconds)
    }
    for (const step of SPAN_LADDER) expect(parseSpan(formatSpan(step))).toBe(step)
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

  it('reads everything formatMoney says back as the same sum', () => {
    for (const dollars of [0, 0.0001, 0.01, 0.06, 0.3, 0.9, 1.47, 41, 500, 1250, 1_000_000]) expect(parseMoney(formatMoney(dollars))).toBe(dollars)
  })

  it('holds a sum to what a file holds, and to what the row holds', () => {
    expect(parseMoney('$9,999,999,999,999')).toBe(FACTORY_LIMITS.money)
    expect(parseMoney('700', 500)).toBe(500)
  })

  it.each(['', 'abc', '-5', '$-5', '-$5', '20 min', '20m', '1.5 h', '2 d', '70 %', '$', '$90c', '$5$', '1,2,3', 'five'])('answers null for %j', (text) => {
    expect(parseMoney(text)).toBeNull()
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

  it.each(['', 'abc', '-5', '-5%', '20 min', '20m', '1.5 h', '2 d', 'no limit', '$0.9', '%', '70%%', 'seventy'])('answers null for %j', (text) => {
    expect(parseShare(text)).toBeNull()
  })
})

describe('parseCount', () => {
  it.each([
    ['12', 12],
    ['0', 0],
    ['1,000', 1000],
    ['no limit', 0],
    ['No Limit', 0],
    ['unlimited', 0],
    ['never', 0],
    ['one by one', 0],
    ['2 people', 2],
    ['3 laps', 3],
    ['8 in one visit', 8],
    ['× 3', 3],
    ['x3', 3],
    ['2.4', 2],
    ['2.5', 3],
  ])('reads %j', (text, count) => {
    expect(parseCount(text)).toBe(count)
  })

  it('holds a count to what a file holds, and to what the row holds', () => {
    expect(parseCount('1000000')).toBe(FACTORY_LIMITS.workers)
    expect(parseCount('5000', FACTORY_LIMITS.times)).toBe(FACTORY_LIMITS.times)
    expect(parseCount('99999999999999999999')).toBe(FACTORY_LIMITS.workers)
  })

  it.each(['', 'abc', '-5', '- 5', '70 %', '$0.9', 'people', 'two', '1.2.3', '3!', 'NaN'])('answers null for %j', (text) => {
    expect(parseCount(text)).toBeNull()
  })

  it.each([
    ['20k', 20_000],
    ['20K', 20_000],
    ['107k', 107_000],
    ['1.5M tokens', 1_500_000],
    ['1M tokens', 1_000_000],
    ['16M tokens', 16_000_000],
    ['1.2B tokens', FACTORY_LIMITS.tokens],
    ['0.5B', 500_000_000],
    ['20 k', 20_000],
    ['3 thousand', 3000],
    ['2 million tokens', 2_000_000],
    ['60,000 tokens', 60_000],
  ])('reads thousands, millions and billions as they are said: %j', (text, count) => {
    expect(parseCount(text, FACTORY_LIMITS.tokens)).toBe(count)
  })

  it('reads back what formatTokens says, long and short', () => {
    for (const tokens of [0, 1, 999, 20_000, 999_499, 999_500, 1_000_000, 1_500_000, 16_000_000, 250_000_000, 1_000_000_000]) {
      const said = formatTokens(tokens)
      const read = parseCount(said, FACTORY_LIMITS.tokens)
      // What is said is rounded ("1.5M tokens"): read back and said again, it is the same words.
      expect(read, said).not.toBeNull()
      expect(formatTokens(read ?? -1), said).toBe(said)
      expect(formatTokens(parseCount(formatTokens(tokens, { short: true }), FACTORY_LIMITS.tokens) ?? -1, { short: true })).toBe(formatTokens(tokens, { short: true }))
    }
  })

  it.each(['20min', '2people', '5 m', '8 b', '20kk', '1.5mm tokens', '0.3', '0.3 s', '0.4 people', '0.0004k'])(
    'never reads another number into %j: null',
    (text) => {
      expect(parseCount(text, FACTORY_LIMITS.tokens)).toBeNull()
    },
  )

  it('nothing is still nothing, and a count beyond the row is held to it', () => {
    expect(parseCount('0')).toBe(0)
    expect(parseCount('0.0')).toBe(0)
    expect(parseCount('0k')).toBe(0)
    expect(parseCount('20k', FACTORY_LIMITS.times)).toBe(FACTORY_LIMITS.times)
    expect(parseCount('2M')).toBe(FACTORY_LIMITS.workers)
  })
})

describe('parseCount, for a count that is not tokens', () => {
  const count = (text: string): number | null => parseCount(text, FACTORY_LIMITS.workers, false)

  it('reads no letter for thousands, millions or billions: "6m" was six minutes in the wrong row', () => {
    for (const text of ['6m', '6M', '20k', '20 k', '1.2B', '1.5m agents']) expect(count(text), text).toBeNull()
    // Where the row holds tokens the same texts are read, as before.
    expect(parseCount('6m', FACTORY_LIMITS.tokens)).toBe(6_000_000)
    expect(parseCount('20k', FACTORY_LIMITS.tokens)).toBe(20_000)
    expect(parseCount('20 k', FACTORY_LIMITS.tokens)).toBe(20_000)
    expect(parseCount('6m', FACTORY_LIMITS.tokens, true)).toBe(6_000_000)
  })

  it('reads no time as a count: "20 min" is not twenty, of tokens either', () => {
    for (const text of ['20 min', '2 days', '90 s', '1 h', '3 weeks', '5 minutes']) {
      expect(count(text), text).toBeNull()
      expect(parseCount(text, FACTORY_LIMITS.tokens), text).toBeNull()
    }
    // The words of what is counted are still a unit, in every row.
    expect(parseCount('20 tokens', FACTORY_LIMITS.tokens)).toBe(20)
    expect(parseCount('8 in one visit', FACTORY_LIMITS.times)).toBe(8)
    expect(count('2 at a time')).toBe(2)
  })

  it('still reads a number, its unit, the words in full and the words for nothing', () => {
    expect(count('12')).toBe(12)
    expect(count('1,000')).toBe(1000)
    expect(count('× 3')).toBe(3)
    expect(count('2 people')).toBe(2)
    expect(count('5 runs')).toBe(5)
    expect(count('3 laps')).toBe(3)
    expect(count('3 thousand')).toBe(3000)
    expect(count('2 million')).toBe(100_000)
    expect(count('no limit')).toBe(0)
    expect(count('one by one')).toBe(0)
    expect(count('0')).toBe(0)
    for (const text of ['', 'abc', '-2', '0.3', '20min']) expect(count(text), text).toBeNull()
  })
})

describe('one reader of what is typed, one sentence for who works and what a connector is (15.3)', () => {
  it('the five that moved to the words folder are the very same functions here: nothing is written twice', () => {
    expect(parseSpan).toBe(words.parseSpan)
    expect(parseMoney).toBe(words.parseMoney)
    expect(parseShare).toBe(words.parseShare)
    expect(doerWords).toBe(words.doerWords)
    expect(roleSentence).toBe(words.roleSentence)
  })
})

describe('doerWords', () => {
  it('says who works at a shape', () => {
    expect(doerWords('agent')).toBe('an agent')
    expect(doerWords('code')).toBe('code')
    expect(doerWords('person')).toBe('a person')
    expect(doerWords('system')).toBe('a system')
  })

  it('says how many shapes they work at, as the line about the whole factory does', () => {
    expect(doerWords('agent', 12)).toBe('12 by agents')
    expect(doerWords('code', 4)).toBe('4 by code')
    expect(doerWords('person', 3)).toBe('3 by people')
    expect(doerWords('system', 23)).toBe('23 systems')
    expect(doerWords('agent', 0)).toBe('0 by agents')
  })

  it('says one of them as one', () => {
    expect(doerWords('agent', 1)).toBe('1 by an agent')
    expect(doerWords('code', 1)).toBe('1 by code')
    expect(doerWords('person', 1)).toBe('1 by a person')
    expect(doerWords('system', 1)).toBe('1 system')
  })
})

describe('variesWords', () => {
  it('has the four words of a time that varies', () => {
    expect(variesWords(0)).toBe('Always the same')
    expect(variesWords(0.3)).toBe('A little')
    expect(variesWords(0.6)).toBe('A lot')
    expect(variesWords(1)).toBe('Sometimes much longer')
    expect(VARIES_WORDS.map((word) => word.value)).toEqual([0, 0.3, 0.6, 1])
  })

  it('has the three words of a shape that starts work', () => {
    expect(variesWords(0, true)).toBe('Like a clock')
    expect(variesWords(0.5, true)).toBe('Roughly')
    expect(variesWords(1, true)).toBe('At random')
    expect(START_VARIES_WORDS.map((word) => word.value)).toEqual([0, 0.5, 1])
  })

  it('reads "Custom" for a value between', () => {
    expect(variesWords(0.45)).toBe('Custom')
    expect(variesWords(0.5)).toBe('Custom')
    expect(variesWords(0.3, true)).toBe('Custom')
    expect(variesWords(0.1 + 0.2)).toBe('A little')
    expect(variesWords(Number.NaN)).toBe('Custom')
  })
})

describe('roleWords and roleSentence', () => {
  it('names the four things a connector can be', () => {
    expect((['flow', 'call', 'uses', 'link'] as const).map(roleWords)).toEqual(['Hand-off', 'Call', 'Uses', 'Relation'])
  })

  it('says the four sentences of the design, with both names', () => {
    const graph = factory(
      [
        { id: 'ci', label: 'CI pipeline' },
        { id: 'fixer', label: 'CI fixer' },
        { id: 'coder', label: 'Coding agent' },
        { id: 'gateway', label: 'LLM gateway' },
        { id: 'computer', label: 'Cloud computer', workers: 4 },
        { id: 'developer', label: 'Developer' },
        { id: 'session', label: 'Session' },
      ],
      [
        { id: 'handoff', from: 'ci', to: 'fixer', role: 'flow' },
        { id: 'call', from: 'coder', to: 'gateway', role: 'call' },
        { id: 'use', from: 'coder', to: 'computer', role: 'uses' },
        { id: 'relation', from: 'developer', to: 'session', role: 'link' },
      ],
    )
    const said = (id: string): string => {
      const link = graph.links.get(id)
      if (!link) throw new Error(`no link ${id}`)
      return roleSentence(link, graph)
    }
    expect(said('handoff')).toBe('A hand-off: the work travels on to CI fixer.')
    expect(said('call')).toBe('A call: Coding agent asks LLM gateway and waits for the answer. The work stays at Coding agent.')
    expect(said('use')).toBe('A use: while it works, Coding agent holds one of Cloud computer.')
    expect(said('relation')).toBe('A relation: nothing travels. It only says that Developer has to do with Session.')
  })

  it('still says a sentence when a shape has no name or is not in the graph', () => {
    const graph = factory([{ id: 'a', label: 'A' }], [])
    const link = { id: 'x', edgeId: 'x', diagram: null, from: 'a', to: 'gone', label: '', role: 'flow', carries: '', on: '', share: 1, times: 1, parks: false, only: '' } as const
    expect(roleSentence(link, graph)).toBe('A hand-off: the work travels on to this shape.')
  })
})
