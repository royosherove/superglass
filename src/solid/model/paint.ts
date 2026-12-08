/**
 * THE FLAT PICTURE of a model: what the flat view shows in its place. Its front, seen level; or its top, where the
 * model is lower than deep (a part that lies on a printer's bed is a bar from the front and itself from above).
 *
 * Painted with no graphics card: a depth for every sample and one light, so that every machine gives the same
 * picture to the pixel. A plain model is painted white and shaded: whoever shows it multiplies it by the shape's
 * fill, and a change of fill paints nothing again.
 *
 * ITS WORK IS A NUMBER, NOT A TIME. For every triangle the painter walks the samples of the triangle's box, so
 * a stranger's triangles as large as the picture could cost without end. It therefore COUNTS that walk before
 * it takes it, and halves the picture's side until the count fits the budget; where it fits at no side there is
 * no picture, and the model stands without one.
 */
import type { ModelBody, ModelPicture } from './index'
import { MODEL_LIMITS } from './limits'

/** Every pixel is the mean of this many samples a side, so that edges are smooth. */
const SAMPLES = 3
/** The one light: from the reader, above and a little to the left. A face that looks at the reader is its own colour. */
const LIGHT = [-0.3, 0.55, 0.78]
const SHADE = 0.52

export interface Painted {
  picture: ModelPicture | null
  /** The samples that were walked for it: the painter's work. */
  samples: number
}

/** A model as the picture sees it: for every corner how far across and how far down it is, each 0 to 1, and how near. */
interface Seen {
  from: ModelPicture['seen']
  flat: Float32Array
  /** How wide and how tall the picture is, in the model's own lengths. */
  wide: number
  tall: number
}

function seenFrom(body: ModelBody): Seen {
  const { positions, width, height, depth } = body
  const above = height < depth
  const flat = new Float32Array(positions.length)
  for (let at = 0; at < positions.length; at += 3) {
    flat[at] = positions[at] / width + 0.5
    // From above the reader's side is at the bottom of the picture, and what is higher is nearer.
    flat[at + 1] = above ? positions[at + 2] / depth + 0.5 : 1 - positions[at + 1] / height
    flat[at + 2] = above ? positions[at + 1] : positions[at + 2]
  }
  return { from: above ? 'above' : 'front', flat, wide: width, tall: above ? depth : height }
}

/** How much of its own colour a triangle keeps: a face turned away from the light is darker. Either side of it is lit. */
function lightOn(normals: Float32Array, at: number, from: Seen['from']): number {
  const [right, up, near] = from === 'above' ? [normals[at], -normals[at + 2], normals[at + 1]] : [normals[at], normals[at + 1], normals[at + 2]]
  const facing = near < 0 ? -1 : 1
  const lit = facing * (right * LIGHT[0] + up * LIGHT[1] + near * LIGHT[2])
  return Math.min(1, 1 - SHADE + SHADE * Math.max(0, lit) * 1.3)
}

/**
 * Hands on, for every triangle that has an area in a picture of `across` by `down` samples, the samples of its
 * box that lie in the picture. The count and the walk both go through here, so they are of the same samples.
 */
function eachBox(flat: Float32Array, across: number, down: number, take: (at: number, fromX: number, toX: number, fromY: number, toY: number) => void): void {
  for (let at = 0; at < flat.length; at += 9) {
    const [x0, y0, x1, y1, x2, y2] = [flat[at] * across, flat[at + 1] * down, flat[at + 3] * across, flat[at + 4] * down, flat[at + 6] * across, flat[at + 7] * down]
    if ((x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0) === 0) continue
    const fromX = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
    const toX = Math.min(across - 1, Math.ceil(Math.max(x0, x1, x2)))
    const fromY = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
    const toY = Math.min(down - 1, Math.ceil(Math.max(y0, y1, y2)))
    if (toX >= fromX && toY >= fromY) take(at, fromX, toX, fromY, toY)
  }
}

/** The picture of a model, at the largest side whose work fits the budget; no picture where none fits. */
export function paintBody(body: ModelBody): Painted {
  const seen = seenFrom(body)
  for (let side = MODEL_LIMITS.pictureSide; side >= MODEL_LIMITS.pictureSideLeast; side /= 2) {
    const perLength = side / Math.max(seen.wide, seen.tall)
    const width = Math.max(1, Math.round(seen.wide * perLength))
    const height = Math.max(1, Math.round(seen.tall * perLength))
    let counted = 0
    eachBox(seen.flat, width * SAMPLES, height * SAMPLES, (_, fromX, toX, fromY, toY) => {
      counted += (toX - fromX + 1) * (toY - fromY + 1)
    })
    if (counted <= MODEL_LIMITS.pictureSamples) return painted(body, seen, width, height)
  }
  return { picture: null, samples: 0 }
}

function painted(body: ModelBody, seen: Seen, width: number, height: number): Painted {
  const [across, down] = [width * SAMPLES, height * SAMPLES]
  const { flat } = seen
  const nearest = new Float32Array(across * down).fill(-Infinity)
  const sampled = new Uint8Array(across * down * 3)
  let samples = 0
  eachBox(flat, across, down, (at, fromX, toX, fromY, toY) => {
    const [x0, y0, z0] = [flat[at] * across, flat[at + 1] * down, flat[at + 2]]
    const [x1, y1, z1] = [flat[at + 3] * across, flat[at + 4] * down, flat[at + 5]]
    const [x2, y2, z2] = [flat[at + 6] * across, flat[at + 7] * down, flat[at + 8]]
    const area = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0)
    const light = lightOn(body.normals, at, seen.from)
    const [red, green, blue] = body.plain ? [255 * light, 255 * light, 255 * light] : [body.colours[at] * light, body.colours[at + 1] * light, body.colours[at + 2] * light]
    for (let y = fromY; y <= toY; y++) {
      for (let x = fromX; x <= toX; x++) {
        samples++
        const share0 = ((x1 - x - 0.5) * (y2 - y - 0.5) - (y1 - y - 0.5) * (x2 - x - 0.5)) / area
        const share1 = ((x2 - x - 0.5) * (y0 - y - 0.5) - (y2 - y - 0.5) * (x0 - x - 0.5)) / area
        const share2 = 1 - share0 - share1
        if (share0 < 0 || share1 < 0 || share2 < 0) continue
        const near = share0 * z0 + share1 * z1 + share2 * z2
        const spot = y * across + x
        if (near <= nearest[spot]) continue
        nearest[spot] = near
        sampled[3 * spot] = red
        sampled[3 * spot + 1] = green
        sampled[3 * spot + 2] = blue
      }
    }
  })
  return { picture: { width, height, rgba: averaged(sampled, nearest, width, height), seen: seen.from }, samples }
}

/** Each pixel from its samples: the mean colour of those the model covers, and as solid as their share. */
function averaged(sampled: Uint8Array, nearest: Float32Array, width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4)
  const across = width * SAMPLES
  for (let pixel = 0; pixel < width * height; pixel++) {
    const [left, top] = [(pixel % width) * SAMPLES, Math.floor(pixel / width) * SAMPLES]
    let [red, green, blue, covered] = [0, 0, 0, 0]
    for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
      const spot = (top + Math.floor(sample / SAMPLES)) * across + left + (sample % SAMPLES)
      if (nearest[spot] === -Infinity) continue
      red += sampled[3 * spot]
      green += sampled[3 * spot + 1]
      blue += sampled[3 * spot + 2]
      covered++
    }
    if (covered > 0) rgba.set([red / covered, green / covered, blue / covered, (covered / (SAMPLES * SAMPLES)) * 255], 4 * pixel)
  }
  return rgba
}
