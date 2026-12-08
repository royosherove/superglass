import { stageView } from '../../scene/stage/viewState'
import { useUI } from '../../store/uiStore'
import type { UIState } from '../../store/uiStore'

/**
 * Where the flat stage says the layer in hand, asked in ONE place: by the sign for itself (./LayerSign.tsx) and
 * by the stage for the step back of the other layers (scene/LayerSheets.tsx), so that the words and the step
 * back come together or not at all.
 */

type Stage = Pick<UIState, 'appMode' | 'viewMode' | 'exporting' | 'presenting'>

/** Whether the sign is of the page at all: AI factory's, and in no picture, no clip and no presentation. */
export function signIsOfThePage(ui: Stage): boolean {
  return ui.appMode === 'factory' && !ui.exporting && !ui.presenting
}

/** Whether the flat stage is the one that speaks: the sign is of the page and the view asked for is the flat one. */
export function flatStageSpeaks(ui: Stage): boolean {
  return signIsOfThePage(ui) && ui.viewMode === '2d'
}

/**
 * Whether the flat stage says a layer that becomes the one in hand AT THIS MOMENT: it speaks, and the stage is
 * drawn flat by one half or more. While the view turns to 3D, or has not yet turned from it, the sheets speak.
 */
export function flatStageSpeaksNow(): boolean {
  return flatStageSpeaks(useUI.getState()) && stageView.flat >= 0.5
}
