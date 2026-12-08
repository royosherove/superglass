import { useMemo } from 'react'
import { decisionsAbout, decisionsOf } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'

/** The decisions about these shapes and connectors, in the drawing's order; with neither, all the drawing has. */
export function decisionsAboutItems(doc: ArchDocument, nodeIds: readonly ID[], edgeIds: readonly ID[]): readonly Decision[] {
  const all = decisionsOf(doc)
  if (nodeIds.length + edgeIds.length === 0) return all
  const about = new Set([...nodeIds.flatMap((node) => decisionsAbout(doc, { node })), ...edgeIds.flatMap((edge) => decisionsAbout(doc, { edge }))])
  return all.filter((record) => about.has(record))
}

/** The same for a component: reckoned anew when the drawing or the selection changes. */
export function useDecisionsAbout(nodeIds: readonly ID[], edgeIds: readonly ID[]): readonly Decision[] {
  const doc = useDoc((s) => s.doc)
  return useMemo(() => decisionsAboutItems(doc, nodeIds, edgeIds), [doc, nodeIds, edgeIds])
}
