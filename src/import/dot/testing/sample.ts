import type { ImportSample } from '../../format'
import { bytesOf, cluster, digraph, edge, node } from './file'

/** A tiny DOT file: three nodes, one of them in a cluster, and two edges. The cluster is a zone, which counts as a shape. */
export const sample: ImportSample = {
  name: 'sample.gv',
  bytes: bytesOf(digraph(node('intake', { label: 'Intake' }), cluster('work', 'Work', node('quartz', { label: 'Quartz', shape: 'box' })), node('ship'), edge(['intake', 'quartz', 'ship']))),
  shapes: 4,
  connectors: 2,
  word: 'Quartz',
}
