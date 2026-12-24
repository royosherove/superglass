import { pruneSelection } from '../../commands/context'
import { getCommand, runCommand, shortcutLabel } from '../../commands/registry'
import { forgetSolo } from '../../commands/solo'
import { layerById, layerIndex, nodesOnLayer } from '../../model/layers'
import { nameTyped } from '../../model/line'
import type { Color, ID } from '../../model/types'
import { takenToLayer } from '../../scene/handles/ridersInZone'
import { cutNow } from '../../scene/stage/sheets/layerCut'
import { useDoc } from '../../store/docStore'
import { stands } from '../../store/stands'
import { useUI } from '../../store/uiStore'
import { runOr } from '../rail/run'
import { noteShownAlone, tickedIds } from './ticks'
import {
  deletedLayerMessage,
  LAST_LAYER_MESSAGE,
  movableToLayer,
  movedSelectionMessage,
  neighbourLayer,
  planSolo,
  soloedLayerId,
} from './layerMath'

/**
 * Everything the layers panel does to the document and the editor state.
 *
 * Layer commands act on the ACTIVE layer, while the panel's controls act on the row they sit in. So an
 * action that has a command first makes its row active and then runs the command; while the command is
 * not registered the equivalent store action runs instead (see `runOr`).
 */

export const SPREAD_MAX = 600
export const SPREAD_STEP = 10

/**
 * Makes a layer the one being worked on. While layers are in focus the work happens on one of them, so
 * a layer from outside the focus set takes the focus with it; one that is already in focus leaves the
 * set as it is.
 */
export function activateLayer(id: ID): void {
  const ui = useUI.getState()
  if (ui.activeLayerId !== id) ui.setActiveLayer(id)
  if (ui.focusLayerIds.length > 0 && !ui.focusLayerIds.includes(id)) ui.setFocusLayers([id])
}

/**
 * The row whose menu opens becomes the one being worked on, as always, except a row above a pinned cut: its
 * layer is not on the stage, opening a menu chooses nothing, and a pin stays until it is taken off (making
 * that layer active would take the cut up to it). An item of the menu that works on the layer (rename,
 * duplicate, select its shapes) still makes it active when it is chosen, and the cut goes up with it then.
 */
export function activateForMenu(id: ID): void {
  const cut = cutNow()
  if (cut && !cut.held && cut.above.includes(id)) return
  activateLayer(id)
}

export function addLayer(where: 'above' | 'below'): void {
  runOr(where === 'above' ? 'layer.addAbove' : 'layer.addBelow', () => {
    const id = useDoc.getState().addLayer({ relativeTo: useUI.getState().activeLayerId, where })
    if (stands(id)) activateLayer(id)
  })
}

/** Makes the layer above / below the active one active. */
export function stepActiveLayer(direction: 'up' | 'down'): void {
  runOr(direction === 'up' ? 'layer.up' : 'layer.down', () => {
    const next = neighbourLayer(useDoc.getState().doc.layers, useUI.getState().activeLayerId, direction)
    if (next) activateLayer(next.id)
  })
}

/**
 * Makes the top or the bottom layer of the stack active. While a cut stands the top is the last layer of the
 * storey it is at: the layers above that storey are not on the stage (scene/stage/sheets/layerCut.ts).
 */
export function activateEndLayer(end: 'top' | 'bottom'): void {
  const { layers } = useDoc.getState().doc
  const cut = cutNow()
  const top = cut ? layers.find((l) => l.id === cut.top) : layers[layers.length - 1]
  const layer = end === 'top' ? top : layers[0]
  if (layer) activateLayer(layer.id)
}

/* ------------------------------------------------------------------- rename */

/** Starts editing a layer's name in its row. */
export function renameLayer(id: ID): void {
  activateLayer(id)
  runOr('layer.rename', () => useUI.getState().setRenamingLayer(id))
}

