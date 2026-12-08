import { useRun } from '../../factory'
import { useUI } from '../../store/uiStore'
import { toast, untoast } from '../context'
import { onlyIn } from '../interface'
import type { CommandDef } from '../meta'

/**
 * "Spotlight while presenting" (while presenting, what is at work
 * stands out and the rest is slightly dimmed): ONE switch, kept in this
 * browser (`useUI.roomLight`), for the look of the step in hand in front of a room. What the look is and where
 * it holds is the playback's (src/factory/playback.ts); this is the way to the switch that a person finds: a
 * row of the list of commands with a tick, under the words they would type. It has no key of its own.
 *
 * It runs whether or not someone presents: it is a choice that is kept. It marks the steps of a story, so with a
 * run on the stage that goes in time (Simulate, Observe, Bottleneck) it would change nothing, and says so
 * instead.
 */

/** Said when the switch is turned while nobody presents: nothing on the stage shows it then. */
const SAID = {
  on: 'Spotlight is on: while you present, the shapes of each step stand out and the rest steps back a little.',
  off: 'Spotlight is off: while you present, the whole drawing is shown as it is.',
}

function turnSpotlight(): void {
  const ui = useUI.getState()
  const on = !ui.roomLight
  ui.setRoomLight(on)
  // In front of a room the stage itself shows what changed.
  if (ui.presenting) return
  untoast(on ? SAID.off : SAID.on)
  toast(on ? SAID.on : SAID.off)
}

export function roomLightCommands(): CommandDef[] {
  return onlyIn('factory', [
    {
      id: 'factory.present.spotlight',
      title: 'Spotlight while presenting',
      group: 'Factory',
      keywords: 'highlight highlighted active items light lit emphasis focus dim dimmed the rest room audience checkbox',
      run: turnSpotlight,
      // A run that goes in time has no step to mark.
      enabled: () => useRun.getState().motion === 'beats',
      checked: () => useUI.getState().roomLight,
      meta: {
        hint: 'What the step touches stands out, the rest steps back a little',
        unavailable: 'Spotlight marks the steps of a story: present from Build or Story',
      },
    },
  ])
}
