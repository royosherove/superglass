import { describe, expect, it } from 'vitest'
import { traceWordsRead, type TraceWordKind } from '../../model/traceWords'
import { readFactory } from '../engine'
import { isRefusal, placeTrace, readTraceFile } from '.'
import type { TraceFile } from '.'
import { drawing } from './testkit'

/**
 * The app's own words in a trace are read under every word of the declaration (docs/traces.md, "Placing", rule
 * 3): a span of a system that sets an earlier word lands where it landed, and where a span carries today's word
 * too, today's counts. Every spelling here is the declaration's, today's first. Made-up spans.
 */

type Attributes = object[] | Record<string, unknown>
const said = (key: string, value: string | number | boolean) => ({ key, value: typeof value === 'string' ? { stringValue: value } : typeof value === 'number' ? { doubleValue: value } : { boolValue: value } })
const span = (id: string, name: string, attributes: Attributes) => ({ traceId: 'a1', spanId: id, name, startTimeUnixNano: '1795716000000000000', endTimeUnixNano: '1795716001000000000', attributes })
const fileOf = (spans: object[], ofTheResource: object[] = []): TraceFile => {
  const file = readTraceFile(JSON.stringify({ resourceSpans: [{ resource: { attributes: ofTheResource }, scopeSpans: [{ spans }] }] }), 'made-up.json')
  if (isRefusal(file)) throw new Error(file.say)
  return file
}
const rowsOf = (spans: object[]) => placeTrace(fileOf(spans), readFactory(drawing())).rows

/** What a span says under every spelling of one kind: `todays` under today's word, `earlier` under each word before it. */
const underEveryWord = <Value>(kind: TraceWordKind, todays: Value, earlier: Value): [key: string, value: Value][] => traceWordsRead(kind).map((key, at) => [key, at === 0 ? todays : earlier])

describe('the app’s own words in a trace, under every word that is read', () => {
  it('places a span by the new word, and by the earlier one where the new is not on it', () => {
    const spellings = traceWordsRead('shape')
    expect(spellings.length).toBeGreaterThan(1)
    const rows = rowsOf(spellings.map((key, at) => span(`0${at + 1}`, `step ${at + 1}`, [said(key, 'agent')])))
    expect(rows.map((row) => [row.name, row.shape, row.how])).toEqual(spellings.map((_, at) => [`step ${at + 1}`, 'agent', 'trace']))
  })

  it('takes the new word where a span carries both, whichever stands first in its list, and in a plain object too: its shape, its why, its cost and that it was added', () => {
    // Today's word says one thing and each earlier word another; that it was added is said by an earlier word alone.
    const both = [...underEveryWord('shape', 'agent', 'search'), ...underEveryWord('why', 'the new why', 'the earlier why'), ...underEveryWord('cost', 0.5, 0.25), ...underEveryWord('added', false, true)]
    const list = both.map(([key, value]) => said(key, value))
    const { spans } = fileOf([span('01', 'new first', list), span('02', 'earlier first', [...list].reverse()), span('03', 'a plain object', Object.fromEntries(both))])
    expect(spans.map(({ said: name, shape, why, cost, added }) => ({ name, shape, why, cost, added }))).toEqual(
      ['new first', 'earlier first', 'a plain object'].map((name) => ({ name, shape: 'agent', why: 'the new why', cost: 0.5, added: undefined })),
    )
    // The earlier word alone, in both forms: what it says counts.
    const alone = both.filter(([key]) => !(['shape', 'why', 'cost', 'added'] as const).some((kind) => traceWordsRead(kind)[0] === key))
    const earlier = fileOf([span('01', 'a list', alone.map(([key, value]) => said(key, value))), span('02', 'a plain object', Object.fromEntries(alone))]).spans
    expect(earlier.map(({ shape, why, cost, added }) => ({ shape, why, cost, added }))).toEqual(Array(2).fill({ shape: 'search', why: 'the earlier why', cost: 0.25, added: true }))
  })

  it('reads under either word that a file says of itself that no system wrote it', () => {
    const spans = [span('01', 'step', [])]
    expect(traceWordsRead('madeUp').map((key) => fileOf(spans, [said(key, true)]).madeUp)).toEqual(traceWordsRead('madeUp').map(() => true))
    expect(fileOf(spans).madeUp).toBe(false)
    // Where a resource carries both, today's counts.
    expect(fileOf(spans, underEveryWord('madeUp', false, true).map(([key, value]) => said(key, value))).madeUp).toBe(false)
  })

  it('gives a span that says no shape under either word no shape, with its why, and its row the key that it always had', () => {
    const words = traceWordsRead('noShape')
    const always = `step\nsearch_orders\n${words[words.length - 1]}`
    for (const shape of traceWordsRead('shape')) {
      for (const word of words) {
        const rows = rowsOf([span('01', 'search_orders', [said(shape, word), said(traceWordsRead('why')[0], '2 shapes stand for it')])])
        expect(rows, `${shape} says ${word}`).toMatchObject([{ key: always, name: 'search_orders', shape: null, how: 'none', why: '2 shapes stand for it', guess: false }])
      }
    }
    // The same name with no word of the trace is the text on one shape.
    expect(rowsOf([span('01', 'search_orders', [])])).toMatchObject([{ shape: 'search', how: 'name' }])
  })
})
