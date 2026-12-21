import { storeySpan } from '../../../model/storey'
import type { ArchDocument, ID } from '../../../model/types'
import { getDoc, useDoc } from '../../../store/docStore'
import { layerOutOfFocus } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import type { UIState } from '../../../store/uiStore'
import { layersAboveCut, setLayerCut, setLayersAside } from '../../layerDive'
import { createHoldTracker } from './hold'
import type { PressEvent } from './hold'

/**
 * The cut: a press that is held on a layer shows ONLY that layer and the layers beneath it while it is
 * held, and the cut can be pinned, so that a person can move around in what it shows.
 *
 * With a cut at a layer, every layer of the storeys above it is not there, exactly as if its eye were closed (the
 * layers that stand beside it on its own storey stay, whichever of them the cut is at: model/storey.ts): its
 * sheet, its tab, its shapes, the work of a run on it, and of a connector that ends on it all but the line that
 * fades from a shape still shown (`scene/edges/layersAway.ts`). It is HELD for as long as
 * the button is down on a layer's name tab or its row (`useUI.layerCutHeldId`), and PINNED when it is kept
 * (`useUI.layerCutId`); the held one wins while it lasts and gives the pinned one back. It is a way of looking:
 * nothing is written to the document, nothing is put on the undo stack, no eye changes, and it is gone after a
 * reload.
 *
 * This file is what the stage's name tabs, the layers pane and the Layers commands share: where the cut is,
 * the press that becomes a hold, and what pins it and takes it away. How much of a layer is there is
 * `scene/layerDive.ts`'s to say (`followCut` tells it), so everything on the stage follows from there.
 */

type CutState = Pick<UIState, 'layerCutId' | 'layerCutHeldId'>

/**
 * The layer the cut is at right now: the one that is held, else the pinned one. Null with no cut, and when
 * that layer is not a layer of the diagram on the stage. Pure.
 */
export function cutLayerOf(ui: CutState, doc: Pick<ArchDocument, 'layers'>): ID | null {
  const id = ui.layerCutHeldId ?? ui.layerCutId
  return id !== null && doc.layers.some((l) => l.id === id) ? id : null
}

/** Where the cut stands, for whoever draws or says it. */
export interface CutNow {
  /** The layer the cut is at. */
  layerId: ID
  name: string
  /** It is being held (the button is down); else it is pinned. */
  held: boolean
  /** The layer the pinned cut is at, when that is another one than the layer being held: letting go gives it back. */
  pinnedBelow: string | null
  /** The layers the cut takes away, bottom → top. */
  above: ID[]
  /** How many layers beneath the cut are shown. */
  beneath: number
  /** The layer's own eye is closed: it stays closed under the cut, and only what is beneath or beside it is on the stage. */
  hidden: boolean
  /** The other layers of its storey that are shown, by their names, in the order of the stack. */
  mates: string[]
  /** The last layer of its storey in the stack: the topmost that the cut leaves. */
  top: ID
}

/** What a layer is called where it is named in one line: its name, or a stand-in for one that has none. */
export function nameOf(name: string): string {
  return name.replace(/\s+/g, ' ').trim() || 'Unnamed layer'
}

/** Where the cut stands in this state of the editor and this diagram, or null with no cut. Pure. */
export function cutIn(ui: CutState, doc: Pick<ArchDocument, 'layers'>): CutNow | null {
  const layerId = cutLayerOf(ui, doc)
  if (layerId === null) return null
  const index = doc.layers.findIndex((l) => l.id === layerId)
  const storey = storeySpan(doc.layers, index)
  const held = ui.layerCutHeldId === layerId
  const pinned = held && ui.layerCutId !== null && ui.layerCutId !== layerId ? doc.layers.find((l) => l.id === ui.layerCutId) : undefined
  return {
    layerId,
    name: nameOf(doc.layers[index].name),
    held,
    pinnedBelow: pinned ? nameOf(pinned.name) : null,
    above: layersAboveCut(doc, layerId),
    beneath: doc.layers.slice(0, storey.from).filter((l) => l.visible).length,
    hidden: !doc.layers[index].visible,
    mates: doc.layers.slice(storey.from, storey.to).filter((l) => l.id !== layerId && l.visible).map((l) => nameOf(l.name)),
    top: doc.layers[storey.to - 1].id,
  }
}

/** Where the cut stands now, or null. */
export function cutNow(): CutNow | null {
  return cutIn(useUI.getState(), getDoc())
}

/** True when the cut has taken this layer off the stage (it is above the layer the cut is at). */
export function isAboveCut(layerId: ID): boolean {
  return cutNow()?.above.includes(layerId) ?? false
}

/** Pins the cut at a layer: it stays until it is taken away. Nothing for a layer that is not in the stack. */
export function pinCut(layerId: ID): void {
  if (!getDoc().layers.some((l) => l.id === layerId)) return
  useUI.getState().setLayerCut(layerId)
}

