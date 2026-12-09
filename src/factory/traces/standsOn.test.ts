import { describe, expect, it } from 'vitest'
import { sayPlaced } from '.'
import { recorded, sample } from './testkit'

/**
 * What a recorded run says of a span that stands on another's visit, and of a span Superglass added to a file's own
 * (docs/live-aws.md): a visit is failed also where a part of it failed; a piece of work is named by its first
 * span that was not added; the count says how many were added. Made-up spans, and a trace file of today.
 */

const SECOND = 1_000_000_000n
const START = 1_795_716_000n * SECOND
interface Made {
  id: string
  name: string
  shape: string
  from: number
  to: number
  parent?: string
  failed?: string
  added?: boolean
}
const text = (spans: Made[]): string =>
  JSON.stringify({
    resourceSpans: [
      {
        scopeSpans: [
          {
            spans: spans.map((made) => ({
              traceId: 'a1',
              spanId: made.id,
              ...(made.parent === undefined ? {} : { parentSpanId: made.parent }),
              name: made.name,
              startTimeUnixNano: String(START + BigInt(made.from) * SECOND),
              endTimeUnixNano: String(START + BigInt(made.to) * SECOND),
              ...(made.failed === undefined ? {} : { status: { code: 2, message: made.failed } }),
              attributes: [{ key: 'superglass.shape', value: { stringValue: made.shape } }, ...(made.added ? [{ key: 'superglass.added', value: { boolValue: true } }] : [])],
            })),
          },
        ],
      },
    ],
  })
const read = (spans: Made[]) => recorded(text(spans), 'made-up.json')
/** The visits of a record as "shape: outcome", in the record's order. */
const visits = (spans: Made[]): string[] => read(spans).reading.run.spans.flatMap((span) => (span.kind === 'work' ? [`${span.at}: ${span.outcome}`] : []))

const REQUEST: Made = { id: '01', name: 'the request', shape: 'agent', from: 0, to: 10 }
const TOOL: Made = { id: '02', name: 'a tool', shape: 'search', from: 1, to: 3, parent: '01' }
/** A part of the tool's visit: on the tool's own shape, under its span, with no visit of its own. */
const PART: Made = { id: '03', name: 'a part', shape: 'search', from: 2, to: 3, parent: '02' }

describe('a span that stands on the visit of another', () => {
  it('makes that visit failed where it failed, in the words of the mark it leaves there', () => {
    const { run } = read([REQUEST, TOOL, { ...PART, failed: 'the part broke' }]).reading
    expect(visits([REQUEST, TOOL, { ...PART, failed: 'the part broke' }])).toEqual(['agent: done', 'search: failed'])
    expect(run.marks).toMatchObject([{ kind: 'problem', at: 'search', say: 'the part broke' }])
  })

  it('leaves the visit done where no part of it failed, and failed where its own span failed: as before', () => {
    expect(visits([REQUEST, TOOL, PART])).toEqual(['agent: done', 'search: done'])
    expect(visits([REQUEST, { ...TOOL, failed: 'refused' }, PART])).toEqual(['agent: done', 'search: failed'])
  })

  it('does not make the request failed: a request that came through after a failed call is not a failed request', () => {
    const { run } = read([REQUEST, TOOL, { ...PART, failed: 'the part broke' }]).reading
    expect(run.items[0]).toMatchObject({ fate: 'done', outcome: 'done' })
  })
})

describe('a span that was added to the file\'s own', () => {
  const CLIENT: Made = { id: '00', name: 'the call that was added', shape: 'bedrock', from: 0, to: 10, added: true }
  const UNDER = [CLIENT, { ...REQUEST, parent: '00' }, TOOL]

  it('is kept as added, and no other span is', () => {
    expect(read(UNDER).file.spans.map((span) => span.added)).toEqual([true, undefined, undefined])
  })

  it('does not name the piece of work: its first span that was not added does', () => {
    expect(read(UNDER).reading.run.items[0].label).toMatch(/^the request/)
    expect(read([REQUEST, TOOL]).reading.run.items[0].label).toMatch(/^the request/)
  })

  it('is counted, and the count is said after the spans that are placed', () => {
    const { report } = read(UNDER).reading
    expect(report.added).toBe(1)
    expect(sayPlaced(report.recorded, report.added)).toBe('3 of 3 spans are placed on 3 shapes. 1 added by Superglass, not read from the file.')
  })
})

describe('a trace file of today', () => {
  it('is read as it was: no span is added, the count is said as before, every piece is named by its first span, and a visit is failed only where a span of its own shape failed', () => {
    const name = 'agent-3-model-2-tool.otlp.json'
    const { file, reading } = recorded(sample(name), name)
    expect(file.spans.some((span) => Object.hasOwn(span, 'added'))).toBe(false)
    expect(reading.report.added).toBe(0)
    expect(sayPlaced(reading.report.recorded, reading.report.added)).toBe(sayPlaced(reading.report.recorded))
    expect(sayPlaced(reading.report.recorded)).not.toContain('added')
    const first = file.spans.reduce((a, b) => (b.start < a.start ? b : a))
    expect(reading.run.items[0].label).toContain(first.name.slice(0, 12))
    const failed = file.spans.filter((span) => span.failed).length
    expect(reading.run.spans.filter((span) => span.kind === 'work' && span.outcome === 'failed').length).toBeLessThanOrEqual(failed)
    expect(reading.run.marks.filter((mark) => mark.kind === 'problem')).toHaveLength(failed)
  })
})
