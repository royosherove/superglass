import type { ImportSample } from '../../format'
import { box, bytesOf, file, line } from './file'

/** A tiny Gliffy file of our own make: two boxes and the line between them. */
export const sample: ImportSample = {
  name: 'plan.gliffy',
  bytes: bytesOf(file([box(1, 0, 0, 'Quillfeather intake'), box(2, 300, 0, 'Review'), line(3, 1, 2)])),
  shapes: 2,
  connectors: 1,
  word: 'Quillfeather',
}
