import { Color as ThreeColor } from 'three'
import { describe, expect, it } from 'vitest'
import { createDocument } from '../../model/defaults'
import { withCanvasRun } from '../../model/fillRun'
import type { FillDirection } from '../../model/fillRun'
import type { Color, DocSettings } from '../../model/types'
import { BACKDROP_TRIANGLES, backdropBands, backdropRun, backdropShows, sameBackdrop } from './backdropBands'
import type { BackdropBands } from './backdropBands'

/** The two ends of the canvas of these rows, and the one colour that stands for them. */
const PLUM: Color = '#5b2a6e'
const SAND: Color = '#e8d9b1'
const BETWEEN: Color = '#a28290'

const PLAIN: DocSettings = createDocument('a canvas').settings

/** Settings whose canvas runs from plum into sand. */
const running = (direction: FillDirection = 'down'): DocSettings => withCanvasRun(PLAIN, { from: PLUM, to: SAND, direction })

/** Settings with these words laid as they are, whatever they are. */
const saying = (words: object): DocSettings => ({ ...running(), ...words }) as DocSettings

/** The backdrop of settings that run. */
function bandsOf(settings: DocSettings): BackdropBands {
  const run = backdropRun(settings)
  const bands = run && backdropBands(run)
  if (!bands) throw new Error('these settings draw no backdrop')
  return bands
}

/** The three numbers that a scene holds of a colour. */
const numbers = (colour: Color): number[] => new ThreeColor(colour).toArray()

interface Corner {
  x: number
  y: number
  colour: number[]
}

/** The triangles of a backdrop, three corners each. */
function triangles(bands: BackdropBands): Corner[][] {
  const corner = (k: number): Corner => ({ x: bands.positions[k * 3], y: bands.positions[k * 3 + 1], colour: bands.colours.slice(k * 3, k * 3 + 3) })
  const found: Corner[][] = []
  for (let k = 0; k < bands.faces.length; k += 3) found.push([corner(bands.faces[k]), corner(bands.faces[k + 1]), corner(bands.faces[k + 2])])
  return found
}

/** Twice the area of a triangle, signed by the way it turns. */
const turn = ([a, b, c]: Corner[]): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

/** The shares that the three corners of a triangle have in a point: none below nought where the point lies in it. */
function shares(triangle: Corner[], x: number, y: number): number[] {
  const [a, b, c] = triangle
  const at: Corner = { x, y, colour: [] }
  const whole = turn(triangle)
  return [turn([at, b, c]) / whole, turn([a, at, c]) / whole, turn([a, b, at]) / whole]
}

/** The triangles that hold a point of the picture, said in shares of its box: x from the left edge, y from the upper edge. */
function holding(bands: BackdropBands, x: number, y: number): { triangle: Corner[]; shares: number[] }[] {
  return triangles(bands)
    .map((triangle) => ({ triangle, shares: shares(triangle, x * 2 - 1, 1 - y * 2) }))
    .filter((held) => held.shares.every((share) => share >= -1e-12))
}

/** The colour that the backdrop bears at a point of the picture: what a painter blends from the three corners. */
function colourAt(bands: BackdropBands, x: number, y: number): number[] {
  const [first] = holding(bands, x, y)
  return [0, 1, 2].map((part) => first.shares.reduce((sum, share, k) => sum + share * first.triangle[k].colour[part], 0))
}

function expectColour(found: number[], colour: Color): void {
  numbers(colour).forEach((part, k) => expect(found[k]).toBeCloseTo(part, 9))
}

/** Nine points of the picture: its four corners, the middles of its four edges, its centre. */
const NINE = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => ({ x, y })))

/** How far along its run each direction is at a point, 0 to 1. */
const ALONG: Record<FillDirection, (x: number, y: number) => number> = {
  down: (_x, y) => y,
  right: (x) => x,
  up: (_x, y) => 1 - y,
  left: (x) => 1 - x,
}

