import { hideLayersAsPerson } from '../../remote/viewReach'
import { useUI } from '../../store/uiStore'
import { cornerDrawn } from '../../ui/layersHidden/stands'
import { keyHint } from '../context'
import type { CommandDef } from '../meta'
import { END_PRESENTING_COMMAND } from '../presentIds'
import { stopPresentingFirst } from './homeLoopWords'
import { reasonOf, SHOW_INTERFACE } from './reasons'

/**
 * "Hide layer here": the layer in hand goes from this window alone, with its shapes. It is a way of looking:
 * nothing is saved and nothing is a step of Undo, so another window and a reload show the layer. The list
 * "Layers hidden here" on the stage brings it back, and so does "Show everything".
 *
 * The command runs only where that list can stand (src/ui/layersHidden/stands.ts): while someone presents,
 * with the interface hidden and while a picture of the stage is made nothing on the screen would say that a
 * layer is hidden or show the way back, so the command is grey there, by its key and in the list of commands
 * alike, and says what to do first.
 */

export const HIDE_LAYER_HERE = 'layer.hideHere'
export const HIDE_LAYER_HERE_TITLE = 'Hide layer here'
/** The second line of the command: the row of a layer's menu that hides that layer says it too. */
export const HIDE_LAYER_HERE_HINT = 'In this window only. Nothing is saved'

const HIDDEN_HERE_ALREADY = 'This layer is hidden here already'

function inHandIsHiddenHere(): boolean {
  const ui = useUI.getState()
  return ui.asideLayerIds.includes(ui.activeLayerId)
}

/** A command that waits for a picture of the stage to be made: this one says its sentence. */
const WAITS_FOR_EXPORT = 'file.copyImage'

/**
 * Why the list on the stage cannot stand now, as what to do first; undefined where it can. The row "Hide here"
 * of a layer's menu asks it too (src/ui/layers/layerMenu.ts): the menu of a name tag opens with the interface hidden.
 */
export function listCannotStand(): string | undefined {
  const ui = useUI.getState()
  if (cornerDrawn(ui)) return undefined
  if (ui.presenting) return stopPresentingFirst(keyHint(END_PRESENTING_COMMAND))
  return ui.showUI ? reasonOf(WAITS_FOR_EXPORT) : `${SHOW_INTERFACE}${keyHint('view.ui')}`
}

export function layerHideCommands(): CommandDef[] {
  return [
    {
      id: HIDE_LAYER_HERE,
      title: HIDE_LAYER_HERE_TITLE,
      group: 'Layers',
      keys: ['Alt+Shift+U'],
      keywords: 'window look under peek away',
      run: () => hideLayersAsPerson([useUI.getState().activeLayerId]),
      enabled: () => cornerDrawn(useUI.getState()) && !inHandIsHiddenHere(),
      meta: { hint: HIDE_LAYER_HERE_HINT, unavailable: () => listCannotStand() ?? (inHandIsHiddenHere() ? HIDDEN_HERE_ALREADY : undefined) },
    },
  ]
}
