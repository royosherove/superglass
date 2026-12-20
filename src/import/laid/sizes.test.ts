import { describe, expect, it } from 'vitest'
import { KINDS } from '../../model/defaults'
import type { ShapeKind } from '../../model/types'
import { LAID_SIZES, laidSize } from './sizes'

const usual = (kind: ShapeKind) => ({ width: KINDS[kind].size.width, depth: KINDS[kind].size.depth })
const lines = (count: number, letters: number): string => Array.from({ length: count }, () => 'x'.repeat(letters)).join('\n')

describe('the size of a shape of a drawing that is laid out here', () => {
  it('is the usual size of its kind where its label finds room on it', () => {
    expect(laidSize('box', '')).toEqual(usual('box'))
    expect(laidSize('box', lines(2, 13))).toEqual({ width: 160, depth: 80 })
    expect(laidSize('roundedBox', 'Orders')).toEqual(usual('roundedBox'))
  })

  it('grows wider for its longest line and deeper for its lines, in whole steps', () => {
    expect(laidSize('box', lines(1, 14))).toEqual({ width: 200, depth: 80 })
    expect(laidSize('box', lines(3, 5))).toEqual({ width: 160, depth: 120 })
    expect(laidSize('box', lines(6, 16))).toEqual({ width: 200, depth: 160 })
    for (const label of [lines(1, 14), lines(5, 31), lines(9, 3)]) {
      const { width, depth } = laidSize('box', label)
      expect([width % LAID_SIZES.step, depth % LAID_SIZES.step]).toEqual([0, 0])
    }
  })

  it('counts a line that is longer than the widest shape holds as the lines it wraps to', () => {
    expect(laidSize('box', lines(1, 48))).toEqual({ width: 480, depth: 80 })
    expect(laidSize('box', lines(1, 49))).toEqual({ width: 480, depth: 80 })
    expect(laidSize('box', lines(1, 48 * 4))).toEqual({ width: 480, depth: 120 })
  })

  it('never grows past the most, however long the label', () => {
    expect(laidSize('box', lines(1, 10_000))).toEqual({ width: LAID_SIZES.mostWidth, depth: LAID_SIZES.mostDepth })
    expect(laidSize('box', lines(5_000, 1))).toEqual({ width: 160, depth: LAID_SIZES.mostDepth })
  })

  it('keeps the usual size of a kind that draws its label beside it, whatever the label', () => {
    const beside = (Object.keys(KINDS) as ShapeKind[]).filter((kind) => KINDS[kind].labelPlacement !== 'face')
    expect(beside.length).toBeGreaterThan(0)
    for (const kind of beside) expect(laidSize(kind, lines(6, 40))).toEqual(usual(kind))
  })

  it('is never smaller than a least size that it is handed, and grows past it for its label', () => {
    const least = { width: 200, depth: 120 }
    expect(laidSize('roundedBox', 'Web', least)).toEqual(least)
    expect(laidSize('roundedBox', lines(2, 13), least)).toEqual(least)
    expect(laidSize('roundedBox', lines(9, 30), least)).toEqual(laidSize('roundedBox', lines(9, 30)))
    expect(laidSize('roundedBox', lines(9, 30)).depth).toBeGreaterThan(least.depth)
    expect(laidSize('person', lines(6, 40), { width: 80, depth: 90 })).toEqual({ width: 80, depth: 90 })
    expect(laidSize('box', '', { width: 300 })).toEqual({ width: 300, depth: usual('box').depth })
  })

  it('is never smaller than the usual size of any kind', () => {
    for (const kind of Object.keys(KINDS) as ShapeKind[]) {
      const { width, depth } = laidSize(kind, lines(4, 30))
      expect(width).toBeGreaterThanOrEqual(usual(kind).width)
      expect(depth).toBeGreaterThanOrEqual(usual(kind).depth)
    }
  })
})
