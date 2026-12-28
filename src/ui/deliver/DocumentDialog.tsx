import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { designDocument, SECTIONS } from '../../api/document'
import type { DesignDocument } from '../../api/document'
import { COVER_FIELDS, COVER_LIMITS, COVER_NAMES, coverOf, setCover, tidyCover } from '../../model/cover'
import type { Cover, CoverField } from '../../model/cover'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { DISCARD } from '../decisions/words'
import { Button, Checkbox, Dialog, Field, TextArea, TextField } from '../kit'
import './deliver.css'
import { useLeaveAsking } from './leaveAsking'
import { previewLines } from './preview'
import { copyDocument, printDocument, saveDocument } from './save'
import { useDeliver, wantedSections } from './store'
import { toldNow } from './told'
import { COPY_TEXT, DIALOG_ABOUT, DIALOG_TITLE, holdsLine, KEYS_LINE, NOT_KEPT, PREVIEW_LABEL, PRINT, PRINT_LINE, running, SAVE_HTML, SAVE_TEXT, SECTIONS_LABEL, WORKING_OUT } from './words'

const close = (): void => useUI.getState().openDialog(null)

/** How many lines of the document the dialog shows as they will read. */
const PREVIEW_LINES = 40
/** How long after the last key the preview is made again: a document runs its scenarios. */
const PREVIEW_AFTER_MS = 250

type Act = 'html' | 'md' | 'print' | 'copy'

/** Whether a drawing holds the three typed things as they would be kept in it. */
function keptIn(doc: Parameters<typeof coverOf>[0], typed: Cover): boolean {
  const [held, kept] = [coverOf(doc), tidyCover(typed) ?? {}]
  return COVER_FIELDS.every((field) => (held[field] ?? '') === (kept[field] ?? ''))
}

/** One frame painted, so that a button says what it is doing before the scenarios run. */
const painted = (): Promise<void> => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))

/** The dialog of "Design document…". Mounted only while it is open: every opening reads the drawing as it stands. */
export function DocumentDialog() {
  const open = useUI((s) => s.dialog === 'document')
  return open ? <DocumentForm /> : null
}

/**
 * Who the document is for, who prepared it and an introduction (kept in the file, written as ONE undo step
 * when a button is pressed: Esc, the "x" and a press beside the dialog change nothing, and ask once where typed
 * words would be lost: src/ui/deliver/leaveAsking.ts); the sections as tick boxes (this
 * session's); one line of what it will hold and what it lacks; how it begins; and its four ways out. THE
 * KEYBOARD: it opens in "Prepared for"; Enter in a field saves the one file; Ctrl+P prints the document; Tab
 * reaches every box and button.
 */
