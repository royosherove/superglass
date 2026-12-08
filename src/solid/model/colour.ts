/**
 * A COLOUR THAT A FILE SAYS AS AMOUNTS OF LIGHT (a glTF does) is turned into the shades a screen shows, which is
 * what the stored form keeps, by the usual curve of screens: through two small tables, made once.
 */
import { packedColour } from './stored'

/** The steps of light that the table of shades knows. */
const STEPS = 4095

/** The shade a screen shows, 0 to 255, for each step of light. */
const SHADES = Uint8Array.from({ length: STEPS + 1 }, (_, step) => {
  const light = step / STEPS
  return Math.round(255 * (light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055))
})

/** The light of each shade, 0 to 1: the same curve, the other way. */
const LIGHT = Float32Array.from({ length: 256 }, (_, shade) => {
  const part = shade / 255
  return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
})

/** The shade of an amount of light. What is under 0, over 1 or no number is held to the nearer end. */
export const shadeOf = (light: number): number => SHADES[light > 0 ? (light < 1 ? Math.round(light * STEPS) : STEPS) : 0]

/** The light of a shade from 0 to 255. */
export const lightOf = (shade: number): number => LIGHT[shade]

/** The one colour of a triangle that a painted file leaves bare: a neutral grey. */
export const BARE = packedColour(128, 128, 128)
