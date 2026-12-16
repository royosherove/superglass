import { create } from 'zustand'
import type { ExportFormat, ExportWhat } from '../index'

/**
 * The export that is running right now (there is only ever one: they share the renderer). A run may make several
 * formats, one after another: it stays running between them and names the one that is being made and its
 * place among them.
 * The export dialog draws its progress bar, status line, Cancel button and error from this,
 * and a quick export started from a shortcut reports here too.
 */

export interface ExportRunState {
  phase: 'idle' | 'running' | 'failed'
  format: ExportFormat | null
  /** What the export is of: the diagram unless said (a quick export always is). Null with `format`. */
  what: ExportWhat | null
  /** The place of the format that is being made among the formats of the run, from 1. 0 while none is. */
  at: number
  /** How many formats the run makes. 0 while none is. */
  of: number
  /** 0..1 */
  progress: number
  /** Plain status line, e.g. "Rendering frame 12 of 240". */
  message: string
  /** What went wrong, when `phase` is 'failed'. */
  error: string | null
  /** True once Cancel was pressed, until the export has wound down. */
  cancelling: boolean

  /** Marks an export of `of` formats (one unless said) as running, on its first, and returns the signal that aborts it. Throws when one is already running. */
  start: (format: ExportFormat, what?: ExportWhat, of?: number) => AbortSignal
  /** The run goes on to its next format: the same signal, the bar from the start, one place on. Nothing unless one is running. */
  next: (format: ExportFormat, what?: ExportWhat) => void
  report: (fraction: number, message?: string) => void
  /** Ends the run without an error (finished or cancelled). */
  finish: () => void
  fail: (error: string) => void
  /** Asks the running export to stop. It ends shortly after, once the stage has been put back. */
  cancel: () => void
  dismissError: () => void
}

let controller: AbortController | null = null

const IDLE = { phase: 'idle', format: null, what: null, at: 0, of: 0, progress: 0, message: '', error: null, cancelling: false } as const

export const useExportRun = create<ExportRunState>()((set, get) => ({
  ...IDLE,

  start: (format, what = 'diagram', of = 1) => {
    if (get().phase === 'running') throw new Error('Another export is still running. Wait for it to finish.')
    controller = new AbortController()
    set({ phase: 'running', format, what, at: 1, of, progress: 0, message: 'Getting ready', error: null, cancelling: false })
    return controller.signal
  },

  next: (format, what = 'diagram') => {
    if (get().phase === 'running') set((s) => ({ format, what, at: s.at + 1, progress: 0, message: 'Getting ready' }))
  },

  report: (fraction, message) => {
    if (get().phase !== 'running') return
    const progress = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0))
    set((s) => ({ progress, message: message ?? s.message }))
  },

  finish: () => {
    controller = null
    set({ ...IDLE })
  },

  fail: (error) => {
    controller = null
    set((s) => ({ ...IDLE, phase: 'failed', format: s.format, what: s.what, error }))
  },

  cancel: () => {
    if (get().phase !== 'running' || !controller) return
    set({ cancelling: true, message: 'Cancelling' })
    controller.abort()
  },

  dismissError: () => {
    if (get().phase === 'failed') set({ ...IDLE })
  },
}))

/** The format that is being made: with its place where the run makes several ("PDF, 2 of 3"), its name alone in a run of one. */
function formatInRun(formatName: string, at: number, of: number): string {
  return of > 1 ? `${formatName}, ${at} of ${of}` : formatName
}

/** The line over the bar: the status of the format that is being made, after its name and place where the run makes several. */
export function barLabel(status: string, formatName: string, at: number, of: number): string {
  const words = status || 'Exporting'
  return of > 1 ? `${formatInRun(formatName, at, of)}: ${words}` : words
}

/**
 * What a screen reader is told while an export runs: that it started, each quarter of the way, and that it is
 * being cancelled. Deliberately not the frame-by-frame status line, which changes hundreds of times in a clip.
 * Where the run makes several formats (`of`), the one that is being made is said with its place (`at`).
 */
export function runAnnouncement(formatName: string, progress: number, cancelling: boolean, at = 1, of = 1): string {
  if (cancelling) return 'Cancelling the export'
  const quarters = Math.min(3, Math.floor((Number.isFinite(progress) ? Math.max(0, progress) : 0) * 4))
  const format = formatInRun(formatName, at, of)
  return quarters === 0 ? `Exporting ${format}` : `Exporting ${format}, ${quarters * 25}% done`
}
