import { contrast, toHex } from '../../model/colors'
import { BACKGROUNDS } from '../../model/defaults'
import type { Color } from '../../model/types'

/**
 * The canvas colours a thing that lies over the stage must be found on. A person can give the canvas any colour,
 * so a test holds such a thing against a sweep of them.
 */

/** The contrast at which one colour stands out beside another: three to one, the least asked of what a person must find. */
export const STANDS_OUT = 3

/** A colour of the hue wheel: `hue` in degrees, `saturation` and `lightness` from 0 to 1. */
function hsl(hue: number, saturation: number, lightness: number): Color {
  const reach = saturation * Math.min(lightness, 1 - lightness)
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    return 255 * (lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return toHex({ r: channel(0), g: channel(8), b: channel(4) })
}

/** The canvas colours the app offers ready-made. */
export const READY_MADE: Color[] = BACKGROUNDS.map((preset) => preset.color)
/** Every grey, from black to white. */
export const GREYS: Color[] = Array.from({ length: 256 }, (_, v) => toHex({ r: v, g: v, b: v }))
const HUES = Array.from({ length: 24 }, (_, turn) => turn * 15)
const LIGHTNESSES = Array.from({ length: 24 }, (_, step) => (step + 1) * 0.04)
/** The hue wheel: every fifteenth degree at three saturations, from nearly black to nearly white. */
export const WHEEL: Color[] = HUES.flatMap((hue) => [0.35, 0.7, 1].flatMap((saturation) => LIGHTNESSES.map((lightness) => hsl(hue, saturation, lightness))))

/** The ready-made canvas colours, every grey, and the hue wheel. */
const SWEEP: Color[] = [...READY_MADE, ...GREYS, ...WHEEL]

/** The canvas colours, of `canvases`, on which none of a thing's colours stands out. */
export const lostOn = (colours: Color[], canvases: Color[] = SWEEP): Color[] => canvases.filter((canvas) => colours.every((colour) => contrast(colour, canvas) < STANDS_OUT))
