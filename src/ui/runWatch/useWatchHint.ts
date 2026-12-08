import { useSyncExternalStore } from 'react'
import { WATCH_HINT, WATCH_HINT_AT_STOP } from '../../factory/words/watch'
import { onBreakMark, valuesWereSeen } from './follow'
import { useStandsAtStop } from './useStopFacts'

/**
 * The watch's voice of the status line (`watch` of src/ui/chrome/hints.ts): how the
 * values of a stop are found, said only while a run stands at a stop and only until they were seen once in this
 * visit of the page. Null otherwise.
 */
export function useWatchHint(): string | null {
  const stands = useStandsAtStop()
  const seen = useSyncExternalStore(onBreakMark, valuesWereSeen)
  return stands && !seen ? WATCH_HINT : null
}

/**
 * Tells `listener` once, when the values of a stop are first seen in this visit of the page: a message that
 * stands with how they are found is then said anew without it (src/ui/breakpoints/onStop.ts). The answer ends
 * the telling.
 */
export function onValuesSeen(listener: () => void): () => void {
  let told = valuesWereSeen()
  return onBreakMark(() => {
    if (told || !valuesWereSeen()) return
    told = true
    listener()
  })
}

/**
 * The message of a stop as it is said (src/ui/breakpoints/onStop.ts): until the values
 * were seen once in this visit of the page it ends with how they are found, where the eye is at a stop; after
 * that it is the breakpoints' own sentence to the letter.
 */
export function withWatchHint(sentence: string): string {
  return valuesWereSeen() ? sentence : `${sentence} ${WATCH_HINT_AT_STOP}`
}
