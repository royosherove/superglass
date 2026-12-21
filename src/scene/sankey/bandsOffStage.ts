import { sankeyLaid } from '../../geometry/sankeyLaid'
import { sankeysOf } from '../../model/sankey'
import type { ArchDocument, ID } from '../../model/types'
import { isEdgeShown } from '../../store/selectors'
import { useUI, type UIState } from '../../store/uiStore'

/** What was last answered, and for which drawing and which stage. */
interface Answered {
  doc: ArchDocument
  shown: UIState['shownNodeIds']
  holds: UIState['phaseHolds']
  off: ReadonlySet<ID> | undefined
}

let answered: Answered | undefined

/**
 * The bands of the Sankeys of a drawing that are not on the stage: a band is a connector, and it is there by
 * the rule of every connector (../../store/selectors.ts: both its bars are on the stage, and the phase on the
 * stage has not taken it away). Undefined while every band is there.
 *
 * THE VERY SAME SET COMES BACK while it holds the same bands, whatever else of the drawing or the stage
 * changed: the bands as they are drawn are kept by the set they were asked with (./bandArrays.ts), so the
 * view and the pointer share one answer and nothing is made anew for a change that takes no band off.
 */
export function bandsOffStage(doc: ArchDocument): ReadonlySet<ID> | undefined {
  const { shownNodeIds: shown, phaseHolds: holds } = useUI.getState()
  if (answered?.doc === doc && answered.shown === shown && answered.holds === holds) return answered.off
  const ids = sankeysOf(doc)
    .flatMap(({ id }) => sankeyLaid(doc, id)?.bands ?? [])
    .filter((band) => !isEdgeShown(band))
    .map((band) => band.id)
  const before = answered?.off
  const off = ids.length === 0 ? undefined : before && before.size === ids.length && ids.every((id) => before.has(id)) ? before : new Set(ids)
  answered = { doc, shown, holds, off }
  return off
}

/** The hook of a view for the same set: the view renders again when the stage shows other shapes or another phase holds it. */
export function useBandsOffStage(doc: ArchDocument): ReadonlySet<ID> | undefined {
  useUI((s) => s.shownNodeIds)
  useUI((s) => s.phaseHolds)
  return bandsOffStage(doc)
}