/** Stops editing a layer's name without changing it. */
export function endRename(id: ID): void {
  const ui = useUI.getState()
  if (ui.renamingLayerId === id) ui.setRenamingLayer(null)
}

/** Takes the typed name (an empty one keeps the old name) and stops editing. */
export function commitRename(id: ID, name: string): void {
  const next = nameTyped(name)
  const layer = layerById(useDoc.getState().doc, id)
  if (layer && next && next !== layer.name) useDoc.getState().updateLayer(id, { name: next })
  endRename(id)
}

/* ------------------------------------------------------- visibility and lock */

/**
 * Shows only this layer; asking again for the layer that is already on its own brings the others back.
 * Mirrors the `layer.solo` command: the visibility from before is kept in `useUI.soloRestore`.
 */
export function toggleSolo(id: ID): void {
  const before = soloedLayerId(useDoc.getState().doc.layers, useUI.getState().soloRestore)
  // Solo is not "Show only these": whatever the bar showed alone before, this layer was not asked for there.
  noteShownAlone(null)
  activateLayer(id)
  if (getCommand('layer.solo')) {
    runCommand('layer.solo')
    // The command toggles solo for the active layer. When a DIFFERENT layer was on its own, its first run
    // may only have brought everything back; run it once more so that this row ends up on its own.
    const after = useUI.getState()
    if (before !== null && before !== id && after.soloRestore === null) runCommand('layer.solo')
    return
  }
  const { doc, apply } = useDoc.getState()
  const plan = planSolo(doc.layers, useUI.getState().soloRestore, id)
  apply((d) => {
    for (const layer of d.layers) layer.visible = plan.visible[layer.id] ?? layer.visible
  })
  useUI.getState().setSoloRestore(plan.restore)
  pruneSelection()
}

/**
 * Shows or hides ONE layer by hand: the eye in a row, the eye and the menu of the layer's name tag on the stage
 * (./tagMenu.ts) and the layer's hotkey (`layer.toggleVisible`) all come here, so they end in the same place.
 * Whatever was selected on a layer that goes out of sight is let go: what cannot be seen must not be typed into,
 * restyled or duplicated.
 */
export function toggleLayerVisible(id: ID): void {
  const { doc, updateLayer } = useDoc.getState()
  const layer = layerById(doc, id)
  if (!layer) return
  // The eye of the layer that is on its own is the way out of solo. Hiding it instead would leave nothing
  // on the stage and the remembered visibility stranded.
  if (soloedLayerId(doc.layers, useUI.getState().soloRestore) === id) {
    toggleSolo(id)
    return
  }
  // Showing or hiding by hand ends "show only", of one layer or of the ticked ones: what was remembered no
  // longer describes "before" (the pane's note of which layers were asked for goes with it: ./ticks.ts).
  // Forgotten BEFORE the change, so that the change is not taken for part of it: undo and redo then bring back
  // the picture the person made, not the one from before the layers were alone (commands/solo.ts).
  forgetSolo()
  updateLayer(id, { visible: !layer.visible })
  pruneSelection()
}

/** The lock in a row. Locking lets go of whatever was selected on the layer: locked content does not respond. */
export function toggleLayerLocked(id: ID): void {
  const { doc, updateLayer } = useDoc.getState()
  const layer = layerById(doc, id)
  if (!layer) return
  updateLayer(id, { locked: !layer.locked })
  pruneSelection()
}

export function recolorLayer(id: ID, color: Color): void {
  const { doc, updateLayer } = useDoc.getState()
  const layer = layerById(doc, id)
  if (layer && layer.color.toLowerCase() !== color.toLowerCase()) updateLayer(id, { color })
}

/* ---------------------------------------------------------------- row menu */

export function duplicateLayer(id: ID): void {
  activateLayer(id)
  runOr('layer.duplicate', () => {
    const copy = useDoc.getState().duplicateLayer(id)
    if (copy) activateLayer(copy)
  })
}

