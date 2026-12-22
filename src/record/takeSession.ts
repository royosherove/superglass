import { create } from 'zustand'
import { filmWasEnded, saveTakeFilm } from '../export/recording'
import type { TakeFilmChoice } from '../export/recording'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { SAVING_STOPPED } from '../ui/record/recordWords'
import { onItsDrawing, play } from './player'
import type { Replay } from './player'
import { record } from './recorder'
import type { Recording } from './recorder'
import type { Take } from './take'

/**
 * The take in hand while the tab Record is on: none yet, being recorded, taken, being played, or being saved as
 * a film. One take at the most, in memory alone: Discard, leaving the tab and a reload end it, and nothing of it
 * is kept but the film that a saving hands to the browser.
 */

export type TakePhase = 'idle' | 'recording' | 'taken' | 'playing' | 'saving'

interface TakeSession {
  phase: TakePhase
  /** The take, from Stop until it is discarded. */
  take: Take | null
}

export const useTake = create<TakeSession>(() => ({ phase: 'idle', take: null }))

let recording: Recording | null = null
let replay: Replay | null = null
/** Stops the film that is being made; null while none is. */
let saving: AbortController | null = null
/** Stops the watch for the tab being left; null while no take is in hand. */
let stopWatchingTab: (() => void) | null = null

/** Record: a take begins. Nothing where one is in hand. */
export function startTake(): void {
  if (useTake.getState().phase !== 'idle') return
  stopWatchingTab = useUI.subscribe((ui) => {
    if (!ui.record) discardTake()
  })
  useTake.setState({ phase: 'recording', take: null })
  recording = record((take) => {
    recording = null
    useTake.setState({ phase: 'taken', take })
  })
}

/** Stop: the take ends, or its replay does, or the making of its film. */
export function stopTake(): void {
  recording?.stop()
  replay?.end()
  saving?.abort()
}

/** The stage shows the take and not the drawing: the take plays, or its film is made. */
export function takeIsShown(): boolean {
  const { phase } = useTake.getState()
  return phase === 'playing' || phase === 'saving'
}

/**
 * Whether the take can be played or saved now: on the drawing that it was taken on. Its states are that drawing's
 * own, and they go on the stage on a loan of it.
 */
export function takePlays(): boolean {
  const { phase, take } = useTake.getState()
  return phase === 'taken' && take !== null && onItsDrawing(take)
}

/** Play: the take is shown on the stage from its press. `spares` says of a key or a press that it is of the take's own buttons. */
export function playTake(spares?: (event: Event) => boolean): void {
  const { take } = useTake.getState()
  if (!take || !takePlays()) return
  useTake.setState({ phase: 'playing' })
  const playing = play(take, {
    spares,
    ended: () => {
      replay = null
      if (useTake.getState().phase === 'playing') useTake.setState({ phase: 'taken' })
    },
  })
  // A replay that ended before it was handed over (a take of no length), or that could not begin, is over.
  if (useTake.getState().phase === 'playing') {
    if (playing) replay = playing
    else useTake.setState({ phase: 'taken' })
  }
}

/** What became of a saving: the file was handed to the browser, the film was ended before its end, nothing began, or why the film could not be made. */
export type TakeSaved = 'saved' | 'stopped' | 'not begun' | { failed: string }

/**
 * The take is made into a film of the kind and size chosen, which the browser downloads under the name of the
 * drawing. The film is made on the stage as a replay is shown, and from the press on what ends a replay ends it:
 * Stop, a key, a press anywhere on the page. `progress` is told how far the film is, from 0 to 1. The app says
 * that nothing was saved where the film was ended and the take is still in hand; why a film could not be made is
 * answered, for whoever asked to say where it was asked. Nothing begins on another drawing than the take's, or
 * while the take is played or saved already.
 */
export async function saveTake(choice: TakeFilmChoice, progress?: (fraction: number) => void): Promise<TakeSaved> {
  const { take } = useTake.getState()
  if (!take || !takePlays()) return 'not begun'
  const stop = new AbortController()
  saving = stop
  useTake.setState({ phase: 'saving' })
  try {
    await saveTakeFilm(take, useDoc.getState().doc.name, { ...choice, signal: stop.signal, progress })
    return 'saved'
  } catch (error) {
    if (!filmWasEnded(error)) return { failed: error instanceof Error ? error.message : String(error) }
    if (useTake.getState().take === take) useUI.getState().toast(SAVING_STOPPED)
    return 'stopped'
  } finally {
    if (saving === stop) saving = null
    if (useTake.getState().take === take && useTake.getState().phase === 'saving') useTake.setState({ phase: 'taken' })
  }
}

/** Discard: the take is gone, whatever was being done with it. The drawing stays as the person has it. */
export function discardTake(): void {
  stopTake()
  stopWatchingTab?.()
  stopWatchingTab = null
  useTake.setState({ phase: 'idle', take: null })
}

/** Milliseconds to say beside the button: of the take that is being recorded, of the replay, or the length of the take. */
export function takeTime(): number {
  return recording?.elapsed() ?? replay?.elapsed() ?? useTake.getState().take?.length ?? 0
}
