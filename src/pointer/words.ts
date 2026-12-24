import { holder } from './gestures'
import type { Action, Gesture, Gestures } from './gestures'
import { DEFAULT_SCROLL } from './scroll'
import type { Scroll } from './scroll'

/**
 * How the gestures of the table are said to a person: each gesture named ONE way and each sentence held once,
 * for the status bar, the shortcuts sheet and Settings. Pure: the word of the key that is Cmd on a Mac and Ctrl
 * elsewhere is handed in (`mod`), and so is the word of the key that is Option there and Alt elsewhere (`alt`).
 */

/** A gesture's name at the head of a sentence: "Drag on empty space", "Ctrl-drag on empty space", "Right-drag". */
export function gestureName(gesture: Gesture, mod: string): string {
  if (gesture === 'drag') return 'Drag on empty space'
  if (gesture === 'modDrag') return `${mod}-drag on empty space`
  return 'Right-drag'
}

/** The same name inside a sentence: a key keeps its capital, "right-drag" and "drag" do not. */
export function inSentence(gesture: Gesture, mod: string): string {
  const name = gestureName(gesture, mod)
  return gesture === 'modDrag' ? name : name.charAt(0).toLowerCase() + name.slice(1)
}

/**
 * How the view zooms, as the clause that ends a sentence of the status line: a plain scroll only under the
 * choice that lets it zoom (./scroll.ts). It stands here and not in ./scrollWords.ts, which reads this file.
 */
export function zoomInSentence(scroll: Scroll, mod: string): string {
  if (scroll === 'pan') return `pinch or ${mod}-scroll to zoom`
  return scroll === 'byDevice' ? 'mouse wheel or pinch to zoom' : 'scroll to zoom'
}

/** What moves the 3D view, said at rest. */
export function viewAtRest(gestures: Gestures, mod: string, scroll: Scroll = DEFAULT_SCROLL): string {
  return `${gestureName(gestures.pan, mod)} to pan, ${inSentence(gestures.orbit, mod)} to orbit, ${zoomInSentence(scroll, mod)}.`
}

/** How several shapes are selected, said at rest. */
export function boxAtRest(gestures: Gestures, mod: string): string {
  return `${gestureName(gestures.box, mod)} to select several.`
}

/** Said while a drag pans the view where no box could have been meant: the Hand tool's drag. */
export const PAN_BY_DRAG = 'Drag to pan the view.'

/**
 * Said while the view pans under any other drag: the hand that wanted the box is told where the box is. Where
 * the box is on the plain drag, "Drag to pan" in front of "Drag on empty space selects" would give one gesture
 * two things to do, so there the sentence says what the view does and names no gesture for it.
 */
export function whilePanning(gestures: Gestures, mod: string): string {
  const head = gestures.box === 'drag' ? 'Panning the view.' : PAN_BY_DRAG
  return `${head} ${gestureName(gestures.box, mod)} selects with a box.`
}

/** Said while the view turns under a drag: the hand that wanted the pan is told where the pan is. */
export function panWhileOrbiting(gestures: Gestures, mod: string): string {
  return `${gestureName(gestures.pan, mod)} pans.`
}

/**
 * Said while the pointer rests on a shape that holds connection dots back until the view is nearer (a dot is
 * never drawn on a neighbour's face or on the middle of a connector's text): on some of its sides, or on all.
 * It names no gesture: the wheel, a pinch and the keys of View all zoom in.
 */
export const ZOOM_FOR_DOTS = {
  some: 'Zoom in to connect from the other sides.',
  all: 'Zoom in to connect from this shape.',
} as const

/**
 * Said while the pointer rests on a shape that is not selected and offers all four of its connection dots: a
 * line is pulled from one of them, with no press on the shape first. A person who has pulled a dot twice is
 * not told again.
 */
export const DRAG_A_DOT = 'Drag a dot to another shape to connect them.'

/** The shortcuts sheet's row for the box: what the hand does. */
export function boxOnSheet(gestures: Gestures, mod: string): string {
  return gestureName(gestures.box, mod)
}