/** Takes the pinned cut away. True when there was one. */
export function clearCut(): boolean {
  const ui = useUI.getState()
  if (ui.layerCutId === null) return false
  ui.setLayerCut(null)
  return true
}

/** Pins the cut at a layer, or takes it away when it is pinned there already (`layer.cut`, the pin of a row or a tab). */
export function toggleCut(layerId: ID): void {
  if (useUI.getState().layerCutId === layerId) clearCut()
  else pinCut(layerId)
}

/**
 * A layer that is above the pinned cut has become the place of work some other way than by asking for it in the
 * pane or with a key (a layer added above, a copy of a layer, shapes sent up): the cut goes up to it, so that
 * what was just made is on the stage. True when the cut moved.
 */
export function raiseCutTo(layerId: ID): boolean {
  const ui = useUI.getState()
  if (ui.layerCutId === null || ui.layerCutHeldId !== null) return false
  if (!layersAboveCut(getDoc(), ui.layerCutId).includes(layerId)) return false
  raised.push({ from: ui.layerCutId, to: layerId })
  moveCut(layerId)
  return true
}

/**
 * Where the pin stood each time it went up with the place of work, oldest first. A pin stays until it is taken
 * off: when the layer it went up to is gone again (the layer that was added is taken back by undo), the pin is
 * back where the person put it. Forgotten as soon as the person pins, moves or takes the cut away themselves.
 */
let raised: { from: ID; to: ID }[] = []
/** The cut is being moved by this file's own rules (up with the place of work, or back), not by the person. */
let movingCut = false

function moveCut(layerId: ID | null): void {
  movingCut = true
  try {
    useUI.getState().setLayerCut(layerId)
  } finally {
    movingCut = false
  }
}

/** The layer a pin whose own layer is gone goes back to: the last place it was raised from that is still there. */
function pinBefore(gone: ID, layers: readonly { id: ID }[]): ID | null {
  let at: ID = gone
  for (let last = raised.at(-1); last && last.to === at; last = raised.at(-1)) {
    raised.pop()
    at = last.from
    if (layers.some((l) => l.id === at)) return at
  }
  return null
}

/* ------------------------------------------------------------------ the hold */

/** A pin on the screen says so with this attribute: letting go of a held layer on one keeps the cut. */
export const PIN_ATTRIBUTE = 'data-layer-pin'

/** Whether a point of the window (client pixels) is on a pin. */
function pointOnPin(x: number, y: number): boolean {
  if (typeof document === 'undefined' || typeof document.elementsFromPoint !== 'function') return false
  return document.elementsFromPoint(x, y).some((el) => el.closest(`[${PIN_ATTRIBUTE}]`) !== null)
}

/** When a hold last pinned the cut by being let go on a pin, on the clock of `performance.now()`. */
let pinnedByHoldAt = Number.NEGATIVE_INFINITY

/**
 * True for a moment after a hold was let go on a pin. The pin is a button, and where the button went down
 * elsewhere the browser sends it no click; this is for the one case in which it might (the press began on the
 * pin's own row and a browser retargets the click), so that the cut just pinned is not taken away by it.
 */
export function justPinnedByHold(): boolean {
  return performance.now() - pinnedByHoldAt < 400
}

/** The hold begins: the cut is at the layer, and the layer becomes the active one, as a click makes it. */
export function beginHold(layerId: ID): void {
  const doc = getDoc()
  if (!doc.layers.some((l) => l.id === layerId)) return
  const ui = useUI.getState()
  // The cut first: a layer above a pinned cut that became active before it was held would take the pin with it.
  ui.holdLayerCut(layerId)
  if (ui.activeLayerId !== layerId) ui.setActiveLayer(layerId)
  if (layerOutOfFocus(ui, layerId)) ui.setFocusLayers([layerId])
}

/** The hold is over. Kept (`pin`), the cut stays where it is; else the pinned cut, if there is one, is back. */
export function endHold(layerId: ID, pin: boolean): void {
  const ui = useUI.getState()
  if (pin && ui.layerCutHeldId === layerId) {
    pinnedByHoldAt = performance.now()
    ui.setLayerCut(layerId)
  }
  ui.holdLayerCut(null)
}

/** What the press that is being watched asked to be told when its hold begins. */
let onBegin: (() => void) | null = null
/** Takes the listeners of the press that is being watched off the window. */
let unwatch: (() => void) | null = null

const tracker = createHoldTracker<ID>({
  begin: (layerId) => {
    beginHold(layerId)
    onBegin?.()
  },
  end: (layerId, at) => endHold(layerId, at !== null && pointOnPin(at.x, at.y)),
})

/** The layer that is being held right now, if any. */
export function heldLayer(): ID | null {
  return tracker.held()
}

