import { useSyncExternalStore } from 'react'
import type { NoRoomVoice } from './noRoomWords'

/**
 * THE SENTENCE OF NO ROOM IN THE STATUS LINE: no box of it on the stage, so it lies on
 * nothing. One sentence, up for as long as its sayer holds it and no longer: the status line says it as its
 * notice (ui/chrome/useStatus.ts).
 */
let up: string | null = null
const hearers = new Set<() => void>()

function hold(words: string | null): void {
  if (up === words) return
  up = words
  for (const hear of hearers) hear()
}

function onNotice(hear: () => void): () => void {
  hearers.add(hear)
  return () => void hearers.delete(hear)
}

/** The status line's voice for the sentence: said until it is taken back. A sentence that is no longer up is not taken back twice. */
export const STATUS_LINE: NoRoomVoice = {
  say: hold,
  takeBack: (words) => {
    if (up === words) hold(null)
  },
}

/**
 * The status line's notice: what has just happened once is said first, for its moment, and the standing sentence
 * of no room after it.
 */
export const noticeWith = (live: string | null, noRoom: string | null): string | null => live ?? noRoom

/** The sentence of no room while it is so; null otherwise. */
export const noRoomNotice = (): string | null => up

/** The same, for a component: drawn anew when it is said and when it is taken back. */
export function useNoRoomNotice(): string | null {
  return useSyncExternalStore(onNotice, noRoomNotice)
}
