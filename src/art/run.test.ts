import { describe, expect, it } from 'vitest'
import { rgb } from '../model/cssColour'
import type { Paint } from '../model/cssColour'
import { RUN_LIMITS, colourAt, keptRun, middleOf, middleOfStops, runInBox, runKey, runSvg, sameColour, sixDigits, stillTheMiddle } from './run'
import type { Run } from './run'

interface Stop {
  offset: number
  color: string
  alpha: number
}

/** The middle of a list of stops as the importer worked it out before it asked `middleOfStops`. */
function middleAsTheImporterGaveIt(read: Stop[]): Paint {
  const after = read.findIndex((s) => s.offset >= 0.5)
  if (after <= 0) {
    const only = after === 0 ? read[0] : read[read.length - 1]
    return { color: only.color, alpha: only.alpha }
  }
  const a = read[after - 1]
  const b = read[after]
  const t = b.offset > a.offset ? (0.5 - a.offset) / (b.offset - a.offset) : 0
  const channel = (i: number) => {
    const from = Number.parseInt(a.color.slice(i, i + 2), 16)
    const to = Number.parseInt(b.color.slice(i, i + 2), 16)
    return from + (to - from) * t
  }
  return rgb(channel(1), channel(3), channel(5), a.alpha + (b.alpha - a.alpha) * t)
}

const stop = (offset: number, color: string, alpha = 1): Stop => ({ offset, color, alpha })

const LISTS: Array<{ name: string; stops: Stop[]; middle: Paint }> = [
  { name: 'the first stop stands at the half', stops: [stop(0.5, '#AA0000', 0.4), stop(1, '#0000ff')], middle: { color: '#AA0000', alpha: 0.4 } },
  { name: 'the first stop stands past the half', stops: [stop(0.7, '#112233'), stop(1, '#ffffff')], middle: { color: '#112233', alpha: 1 } },
  { name: 'every stop stands before the half', stops: [stop(0, '#ff0000'), stop(0.3, '#00ff00', 0.25)], middle: { color: '#00ff00', alpha: 0.25 } },
  { name: 'one stop', stops: [stop(0.2, '#abcdef')], middle: { color: '#abcdef', alpha: 1 } },
  { name: 'the half lies midway between two', stops: [stop(0, '#000000'), stop(1, '#ffffff')], middle: { color: '#808080', alpha: 1 } },
  { name: 'the half lies a quarter of the way between two', stops: [stop(0.375, '#000000', 0), stop(0.875, '#00c800', 1)], middle: { color: '#003200', alpha: 0.25 } },
  { name: 'a stop stands at the half after one before it', stops: [stop(0, '#ff0000'), stop(0.5, '#00ff00'), stop(1, '#0000ff')], middle: { color: '#00ff00', alpha: 1 } },
  { name: 'two stops share a place before the half', stops: [stop(0.2, '#ff0000'), stop(0.2, '#0000ff'), stop(0.8, '#0000ff')], middle: { color: '#0000ff', alpha: 1 } },
  { name: 'a place that is no number', stops: [stop(Number.NaN, '#102030', 0.5), stop(0.9, '#ffffff')], middle: { color: '#102030', alpha: 0.5 } },
]

const linear = (stops: Array<[number, string]>, x1 = 0, y1 = 0, x2 = 100, y2 = 0): Run => ({
  kind: 'linear',
  x1,
  y1,
  x2,
  y2,
  stops: stops.map(([offset, color]) => ({ offset, color })),
})

const radial = (stops: Array<[number, string]>, cx = 50, cy = 50, r = 40): Run => ({
  kind: 'radial',
  cx,
  cy,
  r,
  stops: stops.map(([offset, color]) => ({ offset, color })),
})

const RED_TO_BLUE: Array<[number, string]> = [
  [0, '#ff0000'],
  [1, '#0000ff'],
]

describe('the middle colour of a list of stops', () => {
  it.each(LISTS)('$name', ({ stops, middle }) => {
    expect(middleOfStops(stops)).toEqual(middle)
  })

  it.each(LISTS)('is what the importer gave: $name', ({ stops }) => {
    expect(middleOfStops(stops)).toEqual(middleAsTheImporterGaveIt(stops))
  })

  it('is opaque where the stops say no opacity', () => {
    expect(middleOfStops([{ offset: 0, color: '#000000' }, { offset: 1, color: '#ffffff' }])).toEqual({ color: '#808080', alpha: 1 })
  })

  it('is black for a list of no stops', () => {
    expect(middleOfStops([])).toEqual({ color: '#000000', alpha: 1 })
  })
})

