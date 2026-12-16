import type { ConceptSpec } from '../../model/defaults'

/**
 * The packs of the workspace whose shapes are laid, as the last laying left them: what the Library draws its
 * sections of installed packs from, and what tells whether a pack has a section there. A file of its own that
 * loads nothing: the Library asks it, and the laying (./copiedShapes.ts) is loaded only where a server reads packs.
 */

/** A pack with the shapes that were laid of it. */
export interface LaidPack {
  /** The pack's folder in the workspace's "packs". */
  folder: string
  /** What the pack is called among the listed packs. */
  name: string
  /** The pack's own sentence, one line as it is shown; left out where the pack says none. */
  about?: string
  /** Its shapes as the model holds them, in the order of the pack's list. */
  shapes: readonly ConceptSpec[]
}

let laid: readonly LaidPack[] = []

/** Keeps the packs that brought at least one shape, in place of what was kept: said by whoever lays them. */
export function keepLaidPacks(packs: readonly LaidPack[]): void {
  laid = packs.filter((pack) => pack.shapes.length > 0)
}

/** The packs that brought shapes when the packs were last laid; none while no laying has run. */
export const laidPacks = (): readonly LaidPack[] => laid
