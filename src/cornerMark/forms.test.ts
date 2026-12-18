import { describe, expect, it } from 'vitest'
import { READY_STATES } from '../model/shapeState'
import { FORM_GRID, FORMS, PLATE_RADIUS } from './forms'
import type { FormStep } from './forms'

/** The forms of the mark of a state: each a filled outline that stays on its plate, told from the other five. */

const MIDDLE = FORM_GRID / 2

/** The points of a closed line, a circle's stretch in steps of three degrees. */
function pointsOf(line: readonly FormStep[]): Array<{ x: number; y: number }> {
  const points: Array<{ x: number; y: number }> = []
  for (const step of line) {
    if (!('radius' in step)) {
      points.push(step)
      continue
    }
    const count = Math.max(1, Math.ceil(Math.abs(step.to - step.from) / 3))
    for (let index = 0; index <= count; index++) {
      const angle = ((step.from + ((step.to - step.from) * index) / count) * Math.PI) / 180
      points.push({ x: MIDDLE + step.radius * Math.cos(angle), y: MIDDLE + step.radius * Math.sin(angle) })
    }
  }
  return points
}

/** The area a closed line bounds: more than nought where it runs clockwise on the page, less where it runs the other way. */
function area(line: readonly FormStep[]): number {
  const points = pointsOf(line)
  let twice = 0
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length]
    twice += point.x * next.y - next.x * point.y
  })
  return twice / 2
}

const names = Object.keys(FORMS) as Array<keyof typeof FORMS>
const ink = (name: keyof typeof FORMS): number => FORMS[name].reduce((sum, line) => sum + area(line), 0)
const plate = Math.PI * PLATE_RADIUS ** 2

describe('the forms of the mark of a state', () => {
  it('has one form for each ready word and one for every other word', () => {
    expect(names).toEqual([...READY_STATES, 'other'])
  })

  it.each(names)('%s stays on its plate, a light edge round its ink', (name) => {
    for (const line of FORMS[name]) {
      for (const point of pointsOf(line)) expect(Math.hypot(point.x - MIDDLE, point.y - MIDDLE)).toBeLessThanOrEqual(PLATE_RADIUS - 1.5)
    }
  })

  it.each(names)('%s is ink bounded clockwise, and what is cut out of it runs the other way inside it', (name) => {
    const areas = FORMS[name].map(area)
    expect(areas[0]).toBeGreaterThan(0)
    const holes = areas.filter((one) => one < 0)
    // A cut is smaller than the ink it is cut from, so the form is never empty.
    expect(-holes.reduce((sum, one) => sum + one, 0)).toBeLessThan(areas.filter((one) => one > 0).reduce((sum, one) => sum + one, 0) / 2)
  })

  it('is hollow for a shape that is planned or open and full for one that is built, tested or closed', () => {
    for (const name of ['planned', 'open'] as const) expect(ink(name) / plate).toBeLessThan(0.4)
    for (const name of ['built', 'tested', 'closed'] as const) expect(ink(name) / plate).toBeGreaterThan(0.45)
  })

  it('draws no two forms with the same ink', () => {
    const amounts = names.map((name) => Math.round(ink(name)))
    expect(new Set(amounts).size).toBe(names.length)
    // The dashes of a planned shape are several pieces; the ring of an open one is one piece with one gap.
    expect(FORMS.planned.length).toBeGreaterThan(1)
    expect(FORMS.open).toHaveLength(1)
  })
})
