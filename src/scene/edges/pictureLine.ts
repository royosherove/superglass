import type { Camera } from 'three'
import type { Vec3 } from '../../model/types'
import { pixelGrowth, worldPerPixel } from './screen'

/**
 * The least width of a line in a picture that is written. On the stage a line keeps its least width in pixels of the
 * stage (look.ts, `leastLinePx`). A picture that is smaller than the stage draws that same stage smaller, and a line
 * thinner than one of ITS pixels falls between them: whole stretches of it are not there. So while a picture is
 * drawn its maker says how large it draws the stage, and every line is at the least one pixel of the picture wide.
 */

/** A line is never thinner than this many pixels of the picture… */
const LEAST_PX = 1
/** …and the gap between two dashes of a line that is held to that is never shorter than this many: they stay dashes. */
const LEAST_GAP_PX = 2

/** The picture that is being drawn: how many of its pixels one pixel of the stage becomes, and how high that stage is. Null while none is. */
let drawn: { scale: number; stageHeight: number } | null = null

/** Says how large the picture that is being drawn draws the stage: `scale` is 0.5 where it is half as wide. Null when it is made. */
export function drawsStageAt(picture: { scale: number; stageHeight: number } | null): void {
  drawn = picture && picture.scale > 0 ? picture : null
}

/**
 * How much of the world one pixel of the picture covers where it covers most of it along a way: at the point of it that is
 * furthest from the camera, anywhere for a camera without a lens. 0 while no picture is drawn, and no way is read then.
 */
export function pictureDot(camera: Camera, wayOf: () => readonly Vec3[]): number {
  if (drawn === null) return 0
  const { scale, stageHeight } = drawn
  const way = wayOf()
  const points = pixelGrowth(camera, stageHeight) === 0 ? way.slice(0, 1) : way
  return points.reduce((most, at) => Math.max(most, worldPerPixel(camera, stageHeight, at)), 0) / scale
}

/** The points of a way that is kept as numbers, three for each. */
export const pointsOf = (numbers: Float32Array): Vec3[] => Array.from({ length: Math.floor(numbers.length / 3) }, (_, at) => ({ x: numbers[at * 3], y: numbers[at * 3 + 1], z: numbers[at * 3 + 2] }))

/** The width a line is drawn at that is `width` wide on the stage, where a pixel of the picture covers `dot` of the world. */
export const widthInPicture = (width: number, dot: number): number => Math.max(width, LEAST_PX * dot)

/** A dash and its gap as the picture draws them for a line that it holds to its least width: longer, in their own proportion, where the gap would close. */
export function dashesInPicture<Dashes extends { dash: number; gap: number }>(dashes: Dashes, dot: number): Dashes {
  const longer = Math.max(1, (LEAST_GAP_PX * dot) / Math.max(dashes.gap, 1e-6))
  return longer === 1 ? dashes : { ...dashes, dash: dashes.dash * longer, gap: dashes.gap * longer }
}
