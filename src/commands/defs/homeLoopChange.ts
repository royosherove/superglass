import { HOME_LOOP_COLORS } from '../../model/homeLoop'
import type { Color } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { withShapesOnStage } from '../../store/shapeOnStage'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { currentDoc } from '../context'
import type { CommandDef } from '../meta'
import { endTakenFrom, pickedLoop, whyNotText } from './homeLoop'
import { COLOUR_KEYWORDS, colourTitle, LOOP_COLOUR_NAMES, REVERSE_KEYWORDS, REVERSE_TITLE } from './homeLoopWords'

/**
 * What a person changes of a picked loop from its menu and from the list of commands: "Reverse the loop" makes it
 * run from its other shape, and "Loop colour: …" draws it in one of the six colours of loops. In the 2D view and
 * in the 3D view alike, in one undo step, and the loop stays picked.
 */

export const REVERSE_LOOP = 'edit.homeLoop.reverse'

/**
 * Why the picked loop cannot be turned round now, as a person reads it; null while it can. A loop that already
 * runs the other way between its two shapes, named as the stage draws them, is in its way. Neither the view nor the tool is asked.
 */
function whyNotReverse(): string | null {
  const loop = pickedLoop()
  const why = whyNotText()
  if (why !== null || !loop) return why
  const doc = currentDoc()
  if (!endTakenFrom(doc, loop.end)(doc.nodes[loop.home])) return null
  const { nodes } = withShapesOnStage(doc)
  return homeLoopRefusalSays('taken', nodes[loop.end].label, nodes[loop.home].label)
}

/** Turns the picked loop round, as the model turns one: its end is its home from now on, and its home its end. */
function reverse(): void {
  const loop = pickedLoop()
  if (loop) useDoc.getState().updateHomeLoop(loop.id, { home: loop.end, end: loop.home })
}

/** One of the six colours of loops as a person chooses it: the colour, its name, and the command that gives it to the picked loop. */
export interface LoopColour {
  color: Color
  name: string
  id: string
}

/** The six colours of loops, in the order of the model's list. */
export const LOOP_COLOURS: readonly LoopColour[] = HOME_LOOP_COLORS.map((color, at) => {
  const name = LOOP_COLOUR_NAMES[at]
  return { color, name, id: `edit.homeLoop.colour.${name.toLowerCase()}` }
})

/** Whether the picked loop has this colour, whatever the case of its letters: what the tick says, and where a press changes nothing. */
function wears(color: Color): boolean {
  return pickedLoop()?.color.toLowerCase() === color.toLowerCase()
}

/** Draws the picked loop in this colour, in one undo step; in none where it has the colour already. */
function recolour(color: Color): void {
  const loop = pickedLoop()
  if (loop && !wears(color)) useDoc.getState().updateHomeLoop(loop.id, { color })
}

const colourCommand = ({ color, name, id }: LoopColour): CommandDef => ({
  id,
  title: colourTitle(name),
  group: 'Edit',
  keywords: COLOUR_KEYWORDS,
  enabled: () => whyNotText() === null,
  checked: () => wears(color),
  run: () => recolour(color),
  meta: { swatch: color, unavailable: () => whyNotText() ?? undefined },
})

/** The commands that change a picked loop, for the app's list (`commandDefs`). */
export function homeLoopChangeCommands(): CommandDef[] {
  return [
    {
      id: REVERSE_LOOP,
      title: REVERSE_TITLE,
      group: 'Edit',
      keywords: REVERSE_KEYWORDS,
      enabled: () => whyNotReverse() === null,
      run: reverse,
      meta: { unavailable: () => whyNotReverse() ?? undefined },
    },
    ...LOOP_COLOURS.map(colourCommand),
  ]
}
