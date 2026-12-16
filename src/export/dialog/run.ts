import { create } from 'zustand'
import type { ExportFormat, ExportWhat } from '../index'

/**
 * The export that is running right now (there is only ever one: they share the renderer). A run may make several
 * formats, one after another: it stays running between them and names the one that is being made.
 * The export dialog draws its progress bar, status line, Cancel button and error from this,
 * and a quick export started from a shortcut reports here too.
 */

export interface ExportRunState {
  phase: 'idle' | 'running' | 'failed'
  format: ExportFormat | null
  /** What the export is of: the diagram unless said (a quick export always is). Null with `format`. */
  what: ExportWhat | null
  /** 0..1 */
  progress: number
  /** Plain status line, e.g. "Rendering frame 12 of 240". */
  message: string
  /** What went wrong, when `phase` is 'failed'. */
  error: string | null
  /** True once Cancel was pressed, until the export has wound down. */
  cancelling: boolean

  /** Marks an export as running and returns the signal that aborts it. Throws when one is already running. */
  start: (format: ExportFormat, what?: ExportWhat) => AbortSignal
  /** The run goes on to its next format: the same signal, the bar from the start. Nothing unless one is running. */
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

const IDLE = { phase: 'idle', format: null, what: null, progress: 0, message: '', error: null, cancelling: false } as const

export const useExportRun = create<ExportRunState>()((set, get) => ({
  ...IDLE,

  start: (format, what = 'diagram') => {
    if (get().phase === 'running') throw new Error('Another export is still running. Wait for it to finish.')
    controller = new AbortController()
    set({ phase: 'running', format, what, progress: 0, message: 'Getting ready', error: null, cancelling: false })
    return controller.signal
  },

  next: (format, what = 'diagram') => {
    if (get().phase === 'running') set({ format, what, progress: 0, message: 'Getting ready' })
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

/**
 * What a screen reader is told while an export runs: that it started, each quarter of the way, and that it is
 * being cancelled. Deliberately not the frame-by-frame status line, which changes hundreds of times in a clip.
 */
export function runAnnouncement(formatName: string, progress: number, cancelling: boolean): string {
  if (cancelling) return 'Cancelling the export'
  const quarters = Math.min(3, Math.floor((Number.isFinite(progress) ? Math.max(0, progress) : 0) * 4))
  return quarters === 0 ? `Exporting ${formatName}` : `Exporting ${formatName}, ${quarters * 25}% done`
}
