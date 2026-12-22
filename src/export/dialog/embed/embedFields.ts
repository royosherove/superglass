import { BLOCK_OPTIONS } from '../../../embed/block/blockOptions'
import type { BlockOptions } from '../../../embed/block/blockOptions'

/**
 * The two fields of the panel that set an option of the block: the view that the diagram opens in, and the height
 * that the block asks for. Pure: what the fields hold, the options that they set, and what stands under Height.
 * What a height is, and what holds without one, are said in the words of the one table of options.
 */

/** What the fields hold: the view chosen, `own` for the view of the diagram itself, and the height as it is typed. */
export interface EmbedFields {
  view: 'own' | NonNullable<BlockOptions['view']>
  height: string
}

export const FIELDS_AT_REST: EmbedFields = { view: 'own', height: '' }

/** The choices of Opens in, in their order. The views are named as the switch of the app names them. */
export const VIEW_CHOICES: ReadonlyArray<{ value: EmbedFields['view']; label: string }> = [
  { value: 'own', label: 'Its own view' },
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
]

/** What the fields ask of a block: its options, and the sentence under Height with whether it says a refusal. Nothing stands under a height that is written. */
export interface FieldsAsk {
  options: BlockOptions
  underHeight?: { says: string; refused: boolean }
}

const HEIGHT = BLOCK_OPTIONS.find((option) => option.name === 'height')!

/** The options that the fields set. A height that the block does not take is said under the field and is not written. */
export function fieldsAsk(fields: EmbedFields): FieldsAsk {
  const view: BlockOptions = fields.view === 'own' ? {} : { view: fields.view }
  // Code fills the store as well as the field: what it lays there that is no text is no height.
  const typed = typeof fields.height === 'string' ? fields.height.trim() : ''
  if (typed === '') return { options: view, underHeight: { says: `Empty: ${HEIGHT.default}.`, refused: false } }
  const height = /^\d+$/.test(typed) ? Number(typed) : Number.NaN
  if (HEIGHT.holds(height)) return { options: { ...view, height } }
  return { options: view, underHeight: { says: `A height is ${HEIGHT.takes}. The block is written without one.`, refused: true } }
}
