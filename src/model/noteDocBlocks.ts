import { blocksOfMarks } from './explanationMarks'
import type { PicturesInHand } from './explanationMarks'
import { AS_NOTE } from './explanationRead'
import { cutTo } from './line'
import { PICTURE_GONE } from './noteDocPictures'
import type { ExplanationBlock } from './types'

/*
 * The blocks of a note's text, by the one reader of marks. The one place that reads the text of a note that is
 * kept: whoever draws the note, names it by its words or asks whether it holds a mark asks here, and the text
 * is read once for them all. A file of its own beside ./noteDoc.ts: whoever asks what a note is loads no reader.
 */

/** How many texts are remembered with their blocks: more than the notes of a large drawing, and a bound all the same. */
const TEXTS_KEPT = 1_000

/** The blocks of each text read so far, the one read longest ago first. */
const read = new Map<string, readonly ExplanationBlock[]>()

/** Blocks that many read: nothing can change them for the others. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const part of Object.values(value)) frozen(part)
  }
  return value
}

/** The pictures of a note as the reader of marks takes them in its hand: the n-th is "picture n", and one that is gone is not there. */
export const picturesInHand = (pictures: readonly string[]): PicturesInHand => pictures.map((picture) => (picture === PICTURE_GONE ? undefined : picture))

/** The least that the rule of a picture lets through: what a picture that stands for a number begins with. */
const STANDS_FOR = 'data:image/png;base64,iVBORw0KGgo'

/**
 * The numbers of the pictures that lines of this label name and the reader shows, of so many pictures: asked
 * of the one reader of marks, which knows what a line that names a picture is. A block says its picture and
 * not its number, so the hand it reads with holds for each number a picture that stands for it: one letter
 * longer than the one before.
 */
export function picturesNamed(label: string, pictures: number): ReadonlySet<number> {
  const standIns = Array.from({ length: pictures }, (_, i) => STANDS_FOR + 'A'.repeat(i + 1))
  return new Set(blocksOfMarks(label, standIns, AS_NOTE).blocks.flatMap((block) => (block.block === 'picture' && block.src !== undefined ? [block.src.length - STANDS_FOR.length] : [])))
}

/** The numbers of the pictures of a note that are there and that no line of this label names. */
export function picturesNotNamed(label: string, pictures: readonly string[]): number[] {
  if (pictures.every((picture) => picture === PICTURE_GONE)) return []
  const named = picturesNamed(label, pictures.length)
  return pictures.flatMap((picture, i) => (picture !== PICTURE_GONE && !named.has(i + 1) ? [i + 1] : []))
}

/** The numbers of the pictures of a note that are gone and that a line of this label names where no line of the label `before` did. */
export function goneNewlyNamed(label: string, before: string, pictures: readonly string[]): number[] {
  if (!pictures.includes(PICTURE_GONE)) return []
  const [now, was] = [picturesNamed(label, pictures.length), picturesNamed(before, pictures.length)]
  return pictures.flatMap((picture, i) => (picture === PICTURE_GONE && now.has(i + 1) && !was.has(i + 1) ? [i + 1] : []))
}

/** The blocks last read with each list of pictures in hand, and their text: a note's list is one list for as long as its pictures stay. */
const readWith = new WeakMap<readonly string[], { typed: string; blocks: readonly ExplanationBlock[] }>()

/** The blocks of a text read with a note's pictures in hand: once for one list and one text. */
function withPictures(typed: string, pictures: readonly string[]): readonly ExplanationBlock[] {
  const known = readWith.get(pictures)
  if (known?.typed === typed) return known.blocks
  const blocks = frozen(blocksOfMarks(typed, picturesInHand(pictures), AS_NOTE).blocks)
  readWith.set(pictures, { typed, blocks })
  return blocks
}

/**
 * The blocks of a note's text, read as a note, with the note's pictures in hand (`pictures` of the note): a
 * line that names one of them is that picture. The reader is asked once a text, however many ask and however
 * often. A text is remembered by what a note holds of it, so the table never keeps more than a thousand labels;
 * a text with pictures is remembered with its list, for as long as something holds the list.
 */
export function noteDocBlocks(text: string, pictures: readonly string[] = []): readonly ExplanationBlock[] {
  const typed = cutTo(text, AS_NOTE.bounds.typed)
  if (pictures.length > 0) return withPictures(typed, pictures)
  const known = read.get(typed)
  if (known !== undefined) return known
  const blocks = frozen(blocksOfMarks(typed, [], AS_NOTE).blocks)
  if (read.size >= TEXTS_KEPT) read.delete(read.keys().next().value!)
  read.set(typed, blocks)
  return blocks
}
