import { describe, expect, it } from 'vitest'
import { FORMS, PLATE_RIM } from '../../cornerMark/forms'
import type { Form, FormName } from '../../cornerMark/forms'
import { CELL_PIXELS, PLATE_SHARE, paintMark } from './markPaint'
import type { MarkCanvas } from './markPaint'

/** The picture of a mark, read from a canvas that only writes down what is painted on it. */

interface Arc {
  x: number
  y: number
  radius: number
  from: number
  to: number
  back: boolean
}
interface Filled {
  colour: string
  /** The points that were gone to, in order. */
  points: [number, number][]
  arcs: Arc[]
  /** How many lines were begun, and how many were closed. */
  begun: number
  closed: number
}

interface Painted {
  cleared: [number, number, number, number][]
  filled: Filled[]
}

function painted(form: Form, x = 0, y = 0): Painted {
  const cleared: Painted['cleared'] = []
  const filled: Filled[] = []
  let path: Omit<Filled, 'colour'> = { points: [], arcs: [], begun: 0, closed: 0 }
  const canvas = {
    fillStyle: '',
    clearRect: (cx: number, cy: number, width: number, height: number) => void cleared.push([cx, cy, width, height]),
    beginPath: () => void (path = { points: [], arcs: [], begun: 0, closed: 0 }),
    moveTo(px: number, py: number) {
      path.begun++
      path.points.push([px, py])
    },
    lineTo: (px: number, py: number) => void path.points.push([px, py]),
    arc: (ax: number, ay: number, radius: number, from: number, to: number, back = false) => void path.arcs.push({ x: ax, y: ay, radius, from, to, back }),
    closePath: () => void path.closed++,
    fill() {
      filled.push({ colour: String(this.fillStyle), ...path })
    },
  }
  paintMark(canvas as unknown as MarkCanvas, form, x, y)
  return { cleared, filled }
}

const NAMES = Object.keys(FORMS) as FormName[]
const PLATE_REACH = (CELL_PIXELS * PLATE_SHARE) / 2

describe('a mark painted into its cell', () => {
  it.each(NAMES)('%s: first the plate in white, a disc about the middle of the cell, then the form in black', (name) => {
    const { filled } = painted(FORMS[name], 256, 128)
    expect(filled.map((one) => one.colour)).toEqual(['#ffffff', '#000000'])
    expect(filled[0].arcs).toEqual([{ x: 320, y: 192, radius: PLATE_REACH, from: 0, to: Math.PI * 2, back: false }])
    expect(filled[0].points).toEqual([])
  })

  it.each(NAMES)('%s: clears its own cell and paints nothing outside the plate', (name) => {
    const { cleared, filled } = painted(FORMS[name], 256, 128)
    expect(cleared).toEqual([[256, 128, CELL_PIXELS, CELL_PIXELS]])
    for (const [x, y] of filled[1].points) expect(Math.hypot(x - 320, y - 192)).toBeLessThanOrEqual(PLATE_REACH)
    for (const arc of filled[1].arcs) {
      expect([arc.x, arc.y]).toEqual([320, 192])
      expect(arc.radius).toBeLessThanOrEqual(PLATE_REACH)
    }
    // The rim is the first ink: its outer edge is the edge of the plate.
    expect(filled[1].arcs[0].radius).toBe(PLATE_REACH)
  })

  it.each(NAMES)('%s: every line of the form is begun at its own first point and closed', (name) => {
    const form = painted(FORMS[name]).filled[1]
    expect(form.begun).toBe(FORMS[name].length)
    expect(form.closed).toBe(FORMS[name].length)
  })

  it('the inner edge of a ring runs back, against its outer edge: the ring is hollow with no rule of filling', () => {
    const [outer, inner] = painted(FORMS.open).filled[1].arcs.slice(PLATE_RIM.length)
    expect(outer.back).toBe(false)
    expect(inner.back).toBe(true)
    expect(inner.radius).toBeLessThan(outer.radius)
    expect([inner.from, inner.to]).toEqual([outer.to, outer.from])
  })

  it('a line that begins with a stretch of a circle is begun where that stretch begins', () => {
    const { points, arcs } = painted(FORMS.built).filled[1]
    // The two edges of the rim, then the disc: each is one stretch of a circle from the east.
    expect(points).toHaveLength(arcs.length)
    points.forEach(([x, y], at) => {
      expect(x).toBeCloseTo(64 + arcs[at].radius, 9)
      expect(y).toBeCloseTo(64, 9)
    })
  })

  it('a straight line of the grid of 24 lies where the grid says, scaled to the plate', () => {
    const scale = PLATE_REACH / 12
    // After the two points at which the edges of the rim begin: the square on its point.
    const [first] = painted(FORMS.other).filled[1].points.slice(PLATE_RIM.length)
    expect(first[0]).toBeCloseTo(64, 9)
    // The top point of the square, as far above the middle of the grid as the form says.
    const [top] = FORMS.other[PLATE_RIM.length]
    expect(first[1]).toBeCloseTo(64 - (12 - ('y' in top ? top.y : 12)) * scale, 9)
    expect(first[1]).toBeLessThan(64)
  })
})
