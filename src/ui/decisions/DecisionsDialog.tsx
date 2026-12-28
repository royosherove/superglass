import { Copy, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { toast } from '../../commands/context'
import { runCommand } from '../../commands/registry'
import { aboutReader, addDecision, changeDecision, decisionOf, decisionsOf, removeDecision, tagOf, takesNoDecision, takesNoneSays } from '../../model/decisions'
import type { Decision } from '../../model/decisions'
import { STATE_WORDS, aboutShort, replacedSays } from '../../model/decisionsText'
import { newId } from '../../model/ids'
import type { ArchDocument, ID } from '../../model/types'
import '../../scene/decisions/tag.css'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, cx, Dialog, Kbd, TextField } from '../kit'
import { DOCUMENT_OPEN } from '../deliver/commands'
import { OPEN_AFTER_DECISION, OPEN_TITLE } from '../deliver/words'
import { copyDecisions } from './commands'
import { DecisionForm } from './DecisionForm'
import './decisions.css'
import { formOf, newForm, readForm, saysTheSame, typedIn, typedOver } from './form'
import type { Form, Typed } from './form'
import { goToDecision } from './go'
import { sayOfDecisions } from './said'
import { narrowed } from './search'
import { selectedAbout, useDecisionsAsked } from './store'
import { todayIs } from './today'
import { ADD_BUTTON, CANCEL, COPY_BUTTON, DELETE, deleted, DIALOG_TITLE, DISCARD, EDIT, GO, gone, KEYS_LINE, NEW_RECORD, NONE_FOUND, NONE_YET, SAVE, SAVE_AS_NEW, saved, SEARCH, unsaved } from './words'

const close = (): void => useUI.getState().openDialog(null)

/** The dialog of "Decisions…" and of "Add a decision…". Mounted only while it is open: every opening reads what it was opened for. */
export function DecisionsDialog() {
  const open = useUI((s) => s.dialog === 'decisions')
  return open ? <Decisions /> : null
}

type InHand = ID | 'new'

/**
 * Every decision of the drawing as a list that scrolls under its head. OPENED AS THE LIST it is the list alone,
 * as high as the dialog. The form of the record in hand opens under it by the row's own button or by "Add a
 * decision" (it is open from the start where the dialog was opened at a record or for a new one, and while the
 * drawing has no decision): the list is then three rows and the form stays in view. A save or a delete in a
 * dialog that was not opened to add goes back to the whole list. THE KEYBOARD: it opens in the search (in "What
 * was decided" for a new record); the arrows choose a row from the search; Enter there goes to what the record
 * is about and closes; Ctrl+Enter saves from anywhere; Esc empties a search, else closes. ONE SAVE IS ONE UNDO
 * STEP; Cancel, Esc and a press beside the dialog change nothing. A FORM WITH CHANGES IS NEVER LEFT IN SILENCE:
 * another row is taken in hand only after Save or Discard, and Esc, the "x" and a press beside the dialog ask
 * that same question first; asked a second time they close and the words are left. Going on writing answers it.
 * THE FORM FOLLOWS THE DRAWING: only the fields that were typed in are held here, every other one shows the
 * decision as it stands, and a save writes the typed ones alone. Where the decision itself is taken off the
 * drawing meanwhile, a form with nothing typed gives way to the list; one with typed words stays, Save says that
 * the decision is gone, and a second Save adds the form as a new one.
 */
