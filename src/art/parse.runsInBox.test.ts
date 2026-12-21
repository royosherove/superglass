import { describe, expect, it, vi } from 'vitest'
import { fillBox, flattenElement } from './flatten'
import { ART_LIMITS, parseArtwork, serializeArtwork } from './parse'
import type { ArtElement } from './parse'
import { colourAt, RUN_LIMITS } from './run'
import type { Run } from './run'

/**
 * A gradient that is said in the box of its element, as SVG has it where a gradient names no units: what the
 * reader keeps of it for each element, what it says, and what the writer writes.
 */

vi.mock('./flatten', async (original) => {
  const real = await original<typeof import('./flatten')>()
  return { ...real, fillBox: vi.fn(real.fillBox) }
})
const boxAsked = vi.mocked(fillBox)

const svg = (inner: string, size = '120 80'): string => `<svg viewBox="0 0 ${size}">${inner}</svg>`
const stop = (offset: string, colour: string, rest = ''): string => `<stop offset="${offset}" stop-color="${colour}"${rest}/>`
const PINK_TO_TEAL = stop('0', '#ff0080') + stop('1', '#008080')
const STOPS = [
  { offset: 0, color: '#ff0080' },
  { offset: 1, color: '#008080' },
]
const MIDDLE = '#804080'
const fade = (says = '', stops = PINK_TO_TEAL, id = 'fade'): string => `<linearGradient id="${id}"${says ? ` ${says}` : ''}>${stops}</linearGradient>`
const plate = (x: number, y: number, width: number | string, height: number | string, fill = 'url(#fade)'): string => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`
const run = (x1: number, y1: number, x2: number, y2: number): Run => ({ kind: 'linear', x1, y1, x2, y2, stops: STOPS })
const middleUsed = (what: string): string => `${what} is not kept; its middle colour was used.`
const NO_BOX = middleUsed('A gradient across an element with no width or no height')
const ENDS = middleUsed(`A gradient whose x1, y1, x2 or y2 is not a number within ${RUN_LIMITS.reach}`)

function read(inner: string, size?: string): { elements: ArtElement[]; problems: string[] } {
  const { artwork, problems } = parseArtwork(svg(inner, size))
  return { elements: artwork?.elements ?? [], problems }
}
const written = (inner: string, size?: string): string => serializeArtwork(parseArtwork(svg(inner, size)).artwork!)
const runsOf = (inner: string, size?: string): Array<Run | undefined> => read(inner, size).elements.map((element) => element.run)

describe('a gradient said in the box of its element is kept as a run in the units of the picture', () => {
  it.each([
    ['says nothing of where it runs', ''],
    ['says its ends as fractions', 'x1="0" y1="0" x2="1" y2="0"'],
    ['says its ends in percent', 'x1="0%" y1="0%" x2="100%" y2="0%"'],
    ['says the box by name', 'gradientUnits="objectBoundingBox"'],
    ['says a word of units that SVG does not know', 'gradientUnits="millimetres"'],
  ])('a gradient that %s runs along the upper side of a rect 100 by 40 at 10,20, and nothing is said', (_, says) => {
    const { elements, problems } = read(`<defs>${fade(says)}</defs>${plate(10, 20, 100, 40)}`)
    expect(problems).toEqual([])
    expect(elements.map((element) => [element.fill, element.run])).toEqual([[MIDDLE, run(10, 20, 110, 20)]])
  })

  it('a slanted run in a box 2 to 1 has, at nine points of the box, the colour that the box has there', () => {
    // From corner to corner of the box the colour is told by (x + y) / 2 of the box: pink at nought, teal at one.
    const colourOfTheBox = ['#ff0080', '#bf2080', '#804080', '#406080', '#008080']
    const [slanted] = runsOf(`${fade('x2="100%" y2="100%"')}${plate(0, 0, 120, 60)}`)
    for (const across of [0, 1, 2]) {
      for (const down of [0, 1, 2]) expect(colourAt(slanted!, across * 60, down * 30), `${across} ${down}`).toBe(colourOfTheBox[across + down])
    }
    expect(slanted).toEqual(run(0, 0, 48, 96))
  })

  it('runs across a circle by its own numbers, and across a path by the outline that is drawn for it', () => {
    expect(runsOf(`${fade()}<circle cx="50" cy="30" r="6.3" fill="url(#fade)"/>`)).toEqual([run(43.7, 23.7, 56.3, 23.7)])
    const { elements, problems } = read(`${fade('x1="0" y1="0" x2="0" y2="1"')}<path d="M0 60C0 0 100 0 100 60Z" fill="url(#fade)"/>`)
    expect(problems).toEqual([])
    const arch = elements[0].run as Extract<Run, { kind: 'linear' }>
    expect([arch.x1, arch.x2, arch.y2]).toEqual([0, 0, 60])
    expect(Math.abs(arch.y1 - 15)).toBeLessThanOrEqual(0.35)
  })

  it('is written in the units of the picture, and that text reads back as itself with nothing said', () => {
    const text = written(`<defs>${fade('x1="0%" x2="100%"')}</defs>${plate(10, 20, 100, 40)}`)
    expect(text).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80">\n' +
        '  <defs>\n' +
        '    <linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="10" y1="20" x2="110" y2="20"><stop offset="0" stop-color="#ff0080"/><stop offset="1" stop-color="#008080"/></linearGradient>\n' +
        '  </defs>\n' +
        '  <rect x="10" y="20" width="100" height="40" fill="url(#g1)" data-role="body"/>\n' +
        '</svg>\n',
    )
    const again = parseArtwork(text)
    expect(again.problems).toEqual([])
    expect(serializeArtwork(again.artwork!)).toBe(text)
  })

  it('a gradient in the units of the picture is not moved by the box of its element', () => {
    const own = 'gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="100" y2="0"'
    boxAsked.mockClear()
    expect(runsOf(`${fade(own)}${plate(10, 20, 100, 40)}`)).toEqual([run(0, 0, 100, 0)])
    expect(boxAsked).not.toHaveBeenCalled()
  })
})

describe('one gradient of the box under several elements', () => {
  it('two elements of two boxes keep a run each, written as two gradients; two of one box are one', () => {
    const inner = `${fade()}${plate(0, 0, 100, 40)}${plate(20, 40, 50, 40)}${plate(0, 0, 100, 40)}`
    expect(runsOf(inner)).toEqual([run(0, 0, 100, 0), run(20, 40, 70, 40), run(0, 0, 100, 0)])
    const text = written(inner)
    expect(text.split('<linearGradient').length - 1).toBe(2)
    expect(text.match(/fill="url\(#g\d\)"/g)).toEqual(['fill="url(#g1)"', 'fill="url(#g2)"', 'fill="url(#g1)"'])
    expect(parseArtwork(text).problems).toEqual([])
  })

  it('sixty elements: what the gradient owes is said once, the box is asked once an element, and the text is within the limit', () => {
    const plates = Array.from({ length: ART_LIMITS.elements }, (_, at) => plate(at, at, 30 + at, 10)).join('')
    boxAsked.mockClear()
    const { elements, problems } = read(`${fade('', stop('0', '#ff0080', ' stop-opacity="0.5"') + stop('1', '#008080'))}${plates}`)
    expect(problems).toEqual(['A <stop> had a stop-opacity; it is read as opaque.'])
    expect(boxAsked).toHaveBeenCalledTimes(ART_LIMITS.elements)
    expect(new Set(elements.map((element) => JSON.stringify(element.run))).size).toBe(ART_LIMITS.elements)
    const text = written(`${fade()}${plates}`)
    expect(text.split('<linearGradient').length - 1).toBe(ART_LIMITS.elements)
    expect(text.length).toBeLessThan(ART_LIMITS.text / 10)
    expect(serializeArtwork(parseArtwork(text).artwork!)).toBe(text)
  })

  it('an element that names no gradient of the box asks for no box', () => {
    boxAsked.mockClear()
    read(`${fade()}${fade('gradientTransform="rotate(45)"', PINK_TO_TEAL, 'turned')}${fade('', stop('0', '#ff0080'), 'one')}${plate(0, 0, 10, 10, '#123456')}${plate(0, 0, 10, 10, 'url(#turned)')}${plate(0, 0, 10, 10, 'url(#one)')}<polyline points="0,0 10,10 20,0" fill="url(#fade)" stroke="#123456"/>`)
    expect(boxAsked).not.toHaveBeenCalled()
  })

  it('walks points by the length of the text: twice the text of long curves, about twice the points', () => {
    const curves = 'q500 900 999 0q-500 900 -999 0'
    const walkedFor = (curvesAPath: number): { letters: number; points: number } => {
      const path = `<path d="M0 0${curves.repeat(curvesAPath)}Z" fill="url(#fade)"/>`
      const text = svg(`${fade()}${path.repeat(15)}`, '1000 500')
      boxAsked.mockClear()
      expect(parseArtwork(text).artwork?.elements.every((element) => element.run)).toBe(true)
      const points = boxAsked.mock.calls.reduce((sum, [tag, attrs]) => sum + flattenElement(tag, attrs).reduce((count, ring) => count + ring.points.length, 0), 0)
      return { letters: text.length, points }
    }
    const half = walkedFor(332)
    const whole = walkedFor(664)
    expect(Math.abs(half.letters - 150_000)).toBeLessThan(1_000)
    expect(whole.letters).toBeGreaterThan(299_000)
    expect(whole.letters).toBeLessThanOrEqual(ART_LIMITS.text)
    expect(half.points).toBeGreaterThan(400_000)
    expect(whole.points).toBeLessThanOrEqual(half.points * 2.1)
  })
})

describe('a gradient of the box that cannot be worked out is its middle colour and one sentence', () => {
  it.each([
    ['a rect of no width', plate(0, 0, 0, 40)],
    ['a rect of no height', plate(0, 0, 100, 0)],
    ['a rect whose width is too large to be a number', plate(0, 0, '1e999', 40)],
    ['a polygon along one line', '<polygon points="0,7 50,7 100,7" fill="url(#fade)"/>'],
    ['a path along one line', '<path d="M3 0V40Z" fill="url(#fade)"/>'],
  ])('across %s', (_, element) => {
    const { elements, problems } = read(`${fade()}${element}${element}${plate(0, 0, 100, 40)}`)
    expect(elements.map((each) => [each.fill, each.run])).toEqual([[MIDDLE, undefined], [MIDDLE, undefined], [MIDDLE, run(0, 0, 100, 0)]])
    expect(problems).toEqual([NO_BOX])
    expect(NO_BOX).not.toMatch(/fade|rect|polygon|path/)
  })

  it.each([
    ['an end that is no number', 'x2="wide"', plate(0, 0, 100, 40)],
    ['an end too large to be a number', 'x2="1e999"', plate(0, 0, 100, 40)],
    ['an end of 1e308', 'y2="1e308"', plate(0, 0, 100, 40)],
    ['an end with letters after its number', 'x2="1px"', plate(0, 0, 100, 40)],
    ['an end with two percent signs', 'x2="100%%"', plate(0, 0, 100, 40)],
    ['a fraction that carries an end out of reach', 'x2="101"', plate(0, 0, 100, 40)],
    ['an element that stands out of reach', '', plate(9990, 0, 100, 40)],
    ['a rect whose own width is 1e308', '', plate(0, 0, '1e308', 40)],
  ])('with %s', (_, says, element) => {
    const { elements, problems } = read(`${fade(says)}${element}${element}`)
    expect(elements.map((each) => [each.fill, each.run])).toEqual([[MIDDLE, undefined], [MIDDLE, undefined]])
    expect(problems).toEqual([ENDS])
    const text = written(`${fade(says)}${element}`)
    expect(text).not.toMatch(/defs|NaN|Infinity/)
    expect(parseArtwork(text).problems).toEqual([])
  })

  it('an end of minus nought is nought, and the run is kept', () => {
    expect(read(`${fade('x1="-0" y1="-0%"')}${plate(0, 0, 100, 40)}`)).toMatchObject({ elements: [{ run: run(0, 0, 100, 0) }], problems: [] })
    expect(written(`${fade('x1="-0" y1="-0%"')}${plate(0, 0, 100, 40)}`)).toContain('x1="0" y1="0" x2="100" y2="0"')
  })

  it('whose two ends meet, or meet as the numbers are kept, is of no length', () => {
    const noLength = [middleUsed('A gradient of no length')]
    for (const inner of [`${fade('x1="50%" x2="50%"')}${plate(0, 0, 100, 40)}`, `${fade()}${plate(5, 5, 0.0004, 40)}`]) {
      const { elements, problems } = read(inner)
      expect(elements.map((each) => [each.fill, each.run])).toEqual([[MIDDLE, undefined]])
      expect(problems).toEqual(noLength)
    }
  })

  const radial = `<radialGradient id="fade">${PINK_TO_TEAL}</radialGradient>`
  it.each([
    ['is radial', radial, middleUsed('A <radialGradient>')],
    ['is radial and names the box', `<radialGradient id="fade" gradientUnits="objectBoundingBox" cx="50%" cy="50%" r="50%">${PINK_TO_TEAL}</radialGradient>`, middleUsed('A <radialGradient>')],
    ['is moved', fade('gradientTransform="rotate(45)"'), middleUsed('A gradient with a gradientTransform')],
    ['repeats', fade('x2="20%" spreadMethod="reflect"'), middleUsed('A gradient with a spreadMethod')],
    ['borrows', `${fade('', PINK_TO_TEAL, 'lender')}<linearGradient id="fade" href="#lender"/>`, middleUsed('A gradient that borrows from another (href)')],
  ])('a gradient of the box that %s stays one colour with its own sentence', (_, defs, sentence) => {
    boxAsked.mockClear()
    const { elements, problems } = read(`<defs>${defs}</defs>${plate(0, 0, 100, 40)}`)
    expect(elements.map((each) => [each.fill, each.run])).toEqual([[MIDDLE, undefined]])
    expect(problems).toEqual([sentence])
    expect(boxAsked).not.toHaveBeenCalled()
  })

  it('a gradient of the box with one stop is that colour, exactly, and asks for no box', () => {
    boxAsked.mockClear()
    const { elements, problems } = read(`${fade('', stop('0.3', '#ff0080'))}${plate(0, 0, 100, 40)}`)
    expect(elements.map((each) => [each.fill, each.run])).toEqual([['#ff0080', undefined]])
    expect(problems).toEqual([])
    expect(boxAsked).not.toHaveBeenCalled()
  })
})
