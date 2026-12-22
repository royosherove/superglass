import { create } from 'zustand'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { play } from './player'
import type { Replay } from './player'
import { record } from './recorder'
import type { Recording } from './recorder'
import type { Take } from './take'

/**
 * The take in hand while the tab Record is on: none yet, being recorded, taken, or being played. One take at the
 * most, in memory alone: Discard, leaving the tab and a reload end it, and nothing of it is kept.
 */

export type TakePhase = 'idle' | 'recording' | 'taken' | 'playing'

interface TakeSession {
  phase: TakePhase
  /** The take, from Stop until it is discarded. */
  take: Take | null
}

export const useTake = create<TakeSession>(() => ({ phase: 'idle', take: null }))

let recording: Recording | null = null
let replay: Replay | null = null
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

/** Stop: the take ends, or its replay does. */
export function stopTake(): void {
  recording?.stop()
  replay?.end()
}

/**
 * Whether the take can be played now: on the drawing that it was taken on. Its states are that drawing's own, and
 * they go on the stage on a loan of it.
 */
export function takePlays(): boolean {
  const { phase, take } = useTake.getState()
  return phase === 'taken' && take !== null && take.drawing.id === useDoc.getState().doc.id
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
