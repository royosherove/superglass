/**
 * A shape of one's own: one that is drawn by a body it holds itself and not by the catalogue. Its own artwork (an
 * SVG that became a shape), its parts (a figure that stands), a picture kept whole inside it, or a file of the
 * drawing's store that it names (a stored 3D model that it stands by, a stored picture, a file shape). Pure.
 */
import { entryOf } from '../../files/table'
import type { DocFile, FileTable } from '../../files/table'
import type { ArchDocument, Color, NodeItem, Size3 } from '../../model/types'
import { bodyModel, bodyParts } from '../../solid/body'
import type { ModelFile } from '../../solid/body'
import { writeParts } from '../../solid/parts'
import type { ShapeParts } from '../../solid/parts'

/** A body the shape holds whole. */
export type HeldBody = { artSvg: string } | { parts: ShapeParts } | { imageSrc: string }
/**
 * A body the shape holds, or the card of the file it names: the bytes are where the store has them. A card that
 * says its solid is a stored 3D model that the shape stands by (`modelOf`); any other is a file that an image
 * shape shows.
 */
export type OwnBody = HeldBody | { file: DocFile }

/** The stored 3D model that a body is, or null for every other body. */
export function modelOf(body: OwnBody): ModelFile | null {
  return 'file' in body && body.file.solid ? (body.file as ModelFile) : null
}

/** The card of a file that an image shape names: it says no solid, whatever its entry says, for the shape stands by none. */
function shownCard(file: DocFile): DocFile {
  const card = { ...file }
  delete card.solid
  return card
}

/** What is needed to place the shape again: its body and its name; its size and its fill where it had them. */
export interface OwnShape {
  name: string
  body: OwnBody
  size?: Size3
  fill?: Color
}

function bodyOf(node: NodeItem, files: FileTable | undefined): OwnBody | null {
  const parts = bodyParts(node)
  if (parts) return { parts }
  const model = bodyModel(node, files)
  if (model) return { file: model }
  if (node.kind === 'art' && node.artSvg) return { artSvg: node.artSvg }
  if (node.kind !== 'image') return null
  if (node.imageSrc) return { imageSrc: node.imageSrc }
  const file = entryOf({ files }, node.file)
  return file ? { file: shownCard(file) } : null
}

/** The shape as one of its owner's own, or null for a shape the catalogue draws. `files`: the table of the shape's drawing. */
export function ownShapeOf(node: NodeItem, files: FileTable | undefined): OwnShape | null {
  const body = bodyOf(node, files)
  return body && { name: node.label, body, size: node.size, fill: node.style.fill }
}

/** The text two bodies are told apart by: a model and a file of the same bytes are two. */
export function bodyText(body: OwnBody): string {
  if ('parts' in body) return writeParts(body.parts)
  if ('file' in body) return modelOf(body) ? `model ${body.file.hash}` : body.file.hash
  return 'artSvg' in body ? body.artSvg : body.imageSrc
}

export const sameBody = (a: OwnShape, b: OwnShape): boolean => bodyText(a.body) === bodyText(b.body)

/** Every different body of one's own in a document, each once, in the order its shapes were added. Reckoned: nothing is stored. */
export function ownShapesIn(doc: ArchDocument): OwnShape[] {
  const shapes: OwnShape[] = []
  for (const node of Object.values(doc.nodes)) {
    const shape = ownShapeOf(node, doc.files)
    if (shape && !shapes.some((other) => sameBody(other, shape))) shapes.push(shape)
  }
  return shapes
}
