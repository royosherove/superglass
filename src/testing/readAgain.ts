import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'

/**
 * What the app reads back of a document that it writes itself: the repairs it says, whether the document read
 * is written as the same text, and the document read. A row holds a door to "no repair, the same text".
 */
export function readAgain(doc: ArchDocument): { repairs: string[]; sameText: boolean; doc: ArchDocument } {
  const text = serializeDocument(doc)
  const read = parseDocument(text)
  return { repairs: read.warnings, sameText: serializeDocument(read.doc) === text, doc: read.doc }
}

/** A document that the app reads back as it wrote it. */
export const READ_AS_WRITTEN = { repairs: [], sameText: true }

/** What is drawn of a shape: its sort, its size, its colours and its name. */
export function lookOf({ kind, concept, size, style, label, art }: NodeItem): Pick<NodeItem, 'kind' | 'concept' | 'size' | 'style' | 'label' | 'art'> {
  return { kind, concept, size, style, label, art }
}
