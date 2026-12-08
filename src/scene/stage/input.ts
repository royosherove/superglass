import { IS_MAC } from '../../commands/registry'
import { rightDragDoes } from '../../pointer/gestures'
import type { Scroll, ScrollDevice, ScrollDid } from '../../pointer/scroll'
import { gesturesInUse } from '../../ui/settings/choices'
import { scrollCarriedOut, scrollInUse } from '../../ui/settings/scrollChoices'
import { bridge } from '../bridge'
import { DRAG_THRESHOLD, LINES_PER_NOTCH, NOTCH_STEP, PINCH_RATE, WHEEL_MAX_STEP, WHEEL_RATE } from './constants'
import { macCtrlPress } from './macPress'
import { clamp } from './math'
import type { WheelWhere } from './wheelDevices'
import { eyeHost } from './sheets/eyeHost'
import { dragKind, heldKind, rightButtonKind } from './StageControls'
import type { DragKind, StageControls } from './StageControls'

/**
 * Everything the rig needs from the DOM that camera-controls does not give it:
 *
 * - the wheel (and trackpad pinch), so zooming can aim at what is under the pointer and glide;
 * - Alt / Shift, which change what a drag does;
 * - a small dead zone before a press becomes a drag, so a right-click for the context menu never moves the view,
 *   and "the user is panning / orbiting" is only announced once they really are.
 */

export interface InputHost {
  readonly controls: StageControls
  /** False while camera input is switched off (an export is rendering, a gesture owns the pointer, a transition runs). */
  acceptsInput(): boolean
  setModifiers(alt: boolean, shift: boolean): void
  /** Zoom by e^step toward the pointer. */
  wheel(step: number, clientX: number, clientY: number): void
  /** While held, drags have no effect on the camera (the dead zone at the start of a press). */
  holdDrag(hold: boolean): void
  /** The press at (clientX, clientY) has become a drag. */
  dragStarted(kind: DragKind | null, clientX: number, clientY: number): void
  /** The drag may have changed character (a modifier went down or up, a second finger landed). */
  dragChanged(kind: DragKind | null): void
  dragEnded(): void
}

interface Press {
  x: number
  y: number
  threshold: number
  moving: boolean
}

/** How long a run of wheel events counts as one gesture, in milliseconds. */
const WHEEL_GESTURE_GAP = 400
/**
 * The least time between two wheel events for the second to be a notch told by a sign that can err (`notchesOf`):
 * a continuous device sends at the screen's rate (8 to 17 ms), a hand turns notches slower.
 */
const WHEEL_NOTCH_GAP = 30
let lastWheelKind: ScrollDevice = 'mouse'
let lastWheelTime = -Infinity

/** Where this window's wheel events are made, read at each event: the page's zoom changes under a person's hand. */
function whereNow(): WheelWhere {
  return { mac: IS_MAC, safari: 'GestureEvent' in window, dpr: window.devicePixelRatio || 1 }
}

/**
 * Tells two fingers sliding on a trackpad from a mouse wheel, so the first can pan the board (as in Miro) while
 * the second zooms. Browsers do not say which it is, so this goes by what the events look like: a wheel turns in
 * whole notches (the legacy `wheelDeltaY` is a multiple of 120, or the delta comes in lines), a trackpad sends
 * small pixel deltas, often with a sideways part. The verdict is kept for the whole gesture, because the
 * momentum tail of a trackpad swipe can look like notches. It is a guess: a Magic Mouse and a wheel made smooth
 * by its driver send what a trackpad sends, and are taken for one.
 *
 * `pinch` says the event is a pinch (`isPinch`). Only a trackpad pinches, whatever the event looks like (Chromium
 * gives every pinch event the legacy delta of one whole notch), and what the fingers do next is the trackpad too:
 * two fingers that slide straight after a pinch pan the board.
 */
export function wheelKind(e: WheelEvent, pinch = false, where: WheelWhere = whereNow()): ScrollDevice {
  const now = e.timeStamp
  const sameGesture = now - lastWheelTime < WHEEL_GESTURE_GAP
  lastWheelTime = now
  if (pinch) {
    lastWheelKind = 'trackpad'
    return lastWheelKind
  }
  if (sameGesture) return lastWheelKind
  lastWheelKind = kindOfFirst(e, where)
  return lastWheelKind
}

