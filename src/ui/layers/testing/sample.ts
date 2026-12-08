import { createDocument, createLayer } from '../../../model/defaults'
import type { ArchDocument } from '../../../model/types'

/** The drawing the pane's tests work on: three layers, bottom to top base, mid, top, the ground at the bottom. */
export function sample(): ArchDocument {
  const doc = createDocument('Test')
  doc.layers = [createLayer('Base', 0, 'base'), createLayer('Mid', 1, 'mid'), createLayer('Top', 2, 'top')]
  doc.groundLayerId = 'base'
  return doc
}
