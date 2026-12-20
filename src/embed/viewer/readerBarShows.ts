/**
 * When the bar of a reader stands: while the pointer is over the frame, while a control of the bar has the
 * keyboard, and for a while after a touch. At any other time nothing of the bar is drawn.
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
}

export const NOTHING_HEARD: BarHeard = { over: false, held: false, touches: 0 }

/**
 * A thing heard. The focus by the keyboard is the focus that a browser shows with a ring: a control that a
 * press or a touch gave the focus does not hold the bar. The pointer does, while it is over the frame, and
 * the touch for its while.
 */
export type Heard = 'pointer over' | 'pointer away' | 'touch' | 'touch rested' | 'focus by the keyboard' | 'focus gone'

const FOLLOWS: Record<Heard, (heard: BarHeard) => Partial<BarHeard>> = {
  'pointer over': () => ({ over: true }),
  'pointer away': () => ({ over: false }),
  touch: ({ touches }) => ({ touches: touches + 1 }),
  'touch rested': () => ({ touches: 0 }),
  'focus by the keyboard': () => ({ held: true }),
  'focus gone': () => ({ held: false }),
}

/** What the bar has heard once it hears one thing more; the same answer where that changes nothing. */
export function hearing(heard: BarHeard, next: Heard): BarHeard {
  const follows = FOLLOWS[next](heard)
  const changes = (Object.keys(follows) as (keyof BarHeard)[]).some((part) => follows[part] !== heard[part])
  return changes ? { ...heard, ...follows } : heard
}

export const barStands = ({ over, held, touches }: BarHeard): boolean => over || held || touches > 0
