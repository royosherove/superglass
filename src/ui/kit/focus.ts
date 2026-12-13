/**
 * Focus and key policy shared by every kit control.
 *
 * Superglass binds bare keys to the stage (Tab = select next shape, Enter = its options, arrows = nudge / pan,
 * Space = play, letters = tools), all handled by one listener on `window` (commands/registry.ts). Chrome must
 * not get in the way of that, and must still be fully usable from the keyboard. So:
 *
 * 1. POINTER FOCUS IS RELEASED. A docked control (button, switch, segment, slider… anything outside a popover,
 *    menu or dialog) that got focus from a click gives it up as soon as the click is over. Clicking "3D" and then
 *    pressing an arrow key pans the view; it does not flip the segmented control back. Text fields are exempt:
 *    clicking one is how you start typing. This is what Safari and native macOS controls do anyway; the kit makes
 *    every browser behave the same way.
 * 2. KEYBOARD FOCUS IS KEPT, AND OWNS ITS KEYS. A control focused with Tab / arrows (it shows the focus ring)
 *    keeps Tab, Enter and Space away from the global hotkeys, so they move focus and activate the control
 *    instead of selecting the next shape or opening its options. Esc hands the keyboard back to the stage.
 *    Components that use more keys (arrows in a slider, everything in an open menu) stop those themselves.
 *
 * Inside a floating layer (popover, menu, dialog) the browser's normal focus rules apply.
 */

import { handsSpaceOn } from '../../commands/registry'

/** Spread onto the focusable element of every non-text kit control: `<button {...control} />`. */
export const control = { 'data-k-control': '' } as const

const CONTROL = '[data-k-control]'
/** A kit layer, or anyone else's dialog: inside either, focus and Esc belong to that surface. */
const LAYER = '[data-k-layer], [role="dialog"]'

/**
 * True for a control whose own popup (a menu, a list, a popover, a flyout) is open: it says `aria-expanded="true"`
 * and names its popup with `aria-haspopup`, as every kit trigger does, or points at a floating layer with
 * `aria-controls`. The header that folds a section, and any other control that shows and hides a part of the
 * page, says `aria-expanded` as well and has no popup: for focus, Esc and its tooltip it is a control like any other.
 */
export function hasOpenPopup(el: Element | null | undefined): boolean {
  if (!el || el.getAttribute('aria-expanded') !== 'true') return false
  const popup = el.getAttribute('aria-haspopup')
  if (popup !== null && popup !== 'false') return true
  // The layer itself, not something inside one: a fold in a dialog controls a part of that dialog, and is no popup.
  const controlled = (el.getAttribute('aria-controls') ?? '').split(/\s+/).filter(Boolean)
  return controlled.some((id) => document.getElementById(id)?.matches(LAYER) === true)
}

/** True for an element inside a floating layer (a kit menu, popover or dialog, or anyone else's dialog): not docked. */
export function inFloatingLayer(el: Element): boolean {
  return el.closest(LAYER) !== null
}

const MODAL = '[role="dialog"][aria-modal="true"]'

/**
 * True while a modal dialog stands on the page, whichever store opened it: every dialog says so on itself
 * (`aria-modal`, ./Dialog.tsx). What a key does is the dialog's then, and so is what the browser hears of a key
 * by itself: a copy, a cut and a paste are not the drawing's behind it (src/commands/clipboard.ts).
 */
export const dialogStands = (): boolean => document.querySelector(MODAL) !== null

/** True while exactly one modal dialog stands on the page. */
export const oneDialogStands = (): boolean => document.querySelectorAll(MODAL).length === 1

const dialogWatchers = new Set<() => void>()

/** Tells `watcher`, from now on, each time a dialog has come to stand on the page or has left it: `dialogStands` then says which. */
export const onDialogs = (watcher: () => void): void => void dialogWatchers.add(watcher)

/** A dialog says that it stands on the page now, or that it has left it (./Dialog.tsx). */
export const dialogsChanged = (): void => dialogWatchers.forEach((watcher) => watcher())

/** Elements inside `root` that Tab would stop at, in DOM order. */
export function tabbables(root: HTMLElement): HTMLElement[] {
  const nodes = root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]')
  return [...nodes].filter(
    (el) =>
      el.tabIndex >= 0 &&
      !(el as HTMLButtonElement).disabled &&
      (el as HTMLInputElement).type !== 'hidden' &&
      el.getClientRects().length > 0,
  )
}

/** Moves focus into `root`: its `[data-autofocus]` element, else its first tabbable, else `root` itself. */
export function focusInto(root: HTMLElement): void {
  const target = root.querySelector<HTMLElement>('[data-autofocus]') ?? tabbables(root)[0] ?? root
  target.focus({ preventScroll: true })
}

/**
 * Keeps Tab inside `root` (a popover or dialog): past the last stop it wraps to the first, and back.
 * Moves between stops in the middle are left to the browser. Call from a keydown handler for Tab.
 */