/**
 * Watches a press on a layer (its name tab on the stage, the name or the body of its row in the pane), from its
 * pointer-down event to the end. Before the hold begins nothing is done and nothing is stopped: the press is
 * what it was. When it begins, `onHold` is called (a row lets go of the drag it was about to start). The rest
 * is followed on the window, so the pointer can go anywhere: let go on a pin and the cut stays; let go
 * elsewhere, lose the pointer or the window, or press Escape, and it ends.
 *
 * Returns a function that says, once the press has ended, whether it was a hold: such a press is no click.
 */
export function followLayerPress(down: PressEvent, layerId: ID, onHold?: () => void): () => boolean {
  unwatch?.()
  let wasHold = false
  if (!tracker.down(down, layerId)) return () => false
  onBegin = () => {
    wasHold = true
    onHold?.()
  }
  const move = (e: PointerEvent) => tracker.move(e)
  const up = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    tracker.up(e)
    stop()
  }
  const lost = (e: PointerEvent) => {
    if (e.pointerId !== down.pointerId) return
    tracker.cancel()
    stop()
  }
  const blur = () => {
    tracker.cancel()
    stop()
  }
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || tracker.held() === null) return
    // Escape belongs to the hold: it must not also put a tool down or clear the selection.
    e.preventDefault()
    e.stopPropagation()
    tracker.cancel()
    stop()
  }
  const stop = () => {
    window.removeEventListener('pointermove', move, true)
    window.removeEventListener('pointerup', up, true)
    window.removeEventListener('pointercancel', lost, true)
    window.removeEventListener('blur', blur)
    window.removeEventListener('keydown', key, true)
    onBegin = null
    unwatch = null
  }
  window.addEventListener('pointermove', move, true)
  window.addEventListener('pointerup', up, true)
  window.addEventListener('pointercancel', lost, true)
  window.addEventListener('blur', blur)
  window.addEventListener('keydown', key, true)
  unwatch = () => {
    tracker.cancel()
    stop()
  }
  return () => wasHold
}

/* ------------------------------------------------------------- kept valid */

/** The diagram on the stage among all documents. */
function stageKey(doc: ArchDocument): string {
  return `${doc.id}/${doc.openDiagramId ?? ''}`
}

/**
 * The cut is of the diagram it was made on: another document or another diagram on the stage has none, and a
 * cut whose layer is gone (deleted, merged away, taken back by undo) is over, unless the pin had gone up to that
 * layer by itself (`raiseCutTo`): then it is back where the person put it.
 */
useDoc.subscribe((state, prev) => {
  if (state.doc === prev.doc) return
  const ui = useUI.getState()
  if (ui.layerCutId === null && ui.layerCutHeldId === null) return
  const other = stageKey(state.doc) !== stageKey(prev.doc)
  const there = (id: ID | null) => id === null || (!other && state.doc.layers.some((l) => l.id === id))
  if (!there(ui.layerCutHeldId)) {
    unwatch?.()
    useUI.getState().holdLayerCut(null)
  }
  if (!there(ui.layerCutId)) moveCut(other || ui.layerCutId === null ? null : pinBefore(ui.layerCutId, state.doc.layers))
  if (other) raised = []
})

/**
 * The layer that is worked on is on the stage. A click on a row above the cut and the layer keys are refused
 * where they are made (the pane, `layer.up`); whatever else makes such a layer the active one (a layer added
 * above, a copy of a layer, shapes sent up, an operation of the agent) takes the pinned cut up with it.
 */
useUI.subscribe((state, prev) => {
  // A pin the person set, moved or took away themselves is where it is: nothing is given back later.
  if (state.layerCutId !== prev.layerCutId && !movingCut) raised = []
  if (state.activeLayerId !== prev.activeLayerId) raiseCutTo(state.activeLayerId)
})

/* ------------------------------------------------------- told to the stage */

/**
 * Tells the dive where the cut is, now and each time it changes, and asks for a frame so that the layers start
 * to go or to come back at once. The stage calls it once (`LayerSheets`); returns the call that stops it.
 */
export function followCut(redraw: () => void): () => void {
  const tell = () => {
    const doc = getDoc()
    setLayerCut(doc, cutLayerOf(useUI.getState(), doc))
    setLayersAside(doc, useUI.getState().asideLayerIds)
    redraw()
  }
  tell()
  const stopUI = useUI.subscribe((state, prev) => {
    if (state.layerCutId !== prev.layerCutId || state.layerCutHeldId !== prev.layerCutHeldId || state.asideLayerIds !== prev.asideLayerIds) tell()
  })
  // A cut that names a layer of another diagram is none: when the stack changes, the dive hears it again.
  const stopDoc = useDoc.subscribe((state, prev) => {
    if (state.doc.layers !== prev.doc.layers) tell()
  })
  return () => {
    stopUI()
    stopDoc()
    setLayerCut(getDoc(), null)
    setLayersAside(getDoc(), [])
  }
}
