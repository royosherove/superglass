import { inFactory } from '../../commands/interface'
import { factoryGraph } from '../../factory/runStore'
import type { FactoryGraph } from '../../factory/engine'
import type { ID } from '../../model/types'
import { pointsNow } from '../../startEnd/now'
import type { PointsOfShape, Which } from '../../startEnd/points'
import { pressOn } from '../../startEnd/press'
import type { Press } from '../../startEnd/press'
import { useDoc } from '../../store/docStore'

/**
 * THE ONE DOOR OF THE PAGE to the start points and end points of the document on the stage: the commands, the
 * right click's rows and the flags all ask here, so a menu and a flag never differ.
 *
 * What the drawing reads by itself counts in AI factory alone. In Basic only what a person set does (a plain
 * drawing of boxes and arrows would else wear a start flag on its first box and an end flag on its last), and
 * no reading of the drawing as a factory is asked for there at all. The graph is the one the app keeps for the
 * document on the stage (`factoryGraph`): no second reading is made.
 */
function readingOnPage(): { graph: FactoryGraph | null; byReading: boolean } {
  const byReading = inFactory()
  return { graph: byReading ? factoryGraph() : null, byReading }
}

/** The shapes of the diagram on the stage that are a start point, an end point or both, in reading order. */
export function pointsOnPage(): ReadonlyMap<ID, PointsOfShape> {
  const { graph, byReading } = readingOnPage()
  return pointsNow(useDoc.getState().doc, graph, byReading)
}

/** What one press of "Set" or "Remove" does to those shapes of the diagram on the stage. */
export function pressOnPage(ids: readonly ID[], which: Which): Press {
  const { graph, byReading } = readingOnPage()
  return pressOn(useDoc.getState().doc, graph, byReading, ids, which)
}
