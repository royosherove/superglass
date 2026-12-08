import { describe, expect, it } from 'vitest'
import { CALL_STILL_OPEN, chipConnected, chipWith, failedAt, noShapeWords, plateWords, playedSoFar, thingName, whyLine, ZOOM_IN } from './words'

describe('the words of the live map', () => {
  it('says on a plate how long the hop really took, and that it failed', () => {
    expect(plateWords({ seconds: 0.4, failed: false, open: false })).toBe('0.4 s')
    expect(plateWords({ seconds: 0.6, failed: true, open: false })).toBe('failed · 0.6 s')
    expect(plateWords({ seconds: null, failed: true, open: false })).toBe('failed')
    expect(plateWords({ seconds: null, failed: false, open: true })).toBe(CALL_STILL_OPEN)
    expect(plateWords({ seconds: 45, failed: false, open: false })).toBe('45 s')
  })

  it('says a failure with the stream\'s own words', () => {
    expect(failedAt('Orders tool', 'the tool refused order 0')).toBe('Failed at Orders tool: the tool refused order 0')
    expect(failedAt('Orders tool', '')).toBe('Failed at Orders tool.')
  })

  it('says a connection by the last four digits of its account, and how far behind it is', () => {
    expect(chipConnected({ account: '1234', region: 'eu-west-1', sources: 3, behind: 14.2 })).toBe('AWS …1234, eu-west-1, 3 sources · about 14 s behind')
    expect(chipConnected({ account: '1234', region: 'eu-west-1', sources: 1, behind: 0 })).toBe('AWS …1234, eu-west-1, 1 source · about 0 s behind')
  })

  it('says what was played in one line, and nothing before anything came', () => {
    const none = { hops: 0, undrawn: 0, shapes: 0, off: 0, unseen: 0, passedOver: 0 }
    expect(playedSoFar(none)).toBeNull()
    expect(playedSoFar({ ...none, hops: 8, shapes: 1 })).toBe('From AWS: 8 hops lit, 1 event at a shape.')
    expect(playedSoFar({ ...none, undrawn: 1, passedOver: 2 })).toBe('From AWS: 1 hop with no connector, 2 events passed over.')
  })

  it('cuts the words of a failure to one line of a plate', () => {
    expect(whyLine('the tool refused order 0')).toBe('the tool refused order 0')
    expect(whyLine('x'.repeat(60))).toBe(`${'x'.repeat(39)}…`)
  })

  it('says in one sentence which hops have no shape on the drawing, each thing once', () => {
    expect(noShapeWords([])).toBeNull()
    expect(noShapeWords([thingName({ tool: 'refunds', name: 'tools/call' })])).toBe('1 hop has no shape on this drawing: the tool refunds')
    expect(noShapeWords(['a', 'a', 'b', 'c', 'd'])).toBe('5 hops have no shape on this drawing: a, b and 2 more')
    expect(thingName({ tool: '', name: 'GET /orders/{id}' })).toBe('GET /orders/{id}')
  })

  it('lays what a play says beside the words of the chip', () => {
    expect(chipWith('AWS: a recorded request (no account)', [null, ZOOM_IN])).toBe('AWS: a recorded request (no account) · Zoom in to read the times')
    expect(chipWith('AWS: not connected', [])).toBe('AWS: not connected')
  })
})
