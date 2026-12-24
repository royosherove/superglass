import { shapeThemes } from '../../art'
import { byHand, freehandLoad, freehandPlan, freehandSet, linesOf } from '../../freehand/on'
import { switchWireframe, useWireframe } from '../../store/wireframeOn'
import { currentDoc, toast, untoast } from '../context'
import type { CommandDef } from '../meta'
import { chooseSet, TOO_LARGE_FOR_WIRES, WIREFRAME_COMMAND, WIREFRAME_HINT, WIREFRAME_SWITCHED, WIREFRAME_TITLE } from './wireframeWords'

/**
 * "Wireframe in 3D": ONE switch of the page (store/wireframeOn.ts). Switched on, the 3D view draws the plain
 * shapes of a drawing by hand see-through, so that the pen edges behind them show (freehand/wireframe.ts). It
 * turns where the drawing wears those edges, so the row is greyed under a set that draws exact lines and in a
 * drawing too heavy for them, and says which. It is a row of the list of commands with a tick: it has no key and
 * no button of its own.
 */

/** Why the switch cannot be turned now, in one sentence; nothing where the shapes of the drawing wear pen edges in 3D. */
function whyNot(): string | undefined {
  const drawing = currentDoc()
  if (linesOf(drawing.settings) === 'exact') return chooseSet(shapeThemes().find((set) => set.id === freehandSet())?.name)
  if (!byHand(freehandPlan(drawing.settings, freehandLoad(drawing)), 'edges', 'box')) return TOO_LARGE_FOR_WIRES
  return undefined
}

/** Turns the switch and says how the 3D view draws from now on: one sentence, in the place of the other. */
function turnWireframe(): void {
  const on = switchWireframe()
  untoast(on ? WIREFRAME_SWITCHED.off : WIREFRAME_SWITCHED.on)
  toast(on ? WIREFRAME_SWITCHED.on : WIREFRAME_SWITCHED.off, 'success')
}

export function wireframeCommands(): CommandDef[] {
  return [
    {
      id: WIREFRAME_COMMAND,
      title: WIREFRAME_TITLE,
      group: 'View',
      // No word of “x-ray” or “hidden” here: those words lead to other commands in the list (palette/firstRows.ts).
      keywords: 'see-through transparent hollow skeleton behind checkbox',
      run: turnWireframe,
      enabled: () => whyNot() === undefined,
      checked: () => useWireframe.getState().on && whyNot() === undefined,
      meta: { hint: WIREFRAME_HINT, unavailable: whyNot },
    },
  ]
}