export function trapTab(e: { shiftKey: boolean; preventDefault: () => void }, root: HTMLElement): void {
  const stops = tabbables(root)
  const active = document.activeElement
  const move = (to: HTMLElement | undefined) => {
    e.preventDefault()
    const target = to ?? root
    target.focus({ preventScroll: true })
    // Tabbing into a text field selects its content; do the same when we move focus ourselves.
    if (target instanceof HTMLInputElement && typeof target.select === 'function') target.select()
  }
  if (stops.length === 0) return move(undefined)
  const first = stops[0]
  const last = stops[stops.length - 1]
  const at = active instanceof HTMLElement ? stops.indexOf(active) : -1
  if (at >= 0) {
    if (!e.shiftKey && active === last) move(first)
    else if (e.shiftKey && active === first) move(last)
    return
  }
  if (active instanceof Node && active !== root && root.contains(active)) {
    // Focus is on something Tab does not stop at (an arrow-key item): carry on from its place in the document.
    const after = stops.findIndex((el) => (active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)
    if (e.shiftKey) move(after < 0 ? last : (stops[after - 1] ?? last))
    else move(after < 0 ? first : stops[after])
    return
  }
  move(e.shiftKey ? last : first)
}

/**
 * Rule 1: blurs the focused element when it is a docked kit control that the pointer (not the keyboard) focused.
 * `closing` is true when the control's own popup is on its way out (its `aria-expanded` has not caught up yet).
 */
export function releasePointerFocus(closing = false): void {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || !el.matches(CONTROL)) return
  if (el.closest(LAYER)) return
  // A control whose popup is open keeps focus: the popup's keys are handled on it (Select).
  if (!closing && hasOpenPopup(el)) return
  if (el.matches(':focus-visible')) return
  el.blur()
}

/**
 * What a layer that is opening right now should give focus back to when it closes: the element that has focus,
 * unless the pointer put it there. Call it while the layer opens (during its first render), before focus moves in.
 *
 * A docked control that was clicked only holds focus until the click is over (rule 1); had the layer not opened,
 * the keyboard would be back with the stage by now. Returning focus to it after Esc would leave the keyboard on a
 * button the person never tabbed to: arrows, Space and Enter would stop reaching the stage and Space would open
 * the layer again. So a layer opened with the mouse (or by a hotkey while nothing had focus) returns the keyboard
 * to the stage, and one opened from a focused control (Tab, then Enter) returns it to that control.
 */
export function focusToRestore(): HTMLElement | null {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body) return null
  if (el.matches(CONTROL) && !el.closest(LAYER) && !el.matches(':focus-visible')) return null
  return el
}

/**
 * Gives focus back to `el` (the trigger of a layer that just closed, or whatever `focusToRestore()` returned when
 * it opened). After a keyboard close the element keeps focus and shows its ring; after a pointer close rule 1
 * releases it. Null means the keyboard goes back to the stage: nothing is focused.
 */
export function restoreFocus(el: Element | null | undefined): void {
  if (!(el instanceof HTMLElement) || !el.isConnected || el === document.body) return
  el.focus({ preventScroll: true })
  releasePointerFocus(true)
}

/** Hands the keyboard back to the stage: whatever has focus (inside a layer that is closing) lets go of it. */
export function dropFocus(): void {
  const el = document.activeElement
  if (el instanceof HTMLElement && el !== document.body) el.blur()
}

/** The pointer that is pressed right now, if any (its `pointerId`). See the Escape rule in `onKeyDown`. */
let pointerDown: number | null = null

function onKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) return
  if (e.key === 'Tab') {
    // Also for anything else focused inside a kit toolbar (a hand-made button, say): Tab must leave the bar.
    if (el.matches(CONTROL) || el.closest('.k-toolbar')) e.stopPropagation()
    return
  }
  if (!el.matches(CONTROL)) return
  if (e.shiftKey) {
    return
  } else if (e.key === 'Enter' || (e.key === ' ' && !handsSpaceOn(el))) {
    e.stopPropagation()
  } else if (e.key === 'Escape' && !el.closest(LAYER) && !hasOpenPopup(el)) {
    // A press that began on this control is still going on and the control is not tracking it itself (a shape
    // being dragged out of the rail, unlike a slider's thumb): the Esc is meant for that gesture, so it goes on
    // to whoever runs it. Otherwise Esc only leaves the control.
    const midGesture = pointerDown !== null && !el.hasPointerCapture(pointerDown)
    el.blur()
    if (midGesture) return
    e.preventDefault()
    e.stopPropagation()
  }
}

let installed = false

/** Installs the two rules above. Called once when the kit is first imported; safe to call again. */
export function installFocusPolicy(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  // After the click has been delivered and React has re-rendered (a layer that just opened has taken focus by then).
  const check = () => window.setTimeout(() => releasePointerFocus(), 0)
  window.addEventListener('pointerup', check, true)
  window.addEventListener('click', (e) => (e.detail > 0 ? check() : undefined), true)
  // Which pointer is down, for the Escape rule. A release outside the window is caught by the next move.
  const lift = (e: PointerEvent) => {
    if (e.pointerId === pointerDown) pointerDown = null
  }
  const press = (e: PointerEvent) => {
    pointerDown = e.pointerId
  }
  const idle = (e: PointerEvent) => {
    if (e.buttons === 0) lift(e)
  }
  window.addEventListener('pointerdown', press, true)
  window.addEventListener('pointerup', lift, true)
  window.addEventListener('pointercancel', lift, true)
  window.addEventListener('pointermove', idle, true)
  window.addEventListener('blur', () => {
    pointerDown = null
  })
  // On `document`, so it runs after React's handlers and before the hotkey listener on `window`.
  document.addEventListener('keydown', onKeyDown)
}

installFocusPolicy()