/** The sheet's row for the pan: the table's gesture. */
export function panOnSheet(gestures: Gestures, mod: string): string {
  return gestureName(gestures.pan, mod)
}

/** The sheet's row for the orbit: the table's gesture in front of the three that orbit under every arrangement. `alt` is that key's word on the person's keyboard. */
export function orbitOnSheet(gestures: Gestures, mod: string, alt: string): string {
  return `${gestureName(gestures.orbit, mod)}, ${alt}-drag, middle-drag, or Shift and right-drag`
}

/** How the reader of an embedded diagram turns its 3D view with a mouse or a track pad. `alt` is that key's word on their keyboard. */
export function turnForAReader(gestures: Gestures, alt: string): string {
  return `To turn the diagram, hold ${alt} and drag, or ${inSentence(gestures.orbit, '')}. Or drag the cube.`
}

/** The same with a finger. In the page a finger drawn up or down scrolls the page, so the way is said. */
export const turnByTouch = (): string => 'To turn the diagram, drag one finger sideways. Or tap the cube.'

/* ------------------------------------------------------------------------------------------- in Settings */

/**
 * An action's name on its row of Settings. "Rotate" is the owner's word for it (26 November), and "the 3D view"
 * keeps it apart from a shape's knob; the status bar and the sheet keep the app's "orbit".
 */
export const ACTION_NAMES: Readonly<Record<Action, string>> = {
  pan: 'Pan the view',
  orbit: 'Rotate the 3D view',
  box: 'Select with a box',
}

/** What a plain drag on an empty place does, in two words, by the action that holds it. */
const DRAG_DOES: Readonly<Record<Action, string>> = {
  pan: 'Drag pans',
  orbit: 'Drag rotates',
  box: 'Drag selects',
}

/**
 * An arrangement as the closed line "Mouse and track pad" of Settings says it: what a plain drag does. The words
 * name no key: what a held key and the right button do stands behind the line.
 */
export function dragOnLine(gestures: Gestures): string {
  return DRAG_DOES[holder(gestures, 'drag')]
}

/** A gesture as Settings says it, where a choice names its button: "Ctrl + left-drag on empty space". */
function gestureInSettings(gesture: Gesture, mod: string): string {
  if (gesture === 'drag') return 'Left-drag on empty space'
  if (gesture === 'modDrag') return `${mod} + left-drag on empty space`
  return 'Right-drag'
}

/** A choice of an action's row: the gesture, and whose it is now where another row holds it, said before it is picked. */
export function choiceInSettings(gestures: Gestures, action: Action, gesture: Gesture, mod: string): string {
  const name = gestureInSettings(gesture, mod)
  const now = holder(gestures, gesture)
  return now === action ? name : `${name} (now: ${ACTION_NAMES[now]})`
}

/**
 * The one line after a choice: every OTHER action that moved, with the gesture it has now. Nothing for a
 * choice that moved no other action.
 */
export function movedInSettings(gestures: Gestures, moved: readonly Action[], mod: string): string {
  if (moved.length === 0) return ''
  const said = moved.map((action, i) => `“${ACTION_NAMES[action]}” ${i === 0 ? 'now has' : 'has'} ${gestureInSettings(gestures[action], mod)}`)
  return `${said.join(', and ')}.`
}

/** What the pointer does under every arrangement and every choice of scrolling, as Settings lists it: none of it can be set. */
export function alwaysTheSame(alt: string, mod: string): readonly string[] {
  return [
    'A pinch zooms.',
    `${mod} + scroll zooms.`,
    'Shift + scroll pans; a mouse wheel pans sideways.',
    'On a track pad, the right button is a press with two fingers, or Ctrl + press on a Mac.',
    'A right click opens the menu.',
    `${alt} + drag, the middle button and Shift + right-drag rotate the 3D view.`,
    'The Hand tool pans.',
    'The flat view never turns: a gesture that rotates pans there.',
  ]
}
