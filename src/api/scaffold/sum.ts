import { hashText } from '../../factory/engine/chance'

/**
 * The sum of a text, by which a second writing tells a file the maker wrote from one a person changed: the
 * text's length and the tree's one FNV-1a over it. It is no secret and no proof: a changed text of the same
 * length gives the same sum once in four thousand million.
 */
export function textSum(text: string): string {
  return `${text.length}-${hashText(text).toString(16).padStart(8, '0')}`
}
