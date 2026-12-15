import { thereIn } from '../../model/phases'
import { FIXTURE_PHASES, phasesFixtureMoved } from '../../model/phasesFixture'
import type { ArchDocument, ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'

/*
 * For tests: a drawing in which a connector that was bent by hand has an end on a shape that a later phase
 * draws elsewhere. "Review" stands in another place from "Pilot" on (`phasesFixtureMoved`), and its connector
 * to the manual deploy, which "Today" and "Pilot" both draw, has two bend points north of the row.
 */

export const { today: TODAY, pilot: PILOT } = FIXTURE_PHASES

/** The connector that is bent by hand: from "Review" to "Manual deploy". */
export const BENT = 'e_review_manual_deploy'

/** A connector of which no end ever stands elsewhere: from "Manual deploy" to "Production". */
export const BESIDE = 'e_manual_deploy_production'

export const BENDS: readonly Vec2[] = [{ x: 180, z: 0 }, { x: 300, z: 0 }]

/** What a pull on the bent connector says while "Pilot" is shown. */
export const ASIDE_SAYS = 'From “Pilot” on an end of this connector stands elsewhere. Show an earlier phase to bend it.'

/** That drawing; `alsoBent` are more connectors that are given the same two bend points. */
export function bentFixture(alsoBent: readonly ID[] = []): ArchDocument {
  const doc = phasesFixtureMoved()
  for (const id of [BENT, ...alsoBent]) doc.edges[id].waypoints = BENDS.map((point) => ({ ...point }))
  return doc
}

/** A press on a phase, as the window makes it in the view of the phases: it is shown and holds the stage; null shows no phase. */
export function showPhase(phase: ID | null): void {
  useUI.getState().showPhase(phase)
  useUI.getState().holdPhase(phase === null ? null : { phase, ...thereIn(useDoc.getState().doc, phase, null) })
}
