import type { ArchDocument, ID, Layer, Selection } from '../../../model/types'
import { getDoc, useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { wallClock } from './wallClock'

/**
 * The moment a layer becomes the one in hand, and the pulse of its sheet.
 *
 * ONE MOMENT, TOLD ONCE: "another layer of the same stack has just become the one in hand" (`becameInHand`).
 * `followActiveLayer` hears of it from the store and, when the act that did it is over, tells whoever listens
 * (`onLayerInHand`): the pulse of the layer's sheet (here), the step back of the other layers in the flat view
 * (./stepBack.ts, started by scene/LayerSheets.tsx) and the layer's words on the page (src/ui/layerSign).
 * Nobody else follows `activeLayerId` for it.
 *
 * The pulse: once, about a third of a second, so that the eye sees which sheet changed (a click on its tab or
 * its row, `[` and `]`, selecting something on it). The rule and the curve are pure; the one pulse that is
 * running is kept here and read by the sheet in its frame callback (stage/sheets/LayerSheet.tsx), which keeps
 * frames coming while it lasts.
 */

/** How long the pulse lasts, in milliseconds. */
export const PULSE_MS = 340

/** The share of the pulse spent rising: it is up fast and settles slowly. */
const RISE = 0.25

function smooth(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

/** How strong the pulse is `elapsed` milliseconds after it began: 0, up to 1 a quarter of the way in, back to 0. Pure. */
export function pulseStrength(elapsed: number, length: number = PULSE_MS): number {
  if (!(elapsed >= 0) || elapsed >= length) return 0
  const t = elapsed / length
  return t < RISE ? smooth(t / RISE) : 1 - smooth((t - RISE) / (1 - RISE))
}

/** A stack of layers, as far as this rule reads it. */
type Stack = readonly Pick<Layer, 'id'>[]

export interface ActiveChange {
  /** The layers of the diagram on the stage: as the change found them, and as they are now. */
  before: Stack
  layers: Stack
  /** The layer that was the active one, and the one that is now. */
  from: ID
  to: ID
  /** A picture or a clip is being made, or the stage is being presented: every sheet is drawn alike. */
  exporting: boolean
  /** The person asked for reduced motion. */
  reducedMotion: boolean
}

/**
 * Whether another layer of the same stack has just become the one in hand. Pure. Not when the same layer is
 * made active again, not when the stack itself is another (a document or a diagram that has just come onto the
 * stage has no layer that "became" active), and never while a picture or a clip is made or the stage is
 * presented.
 *
 * The same stack: the layer that was in hand is still of it; or that layer WENT AWAY with the change (it was
 * deleted, or the step that made it was taken back) and the one in hand now was of the stack already.
 */
export function becameInHand(change: Omit<ActiveChange, 'reducedMotion'>): boolean {
  if (change.exporting || change.from === change.to) return false
  const of = (stack: Stack, id: ID) => stack.some((layer) => layer.id === id)
  if (!of(change.layers, change.to)) return false
  return of(change.layers, change.from) || (of(change.before, change.from) && of(change.before, change.to))
}

/**
 * Whether a change of the active layer is marked by a pulse of its sheet. Pure. It is when the layer became the
 * one in hand (`becameInHand`), and never for a person who asked for reduced motion.
 */
export function pulses(change: ActiveChange): boolean {
  return becameInHand(change) && !change.reducedMotion
}

/** What `followedSelection` and `askedFor` read of the act that made a layer the one in hand, once it is over. */
export interface ActThen {
  /** The layers and the shapes of the diagram on the stage, as the act found them and as it left them. */
  before: { layers: Stack; nodes: ArchDocument['nodes'] }
  after: { layers: Stack; nodes: ArchDocument['nodes'] }
  /** The shapes that are selected, in the order they were selected. */
  selected: readonly ID[]
  /** They were selected in that act, before it made the layer the one in hand or after. */
  selectedInAct: boolean
  /** A press on the stage was being heard in that act: from when it went down until it was let go. */
  onAPress: boolean
  /** The layer that has just become the one in hand. */
  to: ID
}

/**
 * Whether the layer in hand FOLLOWED THE SELECTION there (a press or a drag on a shape of another layer, a
 * marquee, Tab's walk across the layers, a shape added on another layer, the walk to a finding, shapes moved to
 * another layer). Pure. It followed when the act itself brought the selection and the layer together, in one of
 * two ways:
 *
 * - THE ACT SELECTED, OR IT WAS THE STAGE'S OWN: it selected (before it made the layer the one in hand, or
 *   after), or a press on the stage was being heard (a press on a shape that was selected already selects
 *   nothing anew; a sweep selects while it is drawn and its layer follows when it is let go), and a shape of
 *   the selection stands on that layer.
 * - THE ACT MOVED THE SELECTION THERE: a selected shape that stood on another layer stands on that layer now
 *   (Shift+] and Shift+[, the layers' menu, the inspector: the shapes take the layer in hand with them).
 *
 * An act about layers selects nothing, presses no shape and moves none. So the keys that go to the layer of a
 * shape selected before are an act about layers, however that selection was made ("Select all", a sweep, a
 * shape taken off it) and whether it stands on that layer whole or in part.
 */
export function followedSelection(then: ActThen): boolean {
  const standsThere = (id: ID) => then.after.nodes[id]?.layerId === then.to
  if (then.selectedInAct || then.onAPress) return then.selected.some(standsThere)
  const stoodElsewhere = (id: ID) => (then.before.nodes[id]?.layerId ?? then.to) !== then.to
  return then.selected.some((id) => standsThere(id) && stoodElsewhere(id))
}

/**
 * Whether the layer in hand was ASKED FOR by an act about layers (`[` and `]`, "Go to the layer above" and
 * "below", a row or a tab of the pane, a new layer): the one case in which the other layers step back. Pure.
 * Not when the layer followed the selection there (`followedSelection`), and not when a layer WENT AWAY with
 * the act (deleted, merged into another, or the step that made it taken back): nobody asked for the layer that
 * work carries on with.
 */
export function askedFor(then: ActThen): boolean {
  const stillThere = (layer: Stack[number]) => then.after.layers.some((other) => other.id === layer.id)
  return then.before.layers.every(stillThere) && !followedSelection(then)
}

/**
 * Hears the presses on the stage's canvas, each from when it goes down until it has been let go: the stage
 * answers the press, the drag and the release each before the browser's next task, and the release wherever
 * the pointer is by then. Returns whether one is being heard right now, and the call that stops it.
 */
function hearPresses(): { onAPress: () => boolean; stop: () => void } {
  if (typeof window === 'undefined') return { onAPress: () => false, stop: () => {} }
  let heard = false
  let letGo: ReturnType<typeof setTimeout> | undefined
  const press = (event: Event) => {
    clearTimeout(letGo)
    heard = event.target instanceof HTMLCanvasElement
  }
  const release = () => {
    letGo = setTimeout(() => (heard = false), 0)
  }
  const hears = [['pointerdown', press], ['pointerup', release], ['pointercancel', release]] as const
  for (const [type, hear] of hears) window.addEventListener(type, hear, true)
  return {
    onAPress: () => heard,
    stop: () => {
      for (const [type, hear] of hears) window.removeEventListener(type, hear, true)
    },
  }
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The pulse that is running, if any: whose it is and when it began. */
let running: { layerId: ID; at: number } | null = null

/** Begins the pulse of a layer's sheet (the one before it, if it was still running, is over). */
export function startPulse(layerId: ID, now: number = wallClock()): void {
  running = { layerId, at: now }
}

/** How strong the pulse of this layer's sheet is right now: 0 when it has none. Cheap: call it every frame. */
export function pulseOf(layerId: ID, now: number = wallClock()): number {
  if (!running || running.layerId !== layerId) return 0
  const strength = pulseStrength(now - running.at)
  if (now - running.at >= PULSE_MS) running = null
  return strength
}

/** Ends whatever pulse is running, at once. */
export function stopPulse(): void {
  running = null
}

/** The moment a layer became the one in hand, as it is told to whoever listens (`onLayerInHand`). */
export interface LayerInHand {
  layerId: ID
  /** An act about layers asked for it (`askedFor`); else it followed the selection, or a layer went away. */
  askedFor: boolean
  /** The person asked for reduced motion. */
  reducedMotion: boolean
}

const listeners = new Set<(moment: LayerInHand) => void>()

/**
 * Hears of every moment a layer becomes the one in hand, for as long as the stage follows the active layer
 * (`followActiveLayer`). Returns the call that stops listening.
 */
export function onLayerInHand(listener: (moment: LayerInHand) => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** An act that changed the document, as it is told to whoever listens (`onActOver`): the document as it found it and as it left it. */
export interface ActOver {
  before: ArchDocument
  after: ArchDocument
}

const actListeners = new Set<(act: ActOver) => void>()

/**
 * Hears of every act that changed the document, once, when it is over and as a whole (a command of three writes
 * is one act; so are an Undo, a Redo and a document that a script's change puts on the stage), for as long as
 * the stage follows the active layer (`followActiveLayer`). It is told before the moment of a layer in hand
 * that the same act made. Returns the call that stops listening.
 */
export function onActOver(listener: (act: ActOver) => void): () => void {
  actListeners.add(listener)
  return () => {
    actListeners.delete(listener)
  }
}

/**
 * Follows the active layer: when an act has made another layer of the stack the one in hand, its sheet pulses,
 * the listeners of that moment are told, and `redraw` is called so that the first frame of it is drawn. Returns
 * the call that stops following.
 *
 * The moment is told WHEN THE ACT IS OVER (the microtask after a store first heard of it), of the act as a
 * whole: from the document, the selection and the layer in hand as it found them to how it left them. Some acts
 * make the layer the one in hand before they select the shape it follows ("Add connected shape on the layer
 * above", the walk to a finding), some move shapes before the layer follows them, and deleting the layer in
 * hand goes by the store's fallback to the neighbour that work carries on with: what happened can only be said
 * of the whole act. So it is told once however often the act changed the layer, and not at all of an act that
 * ends on the layer it began on.
 */
export function followActiveLayer(redraw: () => void): () => void {
  /**
   * The act under way: the selection and the layer in hand as it found them, and the layer that was in hand
   * before its latest change of layer. Null between acts.
   */
  let act: { selection: Selection; began: ID; from: ID } | null = null
  /**
   * The document as the last act left it, which is how the next one finds it. Kept, not read from the store when
   * an act begins: the store may have changed the layer in hand for a change of the document (a layer that went
   * away) before this follower hears of either.
   */
  let found = getDoc()
  let following = true
  const presses = hearPresses()

  const actIsOver = () => {
    const over = act
    const before = found
    const doc = getDoc()
    act = null
    found = doc
    if (following && doc !== before) for (const listener of [...actListeners]) listener({ before, after: doc })
    const state = useUI.getState()
    const to = state.activeLayerId
    if (!following || !over || to === over.began) return
    const now = { layers: doc.layers, to, exporting: state.exporting || state.presenting, reducedMotion: prefersReducedMotion() }
    // The sheet pulses for what it always pulsed for, in 3D and in Basic: the act's last change of layer, between
    // two layers of the stack as it stands. The moment is of the whole act, a layer that went away with it too.
    const pulsed = pulses({ ...now, before: doc.layers, from: over.from })
    if (pulsed) startPulse(to)
    const became = becameInHand({ ...now, before: before.layers, from: over.began })
    if (became) {
      const then: ActThen = {
        before,
        after: doc,
        selected: state.selection.nodeIds,
        selectedInAct: state.selection !== over.selection,
        onAPress: presses.onAPress(),
        to,
      }
      const moment: LayerInHand = { layerId: to, askedFor: askedFor(then), reducedMotion: now.reducedMotion }
      for (const listener of [...listeners]) listener(moment)
    }
    if (pulsed || became) redraw()
  }

  /** An act begins with the first thing this follower hears of it, from either store. */
  const begin = (ui: { selection: Selection; activeLayerId: ID }) => {
    act = { selection: ui.selection, began: ui.activeLayerId, from: ui.activeLayerId }
    queueMicrotask(actIsOver)
  }
  const stopFollowingShapes = useDoc.subscribe((state, prev) => {
    if (!act && state.doc !== prev.doc) begin(useUI.getState())
  })
  const stopFollowing = useUI.subscribe((state, prev) => {
    const layerChanged = state.activeLayerId !== prev.activeLayerId
    if (!layerChanged && state.selection === prev.selection) return
    if (!act) begin(prev)
    else if (layerChanged) act.from = prev.activeLayerId
  })
  return () => {
    following = false
    stopFollowingShapes()
    stopFollowing()
    presses.stop()
  }
}
