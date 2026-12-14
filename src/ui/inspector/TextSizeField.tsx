import { TEXT_SIZE_FIELD } from '../../model/textSize'
import { NumberField } from '../kit'
import { oneUndoStep } from './bind'
import { FONT_SIZE_MAX, FONT_SIZE_MIN } from './quickActions'

/** What the field is called: beside the name of a shape and beside the text on a connector. */
export const TEXT_SIZE = 'Text size'

interface TextSizeFieldProps {
  /** The size that is shown; null reads "Mixed", where the selected things differ. */
  value: number | null
  onChange: (size: number) => void
  /** What a screen reader calls the field, where it is not the field's own name. */
  label?: string
  /** An arrow key changes the number in the field and writes nothing: Enter or leaving the field writes it once. */
  arrowsType?: boolean
}

/**
 * The size of a text of the drawing as a number: the one field for the name of a shape, for the text on a
 * connector and for the text on every connector of a drawing. A drag over it is one step of Undo.
 */
export function TextSizeField({ value, onChange, label = TEXT_SIZE, arrowsType }: TextSizeFieldProps) {
  return <NumberField aria-label={label} value={value} min={FONT_SIZE_MIN} max={FONT_SIZE_MAX} step={1} precision={TEXT_SIZE_FIELD.decimals} arrowsType={arrowsType} onChange={onChange} {...oneUndoStep} />
}
