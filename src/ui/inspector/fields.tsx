import { cloneElement, isValidElement, useEffect, useRef, useState } from 'react'
import type { FocusEvent, HTMLAttributes, KeyboardEvent, ReactNode, Ref } from 'react'
import { Field, isImeKey, Slider, TextArea, TextField, Tooltip } from '../kit'
import { oneUndoStep } from './bind'
import { LABEL_LIMIT } from './limits'
import { isMixed } from './mixed'
import type { MaybeMixed } from './mixed'

/** Small components shared by the sections of the properties panel. */

/**
 * The first group of fields in the panel. The panel's header already names it ("Shape", "Diagram"),
 * so unlike the sections below it carries no title of its own.
 */
export function Lead({ children }: { children: ReactNode }) {
  return <div className="insp-lead">{children}</div>
}

/** Explains the control inside it on hover and on keyboard focus. The wrapper takes part in rows like a control does. */
export function Tip({ text, shortcut, children }: { text: string; shortcut?: string; children: ReactNode }) {
  return (
    <Tooltip content={text} shortcut={shortcut}>
      <TipAnchor>{children}</TipAnchor>
    </Tooltip>
  )
}

/**
 * What the tooltip hangs on. While it shows, the tooltip names itself as the description of its anchor; a
 * screen reader reads a description only from the element that has the focus, which is the control and never
 * this wrapper, so the description is handed on to the control inside.
 */
function TipAnchor({
  children,
  'aria-describedby': describedBy,
  ...rest
}: HTMLAttributes<HTMLSpanElement> & { ref?: Ref<HTMLSpanElement> }) {
  const control = describedBy && isValidElement<{ 'aria-describedby'?: string }>(children)
  return (
    <span className="insp-tip" aria-describedby={control ? undefined : describedBy} {...rest}>
      {control ? cloneElement(children, { 'aria-describedby': describedBy }) : children}
    </span>
  )
}

interface FractionSliderProps {
  /** 0..1, or MIXED. */
  value: MaybeMixed<number>
  /** Where the marker sits while the selection is mixed (the first item's value). */
  mixedAt: number
  onChange: (value: number) => void
  disabled?: boolean
  'aria-label'?: string
}

/** A 0..1 value shown as a percentage. A mixed selection reads "Mixed" until the slider is moved. */
export function FractionSlider({ value, mixedAt, onChange, disabled, 'aria-label': ariaLabel }: FractionSliderProps) {
  const mixed = isMixed(value)
  return (
    <Slider
      min={0}
      max={1}
      step={0.01}
      value={mixed ? mixedAt : value}
      format={mixed ? () => 'Mixed' : (v) => `${Math.round(v * 100)}%`}
      onChange={onChange}
      disabled={disabled}
      aria-label={ariaLabel}
      {...oneUndoStep}
    />
  )
}

/**
 * A text that is typed as a draft and committed as one undo step: when the field is left, or on its commit key.
 * Returns the props a kit text field needs. Mount the field with a `key` made of what the text belongs to: a
 * draft belongs to the items it was typed for.
 *
 * Only a text that differs from the one shown is committed. What is shown is what the items say already, or
 * an empty box standing for texts that differ ("Mixed"): handing that back is not an edit, and for a mixed
 * selection it would blank every one of them.
 */
function useDraft(shown: string, onCommit: (text: string) => void) {
  const [draft, setDraft] = useState<string | null>(null)
  const pending = useRef<string | null>(null)
  const commit = useRef(onCommit)
  /** What the items say as far as this field knows: the text it showed last, or the one it handed over since. */
  const said = useRef(shown)
  useEffect(() => {
    pending.current = draft !== null && draft !== shown ? draft : null
    commit.current = onCommit
    said.current = shown
  })
  // The items can change under a focused field without it blurring (the selection is replaced from the keyboard).
  // What was typed still belongs to them.
  useEffect(
    () => () => {
      if (pending.current !== null) commit.current(pending.current)
    },
    [],
  )
  const handOver = (text: string) => {
    setDraft(null)
    pending.current = null
    if (text === said.current) return
    said.current = text
    onCommit(text)
  }
  return {
    value: draft ?? shown,
    onChange: setDraft,
    onCommit: handOver,
    // The kit commits on leaving only what differs from the text the field had when it took the keyboard. A
    // commit key pressed since then has moved on from that text, so the field hands its own draft over here.
    onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => handOver(event.currentTarget.value),
  }
}

