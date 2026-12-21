import { describe, expect, it } from 'vitest'
import type { Rect2 } from '../../../model/geometry'
import { tilesOver } from './groundTiles'

/** Where in its tile a place of the drawing lies, as the texture is asked for it: two shares from 0 to 1. */
function inTile(box: Rect2, width: number, aspect: number, x: number, z: number): [number, number] {
  const tiles = tilesOver(box, width, aspect)
  if (tiles === null) throw new Error('no tiles')
  const u = tiles.offset.x + (tiles.repeat.x * (x - box.minX)) / (box.maxX - box.minX)
  const v = tiles.offset.y + (tiles.repeat.y * (box.maxZ - z)) / (box.maxZ - box.minZ)
  const part = (n: number) => Number((((n % 1) + 1) % 1).toFixed(6)) % 1
  return [part(u), part(v)]
}

const BOX: Rect2 = { minX: -130, maxX: 410, minZ: -75, maxZ: 265 }

describe('the tiles of a picture over the ground', () => {
  it('one tile has its corner at the origin of the drawing, its top toward north', () => {
    expect(inTile(BOX, 40, 2, 0, 0)).toEqual([0, 0])
    // A quarter of a tile east and a quarter south of the corner: a quarter along, and a quarter down from the top.
    expect(inTile(BOX, 40, 2, 10, 5)).toEqual([0.25, 0.75])
  })

  it.each([
    ['west', { ...BOX, minX: -977 }],
    ['east', { ...BOX, maxX: 1203 }],
    ['north', { ...BOX, minZ: -333 }],
    ['south', { ...BOX, maxZ: 891 }],
  ])('a tile keeps its place when the ground grows to the %s', (_, grown) => {
    for (const [x, z] of [[0, 0], [17, 3], [-41, 120], [333, -60]]) expect(inTile(grown, 40, 1.5, x, z)).toEqual(inTile(BOX, 40, 1.5, x, z))
  })

  it('a tile is as wide as the file says and as deep as the proportion of the picture makes it', () => {
    expect(tilesOver({ minX: 0, maxX: 600, minZ: 0, maxZ: 400 }, 200, 3)?.repeat).toEqual({ x: 3, y: 6 })
    expect(tilesOver({ minX: 0, maxX: 100_000, minZ: 0, maxZ: 100_000 }, 5, 1)?.repeat).toEqual({ x: 20_000, y: 20_000 })
    expect(tilesOver({ minX: 0, maxX: 600, minZ: 0, maxZ: 400 }, 100_000, 1)?.repeat).toEqual({ x: 0.006, y: 0.004 })
  })

  it('where a tile begins is a share of one tile, however far from the origin the ground lies', () => {
    const far = tilesOver({ minX: 90_003, maxX: 90_500, minZ: -70_500, maxZ: -70_001 }, 5, 1)
    expect(far?.offset.x).toBeCloseTo(0.6, 6)
    expect(far?.offset.y).toBeCloseTo(0.2, 6)
  })

  it('a box of no area, and a tile of no size, have no tiles', () => {
    expect(tilesOver({ minX: 5, maxX: 5, minZ: 0, maxZ: 400 }, 40, 1)).toBeNull()
    expect(tilesOver({ minX: 0, maxX: 600, minZ: 9, maxZ: 9 }, 40, 1)).toBeNull()
    expect(tilesOver(BOX, 0, 1)).toBeNull()
    expect(tilesOver(BOX, 40, 0)).toBeNull()
    expect(tilesOver(BOX, 40, Number.NaN)).toBeNull()
  })
})
