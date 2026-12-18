import { describe, expect, it } from 'vitest'
import type { ArtElement, Artwork } from '../../art/parse'
import { FORMS, PLATE_RIM } from '../../cornerMark/forms'
import type { Form, FormName } from '../../cornerMark/forms'
import { CELL_PIXELS, PLATE_SHARE, paintMark, paintPicture } from './markPaint'
import type { MarkCanvas, PictureCanvas } from './markPaint'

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

/** What a canvas was asked to do for a picture, in order, by a canvas and outlines that only write it down. */
function printed(art: Artwork, x = 0, y = 0): string[] {
  const said: string[] = []
  const outline = (data = ''): Path2D => {
    const steps: string[] = [data]
    const note = (name: string) => (...values: unknown[]) => void steps.push(`${name}(${values.map((value) => (typeof value === 'object' ? JSON.stringify(value) : value)).join(',')})`)
    return { steps, moveTo: note('moveTo'), lineTo: note('lineTo'), closePath: note('closePath'), ellipse: note('ellipse'), roundRect: note('roundRect') } as unknown as Path2D
  }
  const stepsOf = (path: Path2D): string => (path as unknown as { steps: string[] }).steps.filter(Boolean).join(' ')
  const canvas = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    clearRect: (...box: number[]) => void said.push(`clear ${box.join(',')}`),
    save: () => void said.push('save'),
    restore: () => void said.push('restore'),
    translate: (tx: number, ty: number) => void said.push(`translate ${tx},${ty}`),
    scale: (sx: number, sy: number) => void said.push(`scale ${sx},${sy}`),
    fill(path: Path2D, rule: string) {
      said.push(`fill ${this.fillStyle} ${rule} at ${this.globalAlpha}: ${stepsOf(path)}`)
    },
    stroke(path: Path2D) {
      said.push(`stroke ${this.strokeStyle} ${this.lineWidth} ${this.lineCap} ${this.lineJoin}: ${stepsOf(path)}`)
    },
  }
  paintPicture(canvas as unknown as PictureCanvas, art, x, y, outline)
  return said
}

const element = (more: Partial<ArtElement>): ArtElement => ({ tag: 'path', geometry: {}, fill: null, stroke: null, strokeWidth: 0, lineCap: 'butt', lineJoin: 'miter', fillRule: 'nonzero', opacity: 1, role: 'detail', raise: null, ...more })
const picture = (elements: ArtElement[], width = 60, depth = 60): Artwork => ({ width, depth, elements, bodyFill: '#000000', label: 'below' })

describe('a picture printed into its cell', () => {
  const ROOM = CELL_PIXELS * PLATE_SHARE

  it('is printed from its own path, in its own colour and by its own rule of filling, in the square that a plate takes', () => {
    const said = printed(picture([element({ geometry: { d: 'M5 5H55V55H5Z' }, fill: '#e7157b', fillRule: 'evenodd' })]), 128, 0)
    expect(said).toEqual(['clear 128,0,128,128', 'save', `translate ${128 + (CELL_PIXELS - ROOM) / 2},${(CELL_PIXELS - ROOM) / 2}`, `scale ${ROOM / 60},${ROOM / 60}`, 'fill #e7157b evenodd at 1: M5 5H55V55H5Z', 'restore'])
  })

  it('a picture that is wider than it is deep stands whole in the middle of that square', () => {
    const said = printed(picture([], 120, 60))
    expect(said.slice(2, 4)).toEqual([`translate ${(CELL_PIXELS - ROOM) / 2},${(CELL_PIXELS - ROOM) / 2 + ROOM / 4}`, `scale ${ROOM / 120},${ROOM / 120}`])
  })

  it('a line is drawn in its colour at its width, with its ends and joins, and a faint element faintly', () => {
    const said = printed(picture([element({ tag: 'line', geometry: { x1: '1', y1: '2', x2: '3', y2: '4' }, stroke: '#232f3e', strokeWidth: 2, lineCap: 'round', lineJoin: 'bevel', opacity: 0.5 })]))
    expect(said.slice(4, -1)).toEqual(['stroke #232f3e 2 round bevel: moveTo(1,2) lineTo(3,4)'])
  })

  it('a box, a circle, an oval and a closed and an open run of points are outlined as their file says', () => {
    const said = printed(
      picture([
        element({ tag: 'rect', geometry: { x: '1', y: '2', width: '10', height: '20', rx: '3' }, fill: '#111111' }),
        element({ tag: 'circle', geometry: { cx: '30', cy: '30', r: '5' }, fill: '#222222' }),
        element({ tag: 'ellipse', geometry: { cx: '30', cy: '30', rx: '8', ry: '4' }, fill: '#333333' }),
        element({ tag: 'polygon', geometry: { points: '0,0 10,0 10,10' }, fill: '#444444' }),
        element({ tag: 'polyline', geometry: { points: '0 0 5 5' }, fill: '#555555' }),
      ]),
    )
    expect(said.slice(4, -1)).toEqual([
      'fill #111111 nonzero at 1: roundRect(1,2,10,20,[{"x":3,"y":3}])',
      `fill #222222 nonzero at 1: ellipse(30,30,5,5,0,0,${Math.PI * 2})`,
      `fill #333333 nonzero at 1: ellipse(30,30,8,4,0,0,${Math.PI * 2})`,
      'fill #444444 nonzero at 1: moveTo(0,0) lineTo(10,0) lineTo(10,10) closePath()',
      'fill #555555 nonzero at 1: moveTo(0,0) lineTo(5,5)',
    ])
  })
})
