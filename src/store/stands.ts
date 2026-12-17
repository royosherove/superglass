import { ownEntry } from '../model/ownEntry'
import type { ID } from '../model/types'
import { useDoc } from './docStore'

/**
 * Whether the id that an adder of the store handed back names a shape, a layer or a saved view of the open
 * drawing. The store does not do a change that would leave more of a thing than a file may hold, and says so: its
 * adder then hands back the id of nothing, and a caller that would select, name or build on it asks here first.
 */
export function stands(id: ID): boolean {
  const { doc } = useDoc.getState()
  return !!ownEntry(doc.nodes, id) || doc.layers.some((layer) => layer.id === id) || doc.views.some((view) => view.id === id)
}
