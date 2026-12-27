/**
 * A PICTURE ON THE SHAPES OF ONE OPERATION: the words `picture` and `pictureTile` of a sent style, read as
 * `setSettings` reads the picture of the canvas. `picture` is an id of the document's table of files, the card
 * an upload answered, or null, which takes the picture off; `pictureTile` is the width of one tile. An operation
 * makes one asker and hands it to every reading of its style, so the picture is judged once, whatever the count
 * of its shapes and of its diagrams. The table of files is laid when the first shape takes the picture, and the
 * words are written by the one writer of the model alone.
 */

import { canvasPictureSent, shapePictureSent } from '../files/words'
import type { ShapePictureCounts } from '../files/words'
import { shapeFillRun } from '../model/fillRun'
import { PICTURE_TILE, PICTURE_WORDS, shapePictureId, wearsPicture, withShapePicture } from '../model/pictureFill'
import type { ArchDocument, NodeItem } from '../model/types'
import type { Fail, Fields } from './fields'
import { layFiles, sentPicture } from './files'
import type { BatchCount, SentPicture } from './files'

/** What an operation hands the asker: its document, its refusal and its warning, and the count of its batch for the judge of a card. */
type Hands = { doc: ArchDocument; fail: Fail; warn: (message: string) => void } & Partial<BatchCount>

/** What a sent style asked for: a picture, the width of its tiles alone, or the picture taken off. */
type Asked = { picture: SentPicture; tile: number | undefined } | { picture?: undefined; tile: number } | 'off'

export interface PictureOnShapes {
  /** Reads the two words from the fields of a sent style, last of its fields. The picture is judged at the first reading alone. */
  read: (style: Fields) => void
  /** Lays what was asked on one shape, as the operation leaves that shape. */
  lay: (node: NodeItem) => void
  /** The line of the answer, where one of the two words was sent. */
  said: () => string | undefined
}

/**
 * The asker of one operation. `named`: the operation names its shapes, so a shape that takes no picture refuses
 * it; a rule passes such a shape over and counts it. `judge`: the one judge of a sent picture.
 */
export function pictureOnShapes(c: Hands, named: boolean, judge: typeof sentPicture = sentPicture): PictureOnShapes {
  const words = PICTURE_WORDS.shape
  const counts: ShapePictureCounts = { wear: 0, written: 0, passedOver: 0, gradients: 0 }
  const widths = new Set<number | undefined>()
  let fields: { picture: string; tile: string } | undefined
  let judged: SentPicture | undefined
  let asked: Asked | undefined
  let laid = false

  const write = (node: NodeItem, id: string | undefined, tile?: number): void => {
    const next = withShapePicture(node.style, id, tile)
    if (next === node.style) return
    node.style = next
    counts.written += 1
  }

  /** Why a shape takes nothing of what was asked, or null: its kind draws no picture, or a width came alone and it has none. */
  const lacks = (node: NodeItem, sent: { picture: string; tile: string }, ask: Exclude<Asked, 'off'>): string | null => {
    if (!wearsPicture(node.kind)) return shapePictureSent.drawsNone(ask.picture === undefined ? sent.tile : sent.picture, node.id, node.kind)
    return ask.picture === undefined && shapePictureId(node) === undefined ? shapePictureSent.tileAlone(sent.tile, ask.tile, node.id, sent.picture) : null
  }

  return {
    read(style) {
      fields = { picture: style.path(words.picture), tile: style.path(words.tile) }
      const off = style.isNull(words.picture)
      const sent = style.peek(words.picture)
      if (style.isNull(words.tile)) c.fail(shapePictureSent.tileNull(fields.tile, PICTURE_TILE))
      const tile = style.number(words.tile, PICTURE_TILE.least, PICTURE_TILE.most)
      if (off && tile !== undefined) c.fail(canvasPictureSent.tileBesideNone(fields.tile, tile, fields.picture))
      if (off) asked = 'off'
      else if (sent !== undefined) asked = { picture: (judged ??= judge(c, sent, fields.picture)), tile }
      else if (tile !== undefined) asked = { tile }
    },

    lay(node) {
      if (asked === undefined || fields === undefined) return
      if (asked === 'off') return write(node, undefined)
      const lack = lacks(node, fields, asked)
      if (lack !== null) {
        if (named) c.fail(lack)
        counts.passedOver += 1
        return
      }
      if (asked.picture !== undefined && !laid) {
        layFiles(c, asked.picture.files)
        laid = true
      }
      write(node, asked.picture?.id ?? shapePictureId(node), asked.tile)
      counts.wear += 1
      widths.add(node.style.pictureTile)
      if (shapeFillRun(node) !== undefined) counts.gradients += 1
    },

    said() {
      if (asked === undefined) return undefined
      if (asked === 'off') return shapePictureSent.takenOff(counts.written)
      if (asked.picture === undefined) return shapePictureSent.tileLaid(asked.tile, counts)
      const [width] = widths
      return shapePictureSent.laid(asked.picture.id, asked.picture.name, widths.size === 1 ? width : undefined, counts)
    },
  }
}