/**
 * Deletes a layer and everything on it, at once. It is one undo step, and a toast says so (and how many
 * shapes went with the layer), because a whole layer can disappear from under a 2D view without a trace.
 */
export function deleteLayer(id: ID): void {
  const { doc } = useDoc.getState()
  const layer = layerById(doc, id)
  if (!layer) return
  if (doc.layers.length <= 1) {
    // Reached from the keyboard only (the menu greys the item out): say why nothing happened.
    useUI.getState().toast(LAST_LAYER_MESSAGE)
    return
  }
  const shapes = nodesOnLayer(doc, id).length
  const lastToast = useUI.getState().toasts.at(-1)?.id
  activateLayer(id)
  runOr('layer.delete', () => {
    const index = layerIndex(doc, id)
    const next = doc.layers[index - 1] ?? doc.layers[index + 1]
    const focus = useUI.getState().focusLayerIds
    const focused = focus.length > 0
    useDoc.getState().removeLayer(id)
    // Other layers are still in focus: the work stays with them (the store has moved the active layer there).
    if (focus.some((other) => other !== id)) return
    // Carry on with the neighbour rather than wherever the store fell back to, and stay focused, on that
    // neighbour, when the only layer in focus was the one that went.
    const after = useUI.getState()
    after.setActiveLayer(next.id)
    if (focused) after.setFocusLayers([next.id])
  })
  const ui = useUI.getState()
  // Say it once: only when the layer really went, and only when the command has not announced it itself.
  if (!layerById(useDoc.getState().doc, id) && ui.toasts.at(-1)?.id === lastToast) {
    ui.toast(deletedLayerMessage(layer.name, shapes, shortcutLabel('edit.undo')))
  }
}

/** Selects every shape on the layer, and the connectors that run between them. */
export function selectLayerContents(id: ID): void {
  activateLayer(id)
  runOr('select.layer', () => {
    const { doc } = useDoc.getState()
    const nodeIds = nodesOnLayer(doc, id).map((n) => n.id)
    const onLayer = new Set(nodeIds)
    const edgeIds = Object.values(doc.edges)
      .filter((e) => onLayer.has(e.source.nodeId) && onLayer.has(e.target.nodeId))
      .map((e) => e.id)
    useUI.getState().select({ nodeIds, edgeIds })
  })
}

/**
 * Moves the selected shapes onto this layer (in one undo step) and carries on working there. What stands in a
 * selected zone goes with it, as Shift+] and Shift+[ take it (commands/defs/layers.ts).
 */
export function moveSelectionTo(id: ID): void {
  const { doc, moveNodesToLayer } = useDoc.getState()
  const layer = layerById(doc, id)
  if (!layer) return
  const ids = movableToLayer(doc.nodes, doc.layers, takenToLayer(useUI.getState().selection.nodeIds), id)
  if (ids.length === 0) return
  moveNodesToLayer(ids, id)
  activateLayer(id)
  useUI.getState().toast(movedSelectionMessage(ids.length, layer.name))
}

/* ------------------------------------------------------------------ reorder */

/** Drops a dragged layer at a new place in the stack (bottom → top index). One undo step. */
export function moveLayerTo(id: ID, stackIndex: number): void {
  useDoc.getState().moveLayer(id, stackIndex)
}

/** Moves the active layer one place up or down the stack. */
export function nudgeActiveLayer(direction: 'up' | 'down'): void {
  runOr(direction === 'up' ? 'layer.reorderUp' : 'layer.reorderDown', () => {
    const { doc, moveLayer } = useDoc.getState()
    const id = useUI.getState().activeLayerId
    const index = layerIndex(doc, id)
    if (index >= 0) moveLayer(id, index + (direction === 'up' ? 1 : -1))
  })
}

/* ----------------------------------------------------------------- settings */

/** Sets the distance between layers. Wrap a drag in `beginSpread` / `endSpread` to make it one undo step. */
export function setSpread(spacing: number): void {
  const value = Math.max(0, Math.min(SPREAD_MAX, Math.round(spacing)))
  const { doc, updateSettings } = useDoc.getState()
  if (doc.settings.layerSpacing !== value) updateSettings({ layerSpacing: value })
}

