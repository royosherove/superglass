/**
 * THE FRONT PICTURE of a solid: what the flat view and every flat export show in its place, since a standing
 * figure seen from above is a bar that nobody can name.
 *
 * Painted here, with no graphics card: the solid seen level from its front, with a depth buffer and one light,
 * so that the page, a worker and Node give the same picture to the pixel. The answer is plain pixels; whoever
 * needs a PNG or a texture makes it from them. Parts that are seen through are laid over the others at the end, from
 * the furthest to the nearest, each with the sides of it that face the reader, as the stage draws them.
 */
import type { Color } from '../model/types'
import { solidCorners } from './build'
import type { SolidArrays } from './build'
import { farToNear, FROM_THE_FRONT } from './seeThrough'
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
  // How much of each sample is covered: all of it, but where only parts that are seen through are.
  const covered = new Float32Array(across * down)
  const { positions, normals } = solid
  const toX = (x: number): number => (x / solid.width + 0.5) * across
  const toY = (y: number): number => (1 - y / solid.height) * down
  let walked = 0

  const paint = (from: number, to: number, opacity: number): void => {
    for (let corner = from; corner < to; corner += 3) {
      const at = corner * 3
      const [x0, y0, z0] = [toX(positions[at]), toY(positions[at + 1]), positions[at + 2]]
      const [x1, y1, z1] = [toX(positions[at + 3]), toY(positions[at + 4]), positions[at + 5]]
      const [x2, y2, z2] = [toX(positions[at + 6]), toY(positions[at + 7]), positions[at + 8]]
      const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
      // Of a part that is seen through, a side that faces away is not drawn: it would darken what is seen.
      if (area === 0 || (opacity < 1 && area > 0)) continue
      // One shade a triangle, from the mean of its corners' normals: a face turned away from the light is darker.
      const lit = [0, 1, 2].reduce((sum, axis) => sum + ((normals[at + axis] + normals[at + 3 + axis] + normals[at + 6 + axis]) / 3) * LIGHT[axis], 0)
      const shade = shadeOf(lit)
      const rgb = [colours[at] * shade, colours[at + 1] * shade, colours[at + 2] * shade]
      // Across a rounded edge the shade runs from the one side to the other.
      const runs = roundsAnEdge(normals, at) ? [0, 3, 6].map((of) => shadeOf(normals[at + of] * LIGHT[0] + normals[at + of + 1] * LIGHT[1] + normals[at + of + 2] * LIGHT[2])) : null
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
          // Two triangles that meet at a sample would both be seen there: one of them has it.
          if (opacity < 1 && !(has(x1, y1, x2, y2, sx, sy) && has(x2, y2, x0, y0, sx, sy) && has(x0, y0, x1, y1, sx, sy))) continue
          const z = w0 * z0 + w1 * z1 + w2 * z2
          const spot = py * across + px
          if (z <= nearest[spot]) continue
          if (runs) {
            const here = w0 * runs[0] + w1 * runs[1] + w2 * runs[2]
            for (let c = 0; c < 3; c++) rgb[c] = colours[at + c] * here
          }
          if (opacity < 1) {
            const under = covered[spot] * (1 - opacity)
            covered[spot] = opacity + under
            for (let c = 0; c < 3; c++) sampled[spot * 3 + c] = Math.round((rgb[c] * opacity + sampled[spot * 3 + c] * under) / covered[spot])
            continue
          }
          nearest[spot] = z
          sampled.set(rgb, spot * 3)
          covered[spot] = 1
        }
      }
    }
  }
  paint(0, solidCorners(solid), 1)
  for (const { from, to, opacity } of farToNear(solid, FROM_THE_FRONT)) paint(from, to, opacity)
  return { width, height, data: averaged(sampled, covered, width, height) }
}

const shadeOf = (lit: number): number => Math.min(1, 1 - SHADE + SHADE * Math.max(0, lit) * 1.3)

/** Whether the corners of a triangle look more than 60 degrees apart, as only those of a rounded edge do. */
function roundsAnEdge(normals: Float32Array, at: number): boolean {
  const apart = (a: number, b: number): boolean => normals[at + a] * normals[at + b] + normals[at + a + 1] * normals[at + b + 1] + normals[at + a + 2] * normals[at + b + 2] < 0.5
  return apart(0, 3) || apart(3, 6) || apart(6, 0)
}

/** Whether a sample lies on the inner side of an edge of a triangle that faces the reader. One that lies on the edge belongs to the triangle that has the edge running down, or level to the right. */
function has(fromX: number, fromY: number, toX: number, toY: number, x: number, y: number): boolean {
  const side = (fromX - x) * (toY - y) - (fromY - y) * (toX - x)
  return side < 0 || (side === 0 && (toY > fromY || (toY === fromY && toX > fromX)))
}

/** Each pixel from its samples: their mean colour, each by how much of it the solid covers, and as solid as they are together. */
function averaged(sampled: Uint8Array, cover: Float32Array, width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4)
  const across = width * SAMPLES
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let [r, g, b, sum] = [0, 0, 0, 0]
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const spot = (y * SAMPLES + sy) * across + x * SAMPLES + sx
          const share = cover[spot]
          if (share === 0) continue
          r += sampled[spot * 3] * share
          g += sampled[spot * 3 + 1] * share
          b += sampled[spot * 3 + 2] * share
          sum += share
        }
      }
      if (sum === 0) continue
      data.set([r / sum, g / sum, b / sum, (sum / (SAMPLES * SAMPLES)) * 255], (y * width + x) * 4)
    }
  }
  return data
}
