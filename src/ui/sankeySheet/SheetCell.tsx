import { useRef } from 'react'
import { isImeKey } from '../kit/chord'
import type { SheetLineTold } from '../kit/SheetRows'
import { TextField } from '../kit/TextField'

interface SheetCellProps {
  className: string
  /** What a screen reader calls the field. */
  label: string
  /** What the drawing holds: an amount, the unit. */
  held: string
  /** What was typed and is not kept, if anything. */
  typed: string | undefined
  /** What was typed cannot be kept. */
  refused: boolean
  /** The ids of what says more of the field: the share of a band, the sentence of a text that cannot be kept. */
  describedBy?: string
  onType: (text: string) => void
  /** What the rows of a sheet tell the field of a line; absent for a field that stands outside the rows. */
  inRows?: SheetLineTold['field']
  /** Enter, and leaving the field: what was typed is kept, or stays with its sentence. Whether it was kept. */
  onKeep: (text: string) => boolean
  /** Escape: what the drawing holds shows again. */
  onGiveBack: () => void
}

/** A field of the sheet: the amount of a band, the unit. It holds nothing itself: the sheet keeps what is typed, so a row that scrolls away loses none of it. */
export function SheetCell({ className, label, held, typed, refused, describedBy, inRows, onType, onKeep, onGiveBack }: SheetCellProps) {
  /** Escape was pressed on typed words: whoever leaves the field next keeps nothing. */
  const givenUp = useRef(false)
  return (
    <TextField
      size="sm"
      className={className}
      aria-label={label}
      aria-describedby={describedBy}
      invalid={refused}
      {...inRows}
      value={typed ?? held}
      onChange={onType}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (isImeKey(e.nativeEvent)) return
        if (e.key === 'Escape') givenUp.current = typed !== undefined
        if (e.key !== 'Enter') return
        e.preventDefault()
        // A text that cannot be kept holds the keyboard: the key ends here, and the rows of a sheet do not walk on.
        if (typed !== undefined && !onKeep(typed)) e.stopPropagation()
      }}
      onBlur={() => {
        if (typed !== undefined) (givenUp.current ? onGiveBack : () => onKeep(typed))()
        givenUp.current = false
      }}
    />
  )
}
