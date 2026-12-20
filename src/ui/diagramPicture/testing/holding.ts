import { createDocument } from '../../../model/defaults'
import { contentOf } from '../../../model/diagrams'
import type { ArchDocument } from '../../../model/types'

/** A new drawing that holds `inside` as a diagram of its own, under the id `inner`. */
export function holding(inside: ArchDocument): ArchDocument {
  return { ...createDocument('Outside'), diagrams: { inner: { ...contentOf(inside), id: 'inner', name: 'What is inside' } } }
}
