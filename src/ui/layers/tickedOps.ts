import { pruneSelection, toast, transact } from '../../commands/context'
import { shortcutLabel } from '../../commands/registry'
import { forgetSolo, leaveSolo } from '../../commands/solo'
import { layerById, nodesOnLayer, planLayerMerge } from '../../model/layers'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { runOr } from '../rail/run'
import {
  aloneByAsking,
  deletedLayersMessage,
  deleteTickedRefusal,
  layerToCarryOn,
  mergeDownRefusal,
  mergedDownMessage,
  mergedMessage,
  mergeRefusal,
  planShowOnly,
  showingOnly,
  shownAloneIds,
  TICK_FIRST,
  tickedLayers,
} from './layerMath'
import type { Visibility } from './layerMath'
import { activateLayer } from './layerOps'
import { noteShownAlone, tickedIds, tickNone, useTicks } from './ticks'

/**
 * What is done to several layers at once, and merging: one implementation behind the bar of the ticked layers,
 * the rows' menus, the hotkeys and the palette (the commands of `src/commands/defs/layers.ts` call these).
 *
 * Each of them says why it cannot run (`…Refusal()`: an instruction, or null when it can), which is what a
 * greyed button shows in its tooltip and the palette on its row.
 */

function layersNow(): readonly Layer[] {
  return useDoc.getState().doc.layers
}

function tickedNow(): Layer[] {
  return tickedLayers(layersNow(), useTicks.getState().ids)
}

/* --------------------------------------------------------------- show only */

/**
 * The layers that are shown alone right now, or null: one by solo (the eye's Alt-click, `layer.solo`), or the
 * several that "Show only these" was asked for. One mechanism: the visibility from before is in
 * `useUI.soloRestore` either way.
 */
export function shownAlone(): ID[] | null {
  return shownAloneIds(layersNow(), useUI.getState().soloRestore, useTicks.getState().alone)
}

/**
 * True while the ticked layers are the ones shown alone (a layer added since may show beside them): asking again
 * brings the rest back.
 */
export function showingOnlyTicked(): boolean {
  return showingOnly(layersNow(), useUI.getState().soloRestore, tickedIds(), useTicks.getState().alone)
}

/**
 * True while the layers on the stage alone are the ones "Show only these" was asked for, one or several. A layer
 * that solo left on its own (the eye's Alt-click, Shift+S) is not: nothing was ticked for it.
 */
export function shownAloneByAsking(): boolean {
  return aloneByAsking(layersNow(), useUI.getState().soloRestore, useTicks.getState().alone)
}

export function showOnlyRefusal(): string | null {
  if (tickedNow().length === 0) return TICK_FIRST
  return layersNow().length < 2 ? 'This is the only layer of the diagram' : null
}

/** Sets which layers show without an undo step: showing some layers alone is a way of looking, not an edit. */
function look(visible: Visibility): void {
  useDoc.getState().apply(
    (draft) => {
      for (const layer of draft.layers) layer.visible = visible[layer.id] ?? layer.visible
    },
    { history: false },
  )
}

/**
 * "Show only these": hides every layer but the ticked ones and shows those, as the eye's Alt-click does for
 * one. Asked again for the same layers it gives back what was visible before. Work carries on on a layer that
 * shows: the topmost ticked one, when the active layer is not among them.
 */
export function showOnlyTicked(): void {
  if (showOnlyRefusal()) return
  const ids = tickedIds()
  const ui = useUI.getState()
  const plan = planShowOnly(layersNow(), ui.soloRestore, ids, useTicks.getState().alone)
  if (plan.restore === null) {
    leaveShowOnly()
    return
  }
  // The memory first and the picture after it, so that the document that comes out of this counts as one "from
  // while layers were shown alone" (commands/solo.ts keeps undo and redo from changing what shows on its account).
  ui.setSoloRestore(plan.restore)
  noteShownAlone(ids)
  look(plan.visible)
  if (!ids.includes(useUI.getState().activeLayerId)) activateLayer(ids[ids.length - 1])
  pruneSelection()
}

/** Brings back the layers that showing some alone hid: the visibility from before it. */
export function leaveShowOnly(): void {
  if (!useUI.getState().soloRestore) return
  noteShownAlone(null)
  leaveSolo()
  pruneSelection()
}

/**
 * "Show all layers" (Shift+A, and "Show all" in the bar). While the layers "Show only these" was asked for are
 * alone it gives back what was visible before, as asking for them once more does. Otherwise it shows every
 * layer, as it always did: also after a solo, whose own key and eye are the way back to what was visible before.
 */
export function showAllLayers(): void {
  if (shownAloneByAsking()) {
    leaveShowOnly()
    return
  }
  forgetSolo()
  noteShownAlone(null)
  useDoc.getState().apply((draft) => {
    for (const layer of draft.layers) layer.visible = true
  })
}

/* -------------------------------------------------------------------- merge */

export function mergeTickedRefusal(): string | null {
  return mergeRefusal(layersNow(), useTicks.getState().ids)
}

/**
 * Merges two layers or more into one, in one undo step, and carries on with the layer that stays: it is the
 * active one, nothing is ticked any more, and what was selected stays selected.
 *
 * Nothing that shows may vanish in a merge: layers that were shown alone are joined by the rest first (a layer
 * that goes takes the memory of "before" with it), and a hidden layer that takes in shapes that showed is shown.
 */
