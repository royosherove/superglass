import { historyStep, useDoc } from './docStore'

/**
 * Calls `then` once Undo takes back the step that is the newest now. Not for the undo of another step, and never
 * twice: Redo does the step again, and it is not heard any more. Forgotten once the step has left the history.
 *
 * A step is known by the drawing that it goes back to, which the history keeps as one object for as long as it
 * keeps the step.
 */
export function onceStepUndone(then: () => void): void {
  const step = useDoc.getState().past.at(-1)
  if (!step) return
  const forget = useDoc.subscribe((state, before) => {
    if (state.past === before.past) return
    const undone = historyStep() === 'undo' && before.past.at(-1) === step
    if (!undone && state.past.includes(step)) return
    forget()
    if (undone) then()
  })
}
