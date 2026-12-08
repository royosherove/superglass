import type { Telling } from '../telling'
import type { DocBlock } from '../types'
import { tellDiagram } from './tell'

/** Section 4, layer by layer: the main diagram's layers from the top down, each under its own name. */
export function layersSection(telling: Telling): DocBlock[] {
  return tellDiagram(telling, { diagram: null, content: telling.doc, level: 2 })
}
