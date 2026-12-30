import { paintedArtwork } from '../../art/painted'
import { artworkParts } from '../../geometry/shapes3d'
import { fontKey, typeInHand } from '../../look/brandType'
import { nodeLabelPlacement } from '../../model/defaults'
import { nodeStandingHeight } from '../../model/geometry'
import { readsAsMarkdown } from '../../model/noteDoc'
import { noteDocBlocks } from '../../model/noteDocBlocks'
import type { Color, ID, NodeItem } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import type { Box } from '../factory/plateLayout'
import { artFaceSpot, faceLabelBox, FLOAT_GAP, LABEL_LIFT, standingFaceSpot, standingSize, TAG_PAD_X, TAG_PAD_Y, tagBorder, tagWidth } from '../nodes/labelLayout'
import { displayText } from '../nodes/labelText'
import { standsUp } from '../nodes/labelView'
import { fontVariant, layoutText } from '../nodes/textFit'
import { tagWords } from '../noteDoc/noteDocCut'
import { firstLineOf, noteDocRows } from '../noteDoc/noteDocRows'
import { boxesMeet } from './nameRules'
import type { NameAsk, NameStage } from './nameRules'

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
 * The block of the words of a shape as the scene draws them standing (`NodeLabel`), kept by all that it is made
 * of. `tagOver`: how high the shape stands under the tag that carries the words (the whole tag is the block);
 * null for words that stand on their own spot from the foot of the shape up. `page`: the shape is a note that
 * is a page, and its tag carries its first line. Null where there are no words.
 */
