import { getCommand, runCommand } from '../../commands/registry'
import { shapeThemeOf } from '../../model/themes'
import { useDoc } from '../../store/docStore'

/**
 * The diagram's shape theme, as the rail sees it: which set of pictures its concepts are drawn with.
 * The theme belongs to the diagram, so the library follows it and switching it is an edit like any other.
 */

/** The shape theme of the diagram on the stage, kept current. */
export function useShapeTheme(): string {
  return useDoc((s) => shapeThemeOf(s.doc))
}

/**
 * Draws the diagram in another shape theme: every concept shape changes its picture and nothing else does.
 * One undo step. Goes through the theme's command (`theme.<id>`) when there is one, so the library, the
 * palette and the hotkeys share one implementation, and straight to the store when that did not get the
 * diagram there (a theme registered while the app runs has no command). The choice never stays behind.
 */
export function chooseShapeTheme(id: string): void {
  const current = () => shapeThemeOf(useDoc.getState().doc)
  if (current() === id) return
  const command = `theme.${id}`
  if (getCommand(command)) runCommand(command)
  if (current() !== id) useDoc.getState().setShapeTheme(id)
}