function Decisions() {
  const doc = useDoc((s) => s.doc)
  const records = decisionsOf(doc)
  const [asked] = useState(() => useDecisionsAsked.getState().asked)
  const [today] = useState(todayIs)
  const [typed, setTyped] = useState('')
  const [tried, setTried] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [inHand, setInHand] = useState<InHand>(() => (asked.record !== undefined && (asked.record === 'new' || decisionOf(doc, asked.record)) ? asked.record : (records[0]?.id ?? 'new')))
  /** The form that a new decision starts from; it follows nothing. */
  const [blank, setBlank] = useState<Form>(() => newForm(asked.about ?? [], today))
  const [written, setWritten] = useState<Typed>({})
  const [adding] = useState(inHand === 'new')
  // Opened as the list, no form is open until one is asked for; a drawing with no decision offers the form of its first.
  const [formAsked, setFormAsked] = useState(asked.record !== undefined)
  const formOpen = formAsked || records.length === 0
  const whole = useRef<HTMLDivElement>(null)
  const focusOn = (part: 'title' | 'search'): void => whole.current?.querySelector<HTMLElement>(`[data-decisions="${part}"]`)?.focus()

  const shown = useMemo(() => narrowed(doc, records, typed), [doc, records, typed])
  const read = useMemo(() => aboutReader(doc), [doc])
  const record = decisionOf(doc, inHand)
  // The decision in hand as the drawing last had it: what its form stands on where it is taken off meanwhile.
  const [seen, setSeen] = useState(record)
  if (record && record !== seen) setSeen(record)
  const taken = inHand === 'new' ? undefined : (record ?? seen)
  const isGone = taken !== undefined && record === undefined
  /** True once Save has said that the decision is gone: the next one adds the form as a new decision. */
  const [goneSaid, setGoneSaid] = useState(false)
  if (goneSaid && !isGone) setGoneSaid(false)
  const others = records.filter((one) => one.id !== inHand)
  const start = useMemo(() => (taken ? formOf(taken) : blank), [taken, blank])
  const form = typedOver(start, written, others)
  const what = taken ? tagOf(taken) : NEW_RECORD.toLowerCase()
  const dirty = !saysTheSame(form, start)
  const { fields, cuts, notes } = readForm(form)
  const tableFull = takesNoDecision(doc)
  // A new record that cannot be added is said when the form opens, not only at Save.
  const said = [...(goneSaid ? [tableFull ? gone(what) : `${gone(what)} ${SAVE_AS_NEW}`] : []), ...(tableFull && (inHand === 'new' || goneSaid) ? [takesNoneSays(doc)] : []), ...cuts, ...(tried ? notes : [])]

  /** Puts a record (or a new one) in hand with its form as it stands in the drawing. */
  const show = (id: InHand, about?: Form['about']): void => {
    setInHand(id)
    setBlank(newForm(about ?? asked.about ?? [], today))
    setWritten({})
    setTried(false)
    setBlocked(false)
  }
  const take = (id: InHand, about?: Form['about']): void => {
    if (id === inHand && id !== 'new') return
    if (dirty) setBlocked(true)
    else show(id, about)
  }
  /** Opens the form of a record, or of a new one, under the list, with the keyboard in "What was decided". */
  const edit = (id: InHand, about?: Form['about']): void => {
    flushSync(() => {
      take(id, about)
      setFormAsked(true)
    })
    focusOn('title')
  }
  /** Back to the whole list with this record in hand and the keyboard in the search, where the arrows choose. */
  const backToList = (id: InHand): void => {
    flushSync(() => {
      show(id, [])
      setFormAsked(false)
    })
    focusOn('search')
  }
  /** Esc, the "x" and a press beside the dialog: with typed words they ask the one question; asked already, they close. */
  const leave = (): void => {
    if (!dirty || blocked) {
      close()
      return
    }
    setBlocked(true)
    // A press beside the dialog takes the keyboard off the form once this has run: it is handed back, to go on writing.
    setTimeout(() => {
      if (document.activeElement === document.body) focusOn('title')
    })
  }
  /** Words typed into the form. Going on writing answers the question, so that it is asked again before they are left. */
  const write = (next: Form): void => {
    setWritten((was) => ({ ...was, ...typedIn(form, next) }))
    setBlocked(false)
  }

  const save = (): void => {
    if (!formOpen) return
    setTried(true)
    if (isGone && !goneSaid) {
      setGoneSaid(true)
      return
    }
    if (!fields || cuts.length > 0 || notes.length > 0) return
    // The drawing says all of it already: there is nothing to write, and no undo step.
    if (record && !dirty) {
      sayOfDecisions(saved(record), 'success')
      backToList(record.id)
      return
    }
    let made: { id: ID; says: string } | null = null
    useDoc.getState().apply((draft) => {
      const kept = record ? changeDecision(draft as ArchDocument, record.id, fields) : addDecision(draft as ArchDocument, newId('dec'), fields)
      if (kept) made = { id: kept.id, says: saved(kept) }
    })
    const done = made as { id: ID; says: string } | null
    if (!done) {
      toast(takesNoneSays(useDoc.getState().doc), 'error')
      return
    }
    sayOfDecisions(done.says, 'success')
    if (adding) close()
    else backToList(done.id)
  }

  const remove = (): void => {
    if (!record) return
    useDoc.getState().apply((draft) => removeDecision(draft as ArchDocument, record.id))
    sayOfDecisions(deleted(record))
    backToList(shown.find((one) => one.id !== record.id)?.id ?? 'new')
  }

  const go = (): void => {
    if (!record) return
    flushSync(close)
    goToDecision(record)
  }

  // A search that leaves the record in hand out takes the first row it found in hand.
  const first = shown[0]?.id
  useEffect(() => {
    if (inHand !== 'new' && first !== undefined && !shown.some((one) => one.id === inHand) && !dirty) show(first)
    // Only when what the search found changes: `show` and `dirty` are read as they stand then.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [first, shown.length, typed])

  // The decision in hand was taken off the drawing and nothing typed is lost with it: back to the list, in a word.
  useEffect(() => {
    if (!isGone || dirty) return
    show(first ?? records[0]?.id ?? 'new')
    if (!formOpen) return
    setFormAsked(false)
    sayOfDecisions(gone(what))
    focusOn('search')
    // Only when the decision goes, or its typed words do: the rest is read as it stands then.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [isGone, dirty])

  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [inHand, shown])

  const onSearchKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && typed !== '') {
      e.preventDefault()
      setTyped('')
      return
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Enter') {
      e.preventDefault()
      go()
      return
    }
    const at = shown.findIndex((one) => one.id === inHand)
    const to = e.key === 'ArrowDown' ? Math.min(at + 1, shown.length - 1) : e.key === 'ArrowUp' ? Math.max(at - 1, 0) : null
    if (to === null || shown.length === 0) return
    e.preventDefault()
    take(shown[to].id)
  }
  // Ctrl+Enter saves wherever the keyboard stands in the dialog: a field, a button of the foot, the "x". Heard on
  // the document, as the dialog hears its own keys: its head and its foot are not inside the element of the fields.
  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || !whole.current?.closest('[role="dialog"]')?.contains(e.target as Node)) return
      e.preventDefault()
      save()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  })

  return (
    <Dialog
      open
      onClose={leave}
      title={DIALOG_TITLE}
      width={980}
      className="decisions-dialog"
      footer={
        <div className="decisions__foot">
          <Button disabled={dirty} title={dirty ? OPEN_AFTER_DECISION : undefined} onClick={() => runCommand(DOCUMENT_OPEN)} data-decisions="document">
            {OPEN_TITLE}
          </Button>
          {formOpen && record && (
            <Button variant="danger" onClick={remove} data-decisions="delete">
              {DELETE}
            </Button>
          )}
          <span className="decisions__keys">
            {shown.length > 0 && (
              <span>
                <Kbd chord="ArrowUp" />
                <Kbd chord="ArrowDown" />
                {KEYS_LINE.choose}
              </span>
            )}
            {record && (
              <span>
                <Kbd chord="Enter" />
                {KEYS_LINE.go}
              </span>
            )}
            <span>
              <Kbd chord="Escape" />
              {blocked ? KEYS_LINE.leave : KEYS_LINE.close}
            </span>
          </span>
          <Button onClick={close}>{formOpen ? CANCEL : KEYS_LINE.close}</Button>
          {formOpen && (
            <Button variant="primary" shortcut="Mod+Enter" onClick={save} data-decisions="save">
              {SAVE}
            </Button>
          )}
        </div>
      }
    >
      <div ref={whole} className={cx('decisions', !formOpen && 'decisions--list')}>
        <div className="decisions__head">
          <TextField
            size="md"
            icon={<Search size={14} />}
            value={typed}
            onChange={setTyped}
            placeholder={SEARCH}
            aria-label={SEARCH}
            onKeyDown={onSearchKey}
            data-autofocus={adding ? undefined : ''}
            data-decisions="search"
          />
          <Button icon={<Plus size={14} />} onClick={() => edit('new', selectedAbout())} disabled={tableFull} title={tableFull ? takesNoneSays(doc) : undefined} data-decisions="add">
            {ADD_BUTTON}
          </Button>
          <Button icon={<Copy size={14} />} onClick={() => void copyDecisions()} disabled={records.length === 0} data-decisions="copy">
            {COPY_BUTTON}
          </Button>
        </div>
        <div ref={list} className="decisions__list" role="listbox" aria-label={DIALOG_TITLE} data-decisions="list">
          {records.length === 0 && <p className="decisions__none">{NONE_YET}</p>}
          {records.length > 0 && shown.length === 0 && <p className="decisions__none">{NONE_FOUND}</p>}
          {shown.map((one) => (
            <Row key={one.id} doc={doc} record={one} about={aboutShort(one.about.map(read))} inHand={one.id === inHand} onTake={() => take(one.id)} onGo={go} onEdit={formOpen ? undefined : () => edit(one.id)} />
          ))}
        </div>
        {formOpen && (
          <>
          <h3 className="decisions__which" data-decisions="which">
            {taken ? `${tagOf(taken)} ${taken.title}` : NEW_RECORD}
          </h3>
          <div className="decisions__fields">
            <DecisionForm doc={doc} form={form} onChange={write} others={others} today={today} autofocus={adding} tooLong={(part) => cuts.some((cut) => cut.startsWith(`"${part}`))} />
          </div>
          <div className="decisions__says" role="alert" data-decisions="says">
            {blocked && (
              <span>
                {unsaved(what)}{' '}
                <Button size="sm" variant="ghost" onClick={() => show(inHand, form.about)}>
                  {DISCARD}
                </Button>
              </span>
            )}
            {said.map((sentence) => (
              <span key={sentence}>{sentence}</span>
            ))}
          </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

/** A row of the list: the tag, the state, the title (and what replaced it), what it is about; the row in hand offers the way to its shape and, while no form is open, the way to its form. */
function Row({ doc, record, about, inHand, onTake, onGo, onEdit }: { doc: ArchDocument; record: Decision; about: string; inHand: boolean; onTake: () => void; onGo: () => void; onEdit?: () => void }) {
  return (
    // The keyboard chooses rows from the search field (its arrows); a press takes a row in hand.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events
    <div role="option" tabIndex={-1} aria-selected={inHand} className={cx('decisions__row', `decisions__row--${record.state}`)} onClick={onTake} data-decisions="row">
      <span className={cx('decision-tag', `decision-tag--${record.state}`)}>{tagOf(record)}</span>
      <span className="decisions__state-word">{STATE_WORDS[record.state]}</span>
      <span className="decisions__title">
        {record.title}
        {replacedSays(doc, record)}
      </span>
      <span className="decisions__row-about">{about}</span>
      {inHand && (
        <span className="decisions__row-ways">
          <Button size="sm" variant="ghost" shortcut="Enter" onClick={onGo} data-decisions="go">
            {GO}
          </Button>
          {onEdit && (
            <Button size="sm" variant="ghost" onClick={onEdit} data-decisions="edit">
              {EDIT}
            </Button>
          )}
        </span>
      )}
    </div>
  )
}
