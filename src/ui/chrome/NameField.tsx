import { useRef } from 'react'
import { cx, isImeKey, TextField } from '../kit'
import { useNameDraft } from '../nameDraft'

export interface NameFieldProps {
  /** The name as it stands: the field shows it, selected, until something is typed. */
  name: string
  /** Accessible name of the field. */
  label: string
  /**
   * Called once, when the edit ends: with the new name when there is one to keep (Enter or clicking away, and
   * what was typed is neither empty nor the name as it stands), with null otherwise (Esc, or nothing typed).
   *
   * `byKey` says how it ended: true for Enter or Esc, false for focus going elsewhere. Whoever opened the
   * field from the keyboard uses it to take the keyboard back (see `useFocusBack`).
   */
  onFinish: (next: string | null, byKey: boolean) => void
  /** Sets the type the name is drawn in (the field inherits it). */
  className?: string
}

/**
 * A name being edited where it stands: the diagram's name in the top bar, the open diagram's name in the
 * breadcrumb. It takes focus as it appears, with the text selected. Enter or clicking away keeps the new name,
 * and so does running a command from the keyboard while typing; Esc leaves the name as it stands.
 */
export function NameField({ name, label, onFinish, className }: NameFieldProps) {
  const { input, value, onChange, typed } = useNameDraft(name)
  /** Enter, Esc and the blur that follows them must not each end the edit: the first one decides. */
  const finished = useRef(false)

  const finish = (keep: boolean, byKey: boolean, text = typed) => {
    if (finished.current) return
    finished.current = true
    const next = text?.trim()
    // An emptied field means "never mind", not "take the name away".
    onFinish(keep && next && next !== name ? next : null, byKey)
  }

  return (
    // The hidden copy of the text sizes the box, so the field is exactly as wide as the name being typed.
    <span className={cx('chrome-namefield', className)} data-value={value}>
      <TextField
        ref={input}
        className="chrome-namefield__input"
        value={value}
        onChange={onChange}
        aria-label={label}
        maxLength={120}
        spellCheck={false}
        autoComplete="off"
        onBlur={() => finish(true, false)}
        // The kit says when a command is about to run from the keyboard with something typed (Cmd+S above
        // all): the name is kept there and then, as with Enter, so the command finds it in place and the
        // file is not written under the old name (finding files-9).
        onCommit={(text) => typed !== null && finish(true, true, text)}
        onKeyDown={(e) => {
          if (isImeKey(e.nativeEvent)) return
          if (e.key === 'Enter' || e.key === 'Escape') {
            // Handled here in full: the kit field's own Esc would blur, and blur keeps the text. Stopping the
            // event also keeps Esc from reaching the stage, where it would close the diagram being renamed.
            e.preventDefault()
            e.stopPropagation()
            finish(e.key === 'Enter', true)
          }
        }}
      />
    </span>
  )
}
