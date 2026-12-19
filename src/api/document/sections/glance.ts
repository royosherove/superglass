import { inReadingOrder } from '../../../factory/engine/readingOrder'
import { kindName, kindSentence } from '../../../model/shapeWords'
import type { DiagramContent, NodeItem } from '../../../model/types'
import { nameByWords } from '../../../model/nameByWords'
import { drawingNamed } from '../asOf'
import { wholePicture } from '../pictures'
import { statesCounted } from '../states'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'

/** The layers from the top down, each with how many shapes stand on it and their names in reading order; a layer with no shape is left out. */
function layerRows(content: DiagramContent): string[][] {
  const ordered = inReadingOrder(content)
  return content.layers
    .slice()
    .reverse()
    .map((layer) => ({ layer, shapes: ordered.filter((node) => node.layerId === layer.id) }))
    .filter(({ shapes }) => shapes.length > 0)
    .map(({ layer, shapes }) => [layer.name, String(shapes.length), shapes.map(nameByWords).join(', ')])
}

/**
 * One line a kind of shape the drawing uses, the main diagram's first and then the diagrams' inside, in reading
 * order: the kind's plain name and its sentence, as a shape's card says it. A kind is told once, by the first
 * shape of that name (the sentence is the concept's, or the outline's for a shape made from none; two kinds of
 * one name are one line); a kind with no sentence is left out.
 */
function kindLines(shapes: readonly NodeItem[]): string[] {
  const said = new Map<string, string>()
  for (const node of shapes) {
    const name = kindName(node)
    if (!said.has(name)) said.set(name, kindSentence(node))
  }
  return [...said].filter(([, sentence]) => sentence !== '').map(([name, sentence]) => `${name}: ${sentence}`)
}

/** Section 3, at a glance: the drawing from above, the layers from the top down, the states of its shapes counted, and what each kind of shape is. */
export function glanceSection({ doc, graph, inside, wanted, phases }: Telling): DocBlock[] {
  const rows = layerRows(doc)
  if (rows.length === 0) return []
  const blocks: DocBlock[] = [
    { block: 'heading', level: 2, words: graph ? 'The factory at a glance' : 'The drawing at a glance' },
    wholePicture(null, drawingNamed(doc.name, phases), wanted.has('layers') && doc.layers.length > 1),
    { block: 'table', head: ['Layer, from the top down', 'Shapes', 'What stands on it'], rows },
  ]
  const shapes = [doc, ...inside.map(({ diagram }) => diagram)].flatMap((content) => inReadingOrder(content))
  const states = statesCounted(shapes)
  if (states !== '') blocks.push({ block: 'words', words: states })
  const kinds = kindLines(shapes)
  if (kinds.length > 0) blocks.push({ block: 'heading', level: 3, words: 'The kinds of shapes in this drawing' }, { block: 'list', items: kinds })
  return blocks
}
