import { lessMotionHolds } from '../../sim/loopsPlay'
import { motionIsHeld, switchMotionHeld } from '../../store/motionHeld'
import { toast, untoast } from '../context'
import type { CommandDef } from '../meta'
import { MOTION_HELD_COMMAND, MOTION_HELD_HINT, MOTION_HELD_SWITCHED, MOTION_HELD_TITLE, SYSTEM_REDUCES_MOTION } from './motionHeldWords'

/**
 * "Stop pulsing and moving": ONE switch of the page (store/motionHeld.ts). Turned, every dash that travels and
 * every glow that pulses on this page holds still where it is (scene/edges/march.ts reads it as a reason of the
 * moment); turned again, they move on. No drawing is changed by it. Where the system asks for less motion every
 * line stands already, so the row is greyed and says so. It is a row of the list of commands and of View,
 * Canvas, with a tick: it has no key and no button of its own.
 */

/** Why the switch cannot be turned now, in one sentence; nothing where lines may move on this computer. */
const whyNot = (): string | undefined => (lessMotionHolds() ? SYSTEM_REDUCES_MOTION : undefined)

/** Turns the switch and says what the lines do from now on: one sentence, in the place of the other. */
function turnMotionHeld(): void {
  const held = switchMotionHeld()
  untoast(held ? MOTION_HELD_SWITCHED.moving : MOTION_HELD_SWITCHED.held)
  toast(held ? MOTION_HELD_SWITCHED.held : MOTION_HELD_SWITCHED.moving, 'success')
}

export function motionHeldCommands(): CommandDef[] {
  return [
    {
      id: MOTION_HELD_COMMAND,
      title: MOTION_HELD_TITLE,
      group: 'View',
      // “pause” is not the first word, and “start”, “freeze”, “resume” and “motion” are not said: those typings lead to other commands (./motionHeldLeads.test.ts).
      keywords: 'halt pause dashes animation',
      run: turnMotionHeld,
      enabled: () => whyNot() === undefined,
      checked: motionIsHeld,
      meta: { hint: MOTION_HELD_HINT, unavailable: whyNot },
    },
  ]
}
