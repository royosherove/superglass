import { artworkFromText } from '../../art'
import type { Artwork } from '../../art'
import { middleOf } from '../../art/run'
import type { Run } from '../../art/run'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, NodeStyle } from '../../model/types'

/** Red at the left edge of the tile to blue at its right edge. */
export const RED_TO_BLUE: Run = {
  kind: 'linear',
  x1: 0,
  y1: 0,
  x2: 160,
  y2: 0,
  stops: [
    { offset: 0, color: '#ff0000' },
    { offset: 1, color: '#0000ff' },
  ],
}

/** The one flat colour of `RED_TO_BLUE`: what the tile's body and its disc are written in. */
export const MIDDLE = middleOf(RED_TO_BLUE)

/**
 * A tile, 160 by 90, with a disc of radius `disc` on it, and the picture that is kept for its text with
 * `RED_TO_BLUE` laid by hand on its body or on its disc (the detail). No reader of a picture's text keeps how a
 * fill runs yet, so a row lays it where that reader will. Another `disc` is another picture.
 */
export function tileThatRuns(disc: number, on: 'body' | 'detail'): { text: string; art: Artwork } {
  const text = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90"><rect x="2" y="2" width="156" height="86" fill="${MIDDLE}" data-role="body"/><circle cx="20" cy="20" r="${disc}" fill="${MIDDLE}"/></svg>`
  const art = artworkFromText(text)
  if (!art) throw new Error('The tile is no picture.')
  for (const element of art.elements) if (element.role === on) Object.assign(element, { run: RED_TO_BLUE })
  return { text, art }
}

/** A drawing of `shapes` shapes side by side (n1, n2, ...), each made of the picture of `text`, in the picture's own colours but for `style`. */
export function drawingOfPicture(text: string, shapes: number, style: Partial<NodeStyle> = {}): ArchDocument {
  const doc = createDocument('Pictures that run')
  for (let n = 1; n <= shapes; n++) {
    const node = createNode({ id: `n${n}`, layerId: doc.layers[0].id, x: n * 260, z: 0, artSvg: text, label: `Tile ${n}`, style })
    doc.nodes[node.id] = node
  }
  return doc
}
