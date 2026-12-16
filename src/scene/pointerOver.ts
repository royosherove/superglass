import { bridge } from './bridge'

/** Who asked to hear when the pointer comes onto the stage or leaves it. */
const asked = new Set<() => void>()

/**
 * The stage and the right-click menu write here whether the pointer is over the stage. Who asked is told when
 * that turns, and never at a move of the pointer that turns nothing.
 */
export function pointerIsOverStage(over: boolean): void {
  if (bridge.pointer.overStage === over) return
  bridge.pointer.overStage = over
  for (const tell of asked) tell()
}

/** Asks to be told when the pointer comes onto the stage or leaves it. The answer ends the asking. */
export function onPointerCrossesStage(tell: () => void): () => void {
  asked.add(tell)
  return () => void asked.delete(tell)
}
