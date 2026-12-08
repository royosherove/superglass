import type { ID, NodeItem } from '../../model/types'

/**
 * The words for "show only" (`useUI.shownNodeIds`, docs/ARCHITECTURE.md §4.17): how much of the diagram on the
 * stage is in sight. Pure, so the counting and the wording can be tested without a browser.
 */

export interface ShownCount {
  /** Shapes of the diagram on the stage that are in sight. */
  shown: number
  /** Every shape of the diagram on the stage that is there: all of them, or those of the phase that holds the stage. */
  total: number
}

/**
 * How many shapes "show only" leaves in sight; null while everything is shown.
 * Ids that are not in the diagram (a shape removed since, a shape of another diagram) do not count.
 * `there`: the shapes that are there as of the phase that holds the stage (`useUI.phaseHolds`), which is what
 * the shown ones are counted against then; null where no phase holds: every shape of the diagram.
 */
export function shownCount(nodes: Record<ID, NodeItem>, shownIds: readonly ID[] | null, there: readonly ID[] | null = null): ShownCount | null {
  if (shownIds === null) return null
  const inDiagram = (ids: Iterable<ID>): number => {
    let count = 0
    for (const id of ids) if (nodes[id]) count += 1
    return count
  }
  return { shown: inDiagram(new Set(shownIds)), total: inDiagram(there ?? Object.keys(nodes)) }
}

/** "Showing 12 of 41 shapes". */
export function showOnlyText({ shown, total }: ShownCount): string {
  return `Showing ${shown} of ${total} ${total === 1 ? 'shape' : 'shapes'}`
}
