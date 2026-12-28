import { describe, expect, it } from 'vitest'
import { contrast, inkFor, mix, quietInkFor } from '../../../model/colors'
import { BACKGROUNDS, LAYER_COLORS } from '../../../model/defaults'
import type { Color } from '../../../model/types'
import { ACTIVE, floorTone, gridColors, INACTIVE, sheetColors, sheetTone, strongestShare } from './palette'

/**
 * A solid sheet that wears more of the colour of its layer (`Layer.sheetTint`), from the quiet wash at 0 to the
 * strongest colour of this canvas at 1: the canvases that the app offers, and a pale and a middling one of a
 * person's own, each under the six colours of a layer.
 */
const CANVASES: readonly Color[] = [...BACKGROUNDS.map((one) => one.color), '#e8dcc4', '#9aa3ad']
const FLOORS = CANVASES.flatMap((canvas) => LAYER_COLORS.map((tint): [Color, Color] => [canvas, tint]))

const worn = (canvas: Color, tint: Color, share: number, active = false, solid = 1) => sheetColors(canvas, tint, active, false, solid, false, 0, share)

describe('the strongest colour that a floor wears', () => {
  it.each(FLOORS)('on %s in %s keeps every automatic ink easy to read, all the way there', (canvas, tint) => {
    const inks = [
      [inkFor(canvas), 4.5],
      [quietInkFor(canvas), 3],
    ] as const
    for (const active of [false, true]) {
      for (let share = 0; share <= 1; share += 0.05) {
        const { fill } = worn(canvas, tint, share, active)
        for (const [ink, atLeast] of inks) expect(contrast(ink, fill), `${share}`).toBeGreaterThanOrEqual(atLeast)
      }
    }
  })

  it.each(FLOORS)('on %s in %s is as far as they allow: the whole colour, or one step more loses an ink', (canvas, tint) => {
    const share = strongestShare(canvas, tint)
    expect(share).toBeGreaterThan(ACTIVE.fill.dark)
    if (share === 1) return
    const past = mix(tint, canvas, 1 - share - 0.005)
    expect(contrast(inkFor(canvas), past) < 4.5 || contrast(quietInkFor(canvas), past) < 3).toBe(true)
  })

  it('leaves a floor as it is where the canvas itself gives the inks no more than they need', () => {
    for (const tint of LAYER_COLORS) {
      const quiet = floorTone('#6b7686', tint, true)
      const { fill } = worn('#6b7686', tint, 1, true)
      const ink = inkFor('#6b7686')
      expect(contrast(ink, fill)).toBeGreaterThanOrEqual(Math.min(contrast(ink, quiet), contrast(ink, '#6b7686'), 4.5))
    }
  })
})

describe('how much of its colour a sheet wears', () => {
  it.each(FLOORS)('on %s in %s rises from the quiet wash as the number does', (canvas, tint) => {
    const away = [0, 0.25, 0.5, 0.75, 1].map((share) => contrast(worn(canvas, tint, share).fill, canvas))
    expect(worn(canvas, tint, 0).fill).toBe(floorTone(canvas, tint, false))
    expect(away.at(-1)).toBeGreaterThan(away[0])
  })

  it('shows by as much as the sheet is solid, and hides nothing more of what lies under it', () => {
    const [canvas, tint] = [CANVASES[0], LAYER_COLORS[0]]
    for (const solid of [0, 0.25, 0.5, 1]) expect(worn(canvas, tint, 1, false, solid).fillOpacity).toBe(worn(canvas, tint, 0, false, solid).fillOpacity)
    const tones = [0.25, 0.5, 1].map((solid) => contrast(sheetTone(canvas, tint, false, solid, false, 1), canvas))
    expect(tones).toEqual(tones.toSorted((a, b) => a - b))
  })

  it.each([
    ['see-through', 0, false],
    ['outline only', 0, true],
  ])('is not drawn on a sheet that is %s', (_what, solid, outlineOnly) => {
    for (const active of [false, true]) {
      expect(sheetColors(CANVASES[0], LAYER_COLORS[1], active, false, solid, outlineOnly, 0.4, 1)).toEqual(sheetColors(CANVASES[0], LAYER_COLORS[1], active, false, solid, outlineOnly, 0.4))
    }
  })

  it('has half its strength on a layer out of focus', () => {
    const [canvas, tint] = [CANVASES[0], LAYER_COLORS[0]]
    const dimmed = sheetColors(canvas, tint, false, true, 1, false, 0, 1).fill
    expect(dimmed).toBe(mix(tint, canvas, 1 - strongestShare(canvas, tint) / 2))
  })
})

describe('what lies on a sheet that wears more of its colour', () => {
  it.each(FLOORS)('on %s in %s its edge, the line of light and the glowing edge tell from the floor', (canvas, tint) => {
    for (const share of [0.25, 0.5, 1]) {
      for (const active of [false, true]) {
        const [quiet, strong] = [worn(canvas, tint, 0, active), worn(canvas, tint, share, active)]
        // As well as from the quiet floor, or by the whole ink where not even that tells so well from the strong one.
        const most = contrast(inkFor(canvas), strong.fill)
        expect(contrast(strong.border, strong.fill)).toBeGreaterThanOrEqual(Math.min(most, contrast(quiet.border, quiet.fill)))
        if (active) expect(contrast(strong.glow!, strong.fill)).toBeGreaterThanOrEqual(Math.min(most, contrast(quiet.glow!, quiet.fill)))
      }
      const { edgeLight, fill } = sheetColors(canvas, tint, false, false, 1, false, 0.6, share)
      expect(contrast(edgeLight!.core, fill)).toBeGreaterThan(1.2)
    }
  })

  it.each(FLOORS)('on %s in %s the layer in hand stands out by a wider and stronger edge and its line of light', (canvas, tint) => {
    const [other, inHand] = [worn(canvas, tint, 1), worn(canvas, tint, 1, true)]
    expect([other.borderWidth, inHand.borderWidth, other.glow]).toEqual([INACTIVE.borderWidth, ACTIVE.borderWidth, null])
    expect(contrast(inHand.border, inHand.fill)).toBeGreaterThan(contrast(other.border, other.fill))
    expect(inHand.glowWidth).toBe(ACTIVE.glowWidth)
  })

  it.each(FLOORS)('on %s in %s the usual grid reads', (canvas, tint) => {
    const tone = sheetTone(canvas, tint, true, 1, false, 1)
    const grid = gridColors(canvas, undefined, tone)
    expect(contrast(mix(tone, grid.ink, grid.major), tone)).toBeGreaterThanOrEqual(1.3)
  })
})
