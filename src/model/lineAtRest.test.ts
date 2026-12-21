import { describe, expect, it } from 'vitest'
import { createEdge } from './defaults'
import { gapInLane, ownWidth, PAIR_OF_LINES, strokeWidth, twoLines, widthInLane } from './lineAtRest'
import type { DashStyle, EdgeItem } from './types'

const line = (width: number, dash: DashStyle, means?: EdgeItem['means']): EdgeItem => ({ ...createEdge({ source: 'vault', target: 'clerk', style: { width, dash } }), ...(means ? { means } : {}) })

describe('how wide a line is at rest', () => {
  it('is its stored width, never under a tenth of a unit, and a dotted line is drawn 1.3 times as wide', () => {
    expect(ownWidth(line(2.5, 'solid'))).toBe(2.5)
    expect(ownWidth(line(0, 'solid'))).toBe(0.1)
    expect(ownWidth(line(-3, 'solid'))).toBe(0.1)
    expect(strokeWidth('solid', 2)).toBe(2)
    expect(strokeWidth('dashed', 2)).toBe(2)
    expect(strokeWidth('dotted', 2)).toBe(2.6)
  })

  it('a connector that means trust is a pair: two lines of half the width and a gap of four fifths, neither under its least', () => {
    expect(twoLines(line(2.5, 'solid'), 2.5)).toBeNull()
    expect(twoLines({ means: 'trusts' }, 2.5)).toEqual({ whole: 4.5, gap: 2 })
    expect(twoLines({ means: 'trusts' }, 10)).toEqual({ whole: 18, gap: 8 })
    expect(twoLines({ means: 'trusts' }, 0.1)).toEqual({ whole: PAIR_OF_LINES.leastGap + 2 * PAIR_OF_LINES.leastLine, gap: PAIR_OF_LINES.leastGap })
  })

  it('across a bundle a pair takes the whole of what the stage draws, and every other connector its stored width', () => {
    expect(widthInLane(line(2.5, 'solid'))).toBe(2.5)
    expect(widthInLane(line(2.5, 'dotted'))).toBe(2.5)
    expect(widthInLane(line(-3, 'solid'))).toBe(-3)
    expect(widthInLane(line(2.5, 'solid', 'trusts'))).toBe(4.5)
    expect(widthInLane(line(6, 'dashed', 'trusts'))).toBeCloseTo(10.8, 12)
    // A dotted pair is drawn from 1.3 times the width: 7.8, so a gap of 6.24 and two lines of 3.9.
    expect(widthInLane(line(6, 'dotted', 'trusts'))).toBeCloseTo(14.04, 12)
    expect(widthInLane(line(-3, 'solid', 'trusts'))).toBeCloseTo(4.2, 12)
  })

  it('the gap that a bundle reads is the one between the two lines as the stage draws them, and nothing for one line', () => {
    expect(gapInLane(line(2.5, 'solid'))).toBe(0)
    expect(gapInLane(line(6, 'dotted'))).toBe(0)
    expect(gapInLane(line(2.5, 'solid', 'trusts'))).toBe(twoLines({ means: 'trusts' }, 2.5)!.gap)
    expect(gapInLane(line(6, 'dashed', 'trusts'))).toBeCloseTo(4.8, 12)
    expect(gapInLane(line(6, 'dotted', 'trusts'))).toBeCloseTo(6.24, 12)
    expect(gapInLane(line(-3, 'solid', 'trusts'))).toBe(PAIR_OF_LINES.leastGap)
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 1e308])('a pair of a width of %d answers a number or none, and throws nothing', (width) => {
    const room = widthInLane(line(width, 'dotted', 'trusts'))
    expect(typeof room).toBe('number')
  })
})
