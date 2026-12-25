import { describe, expect, it } from 'vitest'
import { BAR_ROOM } from '../../scene/stage/constants'
import { flatStartPart, zoomBetweenStrips } from './flatStartPart'
import type { FlatFraming } from './flatStartPart'

/** A made-up drawing as the stage frames it: 1,200 units across and 2,000 deep, its middle off the origin. */
const FRAMED = { minX: -700, maxX: 500, minZ: -1100, maxZ: 900 }
const DEPTH = FRAMED.maxZ - FRAMED.minZ
const MIDDLE = { x: -100, z: -100 }

/** The two stages of a window of 1280 by 720 and of 1280 by 800 with the panels of the app open. */
const STAGES = [
  { width: 932, height: 584 },
  { width: 932, height: 664 },
]

/** The flat view at rest on the fit that the strips of the bars bound: the drawing in the middle of the stage. */
const fitted = (stage: { width: number; height: number }): FlatFraming => ({ mode: '2d', stage, zoom: zoomBetweenStrips(stage.height, DEPTH), middle: MIDDLE, framed: FRAMED })

describe('the part of the stage that a flat start fits the drawing into', () => {
  it.each(STAGES)('begins at the px of the word and ends where the strip of the bars begins at the foot, over the whole width, on a stage of $width by $height', (stage) => {
    for (const top of [0, 5, 12, 30, BAR_ROOM]) {
      const part = flatStartPart(top, fitted(stage))
      expect(part, `top ${top}`).toEqual({ x: 0, y: top, width: stage.width, height: stage.height - top - BAR_ROOM })
      expect(part!.y + part!.height).toBe(stage.height - BAR_ROOM)
    }
  })

  it.each(STAGES)('gives a zoom of the height of the part over the depth of what is framed, larger than the fit between the strips, on a stage of $width by $height', (stage) => {
    const part = flatStartPart(12, fitted(stage))!
    expect(part.height / DEPTH).toBeCloseTo((stage.height - 68) / 2000, 10)
    expect(part.height / DEPTH).toBeGreaterThan(zoomBetweenStrips(stage.height, DEPTH))
    // With the whole strip kept at the top the part is the one of the fit of the stage.
    expect(flatStartPart(BAR_ROOM, fitted(stage))!.height / DEPTH).toBeCloseTo(zoomBetweenStrips(stage.height, DEPTH), 10)
  })

  it('takes a stage at rest within a thousandth of the zoom and a px of the middle', () => {
    const [stage] = STAGES
    const rests = fitted(stage)
    expect(flatStartPart(12, { ...rests, zoom: rests.zoom * 1.0009 })).not.toBeNull()
    expect(flatStartPart(12, { ...rests, middle: { x: MIDDLE.x + 0.9 / rests.zoom, z: MIDDLE.z - 0.9 / rests.zoom } })).not.toBeNull()
  })

  it('answers nothing in the 3D view', () => {
    expect(flatStartPart(12, { ...fitted(STAGES[0]), mode: '3d' })).toBeNull()
  })

  it('answers nothing on a stage of which a card, a dock or a legend takes a part: the drawing is smaller there, or stands beside the middle', () => {
    const rests = fitted(STAGES[0])
    expect(flatStartPart(12, { ...rests, zoom: rests.zoom * 0.9 })).toBeNull()
    expect(flatStartPart(12, { ...rests, zoom: rests.zoom * 1.002 })).toBeNull()
    expect(flatStartPart(12, { ...rests, middle: { x: MIDDLE.x + 1.1 / rests.zoom, z: MIDDLE.z } })).toBeNull()
    expect(flatStartPart(12, { ...rests, middle: { x: MIDDLE.x, z: MIDDLE.z - 1.1 / rests.zoom } })).toBeNull()
  })

  it('answers nothing where the width of the stage bounds the fit, today or with the larger picture', () => {
    // 1,200 units across at the zoom of the strips ask 283 px: a stage of 280 is bound by its width already.
    const narrow = { width: 280, height: 584 }
    expect(flatStartPart(12, { ...fitted(narrow), zoom: 280 / 1200 })).toBeNull()
    // And a stage of 300 px holds the fit of today, not the larger picture, which asks 310.
    expect(flatStartPart(12, fitted({ width: 300, height: 584 }))).toBeNull()
    expect(flatStartPart(12, fitted({ width: 310, height: 584 }))).not.toBeNull()
  })

  it('answers nothing on a stage too low to hold the part, and on a stage of no size', () => {
    for (const stage of [
      { width: 932, height: 2 * BAR_ROOM },
      { width: 932, height: 90 },
      { width: 932, height: 0 },
      { width: 0, height: 584 },
    ])
      expect(flatStartPart(12, { ...fitted(stage), zoom: 0.2 }), `${stage.width} by ${stage.height}`).toBeNull()
  })

  it('answers nothing for a word that is no whole number from 0 to the strip of the bars', () => {
    for (const top of [-1, 12.5, BAR_ROOM + 1, Number.NaN, Number.POSITIVE_INFINITY]) expect(flatStartPart(top, fitted(STAGES[0])), `top ${top}`).toBeNull()
  })

  it('answers nothing for a drawing of no depth', () => {
    expect(flatStartPart(12, { ...fitted(STAGES[0]), framed: { ...FRAMED, maxZ: FRAMED.minZ } })).toBeNull()
  })
})
