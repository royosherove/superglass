import { useUI } from '../../store/uiStore'
import { arrowsMoveViewHere } from '../../ui/chrome/leanPlace'
import type { CommandDef } from '../meta'
import { panOneStep, WAYS } from './view'

/**
 * The arrow keys where a run is watched: in the simple UI, in Observe, Story, Simulate, Bottleneck, Movie and a
 * view that was added, a person selects a shape to read its card and looks about with the arrows. There an arrow
 * moves the view one step, as it does with nothing selected, and the shape stays; Shift with an arrow does
 * nothing, as with nothing selected. Each can run only there and with a shape selected, so everywhere else the
 * keys do what they did. The nudges still run from a menu and the list of commands, and there their keys rest
 * (./edit.ts).
 */

/** Whether the arrows are the view's though a shape is selected: the place is asked first, and no store in the classic UI. */
function viewKeepsArrows(): boolean {
  return arrowsMoveViewHere() && useUI.getState().selection.nodeIds.length > 0
}

/** Heard before the edit commands: where a run is watched the arrow keys are the view's, and not the selection's. */
export function readArrowCommands(): CommandDef[] {
  return [
    ...WAYS.map(
      (way): CommandDef => ({
        id: `view.panPressed.${way.id}`,
        title: `Pan ${way.id} with a shape selected`,
        group: 'View',
        keys: [way.key],
        hidden: true,
        repeat: true,
        run: () => panOneStep(way),
        enabled: viewKeepsArrows,
      }),
    ),
    {
      id: 'view.panPressed.shift',
      title: 'Keep the shape still on a shifted arrow',
      group: 'View',
      keys: WAYS.map((way) => `Shift+${way.key}`),
      hidden: true,
      // It takes the press and does nothing, so the nudge of five steps that stands behind it is not heard.
      run: () => {},
      enabled: viewKeepsArrows,
    },
  ]
}
