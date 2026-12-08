// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clothColour } from '../../startEnd/flag/choice'
import { FLAG_FORMS, flagBox } from '../../startEnd/flag/forms'
import { FRAMES, WAVE_REACH } from '../../startEnd/flag/wave'
import { createPlate } from '../factory/plate'
import { flagPictures, paintFlag } from './startEndPaint'
import type { FlagLook } from './startEndPaint'

/**
 * The picture of a start and of an end flag, on a canvas that only writes down what is drawn: every stretch of
 * colour, in the picture's own pixels. How it looks is judged in the app.
 */

interface Stretch {
  x: number
  y: number
  width: number
  height: number
  colour: string
}

let drawn: Stretch[]

beforeEach(() => {
  drawn = []
  const context = {
    fillStyle: '',
    setTransform() {},
    clearRect() {},
    fillRect(this: { fillStyle: string }, x: number, y: number, width: number, height: number) {
      drawn.push({ x, y, width, height, colour: this.fillStyle })
    },
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
})

const LOOK: FlagLook = { kind: 'start', size: 'large', start: 'play', colour: 'green', end: 'chequered', frame: 0, resolution: 2, plain: false }
const START_COLOUR = clothColour('green')

/** What a look paints, with the plate it is painted on. */
function painted(look: Partial<FlagLook> = {}) {
  drawn = []
  const plate = createPlate({ order: 92, depthTest: false })
  paintFlag(plate, { ...LOOK, ...look })
  return { plate, drawn }
}

/** The stretches of a colour right of the pole: the cloths. */
const cloth = (stretches: Stretch[], colour: string): Stretch[] => stretches.filter((stretch) => stretch.x >= 2 && stretch.colour === colour)
const coloursOf = (stretches: Stretch[]): Set<string> => new Set(stretches.filter((stretch) => stretch.x >= 2).map((stretch) => stretch.colour))
/** How low the cloth's outline reaches at its free edge. */
const freeEdge = (stretches: Stretch[]): number => Math.max(...stretches.filter((stretch) => stretch.x >= 37).map((stretch) => stretch.y + stretch.height))

describe('the picture of a start or an end flag', () => {
  it.each([
    ['medium', 'start', 26, 32],
    ['large', 'start', 38, 46],
    ['large', 'end', 38, 46],
    ['medium', 'both', 26, 48],
    ['large', 'both', 38, 70],
  ] as const)('a %s %s flag is %i x %i px, and its foot is the plate’s lower left corner', (size, kind, width, height) => {
    const { plate, drawn: stretches } = painted({ size, kind })
    expect(plate.uniforms.size.value.toArray()).toEqual([width, height])
    expect(plate.uniforms.align.value.toArray()).toEqual([0, 0])
    // Everything painted lies inside the flag's box, the rims too.
    for (const stretch of stretches) {
      expect(stretch.x).toBeGreaterThanOrEqual(0)
      expect(stretch.y).toBeGreaterThanOrEqual(-1e-9)
      expect(stretch.x + stretch.width).toBeLessThanOrEqual(width + 1e-9)
      expect(stretch.y + stretch.height).toBeLessThanOrEqual(height + 1e-9)
    }
  })

  it('stands on a pole as tall as its box: one line white, one dark, so that it shows on a dark and a light canvas', () => {
    const { drawn: stretches } = painted()
    expect(stretches.slice(0, 2)).toEqual([
      { x: 0, y: 0, width: 1, height: 46, colour: '#ffffff' },
      { x: 1, y: 0, width: 1, height: 46, colour: '#0b1728' },
    ])
  })

  it('START is a cloth of the marks’ green with a white sign, inside a white and a dark rim; never red', () => {
    const { drawn: stretches } = painted()
    expect(coloursOf(stretches)).toEqual(new Set([START_COLOUR, '#ffffff', '#0b1728']))
    // The sign: white stretches well inside the cloth, narrowing away from the pole (a play triangle).
    const sign = cloth(stretches, '#ffffff').filter((stretch) => stretch.x > 10 && stretch.x < 30 && stretch.height < 12 && stretch.height > 1)
    expect(sign.length).toBeGreaterThan(8)
    expect(sign[0].height).toBeGreaterThan(sign[sign.length - 1].height)
  })

  it('"Plain flag" has no sign: between its rims the cloth is green alone', () => {
    const inside = cloth(painted({ start: 'plain' }).drawn, '#ffffff').filter((stretch) => stretch.x > 10 && stretch.x < 30 && stretch.height < 12 && stretch.height > 1)
    expect(inside).toEqual([])
  })

  it('END is chequered black and white, with no colour: told from START by pattern alone', () => {
    const { drawn: stretches } = painted({ kind: 'end' })
    expect(coloursOf(stretches)).toEqual(new Set(['#111111', '#ffffff', '#0b1728']))
    // Three squares across, two down, black first at the pole's upper corner; a square is 12 px wide.
    const black = cloth(stretches, '#111111')
    const columns = new Set(black.map((stretch) => Math.floor((stretch.x - 2) / (FLAG_FORMS.large.cloth.width / 3))))
    expect(columns).toEqual(new Set([0, 1, 2]))
    const upper = (column: number): boolean => black.some((stretch) => Math.floor((stretch.x - 2) / 12) === column && stretch.y < 8)
    expect([upper(0), upper(1), upper(2)]).toEqual([true, false, true])
  })

  it('"Stop square" is a dark cloth with a white square in its middle', () => {
    const { drawn: stretches } = painted({ kind: 'end', end: 'square' })
    expect(coloursOf(stretches)).toEqual(new Set(['#ffffff', '#0b1728']))
    const square = cloth(stretches, '#ffffff').filter((stretch) => stretch.x > 12 && stretch.x < 28 && stretch.height > 4 && stretch.height < 12)
    expect(square.length).toBeGreaterThan(8)
    expect(new Set(square.map((stretch) => stretch.height.toFixed(1))).size).toBe(1)
  })

  it('a shape that is both flies the start cloth over the end cloth on one pole', () => {
    const { drawn: stretches } = painted({ kind: 'both' })
    expect(stretches.filter((stretch) => stretch.x < 2)).toHaveLength(2)
    const green = cloth(stretches, START_COLOUR)
    const black = cloth(stretches, '#111111')
    expect(Math.max(...green.map((stretch) => stretch.y + stretch.height))).toBeLessThanOrEqual(24)
    expect(Math.min(...black.map((stretch) => stretch.y))).toBeGreaterThanOrEqual(24)
  })

  it('the four pictures of the wave differ in OUTLINE: the free edge travels a fifth of the cloth’s height or more', () => {
    const edges = Array.from({ length: FRAMES }, (_, frame) => freeEdge(painted({ frame }).drawn))
    expect(Math.max(...edges) - Math.min(...edges)).toBeGreaterThanOrEqual(FLAG_FORMS.large.cloth.height / 5)
    expect(Math.max(...edges) - Math.min(...edges)).toBeCloseTo(2 * WAVE_REACH * FLAG_FORMS.large.cloth.height, 0)
    const outlines = Array.from({ length: FRAMES }, (_, frame) =>
      painted({ frame })
        .drawn.filter((stretch) => stretch.colour === '#0b1728' && stretch.x >= 2)
        .map((stretch) => stretch.y.toFixed(2))
        .join(','),
    )
    expect(new Set(outlines).size).toBe(FRAMES)
  })

  it('is painted once for a look: the same look again paints nothing, another look paints anew', () => {
    const plate = createPlate({ order: 92, depthTest: false })
    const before = flagPictures()
    paintFlag(plate, LOOK)
    const once = drawn.length
    paintFlag(plate, { ...LOOK })
    expect(drawn).toHaveLength(once)
    expect(flagPictures()).toBe(before + 1)
    paintFlag(plate, { ...LOOK, start: 'plain' })
    expect(flagPictures()).toBe(before + 2)
    expect(flagBox('large', 'start')).toEqual({ width: plate.uniforms.size.value.x, height: plate.uniforms.size.value.y })
  })

  it('a plain mark fills the flag’s box: a start’s block in its cloth’s colour, an end’s black in a white rim, and both one over the other', () => {
    expect(painted({ plain: true }).drawn).toEqual([{ x: 0, y: 0, width: 38, height: 46, colour: START_COLOUR }])
    const end = painted({ kind: 'end', plain: true }).drawn
    expect(end.map((stretch) => stretch.colour)).toEqual(['#ffffff', '#111111'])
    expect(end[0]).toEqual({ x: 0, y: 0, width: 38, height: 46, colour: '#ffffff' })
    expect([end[1].x, end[1].y, end[1].width, end[1].height].map((px) => Math.round(px * 100) / 100)).toEqual([6.33, 6.33, 25.33, 33.33])
    const both = painted({ kind: 'both', plain: true }).drawn
    expect(both.map((stretch) => [Math.round(stretch.y * 100) / 100, stretch.height > 30, stretch.colour])).toEqual([
      [0, true, START_COLOUR],
      [35, true, '#ffffff'],
      [41.33, false, '#111111'],
    ])
  })
})
