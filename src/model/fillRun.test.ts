import { describe, expect, it } from 'vitest'
import { middleOf, runInBox, stillTheMiddle } from '../art/run'
import { luminance } from './colors'
import { DEFAULT_NODE_STYLE, KINDS } from './defaults'
import { FILL_DIRECTIONS, FILL_DIRECTION_USUAL, FILL_RUN_WORDS, fillRunShade, shapeFillRun, withFillChosen, withFillRun, withoutFillRun } from './fillRun'
import type { RunInSeat } from './fillRun'
import { wearsPicture } from './pictureFill'
import type { Color, NodeStyle, ShapeKind } from './types'

/** Two unlike ends and the colour at their middle. */
const DUSK: Color = '#1c2e40'
const SLATE: Color = '#3c4e60'
const BETWEEN: Color = '#2c3e50'

const style = (more: Partial<NodeStyle> = {}): NodeStyle => ({ ...DEFAULT_NODE_STYLE, fill: BETWEEN, ...more })
const running = (more: Partial<NodeStyle> = {}): NodeStyle => style({ fillFrom: DUSK, fillTo: SLATE, ...more })
const box = (worn: NodeStyle, kind: ShapeKind = 'box') => ({ kind, style: worn })
const linear = (run: RunInSeat) => ({ kind: 'linear', ...run }) as const
const ALL_KINDS = Object.keys(KINDS) as ShapeKind[]

describe('the names of a fill that runs', () => {
  it('are three words of a style and four directions, the usual one first', () => {
    expect(FILL_RUN_WORDS).toEqual({ from: 'fillFrom', to: 'fillTo', direction: 'fillDirection' })
    expect(FILL_DIRECTIONS).toEqual(['down', 'right', 'up', 'left'])
    expect(FILL_DIRECTION_USUAL).toBe('down')
  })
})

describe('the run that a shape draws', () => {
  it('is its two colours as six lower-case digits, running downward where no word says a direction', () => {
    expect(shapeFillRun(box(running({ fillFrom: '#1C2E40' })))).toEqual({
      direction: 'down',
      x1: 0.5,
      y1: 0,
      x2: 0.5,
      y2: 1,
      stops: [
        { offset: 0, color: DUSK },
        { offset: 1, color: SLATE },
      ],
    })
  })

  it.each([
    ['down', [100, 0, 100, 100]],
    ['right', [0, 50, 200, 50]],
    ['up', [100, 100, 100, 0]],
    ['left', [200, 50, 0, 50]],
  ] as const)('runs %s from one side of its box to the side across', (direction, ends) => {
    const run = shapeFillRun(box(running({ fillDirection: direction })))
    expect(run?.direction).toBe(direction)
    const placed = run && runInBox(run, { x: 0, y: 0, width: 200, height: 100 })
    expect(placed && [placed.x1, placed.y1, placed.x2, placed.y2]).toEqual(ends)
  })

  it.each([
    ['no first colour', { fillFrom: undefined }],
    ['no second colour', { fillTo: undefined }],
    ['a first colour that is no hex colour', { fillFrom: 'teal' }],
    ['a second colour that is a number', { fillTo: 7 as unknown as Color }],
    ['a fill that is no longer the middle', { fill: '#2c3e51' }],
  ])('is nothing with %s', (_why, more) => {
    expect(shapeFillRun(box(running(more)))).toBeUndefined()
  })

  it('stands while the fill is the middle however it is written: in capitals, in three digits', () => {
    expect(shapeFillRun(box(running({ fill: '#2C3E50' })))).toBeDefined()
    expect(shapeFillRun(box(style({ fill: '#111', fillFrom: '#000', fillTo: '#222' })))?.stops.map((stop) => stop.color)).toEqual(['#000000', '#222222'])
  })

  it('answers two ends that are alike as any pair', () => {
    expect(shapeFillRun(box(style({ fillFrom: BETWEEN, fillTo: BETWEEN })))?.stops.map((stop) => stop.color)).toEqual([BETWEEN, BETWEEN])
  })

  it('is drawn by the kinds that wear a picture, a zone among them, and by no other kind', () => {
    const draws = ALL_KINDS.filter((kind) => shapeFillRun(box(running(), kind)) !== undefined)
    expect(draws).toEqual(ALL_KINDS.filter(wearsPicture))
    for (const kind of ['roundedBox', 'zone'] as const) expect(draws).toContain(kind)
    for (const kind of ['cylinder', 'note', 'image'] as const) expect(draws).not.toContain(kind)
  })

  it('is the run of a box that says the same words, on a zone', () => {
    expect(shapeFillRun(box(running({ fillDirection: 'left' }), 'zone'))).toEqual(shapeFillRun(box(running({ fillDirection: 'left' }))))
  })

  it.each(['spiral', 'constructor', 'toString', 'hasOwnProperty', '__proto__', 'Down', ' right', 7])('runs downward for the direction %j, which is none of the four', (word) => {
    const run = shapeFillRun(box(running({ fillDirection: word as string })))
    expect(run).toEqual(shapeFillRun(box(running())))
    expect(FILL_DIRECTIONS).toContain(run?.direction)
  })

  it('answers each of 20,000 unlike pairs by its own two colours', () => {
    const six = (n: number): Color => `#${n.toString(16).padStart(6, '0')}`
    let answered = 0
    for (let i = 0; i < 20_000; i++) {
      const from = six(i * 811)
      const to = six(0xffffff - i * 419)
      const run = shapeFillRun(box(withFillRun(style(), { from, to })))
      if (run?.stops[0].color === from && run.stops[1].color === to) answered++
    }
    expect(answered).toBe(20_000)
  })
})

