import type { ArchDocument, NodeItem } from '../../model/types'

/** The diagrams a document holds: the open one, those inside its shapes, those underneath the open one. */
export function diagramsOf(doc: ArchDocument): { nodes: Record<string, NodeItem> }[] {
  return [doc, ...Object.values(doc.diagrams ?? {}), ...(doc.trail ?? [])]
}
