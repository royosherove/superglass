import { SIGNS_FOR_WAITING } from '../factory/words/shellNames'
import type { UiSwitch } from './view'

/**
 * How a sentence says a way that a switch of the page of the person stands. The one place for both who say it:
 * the answer of a turn of a switch, and the report of a page, which says the three that it reports without turning
 * anything. `moving` says the switch and never a line: a line may stand for other reasons of the moment.
 */
export const SWITCH_STANDS: Record<UiSwitch, (stands: unknown) => string> = {
  theme: (theme) => `the page is ${theme === 'dark' ? 'dark' : 'light'}`,
  waits: (on) => `the ${SIGNS_FOR_WAITING} are ${on === true ? 'drawn' : 'hidden'}`,
  spotlight: (on) => `the spotlight while presenting is ${on === true ? 'on' : 'off'}`,
  moving: (may) => (may === true ? 'the page lets dashes and glows move' : 'the page holds dashes and glows still'),
}
