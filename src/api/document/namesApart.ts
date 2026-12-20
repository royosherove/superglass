import { nameByWords } from '../../model/nameByWords'
import type { NodeItem } from '../../model/types'
import { quotedWhole } from '../labelSaid'
import type { DocBlock, DocSection } from './types'

/**
 * A name that a drawing brought (a shape's, a zone's, a layer's, the words on a connector) stands APART in the
 * sentences that the sections write, between two marks that no text is written with, until the document is
 * made. The page and the HTML then read it bare, as a person wrote it; a text that a file or an agent gets
 * reads it in quotes, as the outline writes a name (`quotedWhole`), so that words of a drawing never read as
 * words of the document. Pure.
 */
const OPENS = '\uFDD0'
const CLOSES = '\uFDD1'
const MARK = /[\uFDD0\uFDD1]/g
const APART = /\uFDD0([^\uFDD0\uFDD1]*)\uFDD1/g

/** A name of the drawing, held apart. A mark that the name itself brings is not kept: it could end the pair early. */
export const apart = (name: string): string => `${OPENS}${name.replace(MARK, '')}${CLOSES}`

/** A shape, or a zone, by its name held apart. */
export const shapeApart = (node: NodeItem): string => apart(nameByWords(node))

/** Words as the page reads them: every name bare. */
export const bare = (words: string): string => words.replace(MARK, '')

/** Words as a text for a file or an agent reads them: every name that was held apart in quotes. */
export const inQuotes = (words: string): string => words.replace(APART, (_pair, name: string) => quotedWhole(name)).replace(MARK, '')

function blockRead(block: DocBlock, read: (words: string) => string): DocBlock {
  switch (block.block) {
    case 'heading':
    case 'words':
      return { ...block, words: read(block.words) }
    case 'list':
      return { ...block, items: block.items.map(read) }
    case 'table':
      return { ...block, head: block.head.map(read), rows: block.rows.map((row) => row.map(read)) }
    case 'picture':
      return { ...block, shows: read(block.shows) }
    case 'others':
      return { ...block, lead: read(block.lead), names: block.names.map(read) }
    case 'explanation':
      return block
    case 'together':
      return { ...block, blocks: block.blocks.map((inner) => blockRead(inner, read)) }
  }
}

/** The sections as they were written, every sentence of theirs read one way (`bare` or `inQuotes`). An explanation is a person's own blocks and holds no name apart. */
export function sectionsRead(sections: readonly DocSection[], read: (words: string) => string): DocSection[] {
  return sections.map((section) => ({ id: section.id, blocks: section.blocks.map((block) => blockRead(block, read)) }))
}