export function beginSpread(): void {
  useDoc.getState().begin()
}

export function endSpread(): void {
  useDoc.getState().commit()
}

export function toggleSheets(): void {
  runOr('view.sheets', () => {
    const { doc, updateSettings } = useDoc.getState()
    updateSettings({ showLayerPlanes: !doc.settings.showLayerPlanes })
  })
}

/**
 * Puts an on / off setting where its switch was moved to: through the setting's toggle command when
 * there is one, so the switch, the hotkey and the palette share one implementation, and directly when
 * that did not get it there (no such command, or one that declined to run). A switch never stays behind.
 */
function settle(isOn: () => boolean, on: boolean, command: string, set: (on: boolean) => void): void {
  if (isOn() === on) return
  if (getCommand(command)) runCommand(command)
  if (isOn() !== on) set(on)
}

/* -------------------------------------------------------------------- focus */

/**
 * A plain click on a row: work on that layer. While layers are in focus, the click also moves the focus
 * to that layer alone, the way a click in a list of selected things selects just the one.
 */
export function pickLayer(id: ID): void {
  const ui = useUI.getState()
  // Also when it is the active layer already: a click on its row is the user asking for that layer, which
  // pins it, so the fade brings it back solid and leaves it so (ARCHITECTURE §4.9, rule 3).
  if (ui.activeLayerId !== id || ui.pinnedLayerId !== id) ui.setActiveLayer(id)
  const focus = ui.focusLayerIds
  if (focus.length > 0 && !(focus.length === 1 && focus[0] === id)) ui.setFocusLayers([id])
}

/**
 * "Add to the layers that stay bright" / "Dim this layer too" in a row's menu: brings that layer into focus beside the ones already
 * there, or takes it out again. The active layer is left alone; when it is no longer in focus the store moves
 * it to a layer that is. Taking the last layer out turns focus off. (A Cmd-click on a row did this once; it
 * ticks the row now.)
 */
export function toggleLayerFocus(id: ID): void {
  if (layerById(useDoc.getState().doc, id)) useUI.getState().toggleFocusLayer(id)
}

/**
 * The footer's Focus switch: on focuses on the ticked layers, or on the active layer when none is ticked; off
 * puts every layer back in view.
 */
export function setLayerFocus(on: boolean): void {
  settle(
    () => useUI.getState().focusLayerIds.length > 0,
    on,
    'layer.focus',
    (next) => {
      const ui = useUI.getState()
      const ticked = tickedIds()
      ui.setFocusLayers(next ? (ticked.length > 0 ? ticked : [ui.activeLayerId]) : [])
    },
  )
}

/** Focuses on one layer alone (whatever was in focus before, whatever is ticked) and makes it the one being worked on. */
export function focusOnLayer(id: ID): void {
  if (!layerById(useDoc.getState().doc, id)) return
  // With focus on, picking the row is all it takes; with focus off the row becomes active and focus goes to it.
  pickLayer(id)
  const ui = useUI.getState()
  if (ui.focusLayerIds.length > 0) return
  if (tickedIds().length === 0) {
    setLayerFocus(true)
    return
  }
  // Layers are ticked, and the switch would focus on those: this was asked of one row.
  ui.setFocusLayers([id])
  pruneSelection()
}

/** The footer's switch for fading layers as the 3D camera zooms down through them. */
export function setDive(on: boolean): void {
  settle(
    () => useUI.getState().dive,
    on,
    'view.dive',
    (next) => useUI.getState().setDive(next),
  )
}

/** The footer's switch for keeping the lower layers out of sight until the 3D camera has zoomed in to them. */
export function setReveal(on: boolean): void {
  settle(
    () => useUI.getState().reveal,
    on,
    'view.reveal',
    (next) => useUI.getState().setReveal(next),
  )
}
