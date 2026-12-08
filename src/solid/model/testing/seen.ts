/**
 * FOR TESTS ALONE: what a case sees of a model that was read: where its triangles lie, and their colours.
 */
import type { ModelBody } from '../index'

/** From where to where the corners of some triangles of a body lie along one axis (0: x, 1: y, 2: z), in thousandths. */
export function spread(body: ModelBody, axis: number, from = 0, to = body.triangles): [number, number] {
  let [low, high] = [Infinity, -Infinity]
  for (let at = 9 * from + axis; at < 9 * to; at += 3) {
    low = Math.min(low, body.positions[at])
    high = Math.max(high, body.positions[at])
  }
  return [Math.round(low * 1000) / 1000, Math.round(high * 1000) / 1000]
}

/** The colour of a triangle of a body, as its red, green and blue. */
export const colourOf = (body: ModelBody, triangle: number): number[] => Array.from(body.colours.subarray(9 * triangle, 9 * triangle + 3))

export const RED = [255, 0, 0]
export const GREEN = [0, 255, 0]
export const BLUE = [0, 0, 255]
/** The grey of a bare triangle, as 5, 6 and 5 bits give it back. */
export const GREY = [132, 130, 132]
