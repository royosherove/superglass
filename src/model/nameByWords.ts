import { labelWords } from './noteDocPlain'
import type { NodeItem } from './types'
import { nameOf } from './unwrap'

/**
 * What a shape is called in a sentence that a person reads or that is written for another program: as `nameOf`
 * says it, by the words of its label (./noteDocPlain.ts), so that a sticky note that is a small document is said
 * without its marks. A file of its own: the reader of marks stands behind the reader of a drawing's file, which
 * `nameOf` is part of.
 */
export function nameByWords(node: NodeItem): string {
  const words = labelWords(node)
  return nameOf(words === node.label ? node : { ...node, label: words })
}
