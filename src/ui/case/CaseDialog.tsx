import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { openScenario } from '../../factory'
import { CASE_TITLE } from '../../factory/case'
import { backgroundOf } from '../../model/backgroundOf'
import { DEFAULT_FACTORY_DOC, factoryOf } from '../../model/factory'
import { setToday, tidyToday, TODAY_LIMITS, TODAY_NAMES, TODAY_NUMBERS, todayOf } from '../../model/today'
import type { Today } from '../../model/today'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { DISCARD } from '../decisions/words'
import { useLeaveAsking } from '../deliver/leaveAsking'
import { Button, Dialog, Field, Select, TextField } from '../kit'
import './case.css'
import { CasePicture } from './CasePicture'
import { caseOf, ranFor, scenariosFor, withToday } from './make'
import type { Ran } from './make'
import { copyPage, savePage } from './save'
import { FIELD_KINDS, todayTyped, typedOver } from './typed'
import type { Typed } from './typed'
import { COPY_TEXT, DIALOG_ABOUT, DONE, KEPT_LABEL, KEPT_LINE, keptChoices, KEYS_LINE, NOT_KEPT, notTakenSays, PAGE_LABEL, SAVE_PDF, SCENARIO_LABEL, TODAY_HEAD, WORKING } from './words'

const close = (): void => useUI.getState().openDialog(null)

/** As wide as the window lets, so that the page on the right reads from across a room: 920 px was a page of 540. */
const DIALOG_WIDTH = 'min(1500px, 94vw)'

/** The line of the foot that says why nothing can be saved: the greyed buttons are described by it. */
const REASON_ID = 'case-reason'

/** True where the file holds today as the form says it: leaving loses nothing, and there is nothing to write. */
function keptIn(doc: ArchDocument, typed: Today): boolean {
  return JSON.stringify(tidyToday(typed) ?? {}) === JSON.stringify(tidyToday(todayOf(factoryOf(doc))) ?? {})
}

/** Writes the fields that were typed in into the file as ONE undo step, where they differ from what the file holds now. */
function keep(written: Partial<Typed>): void {
  const doc = useDoc.getState().doc
  const inFile = todayOf(factoryOf(doc))
  const { today } = todayTyped(typedOver(inFile, written), inFile)
  if (keptIn(doc, today)) return
  useDoc.getState().apply((draft) => {
    if (!draft.factory) draft.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
    setToday(draft.factory, today)
  })
}

/** The dialog of "Business case…". Mounted only while it is open: every opening reads the drawing as it stands. */
export function CaseDialog() {
  const open = useUI((s) => s.dialog === 'case')
  return open ? <CaseForm /> : null
}

/**
 * LEFT, today: what a change takes, how many are done a day, what one costs and how much of people's time it
 * takes, as the client says them; who gave them; or a kept run as today; and the scenario the factory is run
 * in. RIGHT, the page as it will be saved, live with every key. The fields that were typed in are written into the
 * file as ONE undo step by "Done", a save or a copy. TYPED NUMBERS ARE NEVER LEFT IN SILENCE: Esc, the "x" and
 * a press beside the dialog ask once before they close without them (`useLeaveAsking`, as the design document). THE
 * KEYBOARD: it opens in "A change takes"; Tab goes from field to field; Enter in a field saves the PDF.
 */
