/**
 * When the bar of a reader stands: while the pointer is over the frame, while a control of the bar has the
 * keyboard, and for a while after a touch. At any other time nothing of the bar is drawn. A touch that comes
 * while the bar is away brings it and presses none of its controls.
 */

/** How long the bar stands after a touch, in milliseconds. */
export const TOUCH_STANDS = 4000

/** What the bar has heard of its frame. */
export interface BarHeard {
  /** The pointer of a mouse or a pen is over the frame. */
  over: boolean
  /** A control of the bar has the focus, and got it from the keyboard. */
  held: boolean
  /** The count of touches since the bar last rested; nought once it has rested. */
  touches: number
  /** The last touch came while the bar was away and brought it: the press that a browser makes of that touch is no press on a control. */
  brought: boolean
}

export const NOTHING_HEARD: BarHeard = { over: false, held: false, touches: 0, brought: false }

export const barStands = ({ over, held, touches }: BarHeard): boolean => over || held || touches > 0

/**
 * A thing heard. The focus by the keyboard is the focus that a browser shows with a ring: a control that a
 * press or a touch gave the focus does not hold the bar. The pointer does, while it is over the frame, and
 * the touch for its while. The press of the touch that brought the bar is let go where it meets a control; a
 * mouse over the frame, a control that the keyboard holds and the rest of the bar put that touch in the past too.
 */
export type Heard = 'pointer over' | 'pointer away' | 'touch' | 'touch rested' | 'press let go' | 'focus by the keyboard' | 'focus gone'

const FOLLOWS: Record<Heard, (heard: BarHeard) => Partial<BarHeard>> = {
  'pointer over': () => ({ over: true, brought: false }),
  'pointer away': () => ({ over: false }),
  touch: (heard) => ({ touches: heard.touches + 1, brought: !barStands(heard) }),
  'touch rested': () => ({ touches: 0, brought: false }),
  'press let go': () => ({ brought: false }),
  'focus by the keyboard': () => ({ held: true, brought: false }),
  'focus gone': () => ({ held: false }),
}

/** What the bar has heard once it hears one thing more; the same answer where that changes nothing. */
export function hearing(heard: BarHeard, next: Heard): BarHeard {
  const follows = FOLLOWS[next](heard)
  const changes = (Object.keys(follows) as (keyof BarHeard)[]).some((part) => follows[part] !== heard[part])
  return changes ? { ...heard, ...follows } : heard
}
