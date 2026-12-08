import { Check, Copy } from 'lucide-react'
import { useRef } from 'react'
import { IconButton } from './Button'
import { cx } from './cx'
import { useCopy } from './useCopy'
import './copyLine.css'

export interface CopyLineProps {
  /** What the button copies. */
  text: string
  /** What is drawn, where it is not what is copied (a folder drawn from `~`). */
  shown?: string
  /** The button's name, which says what is copied: "Copy the command". */
  label: string
  /** The dialog or popover that holds the line opens with the keyboard on its button. */
  autoFocus?: boolean
  className?: string
}

/**
 * A line to copy, with the button that copies it: a command, an address, a few lines of configuration. The
 * line is said whole (it wraps, it is never cut), and where the clipboard refuses, the line is selected so
 * that the keys of the browser copy it.
 */
export function CopyLine({ text, shown = text, label, autoFocus = false, className }: CopyLineProps) {
  const line = useRef<HTMLElement>(null)
  const { copied, says, copy } = useCopy(text, line)
  return (
    <div className={cx('k-copyline', className)}>
      <code ref={line} className="k-copyline__text">
        {shown}
      </code>
      <IconButton size="sm" icon={copied === 'yes' ? <Check /> : <Copy />} label={says ?? label} {...(autoFocus ? { 'data-autofocus': '' } : {})} onClick={() => void copy()} />
    </div>
  )
}
