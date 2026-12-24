import { useUI } from '../../store/uiStore'
import { toast, untoast } from '../context'
import { inFactory } from '../interface'
import type { CommandDef } from '../meta'
import { splitDefs } from '../meta'
import { getCommand, registerCommands } from '../registry'

/**
 * "Spotlight while presenting" (while presenting, what is at work
 * stands out and the rest is slightly dimmed): ONE switch, kept in this
 * browser (`useUI.roomLight`), for the look of what is active in front of a room. In AI factory: the step in
 * hand of a story, the shapes at work of a run that goes in time (Simulate, Observe, Bottleneck); what the look
 * is and where it holds is the playback's (src/factory/playback.ts). In Basic: what the saved view in hand shows
 * whole (src/commands/slides.ts, src/factory/slideLight.ts). This is the way to the switch that a person finds:
 * a row of the list of commands with a tick, under the words they would type. It has no key of its own.
 *
 * It runs whether or not someone presents, in both interfaces: it is a choice that is kept. Its words say what
 * holds in the interface that is open when they are asked, and it is filed where a person of each interface
 * looks for it, as "Present" is: with the factory's own commands in AI factory, under View in Basic.
 */

const ID = 'factory.present.spotlight'

/** What the tick's hint says. */
const HINT = {
  factory: 'What is active stands out, the rest steps back a little',
  basic: 'What the view shows whole stands out, the rest steps back',
}

/** Said when the switch is turned while nobody presents: nothing on the stage shows it then. */
const SAID = {
  on: {
    factory: 'Spotlight is on: while you present, what is active stands out and the rest steps back a little.',
    basic: 'Spotlight is on: while you present, what a view shows whole stands out; the rest steps back.',
  },
  off: 'Spotlight is off: while you present, the whole drawing is shown as it is.',
}

const here = (): 'factory' | 'basic' => (inFactory() ? 'factory' : 'basic')

function turnSpotlight(): void {
  const ui = useUI.getState()
  const on = !ui.roomLight
  ui.setRoomLight(on)
  // In front of a room the stage itself shows what changed.
  if (ui.presenting) return
  // One sentence stands at a time, whichever interface the one before was said in.
  for (const before of on ? [SAID.off] : Object.values(SAID.on)) untoast(before)
  toast(on ? SAID.on[here()] : SAID.off)
}

/** The command as it is filed in the interface that is open now: a command's group is read as it is registered. */
function spotlightCommand(): CommandDef {
  return {
    id: ID,
    title: 'Spotlight while presenting',
    group: inFactory() ? 'Factory' : 'View',
    keywords: 'highlight highlighted active items light lit emphasis focus dim dimmed the rest room audience checkbox',
    run: turnSpotlight,
    checked: () => useUI.getState().roomLight,
    meta: { hint: () => HINT[here()] },
  }
}

export function roomLightCommands(): CommandDef[] {
  return [spotlightCommand()]
}

/*
 * The command is filed anew whenever the interface changes: registering it again keeps its place in the
 * registry. A registry that holds another command under this id (a test's stand-in of a row) keeps it.
 */
useUI.subscribe((state, prev) => {
  if (state.appMode === prev.appMode || getCommand(ID)?.run !== turnSpotlight) return
  registerCommands(splitDefs([spotlightCommand()]))
})
