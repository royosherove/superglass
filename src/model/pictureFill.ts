/**
 * A PICTURE AS THE CANVAS OF A DRAWING AND AS THE FILL OF A SHAPE OR A ZONE: four flat words of the file, each
 * optional and never written empty. On the style of a shape or a zone `picture` (the id of a picture of the
 * document's table of files) and `pictureTile` (the width of one tile, in the units of the drawing); on the
 * settings `backgroundPicture` and `backgroundPictureTile`. The colour stays under every picture: `style.fill`
 * and `settings.background` are read as ever. This file is the one place that reads the four words: their
 * names, their bounds, and what they answer.
 */

import { isPicture } from '../files/kinds'
import { entryOf, type DocFile, type FileTable } from '../files/table'
import type { DocSettings, ID, NodeItem, NodeStyle, ShapeKind } from './types'

/** The width of one tile in the units of the drawing: the least, the most, and the width that is written where none is said (two steps of the usual grid). */
export const PICTURE_TILE = { least: 5, most: 100_000, usual: 40 } as const

/** The two words of each seat of a picture, as a file writes them. */
export const PICTURE_WORDS = {
  shape: { picture: 'picture', tile: 'pictureTile' },
  canvas: { picture: 'backgroundPicture', tile: 'backgroundPictureTile' },
} as const

/** A picture as its seat wears it: the entry of the table, and the width of a tile where one is said. */
export interface PictureFill {
  id: ID
  entry: DocFile
  tile?: number
}

/** The kinds of shape that have a flat top for a picture: each is drawn as a plain body, never from parts, artwork or a stored model. */
const FLAT_TOPPED: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram'])

/** The kinds of shape that have a flat top or a floor for a picture. Any other kind keeps the words and draws its colour. */
const WEARS: ReadonlySet<ShapeKind> = new Set<ShapeKind>([...FLAT_TOPPED, 'zone'])

/** Whether a shape of this kind draws the picture that its style names. */
export function wearsPicture(kind: ShapeKind): boolean {
  return WEARS.has(kind)
}

/** Whether a shape of this kind draws a picture on its flat top on the stage today: what a person is offered a picture for. */
export function drawsPictureOnTop(kind: ShapeKind): boolean {
  return FLAT_TOPPED.has(kind)
}

/** The two words of a picture as they stand in memory, whatever the table says of them. */
interface PictureWords {
  id: ID | undefined
  tile: number | undefined
}

/** The two words on the style of a shape or a zone. */
function shapeWords(shape: Pick<NodeItem, 'style'>): PictureWords {
  return { id: shape.style.picture, tile: shape.style.pictureTile }
}

/** The two words on the settings of a drawing. */
function canvasWords(settings: DocSettings): PictureWords {
  return { id: settings.backgroundPicture, tile: settings.backgroundPictureTile }
}

/** The id that the style of a shape or a zone names, where it says one: what the table of files must never let go. */
export function shapePictureId(shape: Pick<NodeItem, 'style'>): ID | undefined {
  return shapeWords(shape).id
}

/** The id that the settings of a drawing name for its canvas, where they say one: what the table of files must never let go. */
export function canvasPictureId(settings: DocSettings): ID | undefined {
  return canvasWords(settings).id
}

/** Whether a number is the width of a tile: finite and within the bounds as it stands. */
function isPictureTile(value: unknown): value is number {
  return typeof value === 'number' && value >= PICTURE_TILE.least && value <= PICTURE_TILE.most
}

/**
 * The picture that two words name: the entry of the table, where the table has it and it is a picture, with the
 * width of a tile where one is said within its bounds. Nothing where no word stands, or where it names no
 * picture: the seat then shows its colour.
 */
function fillOf(doc: { files?: FileTable }, { id, tile }: PictureWords): PictureFill | undefined {
  const entry = entryOf(doc, id)
  if (id === undefined || entry === undefined || !isPicture(entry.type)) return undefined
  return isPictureTile(tile) ? { id, entry, tile } : { id, entry }
}

/** The picture that a shape or a zone wears: see `fillOf`. */
export function shapePictureFill(doc: { files?: FileTable }, shape: Pick<NodeItem, 'style'>): PictureFill | undefined {
  return fillOf(doc, shapeWords(shape))
}

/**
 * The picture that a shape draws on its flat top on the stage: the one that its style names, where its kind has
 * a flat top. A zone keeps the word and draws its floor in its colour; so does every kind that wears none.
 */
export function shapeFacePicture(doc: { files?: FileTable }, shape: Pick<NodeItem, 'kind' | 'style'>): PictureFill | undefined {
  return drawsPictureOnTop(shape.kind) ? shapePictureFill(doc, shape) : undefined
}