interface LabelFieldProps {
  /** The text of the selected items, or MIXED when they differ. */
  value: MaybeMixed<string>
  /**
   * Called with the finished text: on Enter, on ⌘/Ctrl+Enter and when the field is left. Not called when
   * nothing was typed: a box left as it was changes nothing, whether it shows a text or "Mixed".
   */
  onCommit: (text: string) => void
  placeholder: string
  rows?: number
  /** What the field is called: "Text" when none is passed. */
  label?: string
  /** The sentence under the field while it is typed in: `LABEL_KEYS` when none is passed. */
  hint?: string
}

/** Said under the field while it is being typed in: the same rule as the editor on the stage. */
export const LABEL_KEYS = 'Enter applies. Shift+Enter starts a new line.'

/** The same in a dialog, where Enter in the name also closes: the sentence above would tell half. */
export const LABEL_KEYS_CLOSING = 'Enter keeps it and closes. Shift+Enter starts a new line.'

/**
 * The field of a shape's name or of a connector's text. Typing edits a draft; Enter, ⌘/Ctrl+Enter or leaving the field
 * commits it as one undo step, and Shift+Enter starts a new line, as in the editor on the stage. It takes no
 * more text than a file can hold, and says so when that much is reached. Mount it with a `key` made of the
 * item ids: a draft belongs to the items it was typed for.
 */
export function LabelField({ value, onCommit, placeholder, rows = 2, label = 'Text', hint = LABEL_KEYS }: LabelFieldProps) {
  const draft = useDraft(isMixed(value) ? '' : value, onCommit)
  const [typing, setTyping] = useState(false)
  const full = draft.value.length >= LABEL_LIMIT
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Shift+Enter is the line break; Alt+Enter is left to the browser; ⌘/Ctrl+Enter is the kit's own commit key.
    // While an input method is composing, Enter belongs to it.
    if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return
    if (isImeKey(event.nativeEvent)) return
    event.preventDefault()
    draft.onCommit(event.currentTarget.value)
  }
  return (
    <Field
      label={label}
      stack
      hint={
        full
          ? `That is as long as a text can be: ${LABEL_LIMIT.toLocaleString('en-US')} characters.`
          : typing
            ? hint
            : undefined
      }
    >
      <TextArea
        rows={rows}
        placeholder={isMixed(value) ? 'Mixed' : placeholder}
        spellCheck={false}
        maxLength={LABEL_LIMIT}
        value={draft.value}
        onChange={draft.onChange}
        onCommit={draft.onCommit}
        onKeyDown={onKeyDown}
        onFocus={() => setTyping(true)}
        onBlur={(event) => {
          setTyping(false)
          draft.onBlur(event)
        }}
      />
    </Field>
  )
}

interface NameFieldProps {
  value: string
  /** Called with the finished name: on Enter and when the field is left, when it is not the name already shown. */
  onCommit: (name: string) => void
  'aria-label'?: string
}

/**
 * A one-line name. Typing edits a draft; Enter or leaving the field commits it as one undo step.
 * Mount it with a `key` made of what it names.
 */
export function NameField({ value, onCommit, 'aria-label': ariaLabel }: NameFieldProps) {
  const draft = useDraft(value, onCommit)
  return <TextField aria-label={ariaLabel} spellCheck={false} {...draft} />
}

interface WordFieldProps {
  /** What the row is called. */
  label: string
  value: string
  /** Called with the finished word: on Enter and when the field is left, when it is not the word already shown. */
  onCommit: (word: string) => void
  /** What the empty field says. */
  placeholder: string
  /** The most characters the field takes, and the sentence under the row once that many are in. */
  maxLength: number
  full: string
  /** What stands at the end of the field's line. */
  children?: ReactNode
}

/**
 * A row with a short word on one line. Typing edits a draft; Enter or leaving the field commits it as one undo
 * step. It takes no more than `maxLength` characters, and says so when that many are in. Mount it with a `key`
 * made of what the word belongs to.
 */
export function WordField({ label, value, onCommit, placeholder, maxLength, full, children }: WordFieldProps) {
  const draft = useDraft(value, onCommit)
  return (
    <Field label={label} hint={draft.value.length >= maxLength ? full : undefined}>
      <TextField spellCheck={false} placeholder={placeholder} maxLength={maxLength} {...draft} />
      {children}
    </Field>
  )
}
