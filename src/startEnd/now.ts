import type { FactoryGraph } from '../factory/engine'
import type { ArchDocument, ID } from '../model/types'
import { pointsOf } from './points'
import type { PointsOfShape } from './points'

/**
 * `pointsOf`, kept for the last document, graph and word: a menu, a command and every flag ask many times
 * between two changes of the drawing, and the answer is worked out once. Pure: it reads no store and makes no
 * reading of the factory of its own.
 */

let kept: { doc: ArchDocument; graph: FactoryGraph | null; byReading: boolean; points: ReadonlyMap<ID, PointsOfShape> } | null = null

export function pointsNow(doc: ArchDocument, graph: FactoryGraph | null, byReading: boolean): ReadonlyMap<ID, PointsOfShape> {
  if (!kept || kept.doc !== doc || kept.graph !== graph || kept.byReading !== byReading) {
    kept = { doc, graph, byReading, points: pointsOf(doc, graph, byReading) }
  }
  return kept.points
}
