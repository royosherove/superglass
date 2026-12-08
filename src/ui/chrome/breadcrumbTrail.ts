import { breadcrumbs, isInsideSubDiagram } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'

/**
 * Where the open diagram sits among the diagrams it was opened from, as the breadcrumb on the stage shows it
 * (ARCHITECTURE.md section 4.10). Pure, so the trail and the way a deep one folds can be tested without a browser.
 */

export interface TrailCrumb {
  /** null for the root diagram. */
  diagramId: ID | null
  name: string
  /** How many diagrams have to close to get back to this one. 0 is the diagram that is open. */
  levelsUp: number
}

/**
 * The path from the root diagram to the open one, root first.
 * Empty while the root is open: there is nowhere to go back to, so there is no breadcrumb.
 */
export function trailCrumbs(doc: ArchDocument): TrailCrumb[] {
  if (!isInsideSubDiagram(doc)) return []
  const crumbs = breadcrumbs(doc)
  // An open diagram with nothing underneath it has no way back either.
  if (crumbs.length < 2) return []
  return crumbs.map((crumb, i) => ({
    diagramId: crumb.diagramId,
    // A file from elsewhere may carry an empty name; there must still be something to read and to click.
    name: crumb.name.trim() || (crumb.diagramId === null ? 'Untitled diagram' : 'Diagram'),
    levelsUp: crumbs.length - 1 - i,
  }))
}

/** True when two trails would draw the same breadcrumb. */
export function sameTrail(a: readonly TrailCrumb[], b: readonly TrailCrumb[]): boolean {
  return (
    a.length === b.length &&
    a.every((crumb, i) => crumb.diagramId === b[i].diagramId && crumb.name === b[i].name && crumb.levelsUp === b[i].levelsUp)
  )
}

/** One piece of the breadcrumb: a diagram by name, or the diagrams in the middle of a deep trail folded into one. */
export type TrailPart = { type: 'crumb'; crumb: TrailCrumb } | { type: 'folded'; crumbs: TrailCrumb[] }

/** The most names shown side by side. A deeper trail folds its middle, so the bar stays short of the view cube. */
export const MAX_TRAIL_NAMES = 4

/**
 * The trail as the breadcrumb lays it out. Up to `maxNames` diagrams show by name. Beyond that the root, the
 * diagram just above the open one and the open one keep their names (they are where "to the top" and "back"
 * lead), and everything between them folds into a single menu.
 */
export function trailParts(crumbs: readonly TrailCrumb[], maxNames = MAX_TRAIL_NAMES): TrailPart[] {
  const named = (crumb: TrailCrumb): TrailPart => ({ type: 'crumb', crumb })
  // Folding needs at least two diagrams in the middle: hiding a single name behind a menu saves nothing.
  if (crumbs.length <= Math.max(maxNames, 4)) return crumbs.map(named)
  const open = crumbs.length - 1
  return [
    named(crumbs[0]),
    { type: 'folded', crumbs: crumbs.slice(1, open - 1) },
    named(crumbs[open - 1]),
    named(crumbs[open]),
  ]
}
