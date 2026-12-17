import type { ImportSample } from '../../format'
import { bytesOf, flowchart, link, node } from './text'

/** A tiny Mermaid file: three boxes in a row. */
export const sample: ImportSample = {
  name: 'plan.mmd',
  bytes: bytesOf(flowchart([link(node('A', 'Intake'), node('B', 'Turbine')), link('B', node('C', 'Outlet'))], 'flowchart LR')),
  shapes: 3,
  connectors: 2,
  word: 'Turbine',
}
