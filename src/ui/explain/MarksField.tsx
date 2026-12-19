import { useImperativeHandle, useLayoutEffect, useRef } from 'react'
import type { ClipboardEventHandler, KeyboardEvent as ReactKeyboardEvent, ReactNode, Ref } from 'react'
import { Button, isImeKey, TextArea, Toolbar } from '../kit'
import { addressAhead, wrapped } from './tools'
import type { Wrapped } from './tools'
import { TOOLS } from './words'

type Tool = (typeof TOOLS)[number]

/**
 * Lays words in the place of a range of the field as the keyboard would, so that the field's own Ctrl+Z takes
 * them back: a text set through React's state empties the browser's history of the field. False where the
 * browser has no such command: the text is then set as state, and what was typed before it cannot be taken back.
 */
function typeOver(field: HTMLTextAreaElement, start: number, end: number, words: string): boolean {
  field.focus()
  field.setSelectionRange(start, end)
  // The one command by which a script's edit joins a field's history: `setRangeText` and a set `value` do not.
  return typeof document.execCommand === 'function' && document.execCommand('insertText', false, words)
}

/**
 * Tab from the words of a link that waits for its address goes to that address, selected to be typed over. Any
 * other Tab is the page's and leaves the field: the keyboard is never held in it.
 */
function toAddress(e: ReactKeyboardEvent<HTMLTextAreaElement>): void {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || isImeKey(e.nativeEvent)) return
  const field = e.currentTarget
  const address = addressAhead(field.value, field.selectionStart, field.selectionEnd)
  if (!address) return
  e.preventDefault()
  field.setSelectionRange(address.start, address.end)
}

/** What a dialog reaches of its field of marks. */
export interface MarksFieldHandle {
  /** The field itself: its text and its caret as they stand this moment, and the keyboard. */
  readonly field: HTMLTextAreaElement | null
  /**
   * Lays `next.laid` in the place of a range as the keyboard would. What `next` selects is selected once the
   * field holds the new text.
   */
  lay(start: number, end: number, next: Wrapped): void
}

export interface MarksFieldProps {
  value: string
  /** Every key, and a press where the browser cannot lay words as the keyboard would. */
  onChange: (value: string) => void
  /** The field, as a screen reader says it. */
  label: string
  rows: number
  maxRows: number
  /** The class of the box round the field, where the sheet of a dialog sizes its field by one. */
  className?: string
  /** The most characters the field holds: a press that would go past them lays nothing, and `onRefused` hears of it. */
  atMost?: number
  onRefused?: () => void
  onPaste?: ClipboardEventHandler<HTMLTextAreaElement>
  /** Buttons of the dialog's own, after the six. */
  children?: ReactNode
  ref?: Ref<MarksFieldHandle>
}

/**
 * ONE plain field that holds words as marks, under six buttons that wrap what is selected in it: the field of an
 * explanation's dialog and of a sticky note's. A button with a chord is pressed by that chord in the field too.
 * No element here takes markup: what a web page gives a plain field is words.
 */
export function MarksField({ value, onChange, label, rows, maxRows, className, atMost, onRefused, onPaste, children, ref }: MarksFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  /** What a press selected in the field, laid once the field holds the new text. */
  const select = useRef<Wrapped | null>(null)

  useLayoutEffect(() => {
    const next = select.current
    select.current = null
    if (!next || !field.current) return
    field.current.focus()
    field.current.setSelectionRange(next.start, next.end)
  }, [value])

  const lay = (start: number, end: number, next: Wrapped): void => {
    const el = field.current
    if (!el) return
    if (atMost !== undefined && next.value.length > atMost) {
      // The keyboard goes back to the field, where what must make room is taken out.
      el.focus()
      onRefused?.()
      return
    }
    select.current = next
    if (!typeOver(el, start, end, next.laid)) onChange(next.value)
  }
  useImperativeHandle(ref, () => ({
    get field() {
      return field.current
    },
    lay,
  }))

  const press = (tool: Tool): void => {
    const el = field.current
    if (!el) return
    const { selectionStart, selectionEnd } = el
    lay(selectionStart, selectionEnd, wrapped(value, selectionStart, selectionEnd, tool))
  }
  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Tab') return toAddress(e)
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || isImeKey(e.nativeEvent)) return
    const tool = TOOLS.find((one) => one.chord === `Mod+${e.key.toUpperCase()}`)
    if (!tool) return
    e.preventDefault()
    press(tool)
  }

  return (
    <>
      <Toolbar flat className="explain-dialog__tools" aria-label="Marks">
        {TOOLS.map((tool) => (
          <Button key={tool.id} size="sm" shortcut={tool.chord} onClick={() => press(tool)}>
            {tool.label}
          </Button>
        ))}
        {children}
      </Toolbar>
      <div className={className}>
        <TextArea ref={field} data-autofocus aria-label={label} rows={rows} maxRows={maxRows} value={value} onChange={onChange} onKeyDown={onKey} onPaste={onPaste} spellCheck />
      </div>
    </>
  )
}
