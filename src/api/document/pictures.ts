import type { ID } from '../../model/types'
import type { DesignDocument, DocBlock, PictureAsked } from './types'

/** Which picture is asked for: of a diagram (null: the main one), whole or one layer of it. The key it is handed in under says the same. */
export function pictureOf(diagram: ID | null, layer?: ID): Omit<PictureAsked, 'shows'> {
  const key = `${diagram === null ? 'main' : `inside:${diagram}`}${layer === undefined ? '' : `/layer:${layer}`}`
  return layer === undefined ? { key, diagram } : { key, diagram, layer }
}

/**
 * The picture of a whole diagram, from above. Where its layers' pictures follow it (`layersFollow`) it is an
 * overview and says where its words are read.
 */
export function wholePicture(diagram: ID | null, name: string, layersFollow: boolean): DocBlock {
  const whole = { block: 'picture' as const, ...pictureOf(diagram) }
  return layersFollow ? { ...whole, shows: `${name}, from above. Each layer is drawn larger under its own heading.`, overview: true } : { ...whole, shows: `${name}, from above.` }
}

function asked(block: DocBlock): PictureAsked[] {
  if (block.block === 'picture') return [block]
  return block.block === 'together' ? block.blocks.flatMap(asked) : []
}

/** Every picture a document asks for, in its order: what the page and the server draw before they write the HTML. */
export function picturesAsked(document: DesignDocument): PictureAsked[] {
  return document.sections.flatMap((section) => section.blocks.flatMap(asked))
}