function CaseForm() {
  const doc = useDoc((s) => s.doc)
  // Only what was typed here is held here: a field that nobody typed in reads the drawing, also after it changed.
  const [written, setWritten] = useState<Partial<Typed>>({})
  const scenarios = useMemo(() => scenariosFor(doc), [doc])
  const [chosen, setChosen] = useState(() => openScenario().id)
  const scenario = scenarios.find((one) => one.id === chosen) ?? scenarios[0]
  // The moment the page is made: the one this opening of the dialog began at.
  const [made] = useState(() => new Date().toISOString())
  const [worked, setWorked] = useState<{ doc: typeof doc; scenario: typeof scenario; ran: Ran } | null>(null)
  const [busy, setBusy] = useState(false)
  const first = useRef<HTMLInputElement>(null)

  useEffect(() => first.current?.focus(), [])

  // The run of the chosen scenario, worked out a moment after the dialog shows: the form never waits for it.
  useEffect(() => {
    const timer = setTimeout(() => setWorked({ doc, scenario, ran: ranFor(doc, scenario) }), 30)
    return () => clearTimeout(timer)
  }, [doc, scenario])
  // A run of another drawing or scenario than the one in hand is no run of this page.
  const ran = worked !== null && worked.doc === doc && worked.scenario === scenario ? worked.ran : null

  const inFile = useMemo(() => todayOf(factoryOf(doc)), [doc])
  const typed = useMemo(() => typedOver(inFile, written), [inFile, written])
  const { today, wrong } = useMemo(() => todayTyped(typed, inFile), [typed, inFile])
  const answer = useMemo(() => (ran === null ? null : caseOf(withToday(doc, today), ran, made)), [doc, ran, made, today])
  const page = answer !== null && 'page' in answer ? answer.page : null
  const missing = answer === null ? WORKING : 'missing' in answer ? answer.missing : null
  // A field that cannot be read is no number of today: nothing is saved, as a page or in the file, until it can.
  const [refused] = wrong
  const unread = refused !== undefined ? notTakenSays(TODAY_NAMES[refused[0]], refused[1]) : null
  const blocked = unread ?? missing
  const idle = !busy && blocked === null
  // A text that no field takes is typed work as much as a number the file does not hold.
  const unkept = wrong.size > 0 || !keptIn(doc, today)
  const { asked, leave, answered } = useLeaveAsking(unkept, close)
  const asking = asked && unkept
  const discard = (): void => {
    setWritten({})
    answered()
    first.current?.focus()
  }

  const done = (): void => {
    if (unread !== null) return
    keep(written)
    close()
  }
  const act = async (what: 'pdf' | 'copy'): Promise<void> => {
    if (!idle || page === null) return
    setBusy(true)
    try {
      keep(written)
      // The drawing holds them now; what was typed since the press stays.
      setWritten((was) => (was === written ? {} : was))
      if (what === 'copy') await copyPage(page)
      else await savePage(doc, page)
    } finally {
      setBusy(false)
    }
    if (what === 'pdf') close()
  }

  /** Enter saves the PDF from a field; a button and a select answer their own Enter. */
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || (e.target as HTMLElement).tagName !== 'INPUT') return
    e.preventDefault()
    void act('pdf')
  }

  /** Words typed into the form. Going on typing answers the question, so that it is asked again before they are left. */
  const set =
    (field: keyof Typed) =>
    (words: string): void => {
      setWritten((was) => ({ ...was, [field]: words }))
      answered()
    }
  const kept = factoryOf(doc).kept
  const why = { title: blocked ?? undefined, 'aria-describedby': blocked !== null ? REASON_ID : undefined }

  return (
    <Dialog
      open
      onClose={leave}
      title={CASE_TITLE}
      description={DIALOG_ABOUT}
      width={DIALOG_WIDTH}
      className="case-dialog"
      footer={
        <div className="case__foot">
          <span className="case__asks" role="alert" data-case="asks">
            {asking && (
              <>
                {NOT_KEPT}{' '}
                <Button size="sm" onClick={discard} data-case="discard">
                  {DISCARD}
                </Button>
              </>
            )}
          </span>
          <span className="case__keys" id={REASON_ID} role="status" data-blocked={blocked !== null ? '' : undefined} data-case="reason">
            {blocked ?? (asking ? KEYS_LINE.leave : KEYS_LINE.close)}
          </span>
          <Button disabled={unread !== null} title={unread ?? undefined} aria-describedby={unread !== null ? REASON_ID : undefined} onClick={done} data-case="done">
            {DONE}
          </Button>
          <Button disabled={!idle} {...why} onClick={() => void act('copy')} data-case="copy">
            {COPY_TEXT}
          </Button>
          <Button variant="primary" shortcut="Enter" disabled={!idle} {...why} onClick={() => void act('pdf')} data-case="pdf">
            {SAVE_PDF}
          </Button>
        </div>
      }
    >
      {/* The dialog's own keys: Enter saves from any field. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div className="case" onKeyDown={onKeyDown}>
        <div className="case__form">
          <h3 className="case__head">{TODAY_HEAD}</h3>
          <div className="case__numbers">
            {TODAY_NUMBERS.map((field, i) => (
              <Field key={field} label={TODAY_NAMES[field]} hint={wrong.get(field) ?? FIELD_KINDS[field].hint} stack>
                <TextField ref={i === 0 ? first : undefined} value={typed[field]} invalid={wrong.has(field)} onChange={set(field)} data-case={field} />
              </Field>
            ))}
          </div>
          <Field label={TODAY_NAMES.from} stack>
            <TextField value={typed.from} maxLength={TODAY_LIMITS.from} onChange={set('from')} data-case="from" />
          </Field>
          <Field label={KEPT_LABEL} hint={KEPT_LINE} stack>
            <Select
              value={typed.kept}
              options={keptChoices(kept)}
              onChange={set('kept')}
            />
          </Field>
          <Field label={SCENARIO_LABEL} stack>
            <Select value={scenario.id} options={scenarios.map((one) => ({ value: one.id, label: one.name }))} onChange={setChosen} />
          </Field>
        </div>
        <div className="case__page" role="status" aria-label={PAGE_LABEL} data-case="page">
          {page !== null ? (
            <CasePicture page={page} background={backgroundOf(doc)} />
          ) : (
            <p className="case__missing" data-case="missing">
              {missing}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  )
}
