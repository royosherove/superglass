import { toast } from '../../commands/context'
import { phasesOf } from '../../model/phases'
import type { ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { toWhereAPhaseHolds } from '../phases/actions'
import { keyboardOnBar } from '../phases/store'
import { NO_PHASES_SAID } from './words'

/** The place that shows the roadmap in place of the sheet, where one is open: how it is brought up there. */
let inPlace: (() => void) | null = null

/**
 * Says that a place shows the roadmap's table in place of the sheet (the dock of the view "Phases", while that
 * view is open), with how it is brought up there; null takes it back. This folder names no view: the place says so itself.
 */
export function roadmapShowsIn(place: (() => void) | null): void {
  inPlace = place
}

/**
 * "Show the roadmap": where a place shows the table, there (never a second table over it); else the sheet
 * "Roadmap". On a drawing with no phases, says that it has none and how to add them.
 */
export function showRoadmap(): void {
  if (phasesOf(useDoc.getState().doc).length === 0) toast(NO_PHASES_SAID, 'info')
  else if (inPlace) inPlace()
  else useUI.getState().openDialog('roadmap')
}

/** The phase on the stage, else the one in hand on the bar, else the drawing's first: the row the sheet opens on. */
export function phaseToOpenOn(): ID | null {
  const ui = useUI.getState()
  return ui.phaseHolds?.phase ?? ui.phaseAt ?? phasesOf(useDoc.getState().doc)[0]?.id ?? null
}

/**
 * Shows a phase on the stage and closes the sheet: it stays where a phase holds the stage and goes to Phases from
 * any other view (the phases' one rule, `toWhereAPhaseHolds`). The keyboard goes to that phase on the bar, not back
 * to where the sheet was opened from: the arrows go on from it.
 */
export function showPhaseOnStage(phase: ID): void {
  toWhereAPhaseHolds()
  const ui = useUI.getState()
  ui.showPhase(phase)
  ui.openDialog(null)
  keyboardOnBar()
}
