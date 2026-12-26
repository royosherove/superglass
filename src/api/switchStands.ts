import { SYSTEM_REDUCES_MOTION } from '../commands/defs/motionHeldWords'
import { SIGNS_FOR_WAITING } from '../factory/words/shellNames'
import type { UiSwitch, ViewSwitches } from './view'

/**
 * How a sentence says a way that a switch of the page of the person stands. The one place for both who say it:
 * the answer of a turn of a switch, and the report of a page, which says all four without turning anything.
 * `moving` says the switch and never a line: a line may stand for other reasons of the moment.
 */
export const SWITCH_STANDS: Record<UiSwitch, (stands: unknown) => string> = {
  theme: (theme) => `the page is ${theme === 'dark' ? 'dark' : 'light'}`,
  waits: (on) => `the ${SIGNS_FOR_WAITING} are ${on === true ? 'drawn' : 'hidden'}`,
  spotlight: (on) => `the spotlight while presenting is ${on === true ? 'on' : 'off'}`,
  moving: (may) => (may === true ? 'the page lets dashes and glows move' : 'the page holds dashes and glows still'),
}

/**
 * Why a turn of `moving` is refused on a page whose system asks for less motion. The answer of that turn says
 * it to the program that asked; the report of a page never does.
 */
export const LESS_MOTION_STANDS = `The page of the person says "${SYSTEM_REDUCES_MOTION}": every moving dash and pulsing glow holds still there`

/** That every line of a page stands whatever its switch says, as its report says it: the standing alone, in words that name no cause. */
export const EVERY_LINE_STANDS = 'every moving dash and pulsing glow of the page holds still now'

/**
 * How the report of a page says its fourth switch. Where every line stands (`still`) first that, then the switch
 * as the page says it; without it the switch alone. Undefined where the report holds neither word.
 */
export function movingReported(stand: Pick<ViewSwitches, 'moving' | 'still'>): string | undefined {
  const bySwitch = stand.moving === undefined ? undefined : SWITCH_STANDS.moving(stand.moving)
  if (stand.still !== true) return bySwitch
  return bySwitch === undefined ? EVERY_LINE_STANDS : `${EVERY_LINE_STANDS}, and without that ${bySwitch}`
}
