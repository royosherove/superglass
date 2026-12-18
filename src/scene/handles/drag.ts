import type { ThreeEvent } from '@react-three/fiber'
import { IS_MAC } from '../../commands/registry'
import type { CameraPose } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { GestureKind } from '../../store/uiStore'
import { bridge } from '../bridge'
import { interaction } from '../interaction'
import { backAtPress } from '../interaction/pointer'
import { setDragCursor } from './cursor'
import { useHandleState } from './handleStore'
import { refreshHoverSoon } from './hover'
import { DRAG_THRESHOLD } from './metrics'

/**
 * One drag of one handle, from press to release.
 *
 * Every handle hands its behaviour to `beginHandleDrag` and this file does the bookkeeping they all share:
 * claiming the press, silencing the camera, turning the whole drag into a single undo step, cancelling on
 * Escape, and always putting everything back however the drag ends.
 *
 * Another drawing that opens on the stage ends it there: what was held belongs to the drawing that left, and
 * nothing of it is written into the one that opened.
 *
 * On a touch screen the camera is silenced only once the finger drags the handle: a second finger that lands
 * before that makes it a pinch, the handle lets go and the camera zooms (as for a finger on a shape, see the
 * interaction module).
 *
 * The drag runs on window listeners, not on the handle's own events, so it keeps working when the pointer leaves
 * the handle (or the canvas) and when the handle is redrawn or replaced under it.
 */

/** Where the pointer is and which modifier keys are down. */
export interface DragInput {
  clientX: number
  clientY: number
  shift: boolean
  alt: boolean
  /** ⌘ on macOS, Ctrl elsewhere. */
  mod: boolean
  /** Whether the pointer is where it pressed, within the slop of a press on a handle: a handle that moves shapes has then moved nothing. */
  back: boolean
}

export type DragOutcome = 'commit' | 'cancel'

export interface DragSpec {
  /** Id of the handle (see handleStore.ts), so it can be drawn as in use. */
  handleId: string
  /** What the status bar and the other bars are told is going on. */
  gesture: GestureKind
  cursor: string
  /**
   * Applies the document change for where the pointer is now. Called for every pointer move and whenever a
   * modifier key goes down or up, so it must work from the state captured at the start, not accumulate.
   */
  update: (input: DragInput) => void
  /** Runs first when a drag that has travelled ends, however it ends: before its undo step is closed or taken back. */
  ending?: () => void
  /**
   * Decides whether the change stays (default) or the document goes back to how it was. Asked when the press is let
   * go and, where `releasesAtLostWindow` is set, when the window loses focus.
   */
  release?: (input: DragInput) => DragOutcome
  /** A window that loses focus in the middle of the drag ends it as letting go there does. Without it the change stays, unasked. */
  releasesAtLostWindow?: true
  /** Runs last, however the drag ended (released, cancelled, interrupted). */
  done?: () => void
  /** The press was let go without having travelled: a click on the handle. Runs after `done`. */
  tap?: () => void
}

interface Session {
  spec: DragSpec
  pointerId: number
  downX: number
  downY: number
  /** How far the pointer may wander and still count as a click. */
  threshold: number
  /** False until the pointer has travelled past the threshold: a click on a handle must change nothing. */
  started: boolean
  /**
   * True once this press has switched the camera's input off. A mouse or a pen does at the press. A finger only
   * when it starts to drag: until then it may be the first finger of a pinch, which belongs to the camera.
   */
  cameraHeld: boolean
  /**
   * Where the camera was when a finger landed on the handle. The camera goes on listening to that finger until
   * it drags, and pans by its first few pixels meanwhile: when the drag starts it is put back here.
   */
  restPose: CameraPose | null
  last: DragInput
}

let session: Session | null = null
/** Stops hearing the store: laid and taken off with the window listeners of the session. */
let offStore: (() => void) | null = null

const MODIFIER_KEYS = new Set(['Shift', 'Alt', 'Meta', 'Control', 'AltGraph', 'CapsLock'])