/** What the first event of a gesture is taken for. */
function kindOfFirst(e: WheelLike, where: WheelWhere): ScrollDevice {
  if (e.deltaMode !== 0) return 'mouse'
  if (e.deltaX !== 0 && e.deltaY !== 0) return 'trackpad'
  if (notchesOf(e, where) !== null) return 'mouse'
  if (believedLegacy(e) !== null) return 'trackpad'
  return Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50 ? 'mouse' : 'trackpad'
}

/** What `wheelStep` reads of a wheel event. */
export type WheelLike = Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'shiftKey'> & {
  wheelDeltaX?: number
  wheelDeltaY?: number
}

/**
 * How many notches a mouse wheel turned for this event, or null when the event does not say.
 *
 * Browsers report a notch very differently: about 100 px on Windows and Linux, three lines in Firefox, and on
 * macOS as little as 4 px for a slow click of the wheel (the system scales it by how fast the wheel turns).
 * The legacy `wheelDelta` is the one thing they agree on: 120 a notch.
 */
export function wheelNotches(e: WheelLike): number | null {
  let legacy = e.wheelDeltaY
  // Shift + wheel arrives on the horizontal axis in some browsers.
  if (!legacy && e.shiftKey && e.deltaY === 0) legacy = e.wheelDeltaX
  if (typeof legacy === 'number' && legacy !== 0 && Math.abs(legacy) % 120 === 0) return legacy / 120
  if (e.deltaMode === 1) {
    const lines = e.deltaY === 0 && e.shiftKey ? e.deltaX : e.deltaY
    return lines !== 0 ? -lines / LINES_PER_NOTCH : null
  }
  return null
}

/** The delta of the axis a wheel event travels, and the legacy delta of the same axis: the vertical one, or the sideways one for an event with no vertical part. */
function travelled(e: WheelLike): { delta: number; legacy: number | undefined } {
  return e.deltaY !== 0 ? { delta: e.deltaY, legacy: e.wheelDeltaY } : { delta: e.deltaX, legacy: e.wheelDeltaX }
}

/**
 * The legacy delta of the axis the event travels, where it can be believed: a browser's own always has the sign
 * opposite to the delta's. An event a page made without one is given the whole part of its delta, WITH the
 * delta's sign, by Chromium: that says nothing of notches, and is read as no legacy delta at all.
 */
function believedLegacy(e: WheelLike): number | null {
  const { delta, legacy } = travelled(e)
  return typeof legacy === 'number' && legacy !== 0 && Math.sign(legacy) === -Math.sign(delta) ? legacy : null
}

/**
 * Whether a legacy delta that is no whole notch is one notch all the same, by where the event was made. Each
 * sign can err, so `notchesOf` takes it only from an event that came slowly.
 *
 * - Chrome on a Mac: a continuous device's legacy delta is three times its delta at any zoom of the page; a
 *   notched wheel's is 120 a notch divided by the zoom, far from that.
 * - Off the Mac: Chromium divides a notch's 120 by `dpr`, so times `dpr` it is 120 a notch again, times the
 *   screen's factor: a multiple of 30 for the screens there are. Never the Mac's sign there: a touch pad's
 *   legacy delta is thought to be about its delta.
 * - Safari: a notch is 40 times the system's accelerated delta, not a whole number. Unread guesses, the last two:
 *   no source read shows what a Windows touch pad sends, nor that two fingers in Safari send whole numbers.
 */
function oneNotchByItsNumbers(delta: number, legacy: number, where: WheelWhere): boolean {
  if (where.mac && !where.safari) return Math.abs(Math.abs(legacy) - 3 * Math.abs(delta)) > 1.5
  const onScreen = Math.abs(legacy) * where.dpr
  if (!where.mac && onScreen >= 110 && Math.abs(onScreen - 30 * Math.round(onScreen / 30)) <= where.dpr) return true
  return where.safari && !Number.isInteger(delta)
}

/**
 * How many notches THIS EVENT is, or null when it bears no notch's sign: the one place that decides it, for what
 * a gesture is taken for (`wheelKind`) and for how far an event zooms (`wheelStep`). A pinch is never asked.
 * `gap` is the time since the wheel event before, in milliseconds.
 *
 * A wheel in lines counts as it always did (`wheelNotches`). A legacy delta that is a multiple of 120 is that many
 * notches; one that is not (the page is zoomed, the browser is Safari) is one notch where its numbers say so
 * and the event came slowly, so that a miss costs one notch at a gesture's start and never a view that runs to
 * its limit. The count's sign is the delta's turned, never the legacy delta's.
 */
