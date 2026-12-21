// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FILE_LIMITS } from '../../files/limits'
import { modelsHere } from '../../scene/nodes/stageModels'
import type { ModelPictured } from '../../scene/nodes/stageModels'
import type { ModelBody, ModelPicture } from '../../solid/model'
import { modelOf } from './bodies'
import { BRACKET, BRACKET_FORM, bracketHere, canvasThatDraws, SMALL_PNG as PNG } from './keptModelTestkit'
import { FRONT_SIDE, paintedIn, smallFront, withFront } from './modelFront'

/** Two pixels of a plain model: one lit white, one shaded to half, and see-through beside them. */
const picture: ModelPicture = { width: 3, height: 1, rgba: new Uint8ClampedArray([255, 255, 255, 255, 128, 128, 128, 255, 0, 0, 0, 0]), seen: 'front' }
const here = (plain: boolean): ModelPictured => ({ ...bracketHere(picture), body: { plain } as ModelBody })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('the front of a 3D model on a tile of my shapes', () => {
  it('is the picture as it is for a painted model, and multiplied by the fill for a plain one: see-through stays see-through', () => {
    expect(paintedIn(picture, undefined)).toBe(picture.rgba)
    expect([...paintedIn(picture, '#ff8000')]).toEqual([255, 128, 0, 255, 128, 64, 0, 255, 0, 0, 0, 0])
    expect([...picture.rgba.slice(0, 4)]).toEqual([255, 255, 255, 255])
  })

  it(`is drawn ${FRONT_SIDE} pixels a side first, and smaller where its letters would pass the bound of a small picture`, () => {
    const asked: number[] = []
    const lettersAt = (most: number) => (side: number) => {
      asked.push(side)
      return side <= most ? PNG : `${PNG}${'A'.repeat(FILE_LIMITS.preview)}`
    }
    expect(smallFront(lettersAt(FRONT_SIDE))).toBe(PNG)
    expect(asked).toEqual([144])
    expect(smallFront(lettersAt(36))).toBe(PNG)
    expect(asked).toEqual([144, 144, 72, 36])
    expect(smallFront(lettersAt(0))).toBeUndefined()
    expect(smallFront(() => null)).toBeUndefined()
  })
})

describe('a 3D model at its keeping', () => {
  it('is kept as it is where the stage has no picture of it, and where the page draws on no canvas', () => {
    expect(withFront(BRACKET)).toBe(BRACKET)
    vi.spyOn(modelsHere, 'by').mockReturnValue(here(true))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(withFront(BRACKET)).toBe(BRACKET)
  })

  it('takes the small picture of its front along on its card, painted in its fill where the model is plain', () => {
    const { put } = canvasThatDraws()
    const by = vi.spyOn(modelsHere, 'by').mockReturnValue(here(true))
    const kept = withFront(BRACKET)
    expect(kept).toEqual({ ...BRACKET, body: { file: { ...BRACKET_FORM, preview: PNG } } })
    expect(modelOf(kept.body)?.preview).toBe(PNG)
    expect(by).toHaveBeenCalledWith(BRACKET_FORM.hash)
    expect([...put[0].slice(0, 8)]).toEqual([25, 113, 194, 255, 13, 57, 97, 255])
    by.mockReturnValue(here(false))
    withFront(BRACKET)
    expect(put[1]).toBe(picture.rgba)
  })

  it('keeps the small picture that its card bears, and a shape that is no model is as it was', () => {
    canvasThatDraws()
    const by = vi.spyOn(modelsHere, 'by').mockReturnValue(here(true))
    const pictured = { ...BRACKET, body: { file: { ...BRACKET_FORM, preview: `${PNG}BBBB` } } }
    expect(withFront(pictured)).toBe(pictured)
    const drawing = { name: 'House', body: { artSvg: '<svg/>' } }
    expect(withFront(drawing)).toBe(drawing)
    expect(by).not.toHaveBeenCalled()
  })
})
