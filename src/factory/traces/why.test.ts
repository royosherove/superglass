import { describe, expect, it } from 'vitest'
import { readFactory } from '../engine'
import { isRefusal, placeTrace, readTraceFile } from '.'
import type { TraceFile } from '.'
import { NO_SHAPE_WORD } from './place'
import { drawing, sample } from './testkit'

/**
 * The trace's own why (docs/traces.md, "Placing", rule 3): a span that says its shape (`superglass.shape`) may say
 * why it stands there (`superglass.why`), and the word `superglass:none` says that it stands on no shape. A drawing whose
 * shapes stand for AWS resources writes both before the reader reads (docs/live-aws.md). Made-up spans.
 */

const said = (key: string, value: string) => ({ key, value: { stringValue: value } })
const span = (id: string, name: string, attributes: object[]) => ({ traceId: 'a1', spanId: id, name, startTimeUnixNano: '1795716000000000000', endTimeUnixNano: '1795716001000000000', attributes })
const fileOf = (spans: object[]): TraceFile => {
  const file = readTraceFile(JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] }), 'made-up.json')
  if (isRefusal(file)) throw new Error(file.say)
  return file
}
const rowsOf = (spans: object[]) => placeTrace(fileOf(spans), readFactory(drawing())).rows

describe("the trace's own why", () => {
  it('is kept of a span, one line, cut at 120 characters', () => {
    const [read] = fileOf([span('01', 'step', [said('superglass.shape', 'agent'), said('superglass.why', `a part of\n${'x'.repeat(200)}`)])]).spans
    expect(read.why).toMatch(/^a part of x+/)
    expect(read.why!.length).toBeLessThanOrEqual(120)
  })

  it('is said by the row that the trace places', () => {
    const rows = rowsOf([span('01', 'step', [said('superglass.shape', 'agent'), said('superglass.why', 'a part of Support agent')]), span('02', 'other', [said('superglass.shape', 'agent')])])
    expect(rows.map((row) => [row.name, row.shape, row.how, row.why])).toEqual([
      ['other', 'agent', 'trace', undefined],
      ['step', 'agent', 'trace', 'a part of Support agent'],
    ])
  })

  it('gives a span whose word is superglass:none no shape, with the why, and lets no later rule guess: not even its name on one shape', () => {
    const rows = rowsOf([span('01', 'search_orders', [said('superglass.shape', NO_SHAPE_WORD), said('superglass.why', '2 shapes stand for it')])])
    expect(rows).toMatchObject([{ name: 'search_orders', shape: null, how: 'none', why: '2 shapes stand for it', guess: false }])
    // The same name with no word of the trace is the text on one shape.
    expect(rowsOf([span('01', 'search_orders', [])])).toMatchObject([{ shape: 'search', how: 'name' }])
  })

  it('reads a trace file of today as it did: no span says a why, and no row has one from the trace', () => {
    const name = 'agent-3-model-2-tool.otlp.json'
    const file = readTraceFile(sample(name), name)
    if (isRefusal(file)) throw new Error(file.say)
    expect(file.spans.some((read) => Object.hasOwn(read, 'why'))).toBe(false)
    expect(placeTrace(file, readFactory(drawing())).rows.filter((row) => row.how === 'trace' && row.why !== undefined)).toEqual([])
  })
})
