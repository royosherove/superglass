import { Check, Copy } from 'lucide-react'
import { useCopy } from '../kit/useCopy'

/** The button's name, for a screen reader and for a pointer that rests on it. */
export const COPY_MESSAGE = 'Copy this message'

/**
 * The small button beside a message that stays: it puts the message's words on the clipboard, and says how that
 * went in itself for a moment ("Copied"; "Not copied" where the browser forbids it), never by a second
 * message. The words it shows are the first of what it is named meanwhile, which says why.
 */
export function ToastCopy({ text }: { text: string }) {
  const { copied, says, copy } = useCopy(text)
  const Glyph = copied === 'yes' ? Check : Copy
  return (
    <button
      type="button"
      className="chrome-toast-copy"
      aria-label={says ?? COPY_MESSAGE}
      title={says ?? COPY_MESSAGE}
      // As with the message itself: a press here must not pull focus out of whatever the person is typing in.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => void copy()}
    >
      {/* The face grows to the right when it says how the copy went: the button keeps its box, so no message moves. */}
      <span className="chrome-toast-copy__face">
        <Glyph size={14} strokeWidth={1.75} aria-hidden="true" />
        {says !== null && <span>{says.split(':', 1)}</span>}
      </span>
    </button>
  )
}
