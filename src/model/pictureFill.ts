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
import type { DocSettings, ID, NodeItem, ShapeKind } from './types'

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

/** The kinds of shape that have a flat top or a floor for a picture. Any other kind keeps the words and draws its colour. */
const WEARS: ReadonlySet<ShapeKind> = new Set<ShapeKind>(['box', 'roundedBox', 'ellipse', 'hexagon', 'diamond', 'parallelogram', 'zone'])

/** Whether a shape of this kind draws the picture that its style names. */
export function wearsPicture(kind: ShapeKind): boolean {
  return WEARS.has(kind)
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

/** The picture that the canvas of a drawing wears: see `fillOf`. */
export function canvasPictureFill(doc: { files?: FileTable }, settings: DocSettings): PictureFill | undefined {
  return fillOf(doc, canvasWords(settings))
}
