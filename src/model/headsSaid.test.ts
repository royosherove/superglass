import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { forgetHeadsSaid, headFieldsSaid, HEADS_SAID, noteHeadsSaid, saidHeads } from './headsSaid'
import type { HeadField, HeadsSaid, SaidHeads } from './headsSaid'

const connector = (headsSaid?: HeadsSaid) => ({ ...createEdge({ source: 'a', target: 'b' }), ...(headsSaid ? { headsSaid } : {}) })

describe('which arrowheads of a connector were said', () => {
  it('a written style that says a head marks that head, beside those said before', () => {
    const rows: Array<[before: HeadsSaid | undefined, written: SaidHeads | undefined, after: HeadsSaid | undefined]> = [
      [undefined, undefined, undefined],
      [undefined, {}, undefined],
      [undefined, { arrowStart: 'none' }, 'start'],
      [undefined, { arrowEnd: 'arrow' }, 'end'],
      [undefined, { arrowStart: 'arrow', arrowEnd: 'arrow' }, 'both'],
      ['start', { arrowStart: 'dot' }, 'start'],
      ['start', { arrowEnd: 'none' }, 'both'],
      ['end', { arrowStart: 'none' }, 'both'],
      ['end', {}, 'end'],
      ['both', { arrowEnd: 'dot' }, 'both'],
    ]
    for (const [before, written, after] of rows) {
      const edge = connector(before)
      noteHeadsSaid(edge, written)
      expect(edge.headsSaid, `${before} with ${JSON.stringify(written)}`).toBe(after)
      expect('headsSaid' in edge).toBe(after !== undefined)
    }
  })

  it('a style that says no head writes nothing of the rest of the connector', () => {
    const edge = connector()
    const before = structuredClone(edge)
    noteHeadsSaid(edge, { dash: 'dotted', width: 4, color: '#ff0000' })
    expect(edge).toEqual(before)
  })

  it('each word names its fields of the style, and any other word names none', () => {
    expect(HEADS_SAID.map((word) => headFieldsSaid({ headsSaid: word }))).toEqual([['arrowStart'], ['arrowEnd'], ['arrowStart', 'arrowEnd']])
    expect(headFieldsSaid({})).toEqual([])
    for (const word of ['constructor', '__proto__', 'toString', 'Both', '']) expect(headFieldsSaid({ headsSaid: word as HeadsSaid })).toEqual([])
  })

  it('a head that is given back is no longer said; the other stays said, and with the last one the key goes', () => {
    const rows: Array<[before: HeadsSaid | undefined, given: HeadField[], after: HeadsSaid | undefined]> = [
      ['both', ['arrowStart'], 'end'],
      ['both', ['arrowEnd'], 'start'],
      ['both', ['arrowStart', 'arrowEnd'], undefined],
      ['both', [], 'both'],
      ['start', ['arrowStart'], undefined],
      ['start', ['arrowEnd'], 'start'],
      ['end', ['arrowStart', 'arrowEnd'], undefined],
      [undefined, ['arrowEnd'], undefined],
    ]
    for (const [before, given, after] of rows) {
      const edge = connector(before)
      forgetHeadsSaid(edge, given)
      expect(edge.headsSaid, `${before} without ${given.join(' and ')}`).toBe(after)
      expect('headsSaid' in edge).toBe(after !== undefined)
    }
  })
})

describe('the heads of a connector that somebody said, as they stand', () => {
  const styled = (headsSaid?: HeadsSaid) => {
    const edge = connector(headsSaid)
    return { ...edge, style: { ...edge.style, arrowStart: 'dot', arrowEnd: 'bar' } as typeof edge.style }
  }

  it('are the head at each end that the mark names, and no other field of the style', () => {
    expect(saidHeads(styled())).toEqual({})
    expect(saidHeads(styled('start'))).toEqual({ arrowStart: 'dot' })
    expect(saidHeads(styled('end'))).toEqual({ arrowEnd: 'bar' })
    expect(saidHeads(styled('both'))).toEqual({ arrowStart: 'dot', arrowEnd: 'bar' })
  })

  it('a mark that is none of the three names no head', () => {
    expect(saidHeads({ ...styled(), headsSaid: 'toString' as HeadsSaid })).toEqual({})
  })
})
