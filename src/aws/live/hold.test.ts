import { describe, expect, it } from 'vitest'
import { recordOfOtlp } from '../fields'
import { recordedRequest, socketStillOpen } from '../fixture'
import { seenOfSpan } from '../seen'
import type { Seen } from '../seen'
import { dueAt, holdSpan, LONGEST_MS, newHold, QUIET_MS, takeDue } from './hold'
import { inOrder, openCallOf } from './order'
import { seen } from './testkit'

type RecordedFile = Pick<typeof recordedRequest, 'resourceSpans'>
const spansOf = (file: RecordedFile): Seen[] => file.resourceSpans.flatMap(({ resource, scopeSpans }) => scopeSpans.flatMap(({ spans }) => spans.map((span) => seenOfSpan(recordOfOtlp(span, resource)))))
const ended = (span: Seen): number => (span.start ?? 0) + (span.seconds ?? 0)
const names = (spans: readonly Seen[]): string[] => spans.map((span) => span.name)

describe('the order of a request', () => {
  const first = spansOf(recordedRequest).filter((span) => span.trace.endsWith('0001'))

  it('gives the fixture\'s spans, handed in inside out, in the order they began', () => {
    const insideOut = [...first].sort((a, b) => ended(a) - ended(b))
    expect(names(insideOut)[0]).toBe('GET /orders/{id}')
    expect(names(insideOut).at(-1)).toBe('AgentCore.Runtime.Invoke')
    expect(names(inOrder(insideOut))).toEqual(['AgentCore.Runtime.Invoke', 'GET /orders/{id}', 'POST /mcp', 'tools/call', 'tools/call'])
  })

  it('keeps a span that says no start where it came, after those that say one', () => {
    expect(inOrder([seen({ span: 'a' }), seen({ span: 'b', start: 2 }), seen({ span: 'c' }), seen({ span: 'd', start: 1 })]).map((span) => span.span)).toEqual(['d', 'b', 'a', 'c'])
  })

  it('reads the call that is still open from the topmost span that came: where it happened, no span over it, no time', () => {
    const top = seen({ span: 'api', parent: 'call', at: ['service:support_agent'], calls: ['host:x'], start: 1, seconds: 0.4, failed: true, why: 'refused' })
    expect(openCallOf([seen({ span: 'tool', parent: 'api', start: 1.1 }), top])).toEqual(seen({ span: 'call', parent: '', at: ['service:support_agent'], name: '', start: 1 }))
    expect(openCallOf([])).toBeNull()
  })
})

describe('the hold', () => {
  it('ends at once when the first span of the request has come: the request is whole', () => {
    const hold = newHold()
    holdSpan(hold, seen({ span: 'tool', parent: 'call', start: 2 }), 1_000)
    expect(takeDue(hold, 1_000)).toEqual([])
    holdSpan(hold, seen({ span: 'call', parent: '', start: 1 }), 3_000)
    expect(dueAt(hold)).toBeLessThanOrEqual(3_000)
    const [batch] = takeDue(hold, 3_000)
    expect(batch).toMatchObject({ open: null, late: false, held: 2_000 })
    expect(batch.spans.map((span) => span.span)).toEqual(['call', 'tool'])
    expect(dueAt(hold)).toBeNull()
  })

  it('ends when no new span of the request came for five seconds: what there is is played, the call still open', () => {
    const hold = newHold()
    holdSpan(hold, seen({ span: 'a', parent: 'call' }), 0)
    holdSpan(hold, seen({ span: 'b', parent: 'call' }), 3_000)
    expect(dueAt(hold)).toBe(3_000 + QUIET_MS)
    expect(takeDue(hold, 3_000 + QUIET_MS - 1)).toEqual([])
    const [batch] = takeDue(hold, 3_000 + QUIET_MS)
    expect(batch.spans).toHaveLength(2)
    expect(batch.open).toMatchObject({ span: 'call', parent: '', seconds: null })
  })

  it('ends after twenty seconds at the most, however many spans keep coming', () => {
    const hold = newHold()
    for (let at = 0; at <= 19_000; at += 1_000) holdSpan(hold, seen({ span: `s${at}`, parent: 'call' }), at)
    expect(dueAt(hold)).toBe(LONGEST_MS)
    expect(takeDue(hold, LONGEST_MS)[0].spans).toHaveLength(20)
  })

  it('plays the socket that stays open in three batches: the call open once, the later batch alone, the late first span replaying nothing', () => {
    const [early, later, last] = socketStillOpen.map(spansOf)
    const hold = newHold()
    for (const span of early) holdSpan(hold, span, 0)
    const [first] = takeDue(hold, QUIET_MS)
    expect(names(first.spans)).toEqual(['GET /orders/{id}'])
    expect(first.open).not.toBeNull()

    for (const span of later) holdSpan(hold, span, 12_000)
    const [second] = takeDue(hold, 12_000 + QUIET_MS)
    expect(names(second.spans)).toEqual(['POST /mcp', 'tools/call'])
    expect(second).toMatchObject({ open: null, late: false })

    for (const span of last) holdSpan(hold, span, 45_000)
    const [third] = takeDue(hold, 45_000)
    expect(names(third.spans)).toEqual(['AgentCore.Runtime.Invoke'])
    expect(third).toMatchObject({ open: null, late: true })
    expect(third.spans[0].seconds).toBe(45)
  })

  it('never says a call open again once its first span has come', () => {
    const hold = newHold()
    holdSpan(hold, seen({ span: 'call', parent: '' }), 0)
    takeDue(hold, 0)
    holdSpan(hold, seen({ span: 'more', parent: 'call' }), 1_000)
    expect(takeDue(hold, 1_000 + QUIET_MS)[0]).toMatchObject({ open: null, late: false })
  })

  it('hands out the request that began first first', () => {
    const hold = newHold()
    holdSpan(hold, seen({ trace: 'late', span: 'x', parent: '', start: 20 }), 0)
    holdSpan(hold, seen({ trace: 'early', span: 'y', parent: '', start: 1 }), 0)
    expect(takeDue(hold, 0).map((batch) => batch.spans[0].trace)).toEqual(['early', 'late'])
  })
})
