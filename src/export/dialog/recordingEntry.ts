import { create } from 'zustand'
import { holdsPointer } from '../../record/pointerMark'
import type { Take } from '../../record/take'
import { saveTake, stopTake, useTake } from '../../record/takeSession'
import { useUI } from '../../store/uiStore'
import { SAVING } from '../../ui/record/recordWords'
import type { PixelSize } from '../capture'
import { FORMAT_NAME } from '../filmLimits'
import type { ExportFormat } from '../index'
import { planTakeFilm, TAKE_KINDS, takeRefused } from '../recording'
import type { TakeFilmChoice, TakeFilmSize } from '../recording'
import type { VideoFormat } from '../video'
import { useExportRun } from './run'
import { clipLength, useExportSettings } from './settings'

/**
 * "The recording" in the Export window: the take of Record that is held, as a film (../recording.ts). The entry
 * is the window's own and stands on the switch only while a take is held on the drawing on the stage. On it the
 * list is the kinds of film, one at a time, and the options are its size and, for a take that holds where the
 * pointer went, the tick Pointer: off until a person turns it.
 *
 * What is picked here is the window's until the press that saves: that press keeps the kind, the size and the
 * tick in the browser with the other choices of the window (`recording` of settings.ts), and the next window
 * opens on them.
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
  /** Whether the film shows the pointer, as ticked in this window; null until it is. */
  pointer: boolean | null
  take: () => void
  letGo: () => void
  /** A row of the list is taken in hand: a kind of film, and nothing where the format is none. */
  pick: (format: ExportFormat) => void
  setSize: (size: TakeFilmSize) => void
  setPointer: (pointer: boolean) => void
  /** The window closed: it is on nothing and nothing is picked. */
  rest: () => void
}

const AT_REST = { inHand: false, kind: null, size: null, pointer: null } as const

export const useRecordingEntry = create<RecordingEntry>()((set) => ({
  ...AT_REST,
  take: () => set({ inHand: true }),
  letGo: () => set({ inHand: false }),
  pick: (format) => set((s) => ({ kind: TAKE_KINDS.find((kind) => kind === format) ?? s.kind })),
  setSize: (size) => set({ size }),
  setPointer: (pointer) => set({ pointer }),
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
 * could not be made is said in the window (beside it, where the window has gone). The film shows the pointer
 * where the take holds one and the tick is on, and the browser keeps the choice as it was saved.
 */
export async function saveRecording(choice: TakeFilmChoice): Promise<void> {
  const run = useExportRun.getState()
  if (run.phase === 'running') return
  const film = withPointer(choice)
  // Off is kept by leaving it out: a saving with the tick as it first stands changes nothing that the browser holds.
  if (film.pointer !== undefined) useExportSettings.getState().keepRecording({ ...choice, pointer: film.pointer || undefined })
  run.start(film.kind).addEventListener('abort', stopTake)
  const stopWatchingWindow = windowStands() ? useUI.subscribe(() => void (windowStands() || run.cancel())) : null
  const became = await saveTake(film, (fraction) => run.report(fraction, SAVING))
  stopWatchingWindow?.()
  const ui = useUI.getState()
  if (typeof became === 'object' && windowStands()) return run.fail(became.failed)
  run.finish()
  if (typeof became === 'object') ui.toast(became.failed, 'error')
  else if (became === 'saved' && windowStands()) ui.openDialog(null)
}

/** The tick under the sizes, and what it does. */
export const POINTER_TICK = 'Pointer'
export const POINTER_SHOWS = 'Draws an arrow where the pointer was, with a ring at each press.'

/** Whether the film shows the pointer: as ticked in this window, before that as the last such film was saved, and not until a person turns it on. */
export function pointerShown(ticked: boolean | null, kept: boolean | undefined): boolean {
  return ticked ?? kept ?? false
}

/** True where the take in hand holds where the pointer went: only then is the tick offered. */
const takeHoldsPointer = (take: Take | null): boolean => take !== null && holdsPointer(take)

/** The tick Pointer as the window shows it; null where the take in hand holds no pointer: the tick is not offered for what no film can show. */
export function usePointerTick(): boolean | null {
  const holds = useTake((s) => takeHoldsPointer(s.take))
  const ticked = useRecordingEntry((s) => s.pointer)
  const kept = useExportSettings((s) => s.recording.pointer)
  return holds ? pointerShown(ticked, kept) : null
}

/** The choice with the tick Pointer of the window, where the take in hand holds a pointer; else as it was handed in. */
function withPointer(choice: TakeFilmChoice): TakeFilmChoice {
  if (!takeHoldsPointer(useTake.getState().take)) return choice
  return { ...choice, pointer: pointerShown(useRecordingEntry.getState().pointer, useExportSettings.getState().recording.pointer) }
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
