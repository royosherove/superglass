import { describe, expect, it } from 'vitest'
import { fillBox, flattenElement } from './flatten'

/** The box that a fill of an element spreads across, as it is read from the element's geometry. */

const pointsOf = (tag: string, attrs: Record<string, string>) => flattenElement(tag, attrs).flatMap((ring) => ring.points)

describe('the box that a fill of an element spreads across', () => {
  it('is a rect by its own numbers, with round corners or without', () => {
    expect(fillBox('rect', { x: '10', y: '20', width: '100', height: '40' })).toEqual({ x: 10, y: 20, width: 100, height: 40 })
    expect(fillBox('rect', { width: '7.5', height: '3', rx: '1.2' })).toEqual({ x: 0, y: 0, width: 7.5, height: 3 })
  })

  it('is a circle and an ellipse by their own numbers, where their outlines miss their outermost points', () => {
    const circle = { cx: '50', cy: '30', r: '6.3' }
    expect(fillBox('circle', circle)).toEqual({ x: 43.7, y: 23.7, width: 12.6, height: 12.6 })
    // The outline has 26 points, none of them at the right-hand end of the circle.
    expect(Math.max(...pointsOf('circle', circle).map((point) => point.x))).toBeLessThan(56.3 - 0.01)
    expect(fillBox('ellipse', { cx: '50', cy: '30', rx: '6.3', ry: '2' })).toEqual({ x: 43.7, y: 28, width: 12.6, height: 4 })
  })

  it('is a polygon by its points', () => {
    expect(fillBox('polygon', { points: '30,5 90,45 -10,25' })).toEqual({ x: -10, y: 5, width: 100, height: 40 })
  })

  it('is a path by the points it flattens to: for a curve the box of its outline as it is drawn, a little inside the curve', () => {
    expect(fillBox('path', { d: 'M5 5H25V15H5Z' })).toEqual({ x: 5, y: 5, width: 20, height: 10 })
    // A circle of radius 50 about 50,50 in two arcs, and an arch whose top stands at y = 25 over x = 0 to 100.
    const round = fillBox('path', { d: 'M0 50A50 50 0 0 1 100 50A50 50 0 0 1 0 50Z' })!
    const arch = fillBox('path', { d: 'M0 100C0 0 100 0 100 100Z' })!
    for (const [found, exact] of [
      [round, { x: 0, y: 0, width: 100, height: 100 }],
      [arch, { x: 0, y: 25, width: 100, height: 75 }],
    ] as const) {
      for (const side of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(found[side] - exact[side]), side).toBeLessThanOrEqual(0.5)
      expect(found.width).toBeLessThanOrEqual(exact.width)
      expect(found.height).toBeLessThanOrEqual(exact.height)
    }
  })

  it.each([
    ['a rect of no width', 'rect', { width: '0', height: '40' }],
    ['a rect of no height', 'rect', { width: '100' }],
    ['a rect whose width is under nought', 'rect', { width: '-100', height: '40' }],
    ['a rect whose width is too large to be a number', 'rect', { width: '1e999', height: '40' }],
    ['a circle of no radius', 'circle', { cx: '5', cy: '5' }],
    ['an ellipse of one radius', 'ellipse', { rx: '5' }],
    ['a polygon along one line', 'polygon', { points: '0,7 50,7 100,7' }],
    ['a path along one line', 'path', { d: 'M3 0V40Z' }],
    ['a path of nothing', 'path', { d: '' }],
    ['an element that is none', 'text', { x: '1', y: '1' }],
  ])('is nothing for %s', (_, tag, attrs) => {
    expect(fillBox(tag, attrs)).toBeNull()
  })

  it('keeps a width that is huge as it is said', () => {
    expect(fillBox('rect', { width: '1e308', height: '40' })).toEqual({ x: 0, y: 0, width: 1e308, height: 40 })
  })

  it('walks a path of more points than a call takes arguments', () => {
    const d = `M0 0${'q500 900 999 0q-500 900 -999 0'.repeat(1500)}Z`
    expect(pointsOf('path', { d }).length).toBeGreaterThan(140_000)
    const box = fillBox('path', { d })!
    expect(box).toMatchObject({ x: 0, y: 0 })
    expect(box.width).toBeCloseTo(999, 6)
    expect(box.height).toBeCloseTo(450, 0)
  })
})