describe('the middle colour of a run', () => {
  it('is the colour of its stops at the half', () => {
    expect(middleOf(linear(RED_TO_BLUE))).toBe('#800080')
    expect(middleOf(radial(RED_TO_BLUE))).toBe('#800080')
  })

  it('reads a colour of three digits as its six and anything else as black', () => {
    expect(middleOf(linear([[0.6, '#FA0'], [1, '#ffffff']]))).toBe('#ffaa00')
    expect(middleOf(linear([[0.6, 'tomato'], [1, '#ffffff']]))).toBe('#000000')
  })
})

describe('the colour of a run at a point', () => {
  it('runs along a line from its first point to its second', () => {
    const run = linear(RED_TO_BLUE, 10, 20, 110, 20)
    expect(colourAt(run, 10, 20)).toBe('#ff0000')
    expect(colourAt(run, 60, 20)).toBe('#800080')
    expect(colourAt(run, 110, 20)).toBe('#0000ff')
  })

  it('is the same along every line across the run', () => {
    const run = linear(RED_TO_BLUE, 0, 0, 100, 100)
    expect(colourAt(run, 100, 0)).toBe(colourAt(run, 50, 50))
    expect(colourAt(run, 0, 100)).toBe(colourAt(run, 50, 50))
  })

  it('keeps the colour of an end past that end', () => {
    const run = linear(RED_TO_BLUE, 10, 20, 110, 20)
    expect(colourAt(run, -500, 20)).toBe('#ff0000')
    expect(colourAt(run, 900, 77)).toBe('#0000ff')
  })

  it('runs from the centre of a circle to its rim and keeps the last colour outside', () => {
    const run = radial(RED_TO_BLUE, 50, 50, 40)
    expect(colourAt(run, 50, 50)).toBe('#ff0000')
    expect(colourAt(run, 50, 70)).toBe('#800080')
    expect(colourAt(run, 90, 50)).toBe('#0000ff')
    expect(colourAt(run, 500, 500)).toBe('#0000ff')
  })

  it('is the middle colour everywhere for a line of no length and a circle of no radius', () => {
    expect(colourAt(linear(RED_TO_BLUE, 5, 5, 5, 5), 80, 3)).toBe('#800080')
    expect(colourAt(radial(RED_TO_BLUE, 5, 5, 0), 80, 3)).toBe('#800080')
  })
})

describe('the key of a run', () => {
  it('is one for two runs that are alike', () => {
    const a = linear([[0, '#FF0000'], [1, '#00f']], 10, 20, 110, 20)
    const b = linear([[0, '#ff0000'], [1, '#0000FF']], 10.0001, 20, 110, 20)
    expect(runKey(a)).toBe(runKey(b))
  })

  it.each([
    ['another kind', radial(RED_TO_BLUE, 0, 0, 100)],
    ['another point', linear(RED_TO_BLUE, 0, 0, 100, 1)],
    ['another colour', linear([[0, '#ff0001'], [1, '#0000ff']])],
    ['another place of a stop', linear([[0.1, '#ff0000'], [1, '#0000ff']])],
    ['one more stop', linear([...RED_TO_BLUE, [1, '#0000ff']])],
  ])('differs for %s', (_, other) => {
    expect(runKey(other)).not.toBe(runKey(linear(RED_TO_BLUE)))
  })
})

describe('whether the colour painted is still the middle of the run', () => {
  const run = linear([[0, '#FE0000'], [1, '#0000FE']])

  it('says yes for the middle, in upper or lower case', () => {
    expect(middleOf(run)).toBe('#7f007f')
    expect(stillTheMiddle('#7f007f', run)).toBe(true)
    expect(stillTheMiddle('#7F007F', run)).toBe(true)
  })

  it('says no where the colour differs', () => {
    expect(stillTheMiddle('#7f007e', run)).toBe(false)
    expect(stillTheMiddle('#fe0000', run)).toBe(false)
  })

  it('takes two colours as the same in upper or lower case, and as different by any letter', () => {
    expect(sameColour('#ABCDEF', '#abcdef')).toBe(true)
    expect(sameColour('#abcdef', '#abcdee')).toBe(false)
  })
})

