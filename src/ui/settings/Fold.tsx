import { useId, useState } from 'react'
import type { MouseEvent, ReactNode, Ref, RefObject } from 'react'

interface FoldLineProps {
  /** Whether the rows behind the line show. */
  open: boolean
  /** The id of the rows that the line opens and closes (`FoldRows`). */
  rows: string
  onPress: (pressed: MouseEvent<HTMLButtonElement>) => void
  /** The ids of what stands on the line beside its words (`FoldSays`), while something does: a screen reader hears that after the line's words. */
  says?: string
  /** The line's button, for what presses it from beside it. */
  ref?: Ref<HTMLButtonElement>
  /** The words of the line: what stands behind it. */
  children: ReactNode
}

/**
 * The line of a fold: a button that opens and closes the rows behind it at a press, Enter or Space. Which way
 * it is, the button says to a reader of the screen (`aria-expanded`); the mark before its words says it to the
 * eye (./settings.css).
 */
export function FoldLine({ open, rows, onPress, says, ref, children }: FoldLineProps) {
  return (
    <button ref={ref} type="button" className="settings-fold__line" aria-expanded={open} aria-controls={rows} aria-describedby={says} onClick={onPress}>
      <span className="settings-fold__mark" aria-hidden="true" />
      {children}
    </button>
  )
}

/**
 * What a closed line says of the values behind it, in quiet words at the right end of the line (./closedLine.ts).
 * The words stand outside the line's button, which keeps its name and is described by them. A press on them is a
 * press on the line, which takes the keyboard as at a press on itself; the words are no stop of the Tab key.
 * A `note` is words of the heading's own, which stand right after it while the line is open too.
 */
export function FoldSays({ id, line, note = false, children }: { id: string; line: RefObject<HTMLButtonElement | null>; note?: boolean; children: string }) {
  const pressLine = (): void => {
    line.current?.focus()
    line.current?.click()
  }
  return (
    <span id={id} className={note ? 'settings-fold__note' : 'settings-fold__says'} onClick={pressLine}>
      {children}
    </span>
  )
}

/** The rows behind a fold's line. They stay in the page while the fold is closed, hidden, so that they keep what they hold. */
export function FoldRows({ id, open, children }: { id: string; open: boolean; children: ReactNode }) {
  return (
    <div id={id} className="settings-fold__rows" hidden={!open}>
      {children}
    </div>
  )
}

interface FoldProps {
  /** The words of the line: what stands behind it. */
  says: string
  /** The rows behind the line. */
  children: ReactNode
}

/** A line of Settings that keeps rows behind it, closed at first: the line, then its rows. */
export function Fold({ says, children }: FoldProps) {
  const [open, setOpen] = useState(false)
  const rows = useId()
  return (
    <div className="settings-fold">
      <FoldLine open={open} rows={rows} onPress={() => setOpen(!open)}>
        {says}
      </FoldLine>
      <FoldRows id={rows} open={open}>
        {children}
      </FoldRows>
    </div>
  )
}
