import { arrow, box, bytesOf, drawn } from '../../../drawio/testing/file'
import type { ImportSample } from '../../format'

/** A small draw.io file of this repository's own make: two boxes and the arrow between them. */
export const sample: ImportSample = {
  name: 'intake.drawio',
  bytes: bytesOf(drawn(box('a', 'Quillfeather intake', 40, 40), box('b', 'Review', 240, 40), arrow('e', 'a', 'b'))),
  shapes: 2,
  connectors: 1,
  word: 'Quillfeather',
}