/** The picture that the canvas of a drawing wears: see `fillOf`. */
export function canvasPictureFill(doc: { files?: FileTable }, settings: DocSettings): PictureFill | undefined {
  return fillOf(doc, canvasWords(settings))
}

/**
 * THE RULE OF BOTH WRITERS: the two words that a seat will say with a picture laid (`id`) or taken off (no
 * `id`), or nothing where the seat says them already. Beside a picture a width is always written: the one that
 * is said (`tile`) where it is within its bounds, else the one that stood where that is, else the usual one.
 * With no picture neither word stands, so a seat that still holds one of them as a key (`keyed`) is written.
 */
function wordsToWrite(stood: PictureWords, keyed: boolean, id: ID | undefined, tile: number | undefined): PictureWords | undefined {
  const width = id === undefined ? undefined : [tile, stood.tile].find(isPictureTile) ?? PICTURE_TILE.usual
  const saidAlready = stood.id === id && stood.tile === width && (id !== undefined || !keyed)
  return saidAlready ? undefined : { id, tile: width }
}

/**
 * The settings of a drawing with the picture of its canvas laid (`id`), or taken off (no `id`): the one writer
 * of the two words of the canvas, by the rule of `wordsToWrite`. With no picture neither word is a key. The
 * settings that were given are not changed, and they are answered as they are where they say that already.
 */
export function withCanvasPicture(settings: DocSettings, id: ID | undefined, tile?: number): DocSettings {
  const words = PICTURE_WORDS.canvas
  const write = wordsToWrite(canvasWords(settings), words.picture in settings || words.tile in settings, id, tile)
  if (write === undefined) return settings
  const next = { ...settings }
  delete next[words.picture]
  delete next[words.tile]
  if (write.id === undefined) return next
  next[words.picture] = write.id
  next[words.tile] = write.tile
  return next
}

/**
 * The style of a shape with a picture laid (`id`), or taken off (no `id`): the one writer of the two words of a
 * shape that a person or a command sets, by the rule of `wordsToWrite`. With no picture neither word is a key.
 * No other word of the style moves: the fill stays under the picture. The style that was given is not changed,
 * and it is answered as it is where it says that already.
 */
export function withShapePicture(style: NodeStyle, id: ID | undefined, tile?: number): NodeStyle {
  const words = PICTURE_WORDS.shape
  const write = wordsToWrite(shapeWords({ style }), words.picture in style || words.tile in style, id, tile)
  if (write === undefined) return style
  const next = { ...style }
  delete next[words.picture]
  delete next[words.tile]
  if (write.id === undefined) return next
  next[words.picture] = write.id
  next[words.tile] = write.tile
  return next
}

/** The longest id that a style names for its picture: the length of an id of the table of files. */
const PICTURE_ID_LETTERS = 80

/** The two words of a picture as the style of a shape or a zone holds them. */
export type ShapePictureWords = Pick<NodeStyle, 'picture' | 'pictureTile'>

/**
 * The two words of a style that came from outside (the text of a copy), read as a file reads them: the id a
 * text of 1 to 80 letters, the width of a tile a number within its bounds as it stands, and no width beside no
 * picture. Nothing is clamped, no text is read as a number, and no width is written where none is said. Whether
 * the id names a picture is asked of the table where the copy lands (`shapePictureLanded`).
 */
export function readShapePictureWords(style: { picture?: unknown; pictureTile?: unknown }): ShapePictureWords {
  const { picture, pictureTile } = style
  if (typeof picture !== 'string' || picture.length === 0 || picture.length > PICTURE_ID_LETTERS) return {}
  return isPictureTile(pictureTile) ? { picture, pictureTile } : { picture }
}

/**
 * The style of a copy in the drawing it lands in. An id names a file of one drawing's table alone, so `landed`
 * answers the id that the picture has in this one, or nothing where it is not a picture here: the copy then
 * wears that id with the width it said, or neither word, and its fill stands. The same style back where it says
 * nothing of a picture.
 */
export function shapePictureLanded(style: NodeStyle, landed: (id: ID) => ID | undefined): NodeStyle {
  if (style.picture === undefined && style.pictureTile === undefined) return style
  const { picture, pictureTile } = readShapePictureWords(style)
  const id = picture === undefined ? undefined : landed(picture)
  const next = { ...style }
  delete next.picture
  delete next.pictureTile
  if (id === undefined) return next
  next.picture = id
  if (pictureTile !== undefined) next.pictureTile = pictureTile
  return next
}
