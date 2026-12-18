import { describe, expect, it } from 'vitest'
import { READY_STATES } from '../model/shapeState'
import { FORM_GRID, FORMS, PLATE_RADIUS, PLATE_RIM, RIM_WIDTH } from './forms'
import type { Form, FormStep } from './forms'

/** The forms of the mark of a state: each the rim of the plate and a filled outline that stays on the plate, told from the other five. */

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
/** The form of a word alone: what stands on the plate inside its rim. */
const inside = (name: keyof typeof FORMS): Form => FORMS[name].slice(PLATE_RIM.length)
const ink = (name: keyof typeof FORMS): number => inside(name).reduce((sum, line) => sum + area(line), 0)
/** How far the ink of a form may reach from the middle: two thirds of the plate. */
const REACH = (PLATE_RADIUS * 2) / 3
const reached = Math.PI * REACH ** 2

describe('the forms of the mark of a state', () => {
  it('has one form for each ready word and one for every other word', () => {
    expect(names).toEqual([...READY_STATES, 'other'])
  })

  it.each(names)('%s begins with the rim of its plate: a thin line of ink along the edge, the plate light inside it', (name) => {
    expect(FORMS[name].slice(0, PLATE_RIM.length)).toEqual(PLATE_RIM)
    const [outer, inner] = PLATE_RIM
    expect(area(outer)).toBeCloseTo(Math.PI * PLATE_RADIUS ** 2, 0)
    expect(-area(inner)).toBeCloseTo(Math.PI * (PLATE_RADIUS - RIM_WIDTH) ** 2, 0)
    // The plate stays light between the rim and the form: more of it than the rim takes.
    expect(PLATE_RADIUS - RIM_WIDTH - REACH).toBeGreaterThan(2 * RIM_WIDTH)
  })

  it.each(names)('%s keeps the ink of its form within two thirds of its plate: a broad light ring round it on a fill of any colour', (name) => {
    for (const line of inside(name)) {
      for (const point of pointsOf(line)) expect(Math.hypot(point.x - MIDDLE, point.y - MIDDLE)).toBeLessThanOrEqual(REACH + 1e-9)
    }
  })

  it.each(names)('%s is ink bounded clockwise, and what is cut out of it runs the other way inside it', (name) => {
    const areas = inside(name).map(area)
    expect(areas[0]).toBeGreaterThan(0)
    const holes = areas.filter((one) => one < 0)
    // A cut is smaller than the ink it is cut from, so the form is never empty.
    expect(-holes.reduce((sum, one) => sum + one, 0)).toBeLessThan(areas.filter((one) => one > 0).reduce((sum, one) => sum + one, 0) / 2)
  })

  it('is hollow for a shape that is planned or open and full for one that is tested or closed', () => {
    // Of the disc that the ink may reach.
    for (const name of ['planned', 'open'] as const) expect(ink(name) / reached).toBeLessThan(0.6)
    for (const name of ['tested', 'closed'] as const) expect(ink(name) / reached).toBeGreaterThan(0.7)
  })

  it('is a dot with nothing cut out of it for a shape that is built, half as wide as the plate: the light round it is the larger part', () => {
    expect(inside('built')).toEqual([[{ radius: PLATE_RADIUS / 2, from: 0, to: 360 }]])
    const light = Math.PI * (PLATE_RADIUS - RIM_WIDTH) ** 2 - ink('built')
    expect(light).toBeGreaterThan(2 * ink('built'))
  })

  it('draws no two forms with the same ink', () => {
    const amounts = names.map((name) => Math.round(ink(name)))
    expect(new Set(amounts).size).toBe(names.length)
    // The dashes of a planned shape are several pieces; the ring of an open one is one piece with one gap.
    expect(inside('planned').length).toBeGreaterThan(1)
    expect(inside('open')).toHaveLength(1)
  })
})
