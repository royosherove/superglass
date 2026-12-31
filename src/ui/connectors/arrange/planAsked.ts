import { planTidy } from '../../../api/connectorTidy'
import type { TidyPlan } from '../../../api/connectorTidy'
import type { ArchDocument, ID } from '../../../model/types'
import { planPress, shapesToArrange } from './arrangeShapes'
import type { ArrangeRequest, PressPlan } from './arrangeShapes'

/**
 * What a press asks to have planned, as plain data, and the one function that plans it. It is the same function on
 * the page and in the worker (./arrange.worker.ts), so the plan is the same wherever it is reckoned.
 */
export interface ArrangementAsked {
  of: 'arrangement'
  doc: ArchDocument
  request: ArrangeRequest
  /** The shapes to arrange among themselves where everything is refused (`planPress`). */
  instead: readonly ID[] | null
}

export interface TidyAskedFor {
  of: 'tidy'
  doc: ArchDocument
  ids: readonly ID[]
  whole: boolean
}

export type PlanAsked = ArrangementAsked | TidyAskedFor
export type PlanOf<Asked extends PlanAsked> = Asked extends TidyAskedFor ? TidyPlan : PressPlan

export function planAsked<Asked extends PlanAsked>(asked: Asked): PlanOf<Asked>
export function planAsked(asked: PlanAsked): PressPlan | TidyPlan {
  return asked.of === 'tidy' ? planTidy(asked.doc, asked.ids, asked.whole) : planPress(asked.doc, asked.request, asked.instead)
}

/** The shapes that an arrangement may set elsewhere. */
export const shapesAsked = ({ doc, request }: ArrangementAsked): number => shapesToArrange(doc, request).length

/** From so many shapes to arrange times shapes and connectors of the drawing, and connectors to tidy times connectors of the drawing, a plan may take longer than a third of a second. */
const LONG_ARRANGEMENT = 200
const LONG_TIDY = 900

/** Whether a plan may take so long that a person would see the page stand still: told from the work that is due, never by a clock. */
export function mayTakeLong(asked: PlanAsked): boolean {
  const connectors = Object.keys(asked.doc.edges).length
  if (asked.of === 'tidy') return asked.ids.length * connectors > LONG_TIDY
  return shapesAsked(asked) * (Object.keys(asked.doc.nodes).length + connectors) > LONG_ARRANGEMENT
}