export function notchesOf(e: WheelLike, where: WheelWhere = whereNow(), gap = Infinity): number | null {
  if (e.deltaMode !== 0) return wheelNotches(e)
  const legacy = believedLegacy(e)
  if (legacy === null) return null
  const { delta } = travelled(e)
  if (Math.abs(legacy) % 120 === 0) return -Math.sign(delta) * (Math.abs(legacy) / 120)
  return gap >= WHEEL_NOTCH_GAP && oneNotchByItsNumbers(delta, legacy, where) ? -Math.sign(delta) : null
}

/** A wheel event's delta in pixels: one that comes in lines or in pages is made 16 px a line, 320 a page. */
function inPixels(delta: number, deltaMode: number): number {
  if (deltaMode === 1) return delta * 16
  return deltaMode === 2 ? delta * 320 : delta
}

/**
 * Whether a wheel event is a pinch on a trackpad. Browsers report a pinch as ctrl + wheel, in pixels and with
 * small deltas, though nobody is holding Ctrl: Chromium sends 100 · ln(scale) as `deltaY`, and a legacy
 * `wheelDeltaY` of one whole notch (±120) with every event, however little the fingers moved. So a pinch is told
 * by its deltas, never by its notches.
 *
 * `controlHeld` says the Control key really is down: then it is the user holding Ctrl over a wheel (a slow click
 * of a mouse wheel on macOS is 4 px and one notch, the very picture of a pinch event) or over two fingers.
 */
export function isPinch(e: WheelLike, controlHeld = false): boolean {
  return e.ctrlKey && !controlHeld && e.deltaMode === 0 && e.deltaY !== 0 && Math.abs(e.deltaY) < 50
}

/**
 * The zoom a wheel event asks for, as the natural log of the factor (positive zooms in), for an event that
 * `wheelKind` took for `kind`. A mouse wheel zooms one step a notch, whatever the platform, the page's zoom and
 * the browser make of a notch (`notchesOf`, asked of each event: one of a mouse's gesture that bears no notch's
 * sign zooms by its distance and no more); a pinch and Cmd / Ctrl + two fingers zoom by how far the fingers
 * travelled. `controlHeld`: see `isPinch`. `where` and `gap`: see `notchesOf`.
 */
export function wheelStep(e: WheelLike, kind: ScrollDevice, controlHeld = false, where: WheelWhere = whereNow(), gap = Infinity): number {
  // Only Shift + wheel zooms by a sideways part: it arrives on the horizontal axis in some browsers.
  if (e.deltaY === 0 && !e.shiftKey) return 0
  // A pinch never comes in notches, whatever its legacy delta claims.
  const notches = kind === 'mouse' && !isPinch(e, controlHeld) ? notchesOf(e, where, gap) : null
  if (notches !== null) return clamp(notches * NOTCH_STEP, -WHEEL_MAX_STEP, WHEEL_MAX_STEP)
  const delta = inPixels(travelled(e).delta, e.deltaMode)
  // A pinch is ctrl + wheel with small deltas; Ctrl held over a real mouse wheel still comes in notches.
  const pinch = e.ctrlKey && Math.abs(delta) < 50
  return clamp(-delta * (pinch ? PINCH_RATE : WHEEL_RATE), -WHEEL_MAX_STEP, WHEEL_MAX_STEP)
}

/** What a gesture of scrolling with no key held does from its first event to its last: it zooms, or it pans sideways. */
export type ScrollAxis = Exclude<ScrollDid, 'pan'>

/**
 * What a wheel event with no key held does, by a person's choice (src/pointer/scroll.ts) and what `wheelKind`
 * took its gesture for. Where it does not pan, the gesture's first event decides for all of it (`held` is that
 * verdict; null at a gesture's first event): one that goes more sideways than up and down (a tilt or thumb
 * wheel, a sideways swipe) pans sideways, any other zooms. So a slanted or curved stroke zooms throughout and
 * the view never slides in the middle of it.
 */
