import { parseSpan } from '../factory/words/parse'
import type { FactoryGraph, Link, Station } from '../factory/engine/types'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { show, showSome, showWhole } from './fields'

/**
 * The line of a run on times that stand in a label alone: "job card, 5 min". A run reads the field `takes` of a
 * shape and no label, so whoever wrote the time is told once, with the operation that says it.
 */

/** A number with a unit of time that is one in any label: "5 min", "24h", "30s", "2 days". A lone "m" or "d" is as often a length or a word, and "1990s" is a decade. */
const TIME = /(?<![\w.$€£])\d{1,4}(?:[.,]\d+)?(?: ?(?:secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|weeks?)|(?<![12]\d{3})s)(?![\w/])/i

/** A label past so many letters is prose, and is not read. */
const LETTERS_MOST = 200

/** The time that a label says, in seconds; null where it says none. */
export function timeInLabel(label: string): number | null {
  const found = label.length > LETTERS_MOST ? null : TIME.exec(label)
  const seconds = found ? parseSpan(found[0]) : null
  return seconds !== null && seconds > 0 ? seconds : null
}

interface Timed {
  label: string
  seconds: number
  /** The shape that would say it. */
  shape: Station
}

function nodeOf(doc: ArchDocument, { diagram, nodeId }: Pick<Station, 'diagram' | 'nodeId'>): NodeItem | undefined {
  return (diagram === null ? doc : doc.diagrams?.[diagram])?.nodes[nodeId]
}

/** The labels with a time, of the shapes and the connectors that take part in a run, where the shape says no `takes` of its own. */
function timedLabels(doc: ArchDocument, graph: FactoryGraph): Timed[] {
  const says = (station: Station): boolean => nodeOf(doc, station)?.factory?.takes !== undefined
  const read = (label: string, shape: Station | undefined): Timed[] => {
    const seconds = shape && shape.role !== 'none' && !says(shape) ? timeInLabel(label) : null
    return shape && seconds !== null ? [{ label, seconds, shape }] : []
  }
  // The time on a connector is of the work that is handed over: the shape that it leads to does it.
  const ofLink = (link: Link): Timed[] => (link.role === 'link' ? [] : read(link.label, graph.stations.get(link.to)))
  return [...[...graph.stations.values()].flatMap((station) => read(station.label, station)), ...[...graph.links.values()].flatMap(ofLink)]
}

const inDiagram = (diagram: ID | null): string => (diagram === null ? '' : `"diagram": ${showWhole(diagram)}, `)

/** The one line of a run on those labels, or null where there is none. `doc`: with its main diagram open. */
export function timesNotRead(doc: ArchDocument, graph: FactoryGraph): string | null {
  const timed = timedLabels(doc, graph)
  if (timed.length === 0) return null
  const [{ seconds, shape }] = timed
  const operation = `{ "op": "updateShape", ${inDiagram(shape.diagram)}"shape": ${showWhole(shape.nodeId)}, "factory": { "takes": ${seconds} } }`
  return `A time in a label is not read: ${showSome(timed, ({ label }) => show(label.replace(/\s+/g, ' ').trim()))}. A run reads "takes" of a shape, in seconds: ${operation}`
}
