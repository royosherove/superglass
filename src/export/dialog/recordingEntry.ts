import { create } from 'zustand'
import { saveTake, stopTake } from '../../record/takeSession'
import { useUI } from '../../store/uiStore'
import { SAVING } from '../../ui/record/recordWords'
import type { PixelSize } from '../capture'
import { FORMAT_NAME } from '../filmLimits'
import type { ExportFormat } from '../index'
import { planTakeFilm, TAKE_KINDS, takeRefused } from '../recording'
import type { TakeFilmChoice, TakeFilmSize } from '../recording'
import type { VideoFormat } from '../video'
import { useExportRun } from './run'
import { clipLength } from './settings'

/**
 * "The recording" in the Export window: the take of Record that is held, as a film (../recording.ts). The entry
 * is the window's own and stands on the switch only while a take is held on the drawing on the stage. On it the
 * list is the kinds of film, one at a time, and the options are its size.
 *
 * What is picked here is the window's until the press that saves: that press keeps the kind and the size in the
 * browser with the other choices of the window (`recording` of settings.ts), and the next window opens on them.
 * Until a kind is picked the window is on the kept one where it can be made, else on the first that can.
 *
 * The film is the one export that runs (./run.ts): the window draws its bar and its Cancel as for every export.
 */

interface RecordingEntry {
  /** The window is on the take. */
  inHand: boolean
  /** The kind picked in this window; null until one is. */
  kind: VideoFormat | null
  /** The size picked in this window; null until one is. */
  size: TakeFilmSize | null
  take: () => void
  letGo: () => void
  /** A row of the list is taken in hand: a kind of film, and nothing where the format is none. */
  pick: (format: ExportFormat) => void
  setSize: (size: TakeFilmSize) => void
  /** The window closed: it is on nothing and nothing is picked. */
  rest: () => void
}

const AT_REST = { inHand: false, kind: null, size: null } as const

export const useRecordingEntry = create<RecordingEntry>()((set) => ({
  ...AT_REST,
  take: () => set({ inHand: true }),
  letGo: () => set({ inHand: false }),
  pick: (format) => set((s) => ({ kind: TAKE_KINDS.find((kind) => kind === format) ?? s.kind })),
  setSize: (size) => set({ size }),
  rest: () => set(AT_REST),
}))

/** The Export window opens on the take. */
export function openOnRecording(): void {
  useRecordingEntry.getState().take()
  useUI.getState().openDialog('export')
}

/** Whether the Export window stands. */
const windowStands = (): boolean => useUI.getState().dialog === 'export'

/**
 * Export on "The recording": the film of the take in hand is made as the export that runs, so the window says
 * how far it is and its Cancel stops it. Nothing where another export runs. The film is the window's: it ends
 * when the window goes in its middle, the window closes when the file is handed to the browser, and why a film
 * could not be made is said in the window (beside it, where the window has gone).
 */
export async function saveRecording(choice: TakeFilmChoice): Promise<void> {
  const run = useExportRun.getState()
  if (run.phase === 'running') return
  run.start(choice.kind).addEventListener('abort', stopTake)
  const stopWatchingWindow = windowStands() ? useUI.subscribe(() => void (windowStands() || run.cancel())) : null
  const became = await saveTake(choice, (fraction) => run.report(fraction, SAVING))
  stopWatchingWindow?.()
  const ui = useUI.getState()
  if (typeof became === 'object' && windowStands()) return run.fail(became.failed)
  run.finish()
  if (typeof became === 'object') ui.toast(became.failed, 'error')
  else if (became === 'saved' && windowStands()) ui.openDialog(null)
}

/** The sizes of a film as the window names them. */
export const SIZE_NAMES: Record<TakeFilmSize, string> = { recorded: 'As recorded', fullHd: 'Full HD' }

/** Under the sizes while Full HD is chosen: the picture is neither cut nor stretched. */
export const FULL_HD_HOLDS = 'The whole canvas fits inside.'

/** Said where a take can be saved as no kind: the two that this browser does not write, and the one it is too long for. */
export const NO_KIND = `This browser writes neither ${FORMAT_NAME.mp4} nor ${FORMAT_NAME.webm}, and the take is too long for a ${FORMAT_NAME.gif}.`

type Refused = Partial<Record<VideoFormat, string>>

/**
 * Why a take of `length` milliseconds cannot be saved as each kind, by kind: this browser does not write the
 * kind (`unavailable`, as the window says it of every video), or the take is too long for it.
 */
export function kindsRefused(length: number, unavailable: Partial<Record<ExportFormat, string>>): Refused {
  const refused: Refused = {}
  for (const kind of TAKE_KINDS) {
    const why = unavailable[kind] ?? takeRefused(length, kind)
    if (why) refused[kind] = why
  }
  return refused
}

/**
 * The kind the window is on: the one picked in it, whatever is said of it; before that the kept one where it
 * can be made, else the first kind that can, else the kept one.
 */
export function kindInHand(picked: VideoFormat | null, kept: VideoFormat, refused: Refused): VideoFormat {
  if (picked) return picked
  return refused[kept] ? (TAKE_KINDS.find((kind) => !refused[kind]) ?? kept) : kept
}

/** Why the button rests on this kind: the kind's own reason, or that no kind can be made; undefined where it does not rest. */
export function recordingRests(kind: VideoFormat, refused: Refused): string | undefined {
  return TAKE_KINDS.every((one) => refused[one]) ? NO_KIND : refused[kind]
}

/** The film as it is said before it is made: its length, its size in pixels and its pictures a second. */
export function recordingSaid(length: number, canvas: PixelSize, choice: TakeFilmChoice): string {
  const { width, height, fps } = planTakeFilm(length, canvas, choice)
  return `${clipLength(length / 1000)}, ${width} × ${height}, ${fps} frames a second`
}
