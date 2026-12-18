import type { ImportSample } from '../../format'
import { flowchart, link, node } from '../../mermaid/testing/text'
import { bytesOf, fenced, page } from './text'

/** A tiny Markdown file: a heading, a line of words, and three boxes in a row as a block of Mermaid. */
export const sample: ImportSample = {
  name: 'README.md',
  bytes: bytesOf(page(fenced('mermaid', flowchart([link(node('A', 'Intake'), node('B', 'Turbine')), link('B', node('C', 'Outlet'))], 'flowchart LR')))),
  shapes: 3,
  connectors: 2,
  word: 'Turbine',
}
