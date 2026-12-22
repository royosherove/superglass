import { Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useUI } from '../store/uiStore'
import { Button, cx, Dialog, Progress, Segmented } from '../ui/kit'
import './dialog/export-dialog.css'
import { COPIES_THE_BLOCK, EmbedPanel } from './dialog/embed/EmbedPanel'
import { useEmbedRow } from './dialog/embed/embedRow'
import { EMBED_WORDS } from './dialog/embed/embedWords'
import { FileNames } from './dialog/FileNames'
import { FormatList } from './dialog/FormatList'
import { formatEntry, formatList, neighbourFormat, RECORDING, switchEntries, WHAT_ORDER, whatName } from './dialog/formats'
import type { WindowEntry } from './dialog/formats'
import { useExportContext, useMovieRefused, useRecordingOnWindow, useUnavailableFormats } from './dialog/hooks'
import { entryWithMovie } from './dialog/movieChosen'
import { OptionsPanel } from './dialog/OptionsPanel'
import { saveRecording, useRecordingEntry } from './dialog/recordingEntry'
import { RecordingPanel } from './dialog/RecordingPanel'
import { barLabel, runAnnouncement, useExportRun } from './dialog/run'
import { entryListed, entryOnOpen, exportOptions, formatOf, formatsToExport, outputFileName, outputSummary, restsBecause, takenInHand, useExportSettings, whatOf } from './dialog/settings'
import { exportFileName } from './download'
import { saveExports } from './index'
import type { ExportFormat } from './index'

/**
 * The export dialog (`useUI.dialog === 'export'`): tick one format or several on the left, set each up on the
 * right, export. Every ticked format is made in turn, in one run, and saved as its own file.
 *
 * In the AI factory interface one row comes first, "What to export": the diagram, the story, the results, the
 * trace or the factory as text (docs/design/ai-factory-spec.md, 13). The dialog opens on the entry of the view
 * that is open, chosen once as it opens: it never follows the view afterwards, which an export of a story or of
 * results changes under the dialog for as long as it captures. The formats on the left are the entry's. Basic
 * has no such row, and the dialog there is what it always was.
 *
 * Keyboard: the arrow keys move through the formats and show their options, Space ticks or unticks the one in
 * hand, Enter exports what is ticked (⌘/Ctrl+Enter from inside any control), Esc closes, or cancels the export
 * that is running. The switch is one Tab stop, and ← and → move it. The format of each entry and every option
 * are kept in this browser; the ticks are remembered until the app is closed.
 *
 * An export is of what the dialog shows when it starts: a number still being typed counts, and a list that is
 * open keeps the keyboard until something is chosen from it (⌘/Ctrl+Enter waits for that).
 *
 * While an export runs the choices are locked (inert), so the keyboard is given somewhere to be: focus moves to
 * Cancel, and a quiet status line tells a screen reader that the export started and how far along it is. A
 * list of choices is drawn outside the locked part, so one that is somehow still open is closed.
 *
 * Focus lands on Cancel because of the key that started the export, so for a moment Enter and Space do not press
 * it: a double tap of Enter must not throw away the recording it has just begun. Esc cancels at any time.
 *
 * Under the formats of the diagram stands one row that is no format, Embed in HTML. In hand, the right side shows
 * the block of the open document in the place of the options, the foot holds Close alone, and the keys that
 * export copy the block. The row is not kept: it is let go when the dialog closes, when What to export leaves the
 * diagram, and when the dialog shows a run; the two fields of its panel are at rest again when the dialog closes. The dialog opens on it only where `useEmbedRow` said so before.
 *
 * While a take of Record is held on the drawing, the row "What to export" has one more entry, The recording, in
 * Basic too (./dialog/recordingEntry.ts). On it the list is the kinds of film, one at a time and with no boxes,
 * the right side is the film's size, and Export makes the film of the take: the run, its bar and Cancel are the
 * ones of every export. The entry is let go when the take is, and when the dialog closes.
 */
export function ExportDialog() {
  const open = useUI((s) => s.dialog === 'export')
  // Here and not where the open dialog unmounts: this component stands for as long as the app does.
  useEffect(() => {
    if (open) return
    useEmbedRow.getState().rest()
    useRecordingEntry.getState().rest()
  }, [open])
  return open ? <OpenExportDialog /> : null
}

/** A control in the dialog whose list of choices is open (the kit's select). */
const OPEN_LIST = '[role="combobox"][aria-expanded="true"]'

/** Said at the foot while several formats are ticked: each is a download of its own, and a browser may ask first. */
const SEVERAL_DOWNLOADS = 'Your browser may ask to allow several downloads.'

