/**
 * THE ONE QUESTION "what is this shape's body built from": a custom shape is kind `art`, and its body is its parts
 * where it has them (they win over artwork and over a file), else the stored 3D model its `file` names (it wins
 * over artwork). A shape of another kind has no such body, whatever it carries: EVERY BRANCH ON PARTS OR ON A MODEL
 * ASKS HERE, so that the stage, the exports, the handles and the operations agree.
 */
import { entryOf } from '../files/table'
import type { DocFile, FileSolid, FileTable } from '../files/table'
import type { NodeItem } from '../model/types'
import type { ShapeParts } from './parts'

/** What of a shape says which body it has. */
type Carried = Pick<NodeItem, 'kind' | 'parts' | 'file'>

/** The entry of a stored 3D model: one that says what is known of the model without reading it. */
export type ModelFile = DocFile & { solid: FileSolid }

/** The parts a shape's body is built from, or null for a shape that is no figure of parts. */
export function bodyParts(node: Pick<NodeItem, 'kind' | 'parts'>): ShapeParts | null {
  return node.kind === 'art' && node.parts ? node.parts : null
}

/**
 * Whether a shape names a stored 3D model as its body, asked where no table of files is at hand: an artwork shape
 * keeps a `file` only where its entry is a model (`readShapeFile` of src/files/refs.ts).
 */
export function namesModel(node: Carried): boolean {
  return node.kind === 'art' && !node.parts && node.file !== undefined
}

/** The entry of the stored 3D model a shape stands by, or null for a shape that stands by none. */
export function bodyModel(node: Carried, files: FileTable | undefined): ModelFile | null {
  const found = namesModel(node) ? entryOf({ files }, node.file) : undefined
  return found?.solid ? (found as ModelFile) : null
}
