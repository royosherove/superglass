/**
 * THE FRONT PICTURE of a solid: what the flat view and every flat export show in its place, since a standing
 * figure seen from above is a bar that nobody can name.
 *
 * Painted here, with no graphics card: the solid seen level from its front, with a depth buffer and one light,
 * so that the page, a worker and Node give the same picture to the pixel. The answer is plain pixels; whoever
 * needs a PNG or a texture makes it from them.
 */
import type { Color } from '../model/types'
import type { SolidArrays } from './build'
import { fillKey, paintedColours } from './solid'

/** The picture's longer side, in pixels. */
export const FRONT_PIXELS = 256

export interface FrontPicture {
  width: number
  height: number
  /** RGBA, straight (not premultiplied) alpha, row by row from the top; see-through where the solid is not. */
  data: Uint8ClampedArray
}

/** Every pixel is the mean of this many samples a side, so that edges are smooth. */
const SAMPLES = 3
/** The one light: from the front, above and a little to the left. A face that looks at the reader is its own colour. */
const LIGHT = [-0.3, 0.55, 0.78]
const SHADE = 0.52
/** The painter asks once for about this many samples that it walks: the work between two askings is small, whatever the triangles are. */
const ASKS_EVERY = 1 << 16

const painted = new WeakMap<SolidArrays, Map<string, FrontPicture>>()

/**
 * The front picture of a solid in a shape's fill, painted once for each fill that changes it. `whilePainting` is
 * asked again and again while a picture is painted, and what it throws ends the painting. A painting that was
 * ended keeps nothing: the picture is painted anew when it is next asked for.
 */
export function frontPicture(solid: SolidArrays, fill: Color, whilePainting?: () => void): FrontPicture {
  let known = painted.get(solid)
  if (!known) painted.set(solid, (known = new Map()))
  const key = fillKey(solid, fill)
  let picture = known.get(key)
  if (!picture) known.set(key, (picture = paintFront(solid, paintedColours(solid, fill), whilePainting)))
  return picture
}

function paintFront(solid: SolidArrays, colours: Uint8Array, whilePainting?: () => void): FrontPicture {
  const perUnit = FRONT_PIXELS / Math.max(solid.width, solid.height)
  const width = Math.max(1, Math.round(solid.width * perUnit))
  const height = Math.max(1, Math.round(solid.height * perUnit))
  const [across, down] = [width * SAMPLES, height * SAMPLES]
  const nearest = new Float32Array(across * down).fill(-Infinity)
  const sampled = new Uint8Array(across * down * 3)
  const { positions, normals } = solid
  const toX = (x: number): number => (x / solid.width + 0.5) * across
  const toY = (y: number): number => (1 - y / solid.height) * down
  let walked = 0

  for (let corner = 0; corner < positions.length / 3; corner += 3) {
    const at = corner * 3
    const [x0, y0, z0] = [toX(positions[at]), toY(positions[at + 1]), positions[at + 2]]
    const [x1, y1, z1] = [toX(positions[at + 3]), toY(positions[at + 4]), positions[at + 5]]
    const [x2, y2, z2] = [toX(positions[at + 6]), toY(positions[at + 7]), positions[at + 8]]
    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
    if (area === 0) continue
    // One shade a triangle, from the mean of its corners' normals: a face turned away from the light is darker.
    const lit = [0, 1, 2].reduce((sum, axis) => sum + ((normals[at + axis] + normals[at + 3 + axis] + normals[at + 6 + axis]) / 3) * LIGHT[axis], 0)
    const shade = Math.min(1, 1 - SHADE + SHADE * Math.max(0, lit) * 1.3)
    const rgb = [colours[at] * shade, colours[at + 1] * shade, colours[at + 2] * shade]
    const fromX = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
    const toXEnd = Math.min(across - 1, Math.ceil(Math.max(x0, x1, x2)))
    const fromY = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
    const toYEnd = Math.min(down - 1, Math.ceil(Math.max(y0, y1, y2)))
    for (let py = fromY; py <= toYEnd; py++) {
      walked += toXEnd - fromX + 1
      if (walked >= ASKS_EVERY) {
        walked = 0
        whilePainting?.()
      }
      for (let px = fromX; px <= toXEnd; px++) {
        const [sx, sy] = [px + 0.5, py + 0.5]
        const w0 = ((x1 - sx) * (y2 - sy) - (y1 - sy) * (x2 - sx)) / area
        const w1 = ((x2 - sx) * (y0 - sy) - (y2 - sy) * (x0 - sx)) / area
        const w2 = 1 - w0 - w1
        if (w0 < 0 || w1 < 0 || w2 < 0) continue
        const z = w0 * z0 + w1 * z1 + w2 * z2
        const spot = py * across + px
        if (z <= nearest[spot]) continue
        nearest[spot] = z
        sampled.set(rgb, spot * 3)
      }
    }
  }
  return { width, height, data: averaged(sampled, nearest, width, height) }
}

/** Each pixel from its samples: the mean colour of those the solid covers, and as solid as their share. */
function averaged(sampled: Uint8Array, nearest: Float32Array, width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  const across = width * SAMPLES
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b, covered] = [0, 0, 0, 0]
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const spot = (y * SAMPLES + sy) * across + x * SAMPLES + sx
          if (nearest[spot] === -Infinity) continue
          r += sampled[spot * 3]
          g += sampled[spot * 3 + 1]
          b += sampled[spot * 3 + 2]
          covered++
        }
      }
      if (covered === 0) continue
      data.set([r / covered, g / covered, b / covered, (covered / (SAMPLES * SAMPLES)) * 255], (y * width + x) * 4)
    }
  }
  return data
}
