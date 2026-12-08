import { describe, expect, it } from 'vitest'
import { readFactory, simulate } from '../engine'
import { lineWithReviewer } from '../engine/testcases'
import { factoryDoc, scenario } from '../engine/testkit'
import { formatRate, formatRates, rateUnit } from './index'

/** A rate in words (docs/design/ai-factory-spec.md, 10.5). */

const HOUR = 3600
const DAY = 86_400

describe('rateUnit: by the hour when the run lasts two days or less or the rate is over 100 a day, else by the day', () => {
  it('goes by the run’s length and by the rate', () => {
    expect(rateUnit(8 * HOUR, 10)).toBe('hour')
    expect(rateUnit(2 * DAY, 10)).toBe('hour')
    expect(rateUnit(2 * DAY + 1, 10)).toBe('day')
    expect(rateUnit(7 * DAY, 100)).toBe('day')
    expect(rateUnit(7 * DAY, 101)).toBe('hour')
    expect(rateUnit(5 * DAY, 139.2)).toBe('hour')
  })
})

describe('formatRate: so many in so long', () => {
  it('says what Simulate’s card says in every case of its test', () => {
    expect(formatRate(270, 5 * DAY, 'day')).toBe('54 a day')
    expect(formatRate(696, 5 * DAY, 'hour')).toBe('5.8 an hour')
    expect(formatRate(20, 8 * HOUR, 'hour')).toBe('2.5 an hour')
    expect(formatRate(62, 5 * DAY, 'day')).toBe('12 a day')
    expect(formatRate(64, 5 * DAY, 'day')).toBe('13 a day')
    expect(formatRate(40, 8 * HOUR, 'hour')).toBe('5 an hour')
    expect(formatRate(60_000, DAY, 'day')).toBe('60,000 a day')
  })

  it('under one of its unit it keeps the two figures that say something: one arrival in a month is not none', () => {
    expect(formatRate(1, 2 * DAY, 'day')).toBe('0.5 a day')
    expect(formatRate(1, 4 * DAY, 'day')).toBe('0.25 a day')
    expect(formatRate(1, 30 * DAY, 'day')).toBe('0.033 a day')
    expect(formatRate(7, 7 * DAY, 'hour')).toBe('0.042 an hour')
  })

  it('chooses its unit by the rule when none is given', () => {
    expect(formatRate(378, 7 * DAY)).toBe('54 a day')
    expect(formatRate(140, DAY)).toBe('5.8 an hour')
    expect(formatRate(378, 7 * DAY, 'hour')).toBe('2.3 an hour')
    expect(formatRate(1400, 7 * DAY)).toBe('8.3 an hour')
  })

  it('says nothing travelled as none, in the unit asked', () => {
    expect(formatRate(0, DAY, 'day')).toBe('0 a day')
    expect(formatRate(0, DAY)).toBe('0 an hour')
    expect(formatRate(5, 0, 'hour')).toBe('0 an hour')
    expect(formatRate(5, 0, 'day')).toBe('0 a day')
    expect(formatRate(Number.NaN, DAY, 'day')).toBe('0 a day')
    expect(formatRate(-3, DAY, 'day')).toBe('0 a day')
  })
})

describe('formatRates: two rates in one sentence share the unit of the larger', () => {
  it('says both by the day, or both by the hour', () => {
    expect(formatRates(504, 168, 7 * DAY)).toEqual(['72 a day', '24 a day'])
    expect(formatRates(270, 60, 5 * DAY)).toEqual(['54 a day', '12 a day'])
    expect(formatRates(60, 270, 5 * DAY)).toEqual(['12 a day', '54 a day'])
    expect(formatRates(696, 588, 5 * DAY)).toEqual(['5.8 an hour', '4.9 an hour'])
    expect(formatRates(696, 60, 5 * DAY)).toEqual(['5.8 an hour', '0.5 an hour'])
    expect(formatRates(20, 12, 8 * HOUR)).toEqual(['2.5 an hour', '1.5 an hour'])
    expect(formatRates(7, 1400, 7 * DAY)).toEqual(['0.042 an hour', '8.3 an hour'])
  })

  it('"Falls behind at Reviewer: 72 a day arrive there, 24 a day leave", on a run of a line with a reviewer', () => {
    // A ticket every twenty minutes, day and night; one reviewer reads for twenty minutes, eight hours a day.
    const line = lineWithReviewer()
    const graph = readFactory(factoryDoc(line.shapes, line.connectors))
    const run = simulate(graph, scenario({ load: 'stream', clock: { lasts: 7 * DAY } }))
    const reviewer = run.stations.reviewer
    const [arrive, leave] = formatRates(reviewer.arrived, reviewer.finished, run.ended)
    // Both by the day: a week's run, and neither rate is over a hundred a day.
    expect(arrive).toMatch(/^[\d.,]+ a day$/)
    expect(leave).toMatch(/^[\d.,]+ a day$/)
    expect(reviewer.arrived).toBeGreaterThan(reviewer.finished)
    expect(Number.parseFloat(arrive)).toBeGreaterThan(Number.parseFloat(leave))
    expect(arrive).toBe(formatRate(reviewer.arrived, run.ended, 'day'))
  })
})
