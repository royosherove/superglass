import type { Raycaster } from 'three'
import type { ID } from '../../../model/types'
import { getDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import type { UIState } from '../../../store/uiStore'
import { takeLayerInHand } from '../../../ui/layers/keyTakes'
import { toggleLayerVisible } from '../../../ui/layers/layerOps'
import { isLayerUnrevealed } from '../../layerDive'

/**
 * Clicking a layer's name tab on the stage makes that layer the active one (docs/ARCHITECTURE.md §4.2).
 * The rules of that click, kept apart from the drawing so they can be tested: when a tab reacts at all, how
 * forgiving its edges are, and what the click does.
 */

/** A tab is a small target, smaller still when it lies flat and is seen at an angle: its edges forgive this many screen pixels. */
export const HIT_SLOP = 8
/** A press that travels further than this before it is released was a drag, not a click (CSS pixels). */
export const CLICK_SLOP = 5

let underPointer: ID | null = null

/** The tab the pointer is on says so here, and takes it back when the pointer leaves (or the tab goes away). */
export function setTabUnderPointer(layerId: ID, over: boolean): void {
  if (over) underPointer = layerId
  else if (underPointer === layerId) underPointer = null
}

/**
 * The layer whose name tab the pointer is on, if any. A zoom-in that starts there is a closer look at that
 * layer (docs/ARCHITECTURE.md §4.9, rule 4).
 */
export function tabUnderPointer(): ID | null {
  return underPointer
}

/** The press of the other button that is on a tab now: each press is a note of its own. */
let menuPress: { layerId: ID } | null = null

/**
 * A press of the other button on a tab asks for that layer's own menu, and the tab says so here as the press
 * lands. The stage opens a menu when such a press is let go where it went down, and asks whose it is
 * (`takeMenuPress`). The camera takes the same press for its drag and the tab lets go of the pointer for it,
 * so by the time the button comes up `tabUnderPointer` would not say it.
 *
 * The note lasts as long as the press and no longer: a menu that is asked for later, by a key, is not this
 * tab's. The stage opens its menu in the turn after the button has come up (overlay/StageContextMenu.tsx), so
 * the note goes in the turn after that one; a press that became the camera's drag opens no menu and is
 * forgotten the same way, and the next press anywhere forgets it whatever became of this one. What is forgotten
 * is this press, never a later one: a press that ended without its button coming up leaves a listener behind.
 */
export function noteMenuPress(layerId: ID): void {
  const press = { layerId }
  menuPress = press
  const forget = () => {
    if (menuPress === press) menuPress = null
  }
  window.addEventListener('pointerup', () => window.setTimeout(forget, 0), { capture: true, once: true })
  window.addEventListener('pointerdown', forget, { capture: true, once: true })
}

/**
 * The layer whose tab the other button went down on, for the menu that press opens; null when on none. Answered
 * once: the press has had its menu then.
 */
export function takeMenuPress(): ID | null {
  const layerId = menuPress?.layerId ?? null
  menuPress = null
  return layerId
}

const plates = new Map<ID, (raycaster: Raycaster) => boolean>()

/**
 * A tab says how to tell whether a ray lands on its plate itself, its forgiving edges left out. Returns the
 * call that takes it back.
 */
export function registerPlate(layerId: ID, covers: (raycaster: Raycaster) => boolean): () => void {
  plates.set(layerId, covers)
  return () => {
    if (plates.get(layerId) === covers) plates.delete(layerId)
  }
}

/**
 * Whether a ray lands on the plate of a tab other than this layer's. Where tabs lie close together (the stack
 * seen from above) the forgiving edge of one reaches over the next: a press on a name belongs to that name,
 * not to the neighbour whose edge it is near.
 */
export function onAnotherPlate(layerId: ID, raycaster: Raycaster): boolean {
  for (const [id, covers] of plates) {
    if (id !== layerId && covers(raycaster)) return true
  }
  return false
}

/** The parts of the editor's state that decide whether name tabs react to the pointer. */
export type TabScope = Pick<UIState, 'tool' | 'panHeld' | 'gesture' | 'exporting' | 'presenting' | 'diagramTransition'>

/**
 * Whether name tabs take the pointer right now. They do while the pointer is free to select things; they step
 * aside for an armed shape (the click drops it), for the Hand tool and Space (the press pans), and for
 * whatever gesture or transition is already under way. In front of a room they take none: a press on a name
 * changes the layer in hand, and while presenting the pointer changes nothing (the tab's eye and pin are not
 * drawn then either: ./TabEye.tsx, ./TabPin.tsx).
 */
export function tabsRespond(scope: TabScope): boolean {
  if (scope.exporting || scope.presenting || scope.panHeld || scope.gesture !== null || scope.diagramTransition !== null) return false
  return scope.tool === 'select' || scope.tool === 'connect'
}

/**
 * Whether one layer's tab takes the pointer in this frame: its sheet must be showing (`flat` is 1 in the 2D
 * view, where tabs are hidden) and the tab must be drawn, which that of a layer not yet revealed is not.
 *
 * The tab of a layer the camera has dived through does respond, although nothing else on a ghost does: it is
 * drawn (faintly), and clicking it is how the layer is brought back from the stage itself, as clicking its row
 * in the layers panel does (docs/ARCHITECTURE.md §4.9, rule 3: the layer made active on purpose is solid).
 */
export function tabResponds(layerId: ID, flat: number): boolean {
  return flat < 0.5 && !isLayerUnrevealed(layerId) && tabsRespond(useUI.getState())
}

/**
 * How far past its edge a tab still counts as hit, in tab units, where one tab unit covers `pixelsPerUnit`
 * screen pixels in that direction. Never more than `limit`: a tab seen edge-on does not swallow its surroundings.
 */
export function hitReach(pixelsPerUnit: number, limit: number): number {
  return Math.min(HIT_SLOP / Math.max(pixelsPerUnit, 1e-6), limit)
}

/** Whether a point on the tab's plane is on the tab (origin at its south-west corner), give or take the reach. */
export function onTab(x: number, y: number, width: number, height: number, reachX: number, reachY: number): boolean {
  return x >= -reachX && x <= width + reachX && y >= -reachY && y <= height + reachY
}

/**
 * The click itself: the layer becomes the active one. While layers are in focus, focus moves to it as well,
 * exactly as a plain click on the layer in the layers panel does; otherwise the layer everything is drawn on
 * would be one that ignores the pointer.
 *
 * The tab of a hidden layer is all the stage shows of it, and the way back to it: the click shows the layer
 * first, as its eye does (one undo step, by the pane's own function), so that the layer that comes in hand is
 * one that is there to work on.
 */
export function showAndActivate(layerId: ID): void {
  const layer = getDoc().layers.find((l) => l.id === layerId)
  if (!layer) return
  if (!layer.visible) toggleLayerVisible(layerId)
  const ui = useUI.getState()
  ui.setActiveLayer(layerId)
  if (ui.focusLayerIds.length > 0 && !ui.focusLayerIds.includes(layerId)) ui.setFocusLayers([layerId])
  // In hand for Backspace and Delete, until anything else happens (ui/layers/keyTakes.ts).
  takeLayerInHand(layerId)
}
