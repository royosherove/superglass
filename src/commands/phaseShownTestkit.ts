import { NOTHING_WORN } from '../factory/story/looksAt'
import { thereIn } from '../model/phases'
import type { ID } from '../model/types'
import { useDoc } from '../store/docStore'
import { wearOnStage } from '../store/shapeOnStage'
import { useUI } from '../store/uiStore'

/** A press on a phase, as the window makes it: the phase is shown, holds the stage and is in hand. Null: no phase. For tests. */
export function pressPhase(phase: ID | null): void {
  useUI.getState().showPhase(phase)
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(useDoc.getState().doc, phase, null) })
  useDoc.getState().setPhaseForNew(phase)
}

/** The later of the two phases that `showLaterNames` gives the drawing. */
export const LATER_PHASE = { id: 'p-later', name: 'Pilot' }

/** Gives the drawing two phases, and these shapes of it the names that they have from the later one on, and presses that phase. For tests. */
export function showLaterNames(names: Readonly<Record<ID, string>>): void {
  useDoc.getState().apply((draft) => {
    draft.phases = [{ id: 'p-first', name: 'Today' }, LATER_PHASE]
    for (const [id, label] of Object.entries(names)) draft.nodes[id].later = [{ from: LATER_PHASE.id, label }]
  })
  pressPhase(LATER_PHASE.id)
}

/** Has these shapes wear the names that the step of a told story gives them. For tests. */
export function wearNames(names: Readonly<Record<ID, string>>): void {
  wearOnStage(new Map(Object.entries(names).map(([id, label]) => [id, { label }])))
}

/** No phase is shown and no story is told: every shape has the name of the file again. For tests. */
export function drawnAsFile(): void {
  wearOnStage(NOTHING_WORN)
  pressPhase(null)
}
