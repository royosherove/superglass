import { useId, useState } from 'react'
import type { ReactNode } from 'react'

interface FoldProps {
  /** The words of the line: what stands behind it. */
  says: string
  /** The rows behind the line. */
  children: ReactNode
}

/**
 * A line of Settings that keeps rows behind it: a button that opens and closes them at a press, Enter or Space.
 * It is closed at first. The rows stay in the page while it is closed, hidden, so that they keep what they hold.
 * Which way it is, the button says to a reader of the screen (`aria-expanded`); the mark before its words says
 * it to the eye (./settings.css).
 */
export function Fold({ says, children }: FoldProps) {
  const [open, setOpen] = useState(false)
  const rows = useId()
  return (
    <div className="settings-fold">
      <button type="button" className="settings-fold__line" aria-expanded={open} aria-controls={rows} onClick={() => setOpen(!open)}>
        <span className="settings-fold__mark" aria-hidden="true" />
        {says}
      </button>
      <div id={rows} className="settings-fold__rows" hidden={!open}>
        {children}
      </div>
    </div>
  )
}