function DocumentForm() {
  const doc = useDoc((s) => s.doc)
  const off = useDeliver((s) => s.off)
  const setWanted = useDeliver((s) => s.setWanted)
  // Only what was typed here is held here: a field that nobody typed in reads the drawing, also after an agent wrote it.
  const [written, setWritten] = useState<Cover>({})
  const typed = useMemo<Cover>(() => ({ ...coverOf(doc), ...written }), [doc, written])
  const [preview, setPreview] = useState<DesignDocument | null>(null)
  const [busy, setBusy] = useState<Act | null>(null)
  const first = useRef<HTMLInputElement>(null)
  const wanted = useMemo(() => wantedSections(off), [off])
  const unkept = !keptIn(doc, typed)
  const { asked, leave, answered } = useLeaveAsking(unkept, close)
  const asking = asked && unkept
  const discard = (): void => {
    setWritten({})
    answered()
    first.current?.focus()
  }

  useEffect(() => first.current?.focus(), [])

  // The document as it will read, made again a moment after the drawing, a tick box or a typed word changed.
  useEffect(() => {
    const timer = setTimeout(() => setPreview(designDocument({ ...doc, cover: tidyCover(typed) }, toldNow(wanted))), PREVIEW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [doc, typed, wanted])

  const act = async (what: Act): Promise<void> => {
    if (busy !== null || wanted.length === 0) return
    setBusy(what)
    await painted()
    try {
      const words = { ...coverOf(useDoc.getState().doc), ...written }
      if (!keptIn(useDoc.getState().doc, words)) useDoc.getState().apply((draft) => setCover(draft, words))
      // The drawing holds them now; what was typed since the press stays.
      setWritten((was) => (was === written ? {} : was))
      if (what === 'print') await printDocument(wanted)
      else if (what === 'copy') await copyDocument(wanted)
      else await saveDocument(what, wanted)
    } finally {
      setBusy(null)
    }
    if (what === 'html' || what === 'md') close()
  }

  // Ctrl+P (Cmd+P) while the dialog is open prints THE DOCUMENT: the browser's own print would print the app's window.
  const print = useRef(() => {})
  useEffect(() => {
    print.current = () => void act('print')
  })
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'p') return
      e.preventDefault()
      print.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  /** Enter saves the one file from a field or a tick box; a button answers its own Enter, the introduction takes a line. */
  const onKeyDown = (e: KeyboardEvent): void => {
    const on = e.target as HTMLElement
    if (e.key !== 'Enter' || e.shiftKey || e.altKey || on.tagName === 'TEXTAREA' || on.tagName === 'BUTTON') return
    e.preventDefault()
    void act('html')
  }

  const says = (what: Act, label: string): string => (busy === what ? running(preview?.scenariosRun ?? 0) : label)
  const field = (name: CoverField) => ({ value: typed[name] ?? '', maxLength: COVER_LIMITS[name], onChange: (words: string) => (setWritten((was) => ({ ...was, [name]: words })), answered()), 'data-deliver': name })
  const lines = preview ? previewLines(preview, PREVIEW_LINES) : []
  const idle = busy === null && wanted.length > 0

  return (
    <Dialog
      open
      onClose={leave}
      title={DIALOG_TITLE}
      description={DIALOG_ABOUT}
      width={640}
      className="deliver-dialog"
      footer={
        <div className="deliver__foot">
          <span className="deliver__asks" role="alert" data-deliver="asks">
            {asking && (
              <>
                {NOT_KEPT}{' '}
                <Button size="sm" onClick={discard} data-deliver="discard">
                  {DISCARD}
                </Button>
              </>
            )}
          </span>
          <span className="deliver__keys">{asking ? KEYS_LINE.leave : KEYS_LINE.close}</span>
          <Button disabled={!idle} onClick={() => void act('copy')} data-deliver="copy">
            {says('copy', COPY_TEXT)}
          </Button>
          <Button disabled={!idle} onClick={() => void act('md')} data-deliver="md">
            {says('md', SAVE_TEXT)}
          </Button>
          <Button shortcut="Mod+P" disabled={!idle} onClick={() => void act('print')} data-deliver="print">
            {says('print', PRINT)}
          </Button>
          <Button variant="primary" shortcut="Enter" disabled={!idle} onClick={() => void act('html')} data-deliver="html">
            {says('html', SAVE_HTML)}
          </Button>
        </div>
      }
    >
      {/* The dialog's own keys: Enter saves from any field. */}
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div className="deliver" onKeyDown={onKeyDown}>
        <div className="deliver__who">
          <Field label={COVER_NAMES.for} stack>
            <TextField ref={first} {...field('for')} />
          </Field>
          <Field label={COVER_NAMES.by} stack>
            <TextField {...field('by')} />
          </Field>
        </div>
        <Field label={COVER_NAMES.intro} stack>
          <TextArea rows={3} {...field('intro')} />
        </Field>
        <fieldset className="deliver__sections">
          <legend>{SECTIONS_LABEL}</legend>
          {SECTIONS.map((section) => (
            <Checkbox key={section.id} checked={!off.includes(section.id)} onChange={(on) => setWanted(section.id, on)} label={section.name} />
          ))}
        </fieldset>
        <p className="deliver__holds" role="status" data-deliver="holds">
          {preview ? holdsLine(preview) : WORKING_OUT}
        </p>
        <div className="deliver__preview-head">
          <span>{PREVIEW_LABEL}</span>
          <span>{PRINT_LINE}</span>
        </div>
        <pre className="deliver__preview" data-deliver="preview" tabIndex={0} aria-label={PREVIEW_LABEL}>
          {lines.join('\n')}
        </pre>
      </div>
    </Dialog>
  )
}