function merge(ids: readonly ID[], into: ID | undefined): Layer | null {
  if (shownAlone()) leaveShowOnly()
  const { doc } = useDoc.getState()
  const plan = planLayerMerge(doc.layers, ids, into)
  const keep = plan && layerById(doc, plan.keep)
  if (!plan || !keep) return null
  const showed = plan.gone.some((id) => layerById(doc, id)?.visible)
  transact(() => {
    const store = useDoc.getState()
    if (!keep.visible && showed) store.updateLayer(keep.id, { visible: true })
    store.mergeLayers(ids, plan.keep)
  })
  tickNone()
  activateLayer(keep.id)
  pruneSelection()
  return keep
}

/**
 * "Merge": every shape of the ticked layers moves to the topmost of them, where it stood, and the others go.
 * With `into` (a ticked row's menu: "into this one") that layer stays instead. A toast says what happened and
 * that it can be undone.
 */
export function mergeTicked(into?: ID): void {
  if (mergeTickedRefusal()) return
  const ids = tickedIds()
  const keep = merge(ids, into)
  if (keep) toast(mergedMessage(ids.length, keep.name, shortcutLabel('edit.undo')))
}

/** Why the layer (the active one unless another is named) cannot be merged into the one below it. */
export function mergeDownRefusalFor(id: ID = useUI.getState().activeLayerId): string | null {
  return mergeDownRefusal(layersNow(), id, tickedNow().length)
}

/**
 * "Merge down": merges a layer (the active one unless another is named) into the layer below it. That one
 * stays and keeps its name, as in an image editor.
 */
export function mergeLayerDown(id: ID = useUI.getState().activeLayerId): void {
  if (mergeDownRefusalFor(id)) return
  const layers = layersNow()
  const index = layers.findIndex((l) => l.id === id)
  const layer = layers[index]
  const below = layers[index - 1]
  const keep = merge([layer.id, below.id], below.id)
  if (keep) toast(mergedDownMessage(layer.name, keep.name, shortcutLabel('edit.undo')))
}

/**
 * "Merge down" in a row's menu. The command works on the active layer, so the row becomes that first, as for
 * every action of a row that has a command (./layerOps).
 */
export function mergeDownFrom(id: ID): void {
  if (mergeDownRefusalFor(id)) return
  activateLayer(id)
  runOr('layer.mergeDown', () => mergeLayerDown(id))
}

/* ------------------------------------------------ hide, show, lock, delete */

/** Why there is nothing to hide (`visible` false) or to show among the ticked layers. */
export function tickedVisibleRefusal(visible: boolean): string | null {
  const picked = tickedNow()
  if (picked.length === 0) return TICK_FIRST
  if (picked.every((l) => l.visible === visible)) return visible ? 'The ticked layers are showing already' : 'The ticked layers are hidden already'
  return null
}

/** "Hide" and "Show" for the ticked layers: one undo step. Hiding lets go of what was selected on them. */
export function setTickedVisible(visible: boolean): void {
  if (tickedVisibleRefusal(visible)) return
  const ids = tickedIds()
  // Showing or hiding by hand ends "show only": what was remembered no longer describes "before".
  const ui = useUI.getState()
  if (ui.soloRestore) ui.setSoloRestore(null)
  noteShownAlone(null)
  useDoc.getState().apply((draft) => {
    for (const layer of draft.layers) if (ids.includes(layer.id)) layer.visible = visible
  })
  pruneSelection()
}

/** True when every ticked layer is locked: the bar then offers to unlock them. */
export function tickedAllLocked(): boolean {
  const picked = tickedNow()
  return picked.length > 0 && picked.every((l) => l.locked)
}

/** "Lock" / "Unlock" for the ticked layers: locks them all, or unlocks them when all are locked. One undo step. */
export function toggleTickedLocked(): void {
  const ids = tickedIds()
  if (ids.length === 0) return
  const locked = !tickedAllLocked()
  useDoc.getState().apply((draft) => {
    for (const layer of draft.layers) if (ids.includes(layer.id)) layer.locked = locked
  })
  pruneSelection()
}

export function deleteTickedRefusalNow(): string | null {
  return deleteTickedRefusal(layersNow(), useTicks.getState().ids)
}

/**
 * "Delete" for the ticked layers: they go with everything on them, at once and in one undo step, and one toast
 * says how many shapes went with them and how to get them back (as for one layer). Never the last layer.
 *
 * When the active layer is among them, work carries on with its neighbour that stays, as after deleting one layer
 * (the store alone would fall back to the ground layer); and focus stays on, on that neighbour, when every layer
 * in focus went.
 */
export function deleteTicked(): void {
  if (deleteTickedRefusalNow()) return
  // Layers shown alone are joined by the rest first: deleting them would leave every other layer hidden.
  if (shownAlone()) leaveShowOnly()
  const { doc } = useDoc.getState()
  const ids = tickedIds()
  const shapes = ids.reduce((sum, id) => sum + nodesOnLayer(doc, id).length, 0)
  const before = useUI.getState()
  const next = ids.includes(before.activeLayerId) ? layerToCarryOn(doc.layers, before.activeLayerId, ids) : null
  transact(() => {
    for (const id of ids) useDoc.getState().removeLayer(id)
  })
  // Other layers are still in focus: the work stays with them (the store has moved the active layer there).
  if (next && !before.focusLayerIds.some((id) => !ids.includes(id))) {
    const ui = useUI.getState()
    ui.setActiveLayer(next.id)
    if (before.focusLayerIds.length > 0) ui.setFocusLayers([next.id])
  }
  toast(deletedLayersMessage(ids.length, shapes, shortcutLabel('edit.undo')))
}