/** Where the pointer is and which keys are down, held against the press of the drag. */
function inputFrom(
  e: { clientX: number; clientY: number; shiftKey: boolean; altKey: boolean; metaKey: boolean; ctrlKey: boolean },
  press: Pick<Session, 'downX' | 'downY' | 'threshold'>,
): DragInput {
  return {
    clientX: e.clientX,
    clientY: e.clientY,
    shift: e.shiftKey,
    alt: e.altKey,
    mod: IS_MAC ? e.metaKey : e.ctrlKey,
    back: backAtPress({ clientX: press.downX, clientY: press.downY }, e, press.threshold),
  }
}

function listen(on: boolean): void {
  // Capture phase: the drag must hear these even if something on the way down stops them, and its key handler
  // must run before the app's shortcut dispatcher (a bubble-phase listener on the window).
  const captured: Array<[string, EventListener]> = [
    ['pointerdown', onPointerDown as EventListener],
    ['pointermove', onPointerMove as EventListener],
    ['pointerup', onPointerUp as EventListener],
    ['pointercancel', onPointerCancel as EventListener],
    ['keydown', onKeyDown as EventListener],
    ['keyup', onKeyUp as EventListener],
  ]
  for (const [type, handler] of captured) {
    if (on) window.addEventListener(type, handler, true)
    else window.removeEventListener(type, handler, true)
  }
  // Not captured: a captured `blur` would also fire for every field that loses focus inside the page.
  if (on) window.addEventListener('blur', onBlur)
  else window.removeEventListener('blur', onBlur)
  offStore?.()
  offStore = on ? useDoc.subscribe((state, prev) => onDrawing(state.doc.id, prev.doc.id)) : null
}

/** Keeps the camera out of the drag: switched off once, and switched back on by `finish` only if it was. */
function holdCamera(s: Session): void {
  if (s.cameraHeld) return
  s.cameraHeld = true
  bridge.camera?.setInputEnabled(false)
}

function start(s: Session): void {
  s.started = true
  holdCamera(s)
  // The finger turned out to be dragging the handle, not the view: the view goes back to where it was.
  if (s.restPose) void bridge.camera?.setPose(s.restPose, { animate: false })
  useDoc.getState().begin()
  useUI.getState().setGesture(s.spec.gesture)
  useHandleState.setState({ dragging: true })
  setDragCursor(s.spec.cursor)
}

type Ending = DragOutcome | 'interrupted'

function finish(s: Session, how: Ending): void {
  if (session !== s) return
  session = null
  listen(false)
  if (s.started) {
    s.spec.ending?.()
    const doc = useDoc.getState()
    // 'interrupted': someone else already closed the undo step (undo, another drawing on the stage); leave history alone.
    if (how === 'commit') doc.commit()
    else if (how === 'cancel') doc.cancel()
    if (useUI.getState().gesture === s.spec.gesture) useUI.getState().setGesture(null)
  }
  if (s.cameraHeld) bridge.camera?.setInputEnabled(true)
  setDragCursor(null)
  useHandleState.setState({ pressed: null, dragging: false })
  s.spec.done?.()
  // The handle may have come to rest under the pointer, or may only just have appeared there (a click on the
  // end of a connector that was not selected): it is lit without waiting for the pointer to move.
  refreshHoverSoon()
}

function apply(s: Session): void {
  if (!useDoc.getState().inGesture()) {
    finish(s, 'interrupted')
    return
  }
  try {
    s.spec.update(s.last)
  } catch (error) {
    // A handle that throws must not leave the app stuck mid-drag with the camera frozen.
    finish(s, 'cancel')
    throw error
  }
}

/** Ends a drag that has travelled by the word of its handle. Where the undo step was closed under it, the handle is asked nothing. */
function endAsReleased(s: Session): void {
  apply(s)
  if (session !== s) return
  finish(s, s.spec.release ? s.spec.release(s.last) : 'commit')
}

function onPointerDown(e: PointerEvent): void {
  const s = session
  // A second finger before the first has started to drag the handle makes it a pinch, and that belongs to the
  // camera, which has been listening all along: the handle lets go, having changed nothing.
  if (s && e.pointerId !== s.pointerId && !s.started) finish(s, 'cancel')
}

