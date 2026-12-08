import { listWords } from '../../../factory/findings/sentences'
import { wholePicture } from '../pictures'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'
import { insideTitle, tellDiagram } from './tell'

/** Section 5, the diagrams inside shapes: each ONCE, named by every shape that opens it, told as a layer is told. */
export function insideSection(telling: Telling): DocBlock[] {
  const blocks = telling.inside.flatMap((inside): DocBlock[] => {
    const told = tellDiagram(telling, { diagram: inside.id, content: inside.diagram, level: 4 })
    if (told.length === 0) return []
    const title = insideTitle(inside)
    const shared: DocBlock[] = inside.openedBy.length > 1 ? [{ block: 'words', words: `The same diagram is inside ${listWords(inside.openedBy)}.` }] : []
    return [{ block: 'heading', level: 3, words: title, page: true }, ...shared, wholePicture(inside.id, title, inside.diagram.layers.length > 1), ...told]
  })
  return blocks.length === 0 ? [] : [{ block: 'heading', level: 2, words: 'Diagrams inside', page: true }, ...blocks]
}
