import { chordsFromEvent, formatChord } from '../../commands/registry'
import { askForScreen, leaveScreen, onScreen } from '../../commands/screen'
import { bridge } from '../../scene/bridge'
import { useUI } from '../../store/uiStore'
import type { BarControl } from './readerBarWords'

/**
 * What each control of a reader's bar does, and the keys that do the same while the frame has the keyboard.
 * Each act moves the camera or turns the view, and none reaches the drawing. The keys are the app's own for
 * the same acts, held to them by a row: plain keys, which a browser leaves to its page on every keyboard.
 */

/** How much one step of a zoom brings the drawing nearer: the step of the app's own zoom. */
export const ZOOM_STEP = 1.25

interface BarAct {
  /** The keys of the act, as the registry of the app writes a chord; the first is the one that is shown. */
  keys: readonly string[]
  /** Whether the act runs again and again while its key is held down. */
  again?: boolean
  run: () => void
}

export const BAR_ACTS: Readonly<Record<BarControl, BarAct>> = {
  flat: { keys: ['2'], run: () => useUI.getState().setViewMode('2d') },
  space: { keys: ['3'], run: () => useUI.getState().setViewMode('3d') },
  fit: { keys: ['1'], run: () => bridge.camera?.fit('all') },
  zoomOut: { keys: ['-'], again: true, run: () => bridge.camera?.zoomBy(1 / ZOOM_STEP) },
  zoomIn: { keys: ['=', 'Shift+='], again: true, run: () => bridge.camera?.zoomBy(ZOOM_STEP) },
}

/** The key of a control as the keyboard at hand shows it. */
export const keyShown = (control: BarControl): string => formatChord(BAR_ACTS[control].keys[0])

/**
 * The control whose key was pressed, or nothing. A key held with Ctrl, Cmd or Alt is the browser's. So is a key
 * that says a name and types no letter, wherever it stands: an arrow, End or Page Down of a number pad whose
 * Num Lock is off, a dead key, a key of an input method. So is an event that says no key at all. A key held
 * down runs only what runs again.
 */
export function controlOfKey(pressed: KeyboardEvent): BarControl | undefined {
  if (pressed.ctrlKey || pressed.metaKey || pressed.altKey || pressed.key?.length !== 1) return undefined
  const chords = chordsFromEvent(pressed)
  const controls = Object.keys(BAR_ACTS) as BarControl[]
  return controls.find((control) => BAR_ACTS[control].keys.some((key) => chords.includes(key)) && (!pressed.repeat || BAR_ACTS[control].again === true))
}

/** The key that brings a reader out of a diagram inside, one level a press, as the registry of the app writes it. */
export const OUT_KEY = 'Escape'

/** The key of the way out as the keyboard at hand shows it. */
export const outKeyShown = (): string => formatChord(OUT_KEY)

/**
 * Whether a key that came down is the reader's way out of a diagram inside. It is asked only while one is open
 * (./insidePlate.tsx): at the top diagram the key is left to the page. A key held down is one press. With
 * another key held it is the browser's. While the frame has the whole screen the key is the browser's own way
 * back to the page, and is not taken.
 */
export function isTheWayOut(pressed: KeyboardEvent): boolean {
  return pressed.key === OUT_KEY && !pressed.repeat && !(pressed.shiftKey || pressed.ctrlKey || pressed.metaKey || pressed.altKey) && !onScreen()
}

/**
 * Turns the whole screen: leaves it where the frame has it, and asks the browser for it where it has not. The
 * ask is made before this returns, since a browser gives the whole screen only inside the press that asks for
 * it. Answers whether the frame is where the press meant it to be: an ask that is refused while the frame has
 * the screen from the ask before it is no refusal. No key does this: Tab and Enter reach its control.
 */
export function turnScreen(): Promise<boolean> {
  if (!onScreen()) return askForScreen().then((given) => given || onScreen())
  leaveScreen()
  return Promise.resolve(true)
}
