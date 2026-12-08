/**
 * Which gesture of the pointer pans the view, orbits it and selects with a box: the one table every reader asks
 * (the stage, the status bar, the shortcuts sheet, Settings). Pure: it knows no browser, no store and no key's name.
 *
 * Three actions stand on three gestures, never two on one and none without. The box is never on the right
 * button: only a press of the left one knows what is under it, and a box begins on an empty place. So four
 * arrangements are valid, and what is kept in a browser is read back as one of them or as the defaults whole.
 *
 * What is NOT in the table stays as it is under every arrangement: Alt + drag, the middle button and Shift +
 * right-drag orbit, Space and the Hand tool pan, the wheel zooms (src/scene/stage/StageControls.ts).
 */

export type Action = 'pan' | 'orbit' | 'box'

/**
 * `drag`: the left button on an empty place. `modDrag`: the same with Cmd held on a Mac, Ctrl elsewhere.
 * `rightDrag`: the right button, wherever it lands.
 */
export type Gesture = 'drag' | 'modDrag' | 'rightDrag'

/** Each action's one gesture. */
export type Gestures = Readonly<Record<Action, Gesture>>

/** What a drag does to the view. */
export type ViewAction = Exclude<Action, 'box'>

export const ACTIONS: readonly Action[] = ['pan', 'orbit', 'box']

const LEFT_GESTURES: readonly Gesture[] = ['drag', 'modDrag']
const ALL_GESTURES: readonly Gesture[] = [...LEFT_GESTURES, 'rightDrag']

/** The owner's (26 November): a drag on an empty place pans, a right drag orbits, Cmd + drag draws the box. */
export const DEFAULT_GESTURES: Gestures = { pan: 'drag', orbit: 'rightDrag', box: 'modDrag' }

/** The gestures an action can be given. */
export function offered(action: Action): readonly Gesture[] {
  return action === 'box' ? LEFT_GESTURES : ALL_GESTURES
}

/** The action that stands on a gesture: in an arrangement every gesture has one. */
export function holder(gestures: Gestures, gesture: Gesture): Action {
  return ACTIONS.find((action) => gestures[action] === gesture) as Action
}

function isArrangement(gestures: Record<Action, unknown>): gestures is Gestures {
  const taken = ACTIONS.map((action) => gestures[action])
  return ACTIONS.every((action) => (offered(action) as readonly unknown[]).includes(gestures[action])) && new Set(taken).size === ACTIONS.length
}

/** What was kept, as a valid arrangement; the defaults whole for anything else. */
export function read(kept: unknown): Gestures {
  if (typeof kept !== 'object' || kept === null) return DEFAULT_GESTURES
  const { pan, orbit, box } = kept as Record<Action, unknown>
  const gestures = { pan, orbit, box }
  return isArrangement(gestures) ? gestures : DEFAULT_GESTURES
}

/** Whether an arrangement is the defaults: nothing for a reset to bring back. */
export function areDefaults(gestures: Gestures): boolean {
  return ACTIONS.every((action) => gestures[action] === DEFAULT_GESTURES[action])
}

export interface Given {
  gestures: Gestures
  /** The other actions that stand on another gesture than before, in the table's order. */
  moved: Action[]
}

/**
 * Gives an action a gesture. The action that held it takes the giver's old one, a swap. Where that would put
 * the box on the right button, the box takes the other left gesture and the third action the right drag. A
 * gesture the action is not offered, or has already, changes nothing.
 */
export function give(gestures: Gestures, action: Action, gesture: Gesture): Given {
  if (gestures[action] === gesture || !offered(action).includes(gesture)) return { gestures, moved: [] }
  const was = gestures[action]
  const other = holder(gestures, gesture)
  const next: Record<Action, Gesture> = { ...gestures, [action]: gesture, [other]: was }
  if (next.box === 'rightDrag') {
    const third = action === 'pan' ? 'orbit' : 'pan'
    next.box = next[third]
    next[third] = 'rightDrag'
  }
  return { gestures: next, moved: ACTIONS.filter((a) => a !== action && next[a] !== gestures[a]) }
}

/** What a press of the left button on an empty place begins, with or without Cmd (Ctrl) held as it goes down. */
export function leftDragOnEmpty(gestures: Gestures, mod: boolean): Action {
  return holder(gestures, mod ? 'modDrag' : 'drag')
}

/** What a drag of the right button does to the view, wherever it begins. */
export function rightDragDoes(gestures: Gestures): ViewAction {
  return gestures.pan === 'rightDrag' ? 'pan' : 'orbit'
}

/** How far a mouse's press may travel, in CSS pixels, and still be a click: on the right button and on an empty place. */
export const CLICK_TRAVEL = 4

/** Whether a press that has travelled this far is still a click and no drag. */
export function stillAClick(px: number): boolean {
  return px <= CLICK_TRAVEL
}
