import { nodeLabelPlacement } from '../../model/defaults'
import { nodeStandingHeight } from '../../model/geometry'
import { readsAsMarkdown } from '../../model/noteDoc'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import type { ID, NodeItem } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import type { Box } from '../factory/plateLayout'
import { faceLabelBox, FLOAT_GAP, LABEL_LIFT, standingSize, TAG_PAD_X, TAG_PAD_Y, tagBorder, tagWidth } from '../nodes/labelLayout'
import { displayText } from '../nodes/labelText'
import { standsUp } from '../nodes/labelView'
import { fontVariant, layoutText } from '../nodes/textFit'
import { tagWords } from '../noteDoc/noteDocCut'
import { firstLineOf, noteDocRows } from '../noteDoc/noteDocRows'
import type { NameAsk } from './nameRules'

/** How a drawing shows the names of its shapes: in the 3D view, from a camera near level or below, floating. */
export interface LabelView {
  in3d: boolean
  low: boolean
  floats: boolean
}

/** The words of a text or a note where they stand up and face the camera, in the units of the drawing. */
export interface WordsBlock {
  /** How wide and how high the block is: the words of a text, the whole tag of a note. */
  width: number
  height: number
  /** How far over the foot of its shape the lower edge of the block stands. */
  foot: number
}

/** The blocks reckoned so far, by all that a block is made of: a drawing asks for each of them in every frame. */
const blocks = new Map<string, WordsBlock | null>()
const BLOCKS_KEPT = 500

/**
 * The block of the words of a text or a note as the scene draws them standing (`NodeLabel`): a text on its own
 * spot from its foot up, the words of a note on a tag over the note, a note that is a page by its first line on
 * such a tag. Null for any other shape, for no words, and where the words lie on their shape: flat, or in a
 * view that is not low while the names do not float. Reckoned from the shape alone and kept, so a shape that
 * nothing draws has the block that it would be drawn with.
 */
export function wordsStanding(node: NodeItem, view: LabelView): WordsBlock | null {
  if (!wordsAreAll(node) || !standsUp(view.low, view.in3d, view.floats)) return null
  const { style } = node
  const size = standingSize(node)
  const page = readsAsMarkdown(node)
  const onTag = page || node.kind !== 'text'
  const wide = onTag ? tagWidth(nodeLabelPlacement(node), size, style.fontSize) : faceLabelBox(node.kind, size, style.fontSize).maxWidth
  // Round the words of a tag: the room that the tag gives them and its border.
  const padX = onTag ? style.fontSize * TAG_PAD_X + tagBorder(style.strokeWidth) : 0
  const padY = onTag ? style.fontSize * TAG_PAD_Y + tagBorder(style.strokeWidth) : 0
  const foot = onTag ? nodeStandingHeight(node) + FLOAT_GAP - padY : LABEL_LIFT
  const key = [wide, padX, padY, foot, style.fontSize, style.bold, style.italic, style.font, page ? (node.pictures ?? []).join('\n') : null, node.label].join('\u0000')
  let block = blocks.get(key)
  if (block === undefined) {
    const words = page ? tagWords(firstLineOf(noteDocRows(noteDocBlocks(node.label, node.pictures), style.font)), style, wide) : displayText(node.label, style.font)
    const laid = words === '' ? null : layoutText(words, style.fontSize, wide, fontVariant(style.bold, style.italic), style.font)
    block = laid && { width: laid.width + padX * 2, height: laid.height + padY * 2, foot }
    if (blocks.size >= BLOCKS_KEPT) blocks.clear()
    blocks.set(key, block)
  }
  return block
}

/** Where a block of words that stands and faces the camera is seen: `foot` is the middle of its lower edge on the page, `unit` the pixels that one unit of the drawing takes there. */
export function wordsSeen(block: Pick<WordsBlock, 'width' | 'height'>, foot: { x: number; y: number }, unit: number): Box {
  const width = block.width * unit
  const height = block.height * unit
  return { x: foot.x - width / 2, y: foot.y - height, width, height }
}

/** A text or a note that a drawing shows. */
export interface WordsShown {
  /** The box of the shape on the page. */
  body: Box
  /** The box of its words: the very box of the shape where the words lie on it. */
  words: Box
}

/**
 * The texts and notes among the shapes that a drawing shows, in the order of the shapes. Their words are all
 * they are, so a readable name laid over them would hide them: the boxes of the words stand before every name.
 * `shapes` is what the drawing sees, each with its box on the page, and `standing` the box of the words of
 * each one whose words stand up out of its shape; the words of every other lie on their shape.
 */
export function textAndNoteBoxes(shapes: ReadonlyArray<{ id: ID; box: Box }>, nodes: Readonly<Record<ID, Pick<NodeItem, 'kind'> | undefined>>, standing?: ReadonlyMap<ID, Box>): WordsShown[] {
  const shown: WordsShown[] = []
  for (const { id, box } of shapes) {
    const node = nodes[id]
    if (node && wordsAreAll(node)) shown.push({ body: box, words: standing?.get(id) ?? box })
  }
  return shown
}

/** True where the middle of one box lies within the other. */
function middleWithin(inner: Box, outer: Box): boolean {
  const x = inner.x + inner.width / 2
  const y = inner.y + inner.height / 2
  return x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.height
}

/**
 * For each name, the words of the texts and notes that its own shape stands on (the shape's middle lies within
 * the note) or that are laid over its shape (the text's middle lies within the shape): that name may lie on
 * them, so the title of a table keeps its corner over the rows of the table. Which shape stands on which is
 * asked of the bodies, wherever the words are drawn. A text or a note that only reaches a shape from beside it
 * is not among them. Nothing where a drawing shows no text and no note.
 */
export function notesStoodOn(asks: ReadonlyArray<Pick<NameAsk, 'id' | 'shape'>>, notes: readonly WordsShown[]): ReadonlyMap<ID, readonly Box[]> | undefined {
  if (notes.length === 0) return undefined
  const stood = new Map<ID, Box[]>()
  for (const { id, shape } of asks) {
    const own = notes.filter(({ body }) => middleWithin(shape, body) || middleWithin(body, shape))
    if (own.length > 0) stood.set(id, own.map(({ words }) => words))
  }
  return stood
}
