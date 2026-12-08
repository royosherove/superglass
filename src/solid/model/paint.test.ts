import { describe, expect, it } from 'vitest'
import type { ModelBody, ModelBox } from './index'
import { MODEL_LIMITS } from './limits'
import { paintBody } from './paint'
import { bodyOfStored, LATTICE, writeStored } from './stored'

/** A model of these corners, given on the lattice, in this box (width, depth, height). */
function bodyOf(corners: number[] | Uint16Array, box: ModelBox): ModelBody {
  return bodyOfStored(writeStored({ corners: Uint16Array.from(corners), box, had: corners.length / 9 }))!
}

const HALF = Math.round(LATTICE / 2)
/** A wall across the whole front of a box half as deep as it is wide and tall, wound to face the reader. */
const WALL = [0, 0, HALF, LATTICE, 0, HALF, LATTICE, LATTICE, HALF, 0, 0, HALF, LATTICE, LATTICE, HALF, 0, LATTICE, HALF]
const TALL: ModelBox = [1, 0.5, 1]

const pixel = (rgba: Uint8ClampedArray, width: number, x: number, y: number): number[] => Array.from(rgba.subarray(4 * (y * width + x), 4 * (y * width + x) + 4))

describe('the flat picture of a model', () => {
  it('shows the front of a model that is at least as tall as deep, white where it faces the reader', () => {
    const { picture } = paintBody(bodyOf(WALL, TALL))
    expect(picture).toMatchObject({ width: 256, height: 256, seen: 'front' })
    expect(pixel(picture!.rgba, 256, 128, 128)).toEqual([255, 255, 255, 255])
  })

  it('lights a triangle the same whichever way it is wound', () => {
    const turned = [0, 0, HALF, LATTICE, LATTICE, HALF, LATTICE, 0, HALF, 0, 0, HALF, 0, LATTICE, HALF, LATTICE, LATTICE, HALF]
    expect(paintBody(bodyOf(turned, TALL)).picture!.rgba).toEqual(paintBody(bodyOf(WALL, TALL)).picture!.rgba)
  })

  it('is see-through where the model is not, and darker where a face turns from the light', () => {
    // One triangle in the lower left half of the picture, leaning back to the right.
    const { picture } = paintBody(bodyOf([0, 0, HALF, LATTICE, 0, 0, 0, LATTICE, HALF], TALL))
    expect(pixel(picture!.rgba, 256, 250, 5)).toEqual([0, 0, 0, 0])
    const [red, green, blue, solid] = pixel(picture!.rgba, 256, 40, 200)
    expect(solid).toBe(255)
    expect(red).toBeLessThan(255)
    expect(red).toBeGreaterThan(100)
    expect([green, blue]).toEqual([red, red])
  })

  it('shows a model that is lower than deep from above, the side of the reader at the bottom', () => {
    // A flat triangle on the floor, along the front edge: from the front it would be a line.
    const { picture } = paintBody(bodyOf([0, 0, LATTICE, LATTICE, 0, LATTICE, HALF, 0, HALF], [1, 1, 0.25]))
    expect(picture).toMatchObject({ width: 256, height: 256, seen: 'above' })
    expect(pixel(picture!.rgba, 256, 128, 250)[3]).toBe(255)
    expect(pixel(picture!.rgba, 256, 128, 20)[3]).toBe(0)
  })

  it('makes the picture as wide and as tall as what it shows', () => {
    expect(paintBody(bodyOf([0, 0, HALF, LATTICE, 0, HALF, HALF, HALF / 2, 0], [1, 0.5, 0.25])).picture).toMatchObject({ width: 256, height: 128, seen: 'above' })
    expect(paintBody(bodyOf([0, 0, 0, HALF / 2, 0, 0, 0, LATTICE, 0], [0.25, 0.25, 1])).picture).toMatchObject({ width: 64, height: 256, seen: 'front' })
  })

  it('gives the same picture of the same form twice, for the same work', () => {
    const [first, second] = [paintBody(bodyOf(WALL, TALL)), paintBody(bodyOf(WALL, TALL))]
    expect(second.picture!.rgba).toEqual(first.picture!.rgba)
    expect(second.samples).toBe(first.samples)
    // Two triangles whose boxes are the whole picture, at three samples a pixel each way.
    expect(first.samples).toBe(2 * (3 * 256) ** 2)
  })

  it('shows a painted triangle in its own colour', () => {
    const plain = writeStored({ corners: Uint16Array.from(WALL), box: TALL, had: 2 })
    const painted = new Uint8Array(plain.byteLength + 4)
    painted.set(plain)
    painted[5] = 1
    new DataView(painted.buffer).setUint16(plain.byteLength, 0b11111_000000_00000, true)
    new DataView(painted.buffer).setUint16(plain.byteLength + 2, 0b11111_000000_00000, true)
    const { picture } = paintBody(bodyOfStored(painted)!)
    expect(pixel(picture!.rgba, 256, 128, 128)).toEqual([255, 0, 0, 255])
  })
})

describe("the painter's work is counted before it is done", () => {
  /** So many triangles, each as large as the box seen from the front. */
  const large = (triangles: number): ModelBody => {
    const corners = new Uint16Array(9 * triangles)
    for (let at = 0; at < corners.length; at += 9) corners.set([0, 0, at % HALF, LATTICE, 0, at % HALF, 0, LATTICE, at % HALF], at)
    return bodyOf(corners, TALL)
  }

  it('halves the side of the picture until the count fits the budget', () => {
    const { picture, samples } = paintBody(large(200))
    expect(picture).toMatchObject({ width: 128, height: 128 })
    expect(samples).toBe(200 * (3 * 128) ** 2)
    expect(samples).toBeLessThanOrEqual(MODEL_LIMITS.pictureSamples)
  })

  it('answers 100,000 triangles each as large as the box inside the budget: with no picture, and no sample walked', () => {
    expect(paintBody(large(MODEL_LIMITS.trianglesKept))).toEqual({ picture: null, samples: 0 })
  })

  it('the smallest picture is 16 pixels, of a model that fits the budget only there', () => {
    // At 16 pixels a triangle as large as the box is 48 x 48 samples: 17,000 of them fit, at 32 pixels they do not.
    expect(paintBody(large(17_000)).picture).toMatchObject({ width: 16, height: 16 })
  })
})
