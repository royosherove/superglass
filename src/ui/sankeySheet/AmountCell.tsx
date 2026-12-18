import { useRef } from 'react'
import { isImeKey } from '../kit/chord'
import { TextField } from '../kit/TextField'

interface AmountCellProps {
  /** What a screen reader calls the field. */
  label: string
  /** The amount as the drawing holds it. */
  amount: string
  /** What was typed and is not kept, if anything. */
  typed: string | undefined
  /** What was typed is no amount. */
  refused: boolean
  /** The ids of what says more of the field: the share of its band, the sentence under a text that is no amount. */
  describedBy: string
  onType: (text: string) => void
  /** Enter, and leaving the field: what was typed is kept, or stays with its sentence. */
  onKeep: (text: string) => void
  /** Escape: the amount that the drawing holds shows again. */
  onGiveBack: () => void
}

/** The amount of a band as a field of the sheet. It holds nothing itself: the sheet keeps what is typed, so a row that scrolls away loses none of it. */
export function AmountCell({ label, amount, typed, refused, describedBy, onType, onKeep, onGiveBack }: AmountCellProps) {
  /** Escape was pressed on typed words: whoever leaves the field next keeps nothing. */
  const givenUp = useRef(false)
  return (
    <TextField
      size="sm"
      className="sankey-sheet__amount"
      aria-label={label}
      aria-describedby={describedBy}
      invalid={refused}
      value={typed ?? amount}
      onChange={onType}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (isImeKey(e.nativeEvent)) return
        if (e.key === 'Escape') givenUp.current = typed !== undefined
        if (e.key !== 'Enter') return
        e.preventDefault()
        if (typed !== undefined) onKeep(typed)
      }}
      onBlur={() => {
        if (typed !== undefined) (givenUp.current ? onGiveBack : () => onKeep(typed))()
        givenUp.current = false
      }}
    />
  )
}