describe('the corners of the backdrop of a canvas that runs', () => {
  it.each(Object.keys(ALONG) as FillDirection[])('%s: at nine points of the picture the colour is the colour of the run at that place', (direction) => {
    const bands = bandsOf(running(direction))
    for (const { x, y } of NINE) {
      const along = ALONG[direction](x, y)
      expectColour(colourAt(bands, x, y), along === 0 ? PLUM : along === 1 ? SAND : BETWEEN)
    }
  })

  it('downward bears the first colour along the upper edge and the second along the lower; right bears the first along the left edge', () => {
    const down = bandsOf(running('down'))
    const right = bandsOf(running('right'))
    for (const along of [0, 0.31, 0.5, 0.87, 1]) {
      expectColour(colourAt(down, along, 0), PLUM)
      expectColour(colourAt(down, along, 0.5), BETWEEN)
      expectColour(colourAt(down, along, 1), SAND)
      expectColour(colourAt(right, 0, along), PLUM)
      expectColour(colourAt(right, 1, along), SAND)
    }
  })

  it.each(Object.keys(ALONG) as FillDirection[])(`%s: ${BACKDROP_TRIANGLES} triangles that turn one way and cover the box of the picture once`, (direction) => {
    const bands = bandsOf(running(direction))
    const all = triangles(bands)
    expect(all).toHaveLength(BACKDROP_TRIANGLES)
    expect(all.every((triangle) => turn(triangle) > 0)).toBe(true)
    expect(all.reduce((sum, triangle) => sum + turn(triangle) / 2, 0)).toBeCloseTo(4, 12)
    const xs = bands.positions.filter((_, k) => k % 3 === 0)
    const ys = bands.positions.filter((_, k) => k % 3 === 1)
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([-1, 1, -1, 1])
    for (const [x, y] of [[-1, 1], [-1, -1], [1, -1], [1, 1]]) expect(xs.some((at, k) => at === x && ys[k] === y)).toBe(true)
    // Points that lie on no side of a triangle: each is held by one triangle, so there is no hole and no place twice.
    for (const x of [0.013, 0.207, 0.391, 0.609, 0.793, 0.987]) for (const y of [0.021, 0.189, 0.402, 0.598, 0.811, 0.979]) expect(holding(bands, x, y)).toHaveLength(1)
  })

  it('lies at one depth between the near and the far plane', () => {
    const depths = new Set(bandsOf(running()).positions.filter((_, k) => k % 3 === 2))
    expect(depths.size).toBe(1)
    const [depth] = depths
    expect(depth).toBeGreaterThan(0)
    expect(depth).toBeLessThan(1)
  })

  it('draws downward for a direction word that this build does not know', () => {
    expect(bandsOf(saying({ backgroundDirection: 'spiral' }))).toEqual(bandsOf(running('down')))
    expect(bandsOf(running('right'))).not.toEqual(bandsOf(running('down')))
  })

  it('says the middle as the scene holds the background of the settings', () => {
    expect(running().background).toBe(BETWEEN)
    expect(Object.values(bandsOf(running('left')).middle)).toEqual(numbers(BETWEEN))
  })
})

describe('the run that the backdrop draws', () => {
  it.each([
    ['nothing set', PLAIN],
    ['one end alone', { ...PLAIN, backgroundFrom: PLUM }],
    ['an end that is no colour', saying({ backgroundTo: 'sand' })],
    ['two ends alike', withCanvasRun(PLAIN, { from: PLUM, to: '#5B2A6E' })],
    ['a background chosen since', saying({ background: '#203040' })],
  ])('%s: none', (_what, settings) => {
    expect(backdropRun(settings)).toBeUndefined()
  })

  it('is the run of the canvas where its two ends differ', () => {
    expect(backdropRun(running('up'))).toMatchObject({ direction: 'up', stops: [{ color: PLUM }, { color: SAND }] })
  })

  it('is one backdrop for the same direction between the same two colours, however the colours are written', () => {
    const run = backdropRun(running('left'))!
    expect(sameBackdrop(run, backdropRun(saying({ backgroundFrom: ' #5B2A6E', backgroundDirection: 'left' }))!)).toBe(true)
    expect(sameBackdrop(run, backdropRun(running('right'))!)).toBe(false)
    expect(sameBackdrop(run, backdropRun(withCanvasRun(PLAIN, { from: SAND, to: PLUM, direction: 'left' }))!)).toBe(false)
  })
})

describe('whether the backdrop is drawn over the background of a scene', () => {
  const { middle } = bandsOf(running())

  it.each([
    ['the middle', new ThreeColor(BETWEEN), true],
    ['the middle in capitals', new ThreeColor('#A28290'), true],
    ['another colour', new ThreeColor('#a28291'), false],
    ['no background', null, false],
    ['a background that was never laid', undefined, false],
    ['a picture with the three numbers of the middle', { ...middle }, false],
  ])('%s: %s', (_what, behind, drawn) => {
    expect(backdropShows(behind, middle)).toBe(drawn)
  })

  it('holds a colour of three digits to be the colour of six', () => {
    const short = bandsOf(withCanvasRun(PLAIN, { from: '#000', to: '#fff' })).middle
    expect(backdropShows(new ThreeColor('#808080'), short)).toBe(true)
    expect(backdropShows(new ThreeColor('#888'), bandsOf(withCanvasRun(PLAIN, { from: '#111', to: '#fff' })).middle)).toBe(true)
  })
})
