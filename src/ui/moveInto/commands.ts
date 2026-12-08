import { currentDoc } from '../../commands/context'
import type { CommandDef } from '../../commands/meta'
import { useUI } from '../../store/uiStore'
import { selectedShapes } from '../wrap/commands'
import { HINT, KEYWORDS, NO_OTHER, SELECT_FIRST, TITLE } from './words'

/**
 * "Move into the diagram inside…": the keyboard's way to what a drag onto a shape does. With shapes selected it
 * opens a dialog (./MoveIntoDialog.tsx) that lists the other shapes of the diagram by name; Enter on one moves
 * the selection into the diagram inside it, through the same door as the drag (./door.ts).
 */

/** Why the command cannot run now, as an instruction; null while it can. */
function whyNot(): string | null {
  const going = new Set(selectedShapes())
  if (going.size === 0) return SELECT_FIRST
  return Object.values(currentDoc().nodes).some((shape) => !going.has(shape.id) && shape.kind !== 'zone') ? null : NO_OTHER
}

export function moveIntoCommands(): CommandDef[] {
  return [
    {
      id: 'diagram.moveInto',
      title: TITLE,
      group: 'View',
      keywords: KEYWORDS,
      run: () => useUI.getState().openDialog('moveInto'),
      enabled: () => whyNot() === null,
      meta: { hint: HINT, unavailable: () => whyNot() ?? undefined },
    },
  ]
}