export function scrollDoes(e: WheelLike, kind: ScrollDevice, choice: Scroll, held: ScrollAxis | null = null): ScrollDid {
  if (choice === 'pan' || (choice === 'byDevice' && kind === 'trackpad')) return 'pan'
  return held ?? (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? 'sideways' : 'zoom')
}

/**
 * What Shift + scroll pans by, in pixels: the event's own two parts. The system moves a wheel's turn to the
 * sideways axis, so a wheel pans sideways; a wheel in lines that was left on the vertical axis pans sideways too.
 */
function shiftPan(e: WheelLike): [number, number] {
  const dx = inPixels(e.deltaX, e.deltaMode)
  const dy = inPixels(e.deltaY, e.deltaMode)
  return e.deltaMode !== 0 && dx === 0 ? [dy, 0] : [dx, dy]
}

/** Safari reports trackpad pinches as its own gesture events instead of ctrl + wheel. */
type GestureEvent = Event & { scale?: number; clientX?: number; clientY?: number }

/** Wires the listeners up; returns the function that removes them all. */
export function attachInput(host: InputHost, canvas: HTMLElement): () => void {
  const { controls } = host
  let press: Press | null = null
  let lastDown = { x: 0, y: 0, touch: false }
  let gestureScale = 1
  // Whether the Control key really is down, as far as the keyboard and the pointer have said: a pinch arrives as
  // ctrl + wheel with nobody holding it (`isPinch`). It can be out of date. "Not held" when it is (the key went
  // down while another window had the keyboard) reads Ctrl + a slow wheel as a pinch, which zooms gently; "held"
  // when it is not lasts no longer than the next key or pointer event, or the window losing focus.
  let controlHeld = false
  // When the wheel event before this one came, whatever it did, and what the gesture of scrolling under way does
  // (`scrollDoes`): held while each event comes within the gesture's gap of the one before.
  let wheelBefore = -Infinity
  let axisHeld: ScrollAxis | null = null

  const startMoving = (kind: DragKind | null) => {
    if (!press || press.moving) return
    press.moving = true
    host.holdDrag(false)
    host.dragStarted(kind, press.x, press.y)
  }

  /**
   * What the drag that begins with this move does. For a mouse and a pen it is read from the buttons as they are
   * set now: the library still holds what it took at the press, and a left press on an empty place is handed to
   * the camera after that (`heldKind`). A finger's is the library's own.
   */
  const kindAt = (e: PointerEvent): DragKind | null =>
    e.pointerType === 'touch' ? dragKind(controls.currentAction) : heldKind(controls.mouseButtons, e.buttons)

  // Window-level capture listeners run before react-three-fiber's and camera-controls' own handlers for the same
  // event, so the bindings are already right when the library decides what this press / move means.
  const onPointerDown = (e: PointerEvent) => {
    lastDown = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' }
    controlHeld = e.ctrlKey
    host.setModifiers(e.altKey, e.shiftKey)
    // A Mac's Ctrl + press on the canvas is its right press: dragged, it does what the right button does. Said
    // here, before the library hears of the press, so the drag is the camera's from its first move.
    if (macCtrlPress(e) && e.target === canvas) bridge.camera?.leftDragMoves?.(rightButtonKind(e.shiftKey, rightDragDoes(gesturesInUse())))
  }
  const onPointerMove = (e: PointerEvent) => {
    controlHeld = e.ctrlKey
    if (!press) return
    host.setModifiers(e.altKey, e.shiftKey)
    if (!press.moving && Math.hypot(e.clientX - press.x, e.clientY - press.y) > press.threshold) startMoving(kindAt(e))
  }

  const onControlStart = () => {
    if (!press) {
      press = {
        x: lastDown.x,
        y: lastDown.y,
        threshold: lastDown.touch ? DRAG_THRESHOLD.touch : DRAG_THRESHOLD.mouse,
        moving: false,
      }
      host.holdDrag(true)
    }
    // A second finger makes it a pinch: nothing to wait for.
    if (controls.pointerCount > 1) startMoving(dragKind(controls.currentAction))
  }
  const onControl = () => {
    if (press?.moving) host.dragChanged(dragKind(controls.currentAction))
  }
  const onControlEnd = () => {
    if (!press) return
    press = null
    host.holdDrag(false)
    host.dragEnded()
  }

  const onWheel = (e: WheelEvent) => {
    // Always: the page must never scroll or browser-zoom while the pointer is over the stage.
    e.preventDefault()
    if (!host.acceptsInput()) return
    if (!e.ctrlKey) controlHeld = false
    const gap = e.timeStamp - wheelBefore
    wheelBefore = e.timeStamp
    if (gap >= WHEEL_GESTURE_GAP) axisHeld = null
    const pan = (dx: number, dy: number) => bridge.camera?.panBy(dx, dy, { animate: false })
    // A pinch (which browsers report as ctrl + wheel) and Cmd / Ctrl + scroll zoom, whatever a person chose.
    const zooms = e.ctrlKey || e.metaKey
    // Shift + scroll pans, whatever they chose and whatever the device: what it is taken for is not asked.
    if (e.shiftKey && !zooms) {
      pan(...shiftPan(e))
      return
    }
    const where = whereNow()
    const kind = wheelKind(e, isPinch(e, controlHeld), where)
    // A scroll with no key held does what they chose (Settings, "Scrolling on the diagram").
    let does: ScrollDid = 'zoom'
    if (!zooms) {
      const choice = scrollInUse()
      does = scrollDoes(e, kind, choice, axisHeld)
      if (does !== 'pan') axisHeld = does
      // Told, so that who the choice surprises hears once how to turn it (src/ui/settings/scrollSaid.ts).
      scrollCarriedOut(choice, kind, does)
    }
    if (does === 'pan') pan(inPixels(e.deltaX, e.deltaMode), inPixels(e.deltaY, e.deltaMode))
    else if (does === 'sideways') pan(inPixels(e.deltaX, e.deltaMode), 0)
    else {
      const step = wheelStep(e, kind, controlHeld, where, gap)
      if (step !== 0) host.wheel(step, e.clientX, e.clientY)
    }
  }

  const onGestureStart = (e: Event) => {
    e.preventDefault()
    gestureScale = 1
  }
  const onGestureChange = (e: Event) => {
    e.preventDefault()
    const { scale, clientX, clientY } = e as GestureEvent
    if (!scale || scale <= 0 || !host.acceptsInput()) return
    host.wheel(Math.log(scale / gestureScale), clientX ?? lastDown.x, clientY ?? lastDown.y)
    gestureScale = scale
  }

  // Middle-button drags pan; without this the browser may start its own autoscroll on the same press.
  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault()
  }

  const onKey = (e: KeyboardEvent) => {
    controlHeld = e.ctrlKey
    host.setModifiers(e.altKey, e.shiftKey)
  }
  // A key released while another window has focus never reports its key-up here.
  const onBlur = () => {
    controlHeld = false
    host.setModifiers(false, false)
  }

  // The eyes of the layers' name tabs are HTML in an overlay of their own, beside the canvas and not inside it
  // (sheets/eyeHost.ts), so the canvas never hears a wheel turned with the pointer on one. It is the stage's
  // all the same, as it is on the name beside the eye. A bar or a card of the stage keeps its own wheel.
  const eyes = eyeHost(canvas)

  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('pointermove', onPointerMove, true)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', onBlur)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  eyes?.addEventListener('wheel', onWheel, { passive: false })
  canvas.addEventListener('gesturestart', onGestureStart)
  canvas.addEventListener('gesturechange', onGestureChange)
  canvas.addEventListener('mousedown', onMouseDown)
  controls.addEventListener('controlstart', onControlStart)
  controls.addEventListener('control', onControl)
  controls.addEventListener('controlend', onControlEnd)

  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true)
    window.removeEventListener('pointermove', onPointerMove, true)
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('keyup', onKey)
    window.removeEventListener('blur', onBlur)
    canvas.removeEventListener('wheel', onWheel)
    eyes?.removeEventListener('wheel', onWheel)
    canvas.removeEventListener('gesturestart', onGestureStart)
    canvas.removeEventListener('gesturechange', onGestureChange)
    canvas.removeEventListener('mousedown', onMouseDown)
    controls.removeEventListener('controlstart', onControlStart)
    controls.removeEventListener('control', onControl)
    controls.removeEventListener('controlend', onControlEnd)
    if (press) {
      press = null
      host.holdDrag(false)
      host.dragEnded()
    }
  }
}