/** Milliseconds after an export starts in which Enter and Space on Cancel are taken for the tail of the key that started it. */
const CANCEL_KEY_GRACE = 700

function OpenExportDialog() {
  // Chosen once, before the first drawing: the entry of the view that is open, or what an export that is
  // already running is of (a quick export of a video opens this dialog on the diagram, whatever the view).
  useState(() => {
    const ui = useUI.getState()
    const run = useExportRun.getState()
    const entry = run.phase === 'running' && run.what ? run.what : useEmbedRow.getState().inHand ? 'diagram' : entryOnOpen(ui.appMode === 'factory' ? ui.factoryView : null)
    useExportSettings.getState().openOn(entryWithMovie(entry))
    return entry
  })
  const settings = useExportSettings()
  const context = useExportContext()
  const unavailable = useUnavailableFormats()
  const phase = useExportRun((s) => s.phase)
  const runFormat = useExportRun((s) => s.format)
  const runWhat = useExportRun((s) => s.what)
  const runAt = useExportRun((s) => s.at)
  const runOf = useExportRun((s) => s.of)
  const progress = useExportRun((s) => s.progress)
  const message = useExportRun((s) => s.message)
  const error = useExportRun((s) => s.error)
  const cancelling = useExportRun((s) => s.cancelling)
  const running = phase === 'running'
  const what = whatOf(settings, context)
  const format = formatOf(settings, context)
  const making = formatsToExport(settings, context)
  const refused = useMovieRefused(what)
  /** Why a format cannot be made here, by format. */
  const cannot: Partial<Record<ExportFormat, string>> = { ...refused, ...unavailable }
  const recording = useRecordingOnWindow(unavailable)
  /** The window is on the take: its kind is the format in hand, and the one that is made. */
  const onRecording = recording?.inHand === true ? recording : null
  const held = recording !== null
  useEffect(() => {
    if (!held) useRecordingEntry.getState().letGo()
  }, [held])
  const entry: WindowEntry = onRecording ? RECORDING : what
  const inHand = onRecording ? onRecording.choice.kind : format
  const takeInHand = onRecording ? useRecordingEntry.getState().pick : settings.setFormat
  const entries = switchEntries(context.factory ? WHAT_ORDER.filter(entryListed) : ['diagram'], held)
  /** The switch goes to an entry. In Basic the diagram is the only entry of an export, and is not chosen. */
  const enter = (to: WindowEntry): void => {
    if (to === RECORDING) return useRecordingEntry.getState().take()
    useRecordingEntry.getState().letGo()
    if (context.factory) settings.setWhat(to)
  }
  const blocked = onRecording ? onRecording.rests : restsBecause(making, format, cannot, what)
  /** The settings as they are with another format in hand: what a ticked format is named and made with. */
  const withInHand = (one: ExportFormat) => ({ ...settings, format: one })
  /** The row under the formats is of the diagram, and of a dialog at rest. */
  const embedListed = entry === 'diagram'
  const embed = useEmbedRow((s) => s.inHand) && embedListed && !running
  useEffect(() => {
    if (!embedListed || running) useEmbedRow.getState().letGo()
  }, [embedListed, running])

  const root = useRef<HTMLDivElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  /** Whether the last press landed outside the dialog (on the scrim), as opposed to on its close button. */
  const pressedOutside = useRef(false)

  const focusFormat = () => root.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.focus()

  /** With the row Embed in HTML in hand, what exports elsewhere copies the block: by the button that does, so nothing where it rests. */
  const copyBlock = () => root.current?.querySelector<HTMLButtonElement>(`[${COPIES_THE_BLOCK}]`)?.click()
  /** A format taken in hand lets the row go. */
  const leavingEmbed =
    (take: (format: ExportFormat) => void) =>
    (format: ExportFormat): void => {
      useEmbedRow.getState().letGo()
      take(format)
    }

  /** Whether the run that is on was started here: its formats are not taken in hand as they are made. */
  const ownRun = useRef(false)

  const start = () => {
    if (embed) return copyBlock()
    if (useExportRun.getState().phase === 'running' || blocked) return
    ownRun.current = true
    if (onRecording) {
      settings.keepRecording(onRecording.choice)
      return void saveRecording(onRecording.choice)
    }
    // A number that is still being typed is handed over when its field loses focus, which it is about to
    // anyway (focus goes to Cancel). Asked for now, so that the export is of the number on the screen.
    const typing = document.activeElement
    if (typing instanceof HTMLInputElement && root.current?.contains(typing)) typing.blur()
    // Read from the store, not from the last render: what was just handed over is in it.
    const now = useExportSettings.getState()
    // Each ticked format is made with the options the dialog holds for it, as if it were the one in hand.
    void saveExports(formatsToExport(now, context).map((one) => ({ format: one, options: exportOptions({ ...now, format: one }, context) })))
  }

  const close = () => {
    const run = useExportRun.getState()
    if (run.phase === 'running') {
      // Esc and the close button stop the export; a stray press beside the dialog must not cost a long recording.
      if (!pressedOutside.current) run.cancel()
      return
    }
    run.dismissError()
    useUI.getState().openDialog(null)
  }

  // A quick export of a video opens this dialog already running: show what is being made, and its format where
  // the entry in hand has it. A run of anything else is shown by its bar alone.
  const inFactory = !!context.factory
  const { setWhat, setFormat } = settings
  useEffect(() => {
    if (!running || !runFormat || ownRun.current) return
    const taken = takenInHand({ what: runWhat, format: runFormat }, { what, format }, inFactory)
    if (!taken) return
    if ('what' in taken) setWhat(taken.what)
    else setFormat(taken.format)
  }, [running, runFormat, runWhat, what, format, inFactory, setWhat, setFormat])

  // An error belongs to the attempt it came from: choosing something else clears it.
  useEffect(() => {
    return () => useExportRun.getState().dismissError()
  }, [format, what, settings.ticked, onRecording?.choice.kind, onRecording?.choice.size])

  // When a run starts, whatever had focus is locked or gone (a format, an option, the Export button): focus
  // moves to Cancel, the one control left. It starts out false, so a dialog that opens already running (a
  // quick export of a video) is covered too. When a run ends without closing the dialog, the progress row
  // (and the focus that was on Cancel) is gone, and focus goes back to the chosen format.
  const wasRunning = useRef(false)
  /** When the run that is on began (`performance.now()`), for the grace Cancel gives the keyboard. */
  const runBegan = useRef(0)
  useEffect(() => {
    if (running && !wasRunning.current) {
      runBegan.current = performance.now()
      // A list of choices lives outside the part that is locked. No key or press in the dialog starts an
      // export with one open, but an export can also be started from elsewhere: a press on the control that
      // opened it closes it, as it does for a person.
      for (const control of root.current?.querySelectorAll<HTMLElement>(OPEN_LIST) ?? []) control.click()
      cancelButton.current?.focus({ preventScroll: true })
    } else if (wasRunning.current && !running) {
      ownRun.current = false
      focusFormat()
    }
    wasRunning.current = running
  }, [running])

  // Keys that work anywhere in the dialog. On `document`, like the kit's own dialog handling, so they are seen
  // whichever part of the dialog has focus, and after a control inside has had its say.
  const latest = useRef({ start, format: inHand, what: entry, setFormat: takeInHand, embed, embedListed })
  useEffect(() => {
    latest.current = { start, format: inHand, what: entry, setFormat: takeInHand, embed, embedListed }
  })
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside.current = !(e.target instanceof Element && e.target.closest('[role="dialog"]'))
    }
    /** The dialog's surface when the key was pressed inside it (or on nothing at all), and what it was pressed on. */
    const within = (e: KeyboardEvent) => {
      const surface = root.current?.closest<HTMLElement>('[role="dialog"]')
      const target = e.target instanceof HTMLElement ? e.target : null
      if (!surface || !target) return null
      const loose = target === document.body || target === surface
      return loose || surface.contains(target) ? { target, loose } : null
    }
    // In the capture phase, so the flag is already cleared when the kit's dialog hears Esc and calls `close`.
    const onAnyKey = (e: KeyboardEvent) => {
      pressedOutside.current = false
      // ⌘/Ctrl+Enter exports from inside any control. Heard here, before the control: a list that opens on
      // Enter would otherwise take it for its own.
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || e.isComposing || e.repeat) return
      const where = useExportRun.getState().phase === 'running' ? null : within(e)
      if (!where) return
      // An open list owns the keyboard until something is chosen from it or it is closed: exporting past it
      // would leave it open, and usable, on top of choices that are locked.
      if (where.target.matches(OPEN_LIST)) return
      e.preventDefault()
      e.stopPropagation()
      latest.current.start()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || useExportRun.getState().phase === 'running') return
      const where = within(e)
      if (!where) return
      const { target, loose } = where
      const onFormat = target.getAttribute('role') === 'option' && root.current?.contains(target)
      if (e.key === 'Enter') {
        // Plain Enter belongs to whatever control has focus; on the format list (or on nothing) it exports.
        if (loose || onFormat) {
          e.preventDefault()
          latest.current.start()
        }
      } else if (loose && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault()
        const { format: now, what: of, embed: onEmbed, embedListed: listed } = latest.current
        const next = neighbourFormat(now, e.key === 'ArrowDown' ? 1 : -1, of)
        // The row under the formats is the stop after the last of them, as in the list itself.
        if (e.key === 'ArrowDown' && (onEmbed || (listed && next === now))) useEmbedRow.getState().take()
        else leavingEmbed(latest.current.setFormat)(onEmbed ? formatList(of).at(-1)!.id : next)
        requestAnimationFrame(focusFormat)
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onAnyKey, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onAnyKey, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  // For an entry other than the diagram, what will be made is said at the head of the options, not here as well.
  const summary = entry === 'diagram' && making.length === 1 ? outputSummary(withInHand(making[0]), context) : ''
  /** What Export makes: the kind of the take, or what is ticked. */
  const made = onRecording ? [inHand] : making
  const fileNames = onRecording ? [exportFileName(onRecording.drawing, inHand)] : making.map((one) => outputFileName(withInHand(one), context))
  /** The format that is being made, named as its row in the list. */
  const runName = formatEntry(runFormat ?? inHand, entry).name
  const footer = running ? (
    <>
      <Progress className="xd__progress" value={progress} label={barLabel(message, runName, runAt, runOf)} />
      <Button
        ref={cancelButton}
        shortcut="Escape"
        disabled={cancelling}
        onClick={() => useExportRun.getState().cancel()}
        // The Enter that started the export may still be held down, or be tapped twice: neither presses Cancel.
        // (A button is pressed by Enter going down and by Space coming up.)
        onKeyDown={(e) => {
          const tooSoon = performance.now() - runBegan.current < CANCEL_KEY_GRACE
          if ((e.key === 'Enter' && (e.repeat || tooSoon)) || (e.key === ' ' && tooSoon)) e.preventDefault()
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' && performance.now() - runBegan.current < CANCEL_KEY_GRACE) e.preventDefault()
        }}
      >
        Cancel
      </Button>
    </>
  ) : embed ? (
    <Button onClick={close}>{EMBED_WORDS.close}</Button>
  ) : (
    <>
      <div className="xd__file">
        <FileNames key={made.join()} names={fileNames} />
        {made.length > 1 ? <span className="xd__file-about">{SEVERAL_DOWNLOADS}</span> : summary && <span className="xd__file-about">{summary}</span>}
      </div>
      <Button onClick={close}>Cancel</Button>
      <Button variant="primary" icon={<Download />} shortcut="Enter" disabled={!!blocked} onClick={start}>
        {made.length > 1 ? `Export ${made.length} files` : made.length === 1 ? `Export ${formatEntry(made[0], entry).name}` : 'Export'}
      </Button>
    </>
  )

  return (
    <Dialog open onClose={close} title="Export" width={768} footer={footer}>
      {entries.length > 1 && (
        <div className="xd__what" inert={running}>
          {/* The switch carries the same words as its name: said once. */}
          <span className="xd__what-label" aria-hidden>
            What to export
          </span>
          <Segmented
            wrap
            aria-label="What to export"
            value={entry}
            onChange={enter}
            options={entries.map((one) => ({ value: one, label: whatName(one) }))}
          />
        </div>
      )}
      <div className={cx('xd', entries.length > 1 && 'xd--switch')} ref={root} inert={running}>
        <FormatList
          what={entry}
          value={inHand}
          onChange={leavingEmbed(takeInHand)}
          ticked={made}
          oneAtATime={onRecording !== null}
          onPick={leavingEmbed(onRecording ? takeInHand : settings.pickFormat)}
          onTick={settings.turnTick}
          onExport={start}
          unavailable={unavailable}
          under={embedListed ? { group: EMBED_WORDS.group, name: EMBED_WORDS.row, about: EMBED_WORDS.about, inHand: embed, onTake: useEmbedRow.getState().take, onDouble: copyBlock } : undefined}
        />
        {onRecording ? <RecordingPanel recording={onRecording} error={error} /> : embed ? <EmbedPanel /> : <OptionsPanel settings={settings} context={context} error={error} rests={blocked} unavailable={cannot[format]} busy={running} />}
      </div>
      {/* Always there, so that what it comes to say is announced; outside the part that is inert while running. */}
      <p className="xd__status" role="status">
        {running ? runAnnouncement(runName, progress, cancelling, runAt, runOf) : ''}
      </p>
    </Dialog>
  )
}
