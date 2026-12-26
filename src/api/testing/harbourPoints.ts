import { createDocument } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { applyOps } from '../ops'

/** The two words of a shape that say a point of a run, as a file names them. */
export const POINTS = ['startPoint', 'endPoint'] as const
export type Point = (typeof POINTS)[number]
export const OTHER: Record<Point, Point> = { startPoint: 'endPoint', endPoint: 'startPoint' }

/** The shape that stands in the diagram inside the pier. */
export const INSIDE = 'winch'

/**
 * A small drawing for the rows of the two points: a pier and a deck, a text (the bell) and a note (the log), and
 * inside the pier a winch beside a text (the tag).
 */
export function harbour(): ArchDocument {
  return applyOps(createDocument('Harbour'), [
    { op: 'addShape', id: 'pier', label: 'Pier' },
    { op: 'addShape', id: 'deck', label: 'Deck' },
    { op: 'addShape', id: 'bell', kind: 'text', label: 'Bell' },
    { op: 'addShape', id: 'log', kind: 'note', label: 'Log' },
    { op: 'createSubDiagram', shape: 'pier', name: 'Under the pier' },
    { op: 'addShape', diagram: 'Under the pier', id: INSIDE, label: 'Winch' },
    { op: 'addShape', diagram: 'Under the pier', id: 'tag', kind: 'text', label: 'Tag' },
  ]).doc
}

/** A shape of the drawing by its id, in the main diagram or inside the pier. */
export function shapeOf(doc: ArchDocument, id: string): NodeItem {
  const found = doc.nodes[id] ?? Object.values(doc.diagrams ?? {}).flatMap((inside) => Object.values(inside.nodes)).find((node) => node.id === id)
  if (!found) throw new Error(`no shape ${id}`)
  return found
}