describe('the SVG text of a run', () => {
  /** A gradient in the picture's own units whose every value is a number, a colour of six digits or g with a number. */
  const number = '-?\\d+(?:\\.\\d{1,3})?'
  const stops = `(?:<stop offset="${number}" stop-color="#[0-9a-f]{6}"/>)*`
  const LINEAR = new RegExp(`^<linearGradient id="g\\d+" gradientUnits="userSpaceOnUse" x1="${number}" y1="${number}" x2="${number}" y2="${number}">${stops}</linearGradient>$`)
  const RADIAL = new RegExp(`^<radialGradient id="g\\d+" gradientUnits="userSpaceOnUse" cx="${number}" cy="${number}" r="${number}">${stops}</radialGradient>$`)

  /** A quote, the end of a tag and the start of one, then a name: written by its numbers. */
  const hostile = `${String.fromCodePoint(34, 62, 60)}script${String.fromCodePoint(62)}strangers-file.svg#a`

  it('says a line by its two points and each stop by its place and colour', () => {
    expect(runSvg(linear([[0, '#FF0000'], [0.25, '#0f0'], [1, '#0000ff']], 10, 20, 110.12345, 20), 3)).toBe(
      '<linearGradient id="g3" gradientUnits="userSpaceOnUse" x1="10" y1="20" x2="110.123" y2="20">' +
        '<stop offset="0" stop-color="#ff0000"/><stop offset="0.25" stop-color="#00ff00"/><stop offset="1" stop-color="#0000ff"/>' +
        '</linearGradient>',
    )
  })

  it('says a circle by its centre and radius', () => {
    expect(runSvg(radial(RED_TO_BLUE, 50, 50.5, 40), 12)).toBe(
      '<radialGradient id="g12" gradientUnits="userSpaceOnUse" cx="50" cy="50.5" r="40">' +
        '<stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/>' +
        '</radialGradient>',
    )
  })

  it.each([
    ['a line', linear([[0, hostile], [1, `#fff${hostile}`]], Number.NaN, Number.POSITIVE_INFINITY, -Number.MAX_VALUE, 1e-9), 1],
    ['a circle', radial([[Number.NaN, hostile], [7, '#00F']], 1e21, -1e21, Number.NaN), 2],
    ['a number of the run that is no whole number', linear(RED_TO_BLUE), Number.NaN],
    ['a number of the run below one', radial(RED_TO_BLUE), -3],
    ['a number of the run too large to count by', linear(RED_TO_BLUE), 1e21],
  ])('holds digits, colours of six digits and g with a number only: %s', (_, run, n) => {
    const text = runSvg(run, n)
    expect(text).toMatch(run.kind === 'linear' ? LINEAR : RADIAL)
    expect(text).not.toContain('script')
    expect(text).not.toContain('strangers')
  })

  it('differs for two numbers of one run by its name alone', () => {
    const run = radial(RED_TO_BLUE)
    expect(runSvg(run, 1).replace('id="g1"', '')).toBe(runSvg(run, 2).replace('id="g2"', ''))
    expect(runSvg(run, 1)).not.toBe(runSvg(run, 2))
  })

  it('holds every number within the reach of a run, to three decimals', () => {
    const text = runSvg(linear(RED_TO_BLUE, -1e9, 1e9, 0.0004, -0.0004), 1)
    expect(text).toContain(`x1="-${RUN_LIMITS.reach}" y1="${RUN_LIMITS.reach}" x2="0" y2="0"`)
  })

  it('holds each stop within the run, at or behind the one before', () => {
    const text = runSvg(linear([[0.6, '#111111'], [0.2, '#222222'], [4, '#333333'], [-1, '#444444']]), 1)
    expect([...text.matchAll(/offset="([^"]*)"/g)].map((m) => m[1])).toEqual(['0.6', '0.6', '1', '1'])
  })

  it('writes no more stops than a run may hold', () => {
    const many = Array.from({ length: RUN_LIMITS.maxStops + 3 }, (_, i): [number, string] => [i / 20, '#123456'])
    expect(runSvg(linear(many), 1).match(/<stop /g)).toHaveLength(RUN_LIMITS.maxStops)
  })
})

describe('a run as it is kept', () => {
  it('holds the numbers and the stops that its text holds, so the text of what was kept is the text of the run', () => {
    const rough = linear([[0.6, '#ABC'], [0.2, 'red'], [4, '#333333']], -1e9, 0.0004, 12.34567, Number.NaN)
    const held = keptRun(rough)
    expect(held).toEqual({
      kind: 'linear',
      x1: -RUN_LIMITS.reach,
      y1: 0,
      x2: 12.346,
      y2: 0,
      stops: [{ offset: 0.6, color: '#aabbcc' }, { offset: 0.6, color: '#000000' }, { offset: 1, color: '#333333' }],
    })
    expect(runSvg(held, 1)).toBe(runSvg(rough, 1))
    expect(keptRun(held)).toEqual(held)
    expect(middleOf(held)).toBe(middleOf(rough))
  })

  it('keeps a radial run radial', () => {
    expect(keptRun(radial(RED_TO_BLUE))).toMatchObject({ kind: 'radial' })
    expect(runKey(keptRun(radial(RED_TO_BLUE)))).toBe(runKey(radial(RED_TO_BLUE)))
  })
})

describe('a colour as six digits', () => {
  it.each([
    ['#ABC', '#aabbcc'],
    [' #A1b2C3 ', '#a1b2c3'],
    ['#abcd', null],
    ['#12345', null],
    ['red', null],
    ['', null],
    ['#gggggg', null],
  ])('%s is %s', (text, colour) => {
    expect(sixDigits(text)).toBe(colour)
  })
})

describe('a linear run said in the box of an element, as a run in the units of the picture', () => {
  const stops = [
    { offset: 0, color: '#ff0000' },
    { offset: 1, color: '#0000ff' },
  ]
  const ACROSS = { x1: 0, y1: 0, x2: 1, y2: 0, stops }
  const SLANTED = { x1: 0, y1: 0, x2: 1, y2: 1, stops }
  const WIDE = { x: 0, y: 0, width: 200, height: 100 }

  it('runs along the upper side of the box where it says what SVG says by itself', () => {
    const run = runInBox(ACROSS, { x: 10, y: 20, width: 100, height: 40 })
    expect(run && keptRun(run)).toEqual({ kind: 'linear', x1: 10, y1: 20, x2: 110, y2: 20, stops })
  })

  it('is the two points moved in a square box, and along a side of any box', () => {
    const square = runInBox({ x1: 0.25, y1: 0.5, x2: 0.75, y2: 1, stops }, { x: -30, y: 4, width: 80, height: 80 })
    expect(square && keptRun(square)).toEqual({ kind: 'linear', x1: -10, y1: 44, x2: 30, y2: 84, stops })
    const down = runInBox({ x1: 0.5, y1: 1, x2: 0.5, y2: 0, stops }, WIDE)
    expect(down && keptRun(down)).toEqual({ kind: 'linear', x1: 100, y1: 100, x2: 100, y2: 0, stops })
  })

  it('in a box 2 to 1 a slanted run has, at nine points of the box, the colour that the box has there', () => {
    // From corner to corner of the box the colour is told by (x + y) / 2 of the box: red at nought, blue at one.
    const colourOfTheBox = ['#ff0000', '#bf0040', '#800080', '#4000bf', '#0000ff']
    const run = runInBox(SLANTED, WIDE)!
    for (const across of [0, 1, 2]) {
      for (const downward of [0, 1, 2]) {
        expect(colourAt(run, across * 100, downward * 50), `${across} ${downward}`).toBe(colourOfTheBox[across + downward])
      }
    }
    // The second point moved would be 200,100: the run ends where the line square to the lines of one colour meets the last of them.
    expect(keptRun(run)).toMatchObject({ x1: 0, y1: 0, x2: 80, y2: 160 })
  })

  it('is a run of no length where its two ends meet', () => {
    expect(runInBox({ x1: 0.5, y1: 0.5, x2: 0.5, y2: 0.5, stops }, WIDE)).toEqual({ kind: 'linear', x1: 100, y1: 50, x2: 100, y2: 50, stops })
  })

  it.each([
    ['no width', { x: 0, y: 0, width: 0, height: 40 }],
    ['no height', { x: 0, y: 0, width: 100, height: 0 }],
    ['a width under nought', { x: 0, y: 0, width: -100, height: 40 }],
    ['a width that is no number', { x: 0, y: 0, width: Number.NaN, height: 40 }],
  ])('is nothing in a box of %s', (_, box) => {
    expect(runInBox(ACROSS, box)).toBeNull()
  })

  it.each([
    ['an end that is no number', { ...ACROSS, x2: Number.NaN }, WIDE],
    ['an end without bound', { ...ACROSS, y1: Number.POSITIVE_INFINITY }, WIDE],
    ['a fraction that carries an end out of reach', { ...ACROSS, x2: 51 }, WIDE],
    ['a fraction of 1e308', { ...SLANTED, y2: 1e308 }, WIDE],
    ['a box as wide as 1e308', ACROSS, { x: 0, y: 0, width: 1e308, height: 40 }],
    ['a box that stands out of reach', ACROSS, { x: RUN_LIMITS.reach, y: 0, width: 100, height: 40 }],
  ])('is nothing with %s', (_, said, box) => {
    expect(runInBox(said, box)).toBeNull()
  })

  it('keeps a run to the edge of reach, and an end of minus nought', () => {
    expect(runInBox(ACROSS, { x: 0, y: 0, width: RUN_LIMITS.reach, height: 40 })).not.toBeNull()
    const run = runInBox({ ...ACROSS, x1: -0, y1: -0 }, { x: 0, y: 0, width: 100, height: 40 })
    expect(run && keptRun(run)).toEqual({ kind: 'linear', x1: 0, y1: 0, x2: 100, y2: 0, stops })
  })
})
