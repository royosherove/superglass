import type { RunKind } from '../factory/build'

/**
 * True for a shape that work of a run can leave, by what the shape is in a run (the Build view's `runKind`,
 * which "In a run" of its properties reads): one that takes part and is no budget. A budget watches what a
 * run spends and no work passes through it, so there is nothing of it to mark.
 */
export function workLeaves(kind: RunKind): boolean {
  return kind !== 'none' && kind !== 'budget'
}
