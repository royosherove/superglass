import { Plus, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { chordFromEvent } from '../../commands/registry'
import { DECISION_LIMITS, aboutReader, tagOf } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { itemSays } from '../../model/decisionsText'
import type { ArchDocument, ID } from '../../model/types'
import { Button, IconButton, isImeKey, Kbd, Segmented, Select, TextArea, TextField } from '../kit'
import { hasWords, withAbout, withAnotherOption, withOption, withoutOption, withState } from './form'
import type { Form, Option } from './form'
import { selectedAbout } from './store'
import { ABOUT_WHOLE, ADD_CONSIDERED, ADD_SELECTED, CONSIDERED_FULL, CONSIDERED_WHAT, CONSIDERED_WHY, NOTHING_SELECTED, PART, PUT_BACK, REMOVE_KEY, REPLACED_BY_NONE, removeAbout, removeConsidered, removedConsidered, STATE_OPTIONS } from './words'

interface DecisionFormProps {
  doc: ArchDocument
  form: Form
  onChange: (form: Form) => void
  /** The records another one can be replaced by: every record but the one in hand. */
  others: readonly Decision[]
  today: string
  /** The keyboard opens in "What was decided". */
  autofocus: boolean
  /** True for a part the reader says is too long. */
  tooLong: (part: string) => boolean
}

/**
 * The form of one decision, in the order a person tabs through it: what was decided, why, what else was
 * considered, what follows, the state, who and when, what it is about. TAB WALKS FROM FIELD TO FIELD: no button
 * stands between two fields (a space typed in passing would press it), so the options come and go by keys of
 * their own, said under them, and by buttons that Tab passes by. It keeps nothing of the record: every key hands
 * the whole form to `onChange`; all it remembers is the option removed last, to put it back, until the next key.
 */
export function DecisionForm({ doc, form, onChange: hand, others, today, autofocus, tooLong }: DecisionFormProps) {
  const id = useId()
  /** The option removed last that had words, until the person changes anything else: one Ctrl+Z puts it back. */
  const [removed, setRemoved] = useState<{ at: number; row: Option; left: Form['considered'] } | null>(null)
  // What the drawing changes in another field meanwhile leaves the way back open; other options than those left close it.
  const toPutBack = removed?.left === form.considered ? removed : null
  const onChange = (next: Form): void => {
    setRemoved(null)
    hand(next)
  }
  const set = (part: Partial<Form>): void => onChange({ ...form, ...part })
  const setRow = (at: number, part: Partial<Form['considered'][number]>): void => set({ considered: form.considered.map((row, n) => (n === at ? { ...row, ...part } : row)) })
  const read = aboutReader(doc)
  const selected = selectedAbout()
  const full = form.considered.length >= DECISION_LIMITS.considered
  const options = useRef<HTMLDivElement>(null)

  const toOption = (at: number): void => options.current?.querySelectorAll<HTMLInputElement>('[data-decisions="considered-what"]')[at]?.focus()
  /** Changes the rows and hands the keyboard to one of them: a row that comes or goes never leaves it outside the form. */
  const setRows = (next: Form, at: number): void => {
    flushSync(() => onChange(next))
    toOption(at)
  }
  const addOption = (): void => setRows(withAnotherOption(form), form.considered.length)
  const removeOption = (at: number): void => {
    const row = form.considered[at]
    const left = withoutOption(form, at)
    setRows(left, Math.max(at - 1, 0))
    if (hasWords(row)) setRemoved({ at, row, left: left.considered })
  }
  const putBack = (): void => {
    if (toPutBack) setRows(withOption(form, toPutBack.at, toPutBack.row), toPutBack.at)
  }
  /** In an option's two fields Enter goes on to the next option (made where this is the last and says something), and Backspace removes an option that says nothing. */
  const onOptionKey = (at: number) => (e: KeyboardEvent): void => {
    if (isImeKey(e.nativeEvent) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    const said = hasWords(form.considered[at])
    if (e.key === 'Enter') {
      e.preventDefault()
      if (at < form.considered.length - 1) toOption(at + 1)
      else if (said && !full) addOption()
    } else if (e.key === 'Backspace' && !e.repeat && !said && form.considered.length > 1) {
      e.preventDefault()
      removeOption(at)
    }
  }
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!toPutBack || chordFromEvent(e.nativeEvent) !== 'Mod+Z') return
    // The key is the form's while an option waits to come back: neither the field's own undo nor the drawing's acts on it.
    e.preventDefault()
    e.stopPropagation()
    putBack()
  }

  return (
    // Ctrl+Z of the whole form: it puts back the option removed last, wherever the keyboard stands.
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="decisions__form" data-decisions="form" onKeyDown={onKeyDown}>
      <label htmlFor={`${id}-title`}>{PART.title}</label>
      <TextField id={`${id}-title`} size="md" value={form.title} onChange={(title) => set({ title })} invalid={tooLong(PART.title)} data-autofocus={autofocus ? '' : undefined} data-decisions="title" />

      <label htmlFor={`${id}-why`}>{PART.why}</label>
      <TextArea id={`${id}-why`} rows={2} maxRows={5} value={form.why} onChange={(why) => set({ why })} invalid={tooLong(PART.why)} data-decisions="why" />

      <span id={`${id}-considered`}>{PART.considered}</span>
      <div ref={options} className="decisions__considered" role="group" aria-labelledby={`${id}-considered`}>
        {form.considered.map((row, at) => (
          // Rows have no name of their own: the place is what tells them apart while they are typed in.
          // oxlint-disable-next-line react/no-array-index-key
          <div key={at} className="decisions__option">
            <TextField size="md" value={row.what} onChange={(what) => setRow(at, { what })} placeholder={CONSIDERED_WHAT} aria-label={`${CONSIDERED_WHAT} ${at + 1}`} invalid={tooLong(PART.considered)} onKeyDown={onOptionKey(at)} data-decisions="considered-what" />
            <TextField size="md" value={row.why} onChange={(why) => setRow(at, { why })} placeholder={CONSIDERED_WHY} aria-label={`${CONSIDERED_WHY}, option ${at + 1}`} onKeyDown={onOptionKey(at)} data-decisions="considered-why" />
            {form.considered.length > 1 && <IconButton tabIndex={-1} icon={<X size={14} />} label={removeConsidered(at + 1)} size="sm" onClick={() => removeOption(at)} />}
          </div>
        ))}
        <div className="decisions__option-ways">
          <Button tabIndex={-1} size="sm" icon={<Plus size={14} />} shortcut="Enter" disabled={full} title={full ? CONSIDERED_FULL : undefined} onClick={addOption}>
            {ADD_CONSIDERED}
          </Button>
          {form.considered.length > 1 && (
            <span>
              <Kbd chord="Backspace" />
              {REMOVE_KEY}
            </span>
          )}
          {toPutBack && (
            <span className="decisions__removed" role="status" data-decisions="removed">
              {removedConsidered(toPutBack.at + 1)}
              <Button tabIndex={-1} size="sm" variant="ghost" shortcut="Mod+Z" onClick={putBack}>
                {PUT_BACK}
              </Button>
            </span>
          )}
        </div>
      </div>

      <label htmlFor={`${id}-follows`}>{PART.follows}</label>
      <TextArea id={`${id}-follows`} rows={1} maxRows={5} value={form.follows} onChange={(follows) => set({ follows })} invalid={tooLong(PART.follows)} data-decisions="follows" />

      <span id={`${id}-state`}>{PART.state}</span>
      <div className="decisions__state">
        <Segmented aria-label={PART.state} value={form.state} options={STATE_OPTIONS} onChange={(state) => onChange(withState(form, state, today))} />
        {form.state === 'replaced' && (
          <Select<ID>
            aria-label={PART.replacedBy}
            placeholder={REPLACED_BY_NONE}
            value={form.replacedBy === '' ? null : form.replacedBy}
            options={others.map((record) => ({ value: record.id, label: `${tagOf(record)} ${record.title}` }))}
            onChange={(replacedBy) => set({ replacedBy })}
          />
        )}
        <label htmlFor={`${id}-by`}>{PART.by}</label>
        <span className="decisions__by">
          <TextField id={`${id}-by`} size="md" value={form.by} onChange={(by) => set({ by })} invalid={tooLong(PART.by)} data-decisions="by" />
        </span>
        <label htmlFor={`${id}-on`}>{PART.on}</label>
        <span className="decisions__on">
          <TextField id={`${id}-on`} size="md" type="date" value={form.on} onChange={(on) => set({ on })} data-decisions="on" />
        </span>
      </div>

      <span id={`${id}-about`}>{PART.about}</span>
      <div className="decisions__about" role="group" aria-labelledby={`${id}-about`} data-decisions="about">
        {form.about.length === 0 && <span className="decisions__whole">{ABOUT_WHOLE}</span>}
        {form.about.map((entry) => {
          const says = itemSays(read(entry))
          return (
            <span key={JSON.stringify(entry)} className="decisions__chip">
              {says}
              <IconButton icon={<X size={12} />} label={removeAbout(says)} size="sm" onClick={() => set({ about: form.about.filter((one) => one !== entry) })} />
            </span>
          )
        })}
        <Button size="sm" disabled={selected.length === 0} title={selected.length === 0 ? NOTHING_SELECTED : undefined} onClick={() => onChange(withAbout(form, selected))} data-decisions="add-selected">
          {ADD_SELECTED}
        </Button>
      </div>
    </div>
  )
}
