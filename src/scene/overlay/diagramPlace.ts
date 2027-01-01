import { shortNameInMarks } from '../../commands/shortNameInMarks'
import { breadcrumbs, trailOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'

/**
 * Where the open diagram sits when it is the inside of a shape, in the words the stage's menu and the hint on
 * an empty diagram use. At the root there is no outside to name, and nothing here applies.
 */

export interface DiagramPlace {
  /** Text of the shape that was exploded to get here, on one line. Empty when that shape has no text. */
  shape: string
  /** Name of the diagram that shape is in: the one that closing the open diagram goes back to. */
  parent: string
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/** Null while the root diagram is open. */
export function diagramPlace(doc: ArchDocument): DiagramPlace | null {
  const trail = trailOf(doc)
  const outside = trail[trail.length - 1]
  if (!doc.openDiagramId || !outside) return null
  const crumbs = breadcrumbs(doc)
  return {
    shape: oneLine(outside.nodes[outside.viaNodeId]?.label ?? ''),
    // The open diagram is the last crumb; the one it was reached from comes just before it.
    parent: oneLine(crumbs[crumbs.length - 2].name),
  }
}

/**
 * Somebody's own name for something, set inside a sentence: on one line, between marks that it cannot close, and
 * cut short, by whole letters, when it would crowd the sentence out.
 */
export const quoteName = (name: string, max = 32): string => shortNameInMarks(oneLine(name), max)
