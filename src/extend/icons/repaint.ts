import { isFormerFill, lookArtwork } from '../../art/registry'
import { shapeThemeOf } from '../../model/themes'
import type { ArchDocument, NodeItem } from '../../model/types'
import { diagramsOf } from './diagrams'

/**
 * "Repaint this drawing": the shapes of a drawing that still wear a FORMER paper of the set the drawing is in
 * take the colour the set gives them now. A colour a person chose stays: only a
 * colour the set itself gave in an earlier state is the set's to change (`isFormerFill`, from the papers the
 * shelf keeps for good: ./papers.ts). A set never writes a drawing: this is a person's press, and one undo step.
 *
 * Pure: it reads a document and the registry. Loaded with the first drawing in a set from outside.
 */

/** The colour `node` takes at a repaint, or null for a shape that keeps the one it has. */
function presentFill(node: NodeItem, set: string): string | null {
  if (node.artSvg || !node.art?.startsWith(`${set}/`) || !isFormerFill(set, node.style.fill)) return null
  const present = lookArtwork(node.art)?.bodyFill
  return present !== undefined && present.toLowerCase() !== node.style.fill.toLowerCase() ? present : null
}

/** How many shapes of a document, in all its diagrams, still wear a former paper of the set it is drawn in. */
export function wearingFormerPaper(doc: ArchDocument): number {
  const set = shapeThemeOf(doc)
  let shapes = 0
  for (const diagram of diagramsOf(doc)) for (const node of Object.values(diagram.nodes)) if (presentFill(node, set) !== null) shapes++
  return shapes
}

/**
 * Gives each of those shapes the set's present colour, IN PLACE: for a draft of the store, so that it is one
 * undo step (`useDoc.getState().apply(repaint)`).
 */
export function repaint(doc: ArchDocument): void {
  const set = shapeThemeOf(doc)
  for (const diagram of diagramsOf(doc)) {
    for (const node of Object.values(diagram.nodes)) {
      const present = presentFill(node, set)
      if (present !== null) node.style.fill = present
    }
  }
}
