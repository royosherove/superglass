import { create } from 'zustand'

/** What the dock of the view "Phases" is asked for from outside it: the keyboard on the table's row in hand. */
interface DockState {
  keyboard: boolean
}

export const usePhasesDock = create<DockState>(() => ({ keyboard: false }))

/** Asks the keyboard onto the row in hand of the dock's table (the first row when none is). */
export function keyboardOnTable(): void {
  usePhasesDock.setState({ keyboard: true })
}

/** The table has taken the keyboard. */
export function keyboardOnTableServed(): void {
  usePhasesDock.setState({ keyboard: false })
}
