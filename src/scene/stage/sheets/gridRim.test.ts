import { describe, expect, it } from 'vitest'
import { SHEET_SHAPES } from '../../../model/layerSheet'
import { sheetOutline } from '../../../model/sheetPlace'
import type { Rect2 } from '../../../model/geometry'
import type { Vec2 } from '../../../model/types'
import { RIM_SIDES, rimOfGrid, rimSides } from './gridRim'
import { gridShader, gridUniforms } from './gridMaterial'
import { ShaderMaterial } from 'three'

/** Where the grid of a sheet with an outline of its own ends: at its rim, not at the corners of its box. */

const RECT = { minX: -400, maxX: 800, minZ: 100, maxZ: 700 }
const MIDDLE = { x: 200, z: 400 }
const SHAPED = SHEET_SHAPES.filter((shape) => shape !== 'square')

/** How far inside every one of those sides a place of the plane lies, as the shader reckons it: the least over the sides. */
function withinRim(sides: readonly number[], rect: Rect2, place: Vec2): number {
  const x = place.x - (rect.minX + rect.maxX) / 2
  const z = place.z - (rect.minZ + rect.maxZ) / 2
  let least = Infinity
  for (let i = 0; i < sides.length; i += 3) least = Math.min(least, sides[i + 2] - (sides[i] * x + sides[i + 1] * z))
  return least
}

describe('the sides of a rim, as the grid asks them', () => {
  it('are none for the square, whose grid ends at its box', () => {
    expect(rimSides(sheetOutline('square', RECT), RECT)).toEqual([])
    expect(withinRim([], RECT, { x: RECT.maxX - 1, z: RECT.maxZ - 1 })).toBe(Infinity)
  })

  it.each(SHAPED)('leave a corner of the box of a %s sheet outside and its middle inside', (shape) => {
    const sides = rimSides(sheetOutline(shape, RECT), RECT)
    expect(withinRim(sides, RECT, MIDDLE)).toBeGreaterThan(100)
    for (const x of [RECT.minX + 1, RECT.maxX - 1]) for (const z of [RECT.minZ + 1, RECT.maxZ - 1]) expect(withinRim(sides, RECT, { x, z })).toBeLessThan(0)
  })

  it.each(SHAPED)('read nought on every corner of the rim of a %s sheet, and more a step toward the middle', (shape) => {
    const rim = sheetOutline(shape, RECT)!
    const sides = rimSides(rim, RECT)
    for (const corner of rim) {
      expect(withinRim(sides, RECT, corner)).toBeCloseTo(0, 6)
      const inward = { x: corner.x + (MIDDLE.x - corner.x) * 0.1, z: corner.z + (MIDDLE.z - corner.z) * 0.1 }
      expect(withinRim(sides, RECT, inward)).toBeGreaterThan(0)
    }
  })

  it.each(SHAPED)('are no more for a %s sheet than the shader holds, each with a vector of length one', (shape) => {
    const sides = rimSides(sheetOutline(shape, RECT), RECT)
    expect(sides.length % 3).toBe(0)
    expect(sides.length / 3).toBeGreaterThanOrEqual(4)
    expect(sides.length / 3).toBeLessThanOrEqual(RIM_SIDES)
    for (let i = 0; i < sides.length; i += 3) expect(Math.hypot(sides[i], sides[i + 1])).toBeCloseTo(1, 9)
  })
})

describe('the rim that a grid ends at', () => {
  const rim = sheetOutline('circle', RECT)

  it('is that of its sheet where the grid reaches as far as the box of the sheet', () => {
    expect(rimOfGrid({ ...RECT }, RECT, rim)).toBe(rim)
    expect(rimOfGrid(RECT, RECT, null)).toBeNull()
  })

  it('is none where the grid of the ground reaches past the sheet, under the other sheets that show', () => {
    expect(rimOfGrid({ ...RECT, maxX: RECT.maxX + 200 }, RECT, rim)).toBeNull()
  })
})

describe('the grid shader', () => {
  it('starts with no rim, so that a grid ends at its box until a sheet says an outline', () => {
    const uniforms = gridUniforms(new ShaderMaterial(gridShader()))
    expect(uniforms.uSideCount.value).toBe(0)
    expect(uniforms.uSides.value).toHaveLength(RIM_SIDES * 3)
  })
})
