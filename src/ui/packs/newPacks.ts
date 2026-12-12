import type { Pack } from '../../extend/packs/client'

/**
 * The packs of a list that are new since the list before it: those whose folder that list did not hold, that are
 * read and bring an icon or a shape, in the order of the list. `before` is the folders of the list before; null
 * while none came, and then nothing is new: the packs that stand as the page starts were there already.
 */
export function newPacks(before: ReadonlySet<string> | null, now: readonly Pack[]): Pack[] {
  if (before === null) return []
  return now.filter((pack) => !before.has(pack.id) && pack.faults.length === 0 && pack.icons.length + pack.shapes.length > 0)
}
