import { layerById } from '../model/layers'
import type { ArchDocument, ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { currentDoc } from './context'

/**
 * Solo: showing one layer on its own (`layer.solo`).
 *
 * Solo is a way of looking, not an edit: it changes which layers show without adding undo steps, and
 * `useUI.soloRestore` remembers the visibility from before so that leaving solo puts it back. The visibility
 * itself lives in the document, though, and the memory does not, which leaves two ways for the two to part.
 * Both are closed here:
 *
 * - **The memory is lost while the layers are still hidden** (another diagram came onto the stage and went, the
 *   page was reloaded). Solo must still be leavable, so it is read off the picture as well: a stack in which
 *   only the active layer shows counts as soloed, and leaving it without a memory shows every layer.
 * - **Undo and redo bring back a document from while a layer was soloed** (every edit made in solo is stored
 *   with the other layers hidden). `settleSolo` runs after each history step and keeps what shows as it was:
 *   still soloed while solo is on, and otherwise with the visibility from before that solo.
 *
 * The layers pane shows several layers alone by the same memory ("Show only these", `layer.showOnlyTicked`:
 * src/ui/layers/tickedOps.ts). `settleSolo` holds that picture through undo and redo as it holds one layer's:
 * it is handed the layers that were shown alone before the step, one or several.
 */

/** Documents that were on the stage while a layer was soloed, each with the visibility it should have without it. */
const takenWhileSoloed = new WeakMap<ArchDocument, Record<ID, boolean>>()

useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  const restore = useUI.getState().soloRestore
  if (restore) takenWhileSoloed.set(state.doc, restore)
})

/** The only layer that shows, when the diagram has several and all the others are hidden. */
export function loneVisibleLayerId(doc: ArchDocument): ID | null {
  if (doc.layers.length < 2) return null
  const visible = doc.layers.filter((l) => l.visible)
  return visible.length === 1 ? visible[0].id : null
}

/**
 * The layer that is on its own because of solo, or null. Solo only counts while the visibility from before
 * is remembered and exactly one layer shows: once another layer is shown by hand, nothing is "soloed" any more
 * (the layers panel reads it the same way).
 */
export function soloedLayerId(doc: ArchDocument): ID | null {
  if (!useUI.getState().soloRestore) return null
  const visible = doc.layers.filter((l) => l.visible)
  return visible.length === 1 ? visible[0].id : null
}

export function isSoloed(): boolean {
  return soloedLayerId(currentDoc()) !== null
}

function setVisibility(visible: (layerId: ID) => boolean): void {
  useDoc.getState().apply(
    (draft) => {
      for (const layer of draft.layers) layer.visible = visible(layer.id)
    },
    { history: false },
  )
}

/** Shows one layer and hides the rest, without an undo step. */
export function showOnlyLayer(layerId: ID): void {
  setVisibility((id) => id === layerId)
}

/**
 * Forgets that a layer is soloed, leaving the layers as they show now. For changes of visibility the person
 * makes by hand: call it BEFORE the change, so the change is not taken for part of the solo.
 */
export function forgetSolo(): void {
  if (useUI.getState().soloRestore) useUI.getState().setSoloRestore(null)
}

/** Brings back the layers that solo hid: the visibility from before it, or every layer when that was not kept. */
export function leaveSolo(): void {
  const restore = useUI.getState().soloRestore
  // The memory goes first: the document that comes out of this is not one "from while a layer was soloed".
  forgetSolo()
  // Layers added since stay visible.
  setVisibility((id) => restore?.[id] ?? true)
}

/**
 * Shift+S. Shows the active layer on its own; pressed again on that layer it brings the others back. It goes by
 * what the stage shows as well as by what was remembered, so a stack that was left soloed with the memory gone
 * is put right by the same key instead of being soloed "again" for good.
 */
export function toggleSolo(): void {
  const ui = useUI.getState()
  const doc = currentDoc()
  const lone = loneVisibleLayerId(doc)
  if (lone === ui.activeLayerId) {
    leaveSolo()
    return
  }
  // Another layer on its own: switch to this one, still remembering the picture from before the first solo.
  // With no memory of that picture, a stack that already shows one layer alone goes back to showing them all.
  if (!ui.soloRestore) ui.setSoloRestore(Object.fromEntries(doc.layers.map((l) => [l.id, lone ? true : l.visible])))
  showOnlyLayer(ui.activeLayerId)
}

/**
 * After undo or redo: which layers show is not theirs to change on account of solo.
 * @param aloneBefore the layers that were shown alone before the step: the one that was soloed, or the several
 *   the layers pane showed alone ("Show only these": `shownAlone()` in src/ui/layers/tickedOps.ts); null when
 *   none was
 */
export function settleSolo(aloneBefore: ID | readonly ID[] | null): void {
  const doc = currentDoc()
  const before: readonly ID[] = aloneBefore === null ? [] : typeof aloneBefore === 'string' ? [aloneBefore] : aloneBefore
  if (useUI.getState().soloRestore) {
    // Still looking at those layers alone: the step may have brought a document from before they were.
    if (before.length > 0 && before.every((id) => layerById(doc, id))) {
      if (!doc.layers.every((layer) => layer.visible === before.includes(layer.id))) setVisibility((id) => before.includes(id))
    } else if (doc.layers.length < 2) {
      forgetSolo()
    }
    return
  }
  // Not soloed now, and the step brought back a document from while a layer was: show what was showing before it.
  const restore = takenWhileSoloed.get(doc)
  if (restore) setVisibility((id) => restore[id] ?? true)
}
