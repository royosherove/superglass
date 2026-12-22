/**
 * What the frame of an embedded diagram hears of its reader, for whoever asks: the bar of the reader
 * (./readerBar.tsx) and the card of a shape (./card/shapeCard.tsx). A mouse or a pen is over the frame or has
 * left it; a touch is neither, and its press is a touch and no press.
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
}

/** Tells `hears` what the frame hears from here on. Answers with the way to stop. */
export function hearTheFrame(frame: Window, hears: FrameHears): () => void {
  const root = frame.document.documentElement
  const byTouch = (pointer: Event): boolean => (pointer as PointerEvent).pointerType === 'touch'
  const over = (pointer: Event): void => void (byTouch(pointer) || hears.over?.(pointer as PointerEvent))
  const away = (pointer: Event): void => void (byTouch(pointer) || hears.away?.())
  const down = (pointer: Event): void => (byTouch(pointer) ? hears.touch?.() : hears.press?.())
  const key = (pressed: KeyboardEvent): void => hears.key?.(pressed)
  const wheel = (): void => hears.wheel?.()
  root.addEventListener('pointerenter', over)
  root.addEventListener('pointermove', over)
  root.addEventListener('pointerleave', away)
  frame.addEventListener('pointerdown', down, true)
  frame.addEventListener('keydown', key)
  frame.addEventListener('wheel', wheel, { capture: true, passive: true })
  return () => {
    root.removeEventListener('pointerenter', over)
    root.removeEventListener('pointermove', over)
    root.removeEventListener('pointerleave', away)
    frame.removeEventListener('pointerdown', down, true)
    frame.removeEventListener('keydown', key)
    frame.removeEventListener('wheel', wheel, true)
  }
}