describe('the writer of a run', () => {
  it.each([
    [DUSK, SLATE],
    ['#ABC', '#1C2E40'],
    ['#f00', '#00F'],
    ['#000000', '#000001'],
  ])('lays both ends as written, %s into %s, and the fill as their middle', (from, to) => {
    const laid = withFillRun(style({ fill: '#ff8800' }), { from, to })
    expect([laid.fillFrom, laid.fillTo]).toEqual([from, to])
    const run = shapeFillRun(box(laid))
    expect(run).toBeDefined()
    expect(laid.fill).toBe(middleOf(linear(run!)))
    expect(stillTheMiddle(laid.fill, linear(run!))).toBe(true)
  })

  it('writes a direction as its word, the usual one as no word, and leaves the word that stands where none is said', () => {
    expect(withFillRun(style(), { from: DUSK, to: SLATE, direction: 'left' }).fillDirection).toBe('left')
    expect('fillDirection' in withFillRun(running({ fillDirection: 'left' }), { from: DUSK, to: SLATE, direction: 'down' })).toBe(false)
    expect(withFillRun(running({ fillDirection: 'up' }), { from: SLATE, to: DUSK }).fillDirection).toBe('up')
    expect('fillDirection' in withFillRun(style(), { from: DUSK, to: SLATE })).toBe(false)
  })

  it('takes the spaces round an end off, as a file is read', () => {
    expect(withFillRun(style(), { from: ` ${DUSK}`, to: `${SLATE}\n` })).toMatchObject({ fillFrom: DUSK, fillTo: SLATE })
  })

  it.each([
    ['teal', SLATE],
    [DUSK, '#12345'],
    [DUSK, null as unknown as Color],
  ])('changes nothing where an end is no hex colour: %j, %j', (from, to) => {
    const before = style()
    expect(withFillRun(before, { from, to })).toBe(before)
  })
})

describe('the remover of a run', () => {
  it.each(['#ff8800', '#ABC', '#1C2E40'])('gives back the style as it was before the writer, byte for byte, the fill %s as it was written', (fill) => {
    const before = style({ fill, glow: 0.4 })
    const laid = withFillRun(before, { from: before.fill, to: fillRunShade(before.fill), direction: 'right' })
    expect(laid.fill).not.toBe(fill)
    expect(JSON.stringify(withoutFillRun(box(laid)))).toBe(JSON.stringify(before))
  })

  it('leaves the fill that is shown where the shape draws no run: another colour written since, a kind that draws none', () => {
    expect(withoutFillRun(box(running({ fill: '#ff8800' })))).toEqual(style({ fill: '#ff8800' }))
    expect(withoutFillRun(box(running(), 'cylinder'))).toEqual(style())
  })

  it('gives a zone that runs its first colour back as it was written, the style byte for byte', () => {
    const before = style({ fill: '#E2E8F0', opacity: 0.16 })
    const laid = withFillRun(before, { from: before.fill, to: fillRunShade(before.fill) })
    expect(shapeFillRun(box(laid, 'zone'))).toBeDefined()
    expect(JSON.stringify(withoutFillRun(box(laid, 'zone')))).toBe(JSON.stringify(before))
  })

  it('takes off a word that stands alone', () => {
    expect(withoutFillRun(box(style({ fillDirection: 'left' })))).toEqual(style())
    expect(withoutFillRun(box(style({ fillTo: SLATE })))).toEqual(style())
  })

  it('answers the same style where no word stands', () => {
    const plain = style()
    expect(withoutFillRun(box(plain))).toBe(plain)
  })
})

describe('the shade that a first press lays as the second colour', () => {
  it.each(['#000000', '#ffffff', '#808080', '#000', '#FFF', DUSK, '#ff8800'])('differs from %s, so a run from it shows two colours', (fill) => {
    const shade = fillRunShade(fill)
    expect(shade).toMatch(/^#[0-9a-f]{6}$/)
    const run = shapeFillRun(box(withFillRun(style({ fill }), { from: fill, to: shade })))
    expect(run?.stops[0].color).not.toBe(run?.stops[1].color)
    expect(Math.abs(luminance(shade) - luminance(fill))).toBeGreaterThan(0.1)
  })

  it('is lighter on a dark fill and darker on a light one', () => {
    expect(luminance(fillRunShade('#000000'))).toBeGreaterThan(luminance('#000000'))
    expect(luminance(fillRunShade(DUSK))).toBeGreaterThan(luminance(DUSK))
    expect(luminance(fillRunShade('#ffffff'))).toBeLessThan(luminance('#ffffff'))
    expect(luminance(fillRunShade('#ffe9a8'))).toBeLessThan(luminance('#ffe9a8'))
  })

  it('is the text itself where it is no hex colour', () => {
    expect(fillRunShade('teal')).toBe('teal')
  })
})

describe('one colour chosen on purpose on a zone whose fill runs', () => {
  it('takes the three words off, whether it is the very fill that stands or another colour', () => {
    const zone = box(running({ fillDirection: 'up' }), 'zone')
    expect(withFillChosen(zone, { fill: BETWEEN })).toEqual({ style: style(), runTakenOff: true })
    expect(withFillChosen(zone, { fill: '#ff8800' })).toEqual({ style: style({ fill: '#ff8800' }), runTakenOff: true })
  })

  it('leaves the words on a can, which draws no run, where the very fill that stands is chosen again', () => {
    const can = box(running(), 'cylinder')
    expect(withFillChosen(can, { fill: BETWEEN })).toEqual({ style: can.style, runTakenOff: false })
  })
})
