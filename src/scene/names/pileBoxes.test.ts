// @vitest-environment jsdom
import { OrthographicCamera } from 'three'
import { describe, expect, it } from 'vitest'
import { REST_LEAST_PIXELS, restWide, SPRITE_FLOATS, WORK_LEAST_PIXELS } from '../factory/itemBuffers'
import { createItemMeshes } from '../factory/itemMeshes'
import { itemBoxes, setItemPlaces } from '../factory/itemPlaces'

/**
 * The pile of work as the names are handed it: the work's own view says the box each
 * tile at rest is drawn in, and the boxes of what the tile carries. Staged here as `writeItems` stages a
 * picture: a tile, then its chips at the tile's middle, each with its shift and the half-size of its tile.
 */

/** A stage of 800 x 600 seen from straight above at half a pixel a unit: a tile of 18 units is at its floor of 9 px. */
function camera(): OrthographicCamera {
  const seen = new OrthographicCamera(-400, 400, 300, -300, 0.1, 1000)
  seen.position.set(0, 0, 100)
  seen.zoom = 0.5
  seen.updateProjectionMatrix()
  seen.updateMatrixWorld(true)
  return seen
}

const HALF = 9
const tile = (x: number): number[] => [x, 0, 0, HALF, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0]
/** A count on the tile's upper right corner: a disc of 0.56 of the tile, 0.86 of it out. */
const count = (x: number): number[] => [x, 0, 0, HALF * 0.56, HALF * 0.86, HALF * 0.86, 0, HALF, 1, 1, 1, 1, 0, 0, 0, 0]
/** The count of the rest over the tile's upper edge: a lozenge as wide for its height as its words ask. */
const rest = (x: number, words: string): number[] => [x, 0, 0, HALF * 0.68, 0, HALF * 1.43, 0, HALF, 1, 1, 1, 1, 0, 0, 0, restWide(words)]

function staged(sprites: Array<{ values: number[]; item: number }>) {
  const meshes = createItemMeshes()
  const buffers = meshes.buffersFor(sprites.length)
  sprites.forEach((sprite, n) => {
    buffers.staged.set(sprite.values, n * SPRITE_FLOATS)
    buffers.item[n] = sprite.item
  })
  meshes.show({ sprites: sprites.length, faint: 0, unseen: 0 })
  return meshes
}

describe('the boxes the pile of work is drawn in', () => {
  it('says the square of a tile at rest, at the size the graphics card draws it', () => {
    const meshes = staged([{ values: tile(0), item: 7 }])
    expect(meshes.boxesOf(new Set([7]), camera(), 800, 600)).toEqual([{ x: 400 - WORK_LEAST_PIXELS / 2, y: 300 - WORK_LEAST_PIXELS / 2, width: WORK_LEAST_PIXELS, height: WORK_LEAST_PIXELS }])
  })

  it('says what a tile carries: the count on its corner, where the shader shifts it', () => {
    const meshes = staged([
      { values: tile(0), item: 7 },
      { values: count(0), item: -1 },
    ])
    const [, chip] = meshes.boxesOf(new Set([7]), camera(), 800, 600)
    // Half a pixel a unit: a disc 5.04 px across, its middle 3.87 px right of the tile's and as far above it.
    expect(chip.width).toBeCloseTo(5.04, 5)
    expect(chip.height).toBeCloseTo(5.04, 5)
    expect(chip.x + chip.width / 2).toBeCloseTo(403.87, 5)
    expect(chip.y + chip.height / 2).toBeCloseTo(296.13, 5)
  })

  it('says the count of the rest as the lozenge it is: never under 15 px tall, grown upward from its lower edge', () => {
    const meshes = staged([
      { values: tile(0), item: 7 },
      { values: rest(0, '+92'), item: -1 },
    ])
    const [, lozenge] = meshes.boxesOf(new Set([7]), camera(), 800, 600)
    expect(lozenge.height).toBeCloseTo(REST_LEAST_PIXELS, 5)
    expect(lozenge.width).toBeCloseTo(REST_LEAST_PIXELS * 2, 5)
    expect(lozenge.x + lozenge.width / 2).toBeCloseTo(400, 5)
    // Its lower edge is where the lower edge of its own share of the tile lies: 6.435 px over the tile's middle less 3.06.
    expect(lozenge.y + lozenge.height).toBeCloseTo(300 - 6.435 + 3.06, 5)
  })

  it('leaves out work that rides a connector, with what it carries; the count of the rest is a pile’s always', () => {
    const meshes = staged([
      { values: tile(40), item: 3 },
      { values: count(40), item: -1 },
      { values: tile(0), item: 7 },
      { values: rest(0, '+5'), item: -1 },
    ])
    const boxes = meshes.boxesOf(new Set([7]), camera(), 800, 600)
    expect(boxes).toHaveLength(2)
    expect(boxes[0].x + boxes[0].width / 2).toBeCloseTo(400, 5)
    // With nothing at rest in the picture the lozenge is still said: it stands at a shape.
    expect(meshes.boxesOf(new Set(), camera(), 800, 600)).toHaveLength(1)
  })

  it('reaches the names through the work’s own registry; with no work on the stage there is no pile', () => {
    expect(itemBoxes(new Set([7]), camera(), 800, 600)).toEqual([])
    const meshes = staged([{ values: tile(0), item: 7 }])
    setItemPlaces(meshes)
    expect(itemBoxes(new Set([7]), camera(), 800, 600)).toHaveLength(1)
    setItemPlaces(null)
  })
})
