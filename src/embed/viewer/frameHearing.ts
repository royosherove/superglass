import type { ID } from '../../model/types'

/**
 * What the frame of an embedded diagram hears of its reader, for whoever asks: the bar of the reader
 * (./readerBar.tsx) and the card of a shape (./card/shapeCard.tsx). A mouse or a pen is over the frame or has
 * left it; a touch is neither, and its press is a touch and no press. The frame is listened to once, however
 * many ask: each is told what it asked for, in the order of asking. One thing is told by the bar itself: that
 * its reader went to a shape by "Find" (`tellFound`).
 */
export interface FrameHears {
  /** A mouse or a pen came over the frame or moved there. */
  over?: (pointer: PointerEvent) => void
  /** The mouse or the pen left the frame. */
  away?: () => void
  /** A finger came down. */
  touch?: () => void
  /** A button of a mouse or the tip of a pen came down. */
  press?: () => void
  key?: (pressed: KeyboardEvent) => void
  /** The wheel turned. */
  wheel?: () => void
  /** The page moved the frame in its window: the window shows more of the frame, or less. A frame that stays whole in the window while it moves is not told. */
  shifted?: () => void
  /** The reader went to this shape by "Find" (./nameFinder.tsx), which lit it. */
  found?: (shape: ID) => void
}

/** The listeners of a frame and those who are told. */
interface Hearing {
  askers: Set<FrameHears>
  stop: () => void
}

const HEARINGS = new WeakMap<Window, Hearing>()

/** The shares of the frame in the window at which the browser tells that the share has changed: each hundredth. */
const SHARES = Array.from({ length: 101 }, (_, step) => step / 100)

function listenTo(frame: Window): Hearing {
  const askers = new Set<FrameHears>()
  const each = (tell: (asker: FrameHears) => void): void => [...askers].forEach(tell)
  const root = frame.document.documentElement
  const byTouch = (pointer: Event): boolean => (pointer as PointerEvent).pointerType === 'touch'
  const over = (pointer: Event): void => void (byTouch(pointer) || each((asker) => asker.over?.(pointer as PointerEvent)))
  const away = (pointer: Event): void => void (byTouch(pointer) || each((asker) => asker.away?.()))
  const down = (pointer: Event): void => each((asker) => (byTouch(pointer) ? asker.touch?.() : asker.press?.()))
  const key = (pressed: KeyboardEvent): void => each((asker) => asker.key?.(pressed))
  const wheel = (): void => each((asker) => asker.wheel?.())
  // A browser without the observer tells of no move: the card then stays as it stood.
  const inSight = typeof IntersectionObserver === 'function' ? new IntersectionObserver(() => each((asker) => asker.shifted?.()), { threshold: SHARES }) : undefined
  root.addEventListener('pointerenter', over)
  root.addEventListener('pointermove', over)
  root.addEventListener('pointerleave', away)
  frame.addEventListener('pointerdown', down, true)
  frame.addEventListener('keydown', key)
  frame.addEventListener('wheel', wheel, { capture: true, passive: true })
  inSight?.observe(root)
  const stop = (): void => {
    root.removeEventListener('pointerenter', over)
    root.removeEventListener('pointermove', over)
    root.removeEventListener('pointerleave', away)
    frame.removeEventListener('pointerdown', down, true)
    frame.removeEventListener('keydown', key)
    frame.removeEventListener('wheel', wheel, true)
    inSight?.disconnect()
  }
  return { askers, stop }
}

/** Tells `hears` what the frame hears from here on. Answers with the way to stop. */
export function hearTheFrame(frame: Window, hears: FrameHears): () => void {
  const hearing = HEARINGS.get(frame) ?? listenTo(frame)
  HEARINGS.set(frame, hearing)
  hearing.askers.add(hears)
  return () => {
    if (!hearing.askers.delete(hears) || hearing.askers.size > 0) return
    hearing.stop()
    HEARINGS.delete(frame)
  }
}

/** Tells whoever hears the frame that its reader went to a shape by "Find"; nobody where nobody listens. */
export function tellFound(frame: Window, shape: ID): void {
  HEARINGS.get(frame)?.askers.forEach((asker) => asker.found?.(shape))
}
