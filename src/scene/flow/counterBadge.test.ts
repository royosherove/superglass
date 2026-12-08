import { describe, expect, it } from 'vitest'
import { nodeStandingHeight } from '../../model/geometry'
import { docOf } from '../../sim/testkit'
import { BADGE_HEIGHT, badgeAnchor, badgeScale, badgeWidth, formatCount } from './counterBadge'

describe('formatCount', () => {
  it('keeps small counts as they are', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(7)).toBe('7')
    expect(formatCount(999)).toBe('999')
  })

  it('shortens thousands and millions without rounding up past what happened', () => {
    expect(formatCount(1000)).toBe('1k')
    expect(formatCount(1249)).toBe('1.2k')
    expect(formatCount(1999)).toBe('1.9k')
    expect(formatCount(9999)).toBe('9.9k')
    expect(formatCount(10_000)).toBe('10k')
    expect(formatCount(125_900)).toBe('125k')
    expect(formatCount(999_999)).toBe('999k')
    expect(formatCount(1_000_000)).toBe('1M')
    expect(formatCount(2_560_000)).toBe('2.5M')
    expect(formatCount(48_000_000)).toBe('48M')
  })

  it('copes with nonsense', () => {
    expect(formatCount(-4)).toBe('0')
    expect(formatCount(3.9)).toBe('3')
    expect(formatCount(Number.NaN)).toBe('0')
  })
})

describe('badgeWidth', () => {
  it('is a circle for one digit and grows with the text', () => {
    expect(badgeWidth('7')).toBe(BADGE_HEIGHT)
    expect(badgeWidth('148')).toBeGreaterThan(badgeWidth('14'))
    expect(badgeWidth('1.2k')).toBeGreaterThan(badgeWidth('148'))
  })
})

describe('badgeAnchor', () => {
  it('floats above the top face, towards the north-east corner', () => {
    const doc = docOf([{ id: 'a', x: 100, z: 50, size: { width: 160, depth: 80, height: 28 } }])
    const anchor = badgeAnchor(doc, doc.nodes.a)
    expect(anchor.x).toBeCloseTo(100 + 80 * 0.72)
    expect(anchor.z).toBeCloseTo(50 - 40 * 0.72)
    expect(anchor.y).toBeGreaterThan(28)
    expect(anchor.y).toBeLessThan(28 + 30)
  })

  it('follows lift, height and rotation', () => {
    const doc = docOf([{ id: 'a', x: 0, z: 0, lift: 60, rotation: 90, size: { width: 160, depth: 80, height: 90 } }])
    const anchor = badgeAnchor(doc, doc.nodes.a)
    // Turned a quarter: the footprint is now 80 wide and 160 deep.
    expect(anchor.x).toBeCloseTo(40 * 0.72)
    expect(anchor.z).toBeCloseTo(-80 * 0.72)
    expect(anchor.y).toBeGreaterThan(150)
  })

  it('clears the whole of a picture that stands taller than its base', () => {
    const doc = docOf([
      { id: 'box', x: 0, z: 0, size: { width: 160, depth: 80, height: 28 } },
      { id: 'picture', x: 300, z: 0, art: 'tiles/long-term-memory' },
    ])
    const picture = doc.nodes.picture
    const standing = nodeStandingHeight(picture)
    // The case this is about: the artwork's tallest slab is well above the height the shape is given.
    expect(picture.kind).toBe('art')
    expect(standing).toBeGreaterThan(picture.size.height + BADGE_HEIGHT / 2)
    // The badge hovers as far above the picture's highest point as it does above the top face of a box, so
    // even its lower edge is clear of the picture.
    const hover = badgeAnchor(doc, doc.nodes.box).y - doc.nodes.box.size.height
    expect(badgeAnchor(doc, picture).y).toBeCloseTo(standing + hover)
    expect(badgeAnchor(doc, picture).y - BADGE_HEIGHT / 2).toBeGreaterThan(standing)
  })
})

describe('badgeScale', () => {
  it('leaves a badge alone while it is big enough on screen', () => {
    expect(badgeScale(1)).toBe(1)
    expect(badgeScale(3)).toBe(1)
  })

  it('enlarges it as the view pulls back, up to a limit', () => {
    expect(badgeScale(0.5)).toBeCloseTo(17 / (BADGE_HEIGHT * 0.5))
    expect(badgeScale(0.5) * BADGE_HEIGHT * 0.5).toBeCloseTo(17)
    expect(badgeScale(0.01)).toBe(4)
  })

  it('copes with nonsense', () => {
    expect(badgeScale(0)).toBe(1)
    expect(badgeScale(-1)).toBe(1)
    expect(badgeScale(Number.NaN)).toBe(1)
  })
})
