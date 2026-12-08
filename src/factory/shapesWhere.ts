import { PatternWork } from '../model/labelPattern'
import { shapeTest } from '../model/shapeFilter'
import type { ShapeFilter } from '../model/shapeFilter'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { diagramOf, readingOrder, stationOf, takesPart } from './advice/read'
import { refOf } from './advice/rules'
import type { FactoryGraph, Station } from './engine/types'

/**
 * The shapes of a whole document that a filter "which shapes" names, of those `among` lets through: each shape
 * of the document once (the first copy where several shapes share one diagram inside), the main diagram first,
 * every diagram in reading order. The filter's test is made once a diagram, where the names of its layers and
 * zones are looked up: a name that a diagram does not have matches nothing there.
 *
 * `patterns` counts what the filter's patterns take over the whole document: a filter that is too costly for it
 * throws. Whoever asks several filters for one answer hands the same count to each: they have one budget.
 */
function shapesNamed(doc: ArchDocument, graph: FactoryGraph, filter: ShapeFilter, among: (station: Station) => boolean, patterns: PatternWork): Station[] {
  const tests = new Map<ID | null, (node: NodeItem) => boolean>()
  const isNamed = (station: Station): boolean => {
    const content = diagramOf(doc, station.diagram)
    if (!content || !Object.hasOwn(content.nodes, station.nodeId)) return false
    let test = tests.get(station.diagram)
    if (!test) {
      test = shapeTest(content, filter, undefined, patterns)
      tests.set(station.diagram, test)
    }
    return test(content.nodes[station.nodeId])
  }
  const named = [...graph.stations.values()].filter((station) => among(station) && stationOf(graph, refOf(station)) === station && isNamed(station))
  return readingOrder(doc, [...named.filter((station) => station.diagram === null), ...named.filter((station) => station.diagram !== null)])
}

/**
 * The shapes of a whole document that a filter "which shapes" names and that take part in a run.
 *
 * For whatever is about some of the shapes of every drawing. Pure.
 */
export function shapesWhere(doc: ArchDocument, graph: FactoryGraph, filter: ShapeFilter, patterns = new PatternWork()): Station[] {
  return shapesNamed(doc, graph, filter, takesPart, patterns)
}

/**
 * The shapes a filter names that take NO part in a run (scenery: a shared filesystem, a note), which
 * `shapesWhere` leaves out. For a sentence that says why nothing was found though a shape is named so.
 */
export function shapesApartWhere(doc: ArchDocument, graph: FactoryGraph, filter: ShapeFilter, patterns = new PatternWork()): Station[] {
  return shapesNamed(doc, graph, filter, (station) => !takesPart(station), patterns)
}
