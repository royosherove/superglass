import type { ImportSample } from '../../format'
import { arrow, box, bytesOf, scene, text } from './file'

/** A tiny drawing: two boxes, one of them labelled, and an arrow between them. */
export const sample: ImportSample = {
  name: 'plan.excalidraw',
  bytes: bytesOf(scene([box('a', 0, 0), text('t', 'Checkout', { containerId: 'a' }), box('b', 300, 0), arrow('ab', 'a', 'b')])),
  shapes: 2,
  connectors: 1,
  word: 'Checkout',
}
