import { useDoc } from '../../store/docStore'
import { homeLoopRefusalSays } from '../../ui/chrome/hints'
import { currentDoc } from '../context'
import type { CommandDef } from '../meta'
import { endTakenFrom, pickedLoop, whyNotText } from './homeLoop'
import { REVERSE_KEYWORDS, REVERSE_TITLE } from './homeLoopWords'

/**
 * What a person changes of a picked loop from its menu and from the list of commands: "Reverse the loop" makes it
 * run from its other shape. In the 2D view and in the 3D view alike, in one undo step, and the loop stays picked.
 */

export const REVERSE_LOOP = 'edit.homeLoop.reverse'

/**
 * Why the picked loop cannot be turned round now, as a person reads it; null while it can. A loop that already
 * runs the other way between its two shapes is in its way. Neither the view nor the tool is asked.
 */
function whyNotReverse(): string | null {
  const loop = pickedLoop()
  const why = whyNotText()
  if (why !== null || !loop) return why
  const doc = currentDoc()
  const [home, end] = [doc.nodes[loop.home], doc.nodes[loop.end]]
  return endTakenFrom(doc, end.id)(home) ? homeLoopRefusalSays('taken', end.label, home.label) : null
}

/** Turns the picked loop round, as the model turns one: its end is its home from now on, and its home its end. */
function reverse(): void {
  const loop = pickedLoop()
  if (loop) useDoc.getState().updateHomeLoop(loop.id, { home: loop.end, end: loop.home })
}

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
  ]
}
