import { chordsFromEvent, formatChord } from '../../commands/registry'
import { askForScreen, leaveScreen, onScreen } from '../../commands/screen'
import { bridge } from '../../scene/bridge'
import { handedToTheStage } from '../../scene/readersStage'
import { useUI } from '../../store/uiStore'
import { PLAY_KEY } from '../../factory/words/playKey'
import { playOffered, turnPlay } from './playOfTheBar'
import type { BarControl } from './readerBarWords'

/**
 * What each control of a reader's bar does, and the keys that do the same while the frame has the keyboard.
 * Each act moves the camera, turns the view or plays the diagram, and none reaches the drawing. The keys are the app's own for
 * the same acts, held to them by a row: plain keys, which a browser leaves to its page on every keyboard.
 */

/** How much one step of a zoom brings the drawing nearer: the step of the app's own zoom. */
export const ZOOM_STEP = 1.25

interface BarAct {
  /** The keys of the act, as the registry of the app writes a chord; the first is the one that is shown. */
  keys: readonly string[]
  /** Whether the act runs again and again while its key is held down. */
  again?: boolean
  /** Whether the bar has the control now; always where it does not say. */
  offered?: () => boolean
  run: () => void
}

export const BAR_ACTS: Readonly<Record<BarControl, BarAct>> = {
  flat: { keys: ['2'], run: () => useUI.getState().setViewMode('2d') },
  space: { keys: ['3'], run: () => useUI.getState().setViewMode('3d') },
  fit: { keys: ['1'], run: () => (handedToTheStage().fits ?? (() => bridge.camera?.fit('all')))() },
  zoomOut: { keys: ['-'], again: true, run: () => bridge.camera?.zoomBy(1 / ZOOM_STEP) },
  zoomIn: { keys: ['=', 'Shift+='], again: true, run: () => bridge.camera?.zoomBy(ZOOM_STEP) },
  play: { keys: [PLAY_KEY], offered: playOffered, run: turnPlay },
}

/**
 * Whether a key came down in a field that its reader types into (the field of "Find", ./nameFinder.tsx). Such a
 * key is the field's alone, whatever it is: an arrow, a Page key, Home, Backspace, a digit, a letter. Every
 * table of keys of the viewer asks this before it answers a key (`controlOfKey`, `keyOfTheScreen`, `isTheWayOut`,
 * `controlOfTheScreen`).
 */
export function typedIntoAField(pressed: KeyboardEvent): boolean {
  const into = pressed.target as Partial<Element> | null
  return into?.matches?.('input, textarea, [contenteditable]') === true
}

/**
 * Whether the focus that a control has is one that the browser shows with a ring: it came from the keyboard,
 * not from a press or a touch. A browser that does not know the question is taken to say yes: there the bar
 * stands for any focus, rather than for none.
 */
export function fromTheKeyboard(control: Element): boolean {
  try {
    return control.matches(':focus-visible')
  } catch {
    return true
  }
}

/** Whether a key is the one that presses the control which has the keyboard: a browser makes the press of it. */
function pressesAControl(pressed: KeyboardEvent): boolean {
  const into = pressed.target as Partial<Element> | null
  return pressed.key === ' ' && into?.matches?.('button') === true
}

/** The key of a control as the keyboard at hand shows it. */
export const keyShown = (control: BarControl): string => formatChord(BAR_ACTS[control].keys[0])

/**
 * The control whose key was pressed, or nothing. A key held with Ctrl, Cmd or Alt is the browser's. So is a key
 * that says a name and types no letter, wherever it stands: an arrow, End or Page Down of a number pad whose
 * Num Lock is off, a dead key, a key of an input method. So is an event that says no key at all. A key held
 * down runs only what runs again. A key that is typed into a field is the field's, and the space bar on a
 * control presses that control. The key of a control that the bar has not now is the browser's.
 */
export function controlOfKey(pressed: KeyboardEvent): BarControl | undefined {
  if (typedIntoAField(pressed) || pressesAControl(pressed) || pressed.ctrlKey || pressed.metaKey || pressed.altKey || pressed.key?.length !== 1) return undefined
  const chords = chordsFromEvent(pressed)
  const controls = Object.keys(BAR_ACTS) as BarControl[]
  return controls.find((control) => BAR_ACTS[control].keys.some((key) => chords.includes(key)) && (!pressed.repeat || BAR_ACTS[control].again === true) && BAR_ACTS[control].offered?.() !== false)
}

/** How far one press of an arrow moves the drawing, in px: the step of the app's own arrows. */
export const PAN_STEP = 80

/** A way that an arrow points on the screen: across, then down. */
export type Way = readonly [across: number, down: number]