function onPointerMove(e: PointerEvent): void {
  const s = session
  if (!s || e.pointerId !== s.pointerId) return
  s.last = inputFrom(e, s)
  if (!s.started) {
    if (s.last.back) return
    start(s)
  }
  apply(s)
}

function onPointerUp(e: PointerEvent): void {
  const s = session
  if (!s || e.pointerId !== s.pointerId) return
  if (!s.started) {
    finish(s, 'cancel')
    s.spec.tap?.()
    return
  }
  s.last = inputFrom(e, s)
  endAsReleased(s)
}

function onPointerCancel(e: PointerEvent): void {
  const s = session
  if (s && e.pointerId === s.pointerId) finish(s, 'cancel')
}

function onKeyDown(e: KeyboardEvent): void {
  const s = session
  if (!s) return
  if (MODIFIER_KEYS.has(e.key)) {
    refreshModifiers(s, e)
    return
  }
  // The drag owns the keyboard until it ends: Escape cancels it, and no shortcut may change the document
  // (or the selection, or the tool) under it.
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape') finish(s, 'cancel')
}

function onKeyUp(e: KeyboardEvent): void {
  const s = session
  if (s && MODIFIER_KEYS.has(e.key)) refreshModifiers(s, e)
}

/** Shift / Alt / Mod change what a drag does, so pressing or releasing one takes effect without moving the mouse. */
function refreshModifiers(s: Session, e: KeyboardEvent): void {
  s.last = { ...s.last, shift: e.shiftKey, alt: e.altKey, mod: IS_MAC ? e.metaKey : e.ctrlKey }
  if (s.started) apply(s)
}

function onBlur(): void {
  // The release may never reach us once the window has lost focus: the drag ends where the pointer last was. What
  // the user was looking at stays, unless the handle asks to be ended as if let go there.
  const s = session
  if (!s) return
  if (s.started && s.spec.releasesAtLostWindow) endAsReleased(s)
  else finish(s, s.started ? 'commit' : 'cancel')
}

/**
 * Another drawing is on the stage: the handle is let go there. A drag that has travelled ends with its step
 * already closed by the arrival; a press that has not is no click. The same drawing put anew ends nothing.
 */
function onDrawing(id: string, before: string): void {
  const s = session
  if (s && id !== before) finish(s, s.started ? 'interrupted' : 'cancel')
}

/**
 * True for the press that grabs a handle: the left mouse button, a finger or a pen tip.
 * Anything else (right-click for the context menu, middle-drag to pan, Ctrl-click on macOS, which is a
 * right-click there) passes through to whatever is behind the handle.
 */
function isHandlePress(e: ThreeEvent<PointerEvent>): boolean {
  return e.button === 0 && e.nativeEvent.isPrimary !== false && !(IS_MAC && e.ctrlKey)
}

/**
 * Starts dragging a handle from its pointer-down event.
 * Returns false (and does nothing) for anything but a grabbing press, or while another handle is in use.
 */
export function beginHandleDrag(e: ThreeEvent<PointerEvent>, spec: DragSpec): boolean {
  if (session || !isHandlePress(e)) return false
  interaction.claimPointer(e)
  e.stopPropagation()
  const press = { downX: e.clientX, downY: e.clientY, threshold: DRAG_THRESHOLD[e.pointerType === 'touch' ? 'touch' : e.pointerType === 'pen' ? 'pen' : 'mouse'] }
  session = { spec, pointerId: e.pointerId, ...press, started: false, cameraHeld: false, restPose: null, last: inputFrom(e, press) }
  // A finger leaves the camera listening until it starts to drag: it may be the first finger of a pinch.
  if (e.pointerType === 'touch') session.restPose = bridge.camera?.getPose() ?? null
  else holdCamera(session)
  useHandleState.setState({ pressed: spec.handleId, dragging: false })
  listen(true)
  return true
}

/** Aborts the drag in progress, restoring the document. Returns true when there was one. */
export function cancelHandleDrag(): boolean {
  const s = session
  if (!s) return false
  finish(s, 'cancel')
  return true
}
