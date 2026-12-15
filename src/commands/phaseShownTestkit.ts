import { thereIn } from '../model/phases'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'

/** A press on a phase, as the window makes it: the phase is shown, holds the stage and is in hand. Null: no phase. For tests. */
export function pressPhase(phase: ID | null): void {
  useUI.getState().showPhase(phase)
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(useDoc.getState().doc, phase, null) })
  useDoc.getState().setPhaseForNew(phase)
}
