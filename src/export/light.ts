/**
 * A colour as light. The bytes a colour is said in are how it looks on a screen; light is what is multiplied when
 * a picture is tinted, and what a 3D model's file says of its corners. These two turn one into the other.
 */

/** The light of each byte of a screen colour, 0 to 1. */
export const LIGHT_OF_BYTE = Float32Array.from({ length: 256 }, (_, byte) => {
  const c = byte / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/** The byte of the screen colour that shows this much light. */
export function byteOfLight(light: number): number {
  const c = light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055
  return Math.round(255 * Math.min(1, Math.max(0, c)))
}
