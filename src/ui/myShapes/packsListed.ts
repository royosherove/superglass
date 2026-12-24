/**
 * How each pack of the workspace stood when the packs were last laid, by its folder's name: what tells a shape
 * whose pack is not there from a shape that its pack no longer has. A file of its own that loads nothing: the
 * side panel asks it, and the laying (./copiedShapes.ts) is loaded only where a server reads packs.
 */
import type { PackStands } from '../../packs/packStands'

/**
 * A pack that the workspace lists: read; listed with a fault, so that nothing of it is read; or listed while the
 * server did not answer for its shapes, so that nothing is known of them yet.
 */
export type ListedPack = Exclude<PackStands, 'away'> | 'unanswered'

/** Null until the packs were laid a first time. */
let listed: ReadonlyMap<string, ListedPack> | null = null

/** Keeps how the listed packs stand, in place of what was kept: said by whoever lays them. */
export function keepListedPacks(packs: ReadonlyMap<string, ListedPack>): void {
  listed = packs
}

/** How the pack in a folder stood when the packs were last laid; undefined where no such folder was listed, and while no list has come. */
export const listedPack = (folder: string): ListedPack | undefined => listed?.get(folder)

/** The folders of the packs that were listed when the packs were last laid; null while no list has come. */
export const listedFolders = (): ReadonlySet<string> | null => listed && new Set(listed.keys())
