import { contrast, inkFor, isDark, mix } from '../model/colors'

/** The least share of its opacity a thing keeps while something else is lit: Basic's quarter, and the floor of every level. */
export const DIM_FLOOR = 0.25
/** The most: what steps back in front of a room keeps this much (`ROOM_DIMMED` of ./playback.ts), and no level is over it. */
export const DIM_MOST = 0.7
/** The contrast words need against what they are written on (WCAG, for text), and the least at which a thing is made out at all. */
const WORDS_READ = 4.5
const MADE_OUT = 3
/**
 * How much of its ink the strongest pixel of a shape's name keeps as the stage draws it: light letters on a dark
 * ground keep more than dark letters on a light one, which are drawn thinner. Measured in pictures of 1280 x 800
 * of "AI software factory" (0.87 on near-black, 0.90 on Blueprint and graphite; 0.71 on paper, 0.70 on white): the
 * lesser figure of each kind.
 */
export const NAME_KEEPS = Object.freeze({ onDark: 0.87, onLight: 0.7 })

/** The levels by background: a level is asked for at every frame, and a drawing has one background. */
const levels = new Map<string, number>()

/** How the drawing's own ink stands against the background when it is drawn at a share of its opacity. */
function inkStands(background: string, share: number): number {
  return contrast(mix(background, inkFor(background), share), background)
}

/** The least level at which the drawing's ink reads as words AND a name, as the stage draws it, can be made out. */
function reckoned(background: string): number {
  const keeps = isDark(background) ? NAME_KEEPS.onDark : NAME_KEEPS.onLight
  for (let hundredths = Math.round(DIM_FLOOR * 100); hundredths < Math.round(DIM_MOST * 100); hundredths++) {
    const level = hundredths / 100
    if (inkStands(background, level) >= WORDS_READ && inkStands(background, keeps * level) >= MADE_OUT) return level
  }
  return DIM_MOST
}

/**
 * The share of its opacity everything that steps back keeps while something else is lit. A share the drawing
 * says (`settings.dimLevel`) is that share. Else it is reckoned from the drawing's background: the least, in
 * hundredths, at which the drawing's own ink drawn over the background still reads as words and a shape's name, as
 * the stage draws it, stands 3 to 1 against the background; never under the floor, never over the most.
 */
export function dimLevel(background: string, said?: number): number {
  if (said !== undefined) return said
  let level = levels.get(background)
  if (level === undefined) {
    level = reckoned(background)
    levels.set(background, level)
  }
  return level
}