/** The arrows that move a drawing, as the app's own arrows do. */
const MOVES: ReadonlyMap<string, Way> = new Map<string, Way>([
  ['ArrowLeft', [-1, 0]],
  ['ArrowRight', [1, 0]],
  ['ArrowUp', [0, -1]],
  ['ArrowDown', [0, 1]],
])

/** How far a key walks along the saved views of a drawing: one on, one back, or to the first. */
export type Walk = 1 | -1 | 'first'

const WALKS: ReadonlyMap<string, Walk> = new Map<string, Walk>([
  ['ArrowRight', 1],
  ['PageDown', 1],
  ['ArrowLeft', -1],
  ['PageUp', -1],
  ['Home', 'first'],
])

/** Moves the drawing one step of an arrow; nothing where no camera is on the stage. */
export const moveTheDrawing = ([across, down]: Way): void => bridge.camera?.panBy(across * PAN_STEP, down * PAN_STEP)

/**
 * What a key asks of a drawing with `views` saved views while its frame has the whole screen, or nothing. With
 * two views or more Right and Page Down walk to the next view, Left and Page Up to the one before, and Home to
 * the first: once a press, however long the key is held. With fewer the four arrows move the drawing, again
 * and again while held. A key held with Shift, Ctrl, Cmd or Alt is the browser's, and in the small frame every
 * one of these keys is the page's. A key that is typed into a field is the field's.
 */
export function keyOfTheScreen(pressed: KeyboardEvent, views: number): { walk: Walk } | { move: Way } | undefined {
  if (!onScreen() || typedIntoAField(pressed) || pressed.shiftKey || pressed.ctrlKey || pressed.metaKey || pressed.altKey) return undefined
  const [walk, move] = [WALKS.get(pressed.key), MOVES.get(pressed.key)]
  if (views < 2) return move && { move }
  return walk === undefined || pressed.repeat ? undefined : { walk }
}

/** The key that brings a reader out of a diagram inside, one level a press, as the registry of the app writes it. */
export const OUT_KEY = 'Escape'

/** The key of the way out as the keyboard at hand shows it. */
export const outKeyShown = (): string => formatChord(OUT_KEY)

/**
 * Whether a key that came down is the reader's way out of a diagram inside. It is asked only while one is open
 * (./insidePlate.tsx): at the top diagram the key is left to the page. A key held down is one press. With
 * another key held it is the browser's. While the frame has the whole screen the key is the browser's own way
 * back to the page, and is not taken. Nor is it taken while it is typed into a field.
 */
export function isTheWayOut(pressed: KeyboardEvent): boolean {
  return pressed.key === OUT_KEY && !typedIntoAField(pressed) && !pressed.repeat && !(pressed.shiftKey || pressed.ctrlKey || pressed.metaKey || pressed.altKey) && !onScreen()
}

/** What has a key of the viewer's own while the frame has the whole screen: three words of the bar, and the way out of a diagram inside. */
export type ScreenControl = 'layers' | 'views' | 'find' | 'out'

/**
 * The keys that are the viewer's own while its frame has the whole screen, as the registry of the app writes a
 * chord. In the app each is the key of a command that a reader can never run, which a row holds. The key of
 * "Find" is the app's key for its list where a name is typed, which also goes to a shape of the drawing by its name.
 */
export const SCREEN_KEYS: Readonly<Record<ScreenControl, string>> = { layers: 'L', views: 'V', find: '/', out: 'Backspace' }

/** A key of the whole screen as the keyboard at hand shows it. */
export const screenKeyShown = (control: ScreenControl): string => formatChord(SCREEN_KEYS[control])

/**
 * What a key of the viewer's own asks while the frame has the whole screen, or nothing: the list of "Layers",
 * the list of "Views", the field of "Find", or the way out of a diagram inside. In the small frame each of these
 * keys is the page's. A key that is typed into a field is the field's. With Ctrl, Cmd or Alt it is the browser's,
 * and a key held down is one press. A key that types is read as the bar reads its keys, on every layout and under
 * Caps Lock: a letter held with Shift is another chord and asks nothing, the slash is the slash on a keyboard
 * that types it with Shift, and the question mark is not the slash. A key that says a name is a key of the table
 * by that name alone and with no Shift, so a dead key or a key of an input method at the place of a letter asks
 * nothing. Nor does an event that says no key.
 */
export function controlOfTheScreen(pressed: KeyboardEvent): ScreenControl | undefined {
  if (!onScreen() || typedIntoAField(pressed) || pressed.repeat || pressed.ctrlKey || pressed.metaKey || pressed.altKey || !pressed.key) return undefined
  const asked = pressed.key.length === 1 ? chordsFromEvent(pressed) : pressed.shiftKey ? [] : [pressed.key]
  return (Object.keys(SCREEN_KEYS) as ScreenControl[]).find((control) => asked.includes(SCREEN_KEYS[control]))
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