function standingBlock(node: NodeItem, tagOver: number | null, page = false): WordsBlock | null {
  const { style } = node
  const size = standingSize(node)
  const onTag = tagOver !== null
  const wide = onTag ? tagWidth(nodeLabelPlacement(node), size, style.fontSize) : faceLabelBox(node.kind, size, style.fontSize).maxWidth
  // Round the words of a tag: the room that the tag gives them and its border.
  const padX = onTag ? style.fontSize * TAG_PAD_X + tagBorder(style.strokeWidth) : 0
  const padY = onTag ? style.fontSize * TAG_PAD_Y + tagBorder(style.strokeWidth) : 0
  const foot = onTag ? tagOver + FLOAT_GAP - padY : LABEL_LIFT
  const key = [wide, padX, padY, foot, style.fontSize, style.bold, style.italic, fontKey(style.font ?? typeInHand()), page ? (node.pictures ?? []).join('\n') : null, node.label].join('\u0000')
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

/**
 * The block of the words of a text or a note as the scene draws them standing: a text on its own spot from its
 * foot up, the words of a note on a tag over the note, a note that is a page by its first line on such a tag.
 * Null for any other shape, for no words, and where the words lie on their shape: flat, or in a view that is
 * not low while the names do not float. Reckoned from the shape alone and kept, so a shape that nothing draws
 * has the block that it would be drawn with.
 */
export function wordsStanding(node: NodeItem, view: LabelView): WordsBlock | null {
  if (!wordsAreAll(node) || !standsUp(view.low, view.in3d, view.floats)) return null
  const page = readsAsMarkdown(node)
  return standingBlock(node, page || node.kind !== 'text' ? nodeStandingHeight(node) : null, page)
}

/** The tag that carries the name of a shape over it, and where its foot stands from the middle of the shape, on the ground. */
export type TagBlock = WordsBlock & { x: number; z: number }

/**
 * The tag of the name of a shape where the names of the drawing float: in the 3D view a name that belongs on
 * the face of its shape stands on a tag over the shape (`FloatingLabel`). An artwork shape carries it over the
 * whole of its relief, at the spot of the name on its face. `canvas`: what the drawing is drawn on. Null for a
 * text or a note, for a name with another place (under its shape, in the corner of a zone), for no words, and
 * where the names lie: a name that only a low camera lifts onto a tag is not on it by the drawing's word.
 */
export function tagStanding(node: NodeItem, view: LabelView, canvas: Color): TagBlock | null {
  if (!view.in3d || !view.floats || wordsAreAll(node) || nodeLabelPlacement(node) !== 'face') return null
  const art = node.kind === 'art' ? paintedArtwork(node, canvas) : null
  const relief = art && artworkParts(art, node.size, node.style.fill)
  const block = standingBlock(node, Math.max(nodeStandingHeight(node), relief?.height ?? 0))
  const spot = relief && standingFaceSpot(node, artFaceSpot(relief.relief, node.size, node.style.fontSize))
  return block && { ...block, x: spot?.x ?? 0, z: spot?.z ?? 0 }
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
 * is not among them; nor are the words that the tag of the name gave way to (`gave`, of `tagsOverWords`): the
 * name that stands for that tag keeps clear of them too. Nothing where a drawing shows no text and no note.
 */
export function notesStoodOn(asks: ReadonlyArray<Pick<NameAsk, 'id' | 'shape'>>, notes: readonly WordsShown[], gave?: ReadonlyMap<ID, readonly Box[]>): ReadonlyMap<ID, readonly Box[]> | undefined {
  if (notes.length === 0) return undefined
  const stood = new Map<ID, Box[]>()
  for (const { id, shape } of asks) {
    const own = notes.filter(({ body, words }) => (middleWithin(shape, body) || middleWithin(body, shape)) && !gave?.get(id)?.includes(words))
    if (own.length > 0) stood.set(id, own.map(({ words }) => words))
  }
  return stood
}

/**
 * Of the names that stand on a tag over their shape, the ones whose tag meets the words of a text or a note,
 * each with those words: one of the two would hide the other, and the words have no other place. `tag` is the
 * tag as the drawing sees it. The words of a text or note that the shape stands on (its middle lies within
 * that body) do not count: the tag of a shape on a note stays over the note.
 */
export function tagsOverWords(tags: ReadonlyArray<{ id: ID; shape: Box; tag: Box }>, notes: readonly WordsShown[]): Map<ID, Box[]> {
  const over = new Map<ID, Box[]>()
  for (const { id, shape, tag } of tags) {
    const met = notes.filter(({ body, words }) => !middleWithin(shape, body) && boxesMeet(tag, words))
    if (met.length > 0) over.set(id, met.map(({ words }) => words))
  }
  return over
}

/**
 * Of the names that stand on a tag in a single picture, the ones whose tag lies on the tag of another: of two
 * tags that meet, the one that comes later in `tags` (the order in which the drawing holds its shapes) gives
 * way to the one that stays. A tag that gave way to words (`gaveToWords`, of `tagsOverWords`) does not stay and
 * sends no tag away; a tag that is seen wholly outside `frame` neither stays nor gives way.
 *
 * `clear`: every name whose tag gave way, to words or to a tag that stays, with what its tag met. `boxes`: the
 * tags that stay, for those names to keep clear of; none where no tag meets a tag that stays, so that the names
 * of such a picture are laid as they were without the tags. `count`: a test counts the boxes that a tag is held
 * against. The tags that stay are sorted into cells by their corner, twice as wide as a tag of the picture is
 * on average: a tag is held against those in the cells round it, and against the few that are wider than a cell.
 */
export function tagsOverTags(tags: ReadonlyArray<{ id: ID; tag: Box }>, gaveToWords: ReadonlyMap<ID, readonly Box[]>, frame: NameStage['frame'], count?: { held: number }): NonNullable<NameStage['tagsStand']> {
  const clear = new Map(gaveToWords)
  const seen = tags.filter(({ tag }) => boxesMeet(tag, { x: 0, y: 0, ...frame }))
  const side = Math.max(1, (2 * seen.reduce((sum, { tag }) => sum + Math.max(tag.width, tag.height), 0)) / Math.max(1, seen.length))
  const boxes: Box[] = []
  const wide: Box[] = []
  const cells = new Map<string, Box[]>()
  const cellOf = (at: number): number => Math.floor(at / side)
  const fits = (tag: Box): boolean => tag.width <= side && tag.height <= side
  /** The tags that stay and that a tag lies on. */
  const met = (tag: Box): Box[] => {
    const on: Box[] = []
    const hold = (others: readonly Box[] = []): void => {
      if (count) count.held += others.length
      for (const other of others) if (boxesMeet(tag, other)) on.push(other)
    }
    if (!fits(tag)) hold(boxes)
    else {
      hold(wide)
      for (let y = cellOf(tag.y) - 1; y <= cellOf(tag.y + tag.height); y++) for (let x = cellOf(tag.x) - 1; x <= cellOf(tag.x + tag.width); x++) hold(cells.get(`${x},${y}`))
    }
    return on
  }
  let any = false
  for (const { id, tag } of seen) {
    if (gaveToWords.has(id)) continue
    const on = met(tag)
    if (on.length > 0) {
      clear.set(id, on)
      any = true
      continue
    }
    boxes.push(tag)
    const corner = `${cellOf(tag.x)},${cellOf(tag.y)}`
    const held = fits(tag) ? (cells.get(corner) ?? []) : wide
    if (held !== wide) cells.set(corner, held)
    held.push(tag)
  }
  // The tag of a name that gave way to words may be the only one that lies on a tag that stays: its name keeps clear of that tag too.
  any ||= seen.some(({ id, tag }) => gaveToWords.has(id) && met(tag).length > 0)
  return { boxes: any ? boxes : [], clear }
}
