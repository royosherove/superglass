import type { ID, NodeItem } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import type { Box } from '../factory/plateLayout'
import type { NameAsk } from './nameRules'

/**
 * The boxes of the texts and notes among the shapes that a drawing shows, in the order of the shapes. Their
 * words are all they are, so a readable name laid over one would hide it: these boxes stand before every name.
 * `shapes` is what the drawing sees, each with its box on the page, so nothing here asks again what is drawn.
 */
export function textAndNoteBoxes(shapes: ReadonlyArray<{ id: ID; box: Box }>, nodes: Readonly<Record<ID, Pick<NodeItem, 'kind'> | undefined>>): Box[] {
  const boxes: Box[] = []
  for (const { id, box } of shapes) {
    const node = nodes[id]
    if (node && wordsAreAll(node)) boxes.push(box)
  }
  return boxes
}

/** True where the middle of one box lies within the other. */
function middleWithin(inner: Box, outer: Box): boolean {
  const x = inner.x + inner.width / 2
  const y = inner.y + inner.height / 2
  return x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.height
}

/**
 * For each name, the texts and notes that its own shape stands on (the shape's middle lies within the note) or
 * that are laid over its shape (the text's middle lies within the shape): that name may lie on them, so the
 * title of a table keeps its corner over the rows of the table. A text or a note that only reaches a shape
 * from beside it is not among them. Nothing where a drawing shows no text and no note.
 */
export function notesStoodOn(asks: ReadonlyArray<Pick<NameAsk, 'id' | 'shape'>>, notes: readonly Box[]): ReadonlyMap<ID, readonly Box[]> | undefined {
  if (notes.length === 0) return undefined
  const stood = new Map<ID, Box[]>()
  for (const { id, shape } of asks) {
    const own = notes.filter((note) => middleWithin(shape, note) || middleWithin(note, shape))
    if (own.length > 0) stood.set(id, own)
  }
  return stood
}
