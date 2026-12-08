import { isUnknownSet } from '../../../art/registry'
import { shapeThemeOf } from '../../../model/themes'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

/**
 * A step to another shape theme out of a set this app does not have: nothing is known of such a set, so the
 * shapes keep the sizes they have and take the new theme's pictures and colours (src/model/themes.ts), and a
 * person is told so in one sentence. Of a set that is there, switched off or taken
 * out in this page everything is known, the step is exact, and nothing is said.
 */
export const KEPT_SIZES = 'This diagram was drawn in an icon set this app does not have: the shapes keep their sizes.'

/** Begins to look at every change of the drawing. Another drawing that is opened says nothing, nor does undo: it is a step back INTO the set. */
export function startStepTelling(): void {
  useDoc.subscribe((state, before) => {
    if (state.doc.id !== before.doc.id || state.future.length > before.future.length) return
    const was = shapeThemeOf(before.doc)
    if (was !== shapeThemeOf(state.doc) && isUnknownSet(was)) useUI.getState().toast(KEPT_SIZES)
  })
}
