import { HAND_WAIT_MS, TAKE_HOLDS_SAID } from '../api/view'
import type { HandSaid } from '../api/view'
import { isTextInput } from '../commands/registry'
import { useTake } from '../record/takeSession'
import { bridge } from '../scene/bridge'
import { stageIsLent, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'

/**
 * May a program move this view now? The one rule an agent's view command asks before the stage's diagram or
 * the view is touched: a command that arrives
 * while a person drags, types, turns the view or has a dialog open, or while a take of Record plays or is saved,
 * WAITS for the hand, and after `HAND_WAIT_MS` is dropped whole and said so. Before it, a view command during a drag switched the view under the hand and
 * the shape was dropped where nobody meant it, saved.
 *
 * The question (`handNow`) and the wait with its end (`whenHandFree`) live here and nowhere else in src/remote.
 */

/** How long after a turn of the wheel on the stage the person is still turning the view. */
export const WHEEL_REST_MS = 300
/** How often a waiting list looks whether the hand is free, between the stores' own news. */
const LOOK_MS = 50

/**
 * The box a person writes to the app's own agent in (src/ui/agent/Composer.tsx). It keeps the keyboard while that
 * agent works, and what was typed there is the request the agent's view commands answer ("show it in 3D"): it is
 * the one text field that does not hold the hand.
 */
const CHAT_BOX = '[data-agent-message]'

/** How many pointers are down on the stage, and when its wheel last turned: kept by events, never by a frame. */
let pointersDown = 0
let wheelAt = Number.NEGATIVE_INFINITY

function onStage(target: EventTarget | null): boolean {
  // A stage that is not up (or a stand-in for one) has no element: nothing is on it.
  const canvas = bridge.root?.gl?.domElement
  return canvas instanceof Node && target instanceof Node && canvas.contains(target)
}

function pointerDown(event: Event): void {
  if (onStage(event.target)) pointersDown++
}

function pointerUp(): void {
  if (pointersDown > 0) pointersDown--
}

function wheelTurned(event: Event): void {
  if (onStage(event.target)) wheelAt = performance.now()
}

/** A window that loses the keyboard gets no "up" for a button that was down: nothing is held then. */
function lostWindow(): void {
  pointersDown = 0
}

/**
 * Hears the stage's pointer and wheel, once for the page. On the window, before anything else hears them: the
 * stage's element comes and goes with its canvas, and a button that comes up outside the stage is heard too.
 */
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', pointerDown, true)
  window.addEventListener('pointerup', pointerUp, true)
  window.addEventListener('pointercancel', pointerUp, true)
  window.addEventListener('wheel', wheelTurned, { capture: true, passive: true })
  window.addEventListener('blur', lostWindow)
}

/** True while a drag, a resize, a connector being drawn or a selection box holds the document open, or a capture has it. */
export const shapeInHand = (): boolean => useDoc.getState().inGesture() || stageIsLent()

/** True while a shape is in hand or a name is being typed on the stage: the stage is not given to another diagram then. */
export const stageInHand = (): boolean => shapeInHand() || useUI.getState().editing !== null

/**
 * The take of Record that holds the stage, where one does: it plays, or its film is made. The drawing is on loan
 * to it then, which is no drag. The flag of a capture goes on as the take is laid on the stage: in the moment
 * after a press on Save, before the film begins, a drag is the person's still.
 */
function takeHolds(): HandSaid | null {
  if (!useUI.getState().exporting) return null
  const { phase } = useTake.getState()
  return phase === 'playing' ? 'playing a recording' : phase === 'saving' ? 'saving a recording' : null
}

/** What the person's hand is doing right now, or what holds the stage in its place; `'free'` when a program may move the view. */
export function handNow(): HandSaid {
  const ui = useUI.getState()
  const take = takeHolds()
  if (take !== null) return take
  if (shapeInHand()) return 'dragging'
  if (stageInHand()) return 'typing'
  if (ui.gesture !== null || pointersDown > 0 || performance.now() - wheelAt < WHEEL_REST_MS) return 'turning the view'
  if (ui.dialog !== null) return 'in a dialog'
  if (typeof document !== 'undefined' && isTextInput(document.activeElement) && !document.activeElement?.matches(CHAT_BOX)) return 'typing'
  return 'free'
}

/** How a wait for the hand ended. */
export interface HandAnswer {
  /** False when the hand was still busy after the wait: nothing may be applied. */
  free: boolean
  /** What the hand was doing when the list arrived; `'free'` when nothing was waited for. */
  was: HandSaid
}

/** The answer of a hand that was free when it was asked. */
export const FREE_HAND: HandAnswer = { free: true, was: 'free' }

/**
 * Resolves when the person's hand is free, at once when it is; or after `wait` milliseconds with `free: false`.
 * `busy` is told once, when the hand is found busy, with what it does (the page says "waiting for the person's hand").
 */
export function whenHandFree(busy?: (doing: HandSaid) => void, wait: number = HAND_WAIT_MS): Promise<HandAnswer> {
  const was = handNow()
  if (was === 'free') return Promise.resolve(FREE_HAND)
  busy?.(was)
  return new Promise((resolve) => {
    const end = (free: boolean): void => {
      clearInterval(looking)
      clearTimeout(giveUp)
      stopDoc()
      stopUi()
      resolve({ free, was })
    }
    const look = (): void => {
      if (handNow() === 'free') end(true)
    }
    // A gesture that changed something says so the moment it ends; a name that is entered ends in the other store.
    const stopDoc = useDoc.subscribe(look)
    const stopUi = useUI.subscribe(look)
    const looking = setInterval(look, LOOK_MS)
    const giveUp = setTimeout(() => end(handNow() === 'free'), wait)
  })
}

/**
 * True for a list that waits for the hand: one that holds any action but a message. While a take of Record holds
 * the stage a word of Record does not wait either: its stop is what ends the replay or the saving.
 */
export function waitsForHand(actions: readonly unknown[]): boolean {
  const passes: unknown[] = takeHolds() === null ? ['toast'] : ['toast', 'record']
  return actions.some((action) => typeof action !== 'object' || action === null || !passes.includes((action as { type?: unknown }).type))
}

/** What the agent is told of a list that was dropped because the hand stayed busy, or because a take held the stage. */
export function handBusySaid(was: HandSaid): string {
  const takeHeld = TAKE_HOLDS_SAID[was]
  if (takeHeld !== undefined) return `${takeHeld}: nothing was changed. Try again after it.`
  return `The person's hand was busy (${was}): nothing was changed. Try again.`
}
