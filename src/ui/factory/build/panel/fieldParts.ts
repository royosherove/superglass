import { useSyncExternalStore } from 'react'
import { SPAN_LADDER } from '../../../../factory/build'
import { formatRate, parseRate } from '../../../../factory/words'
import type { Seconds } from '../../../../model/types'
import { FACTORY_LIMITS } from '../../../../model/validate'

/**
 * What the fields of "In a run" say and work out without drawing anything (docs/design/ai-factory-build.md,
 * 3.4): the words of a value a person set, the word after a number, the steps of a time, and which folded
 * parts are open. `fields.tsx` has the components.
 */

/**
 * What the way back of a row leads to. 'usual': the usual value for what the shape is, as in the Design tab.
 * 'drawn': what the drawing has, where the row shows a number that a what-if holds over it
 * (Simulate's card).
 */
export type BackTo = 'usual' | 'drawn'

/**
 * What the dot before a row's label says: "You set this. The usual for a reviewer is 1."; for a number a
 * what-if holds: "In this what-if. Drawn: 1."
 */
export function ownWords(usual?: string, usualFor?: string, back: BackTo = 'usual'): string {
  const none = usual === undefined || usual === ''
  // A choice is named with a capital in its list ("A person"); at the end of a sentence it has none.
  const said = none ? '' : /^[A-Z][a-z ]/.test(usual) ? usual.charAt(0).toLowerCase() + usual.slice(1) : usual
  if (back === 'drawn') return none ? 'In this what-if.' : `In this what-if. Drawn: ${said}.`
  if (none) return 'You set this.'
  return usualFor ? `You set this. The usual for ${usualFor} is ${said}.` : `You set this. The usual is ${said}.`
}

/** What the dot is called before the row's name, for someone who hears the row: "You set this:", "In this what-if:". */
export function ownName(back: BackTo = 'usual'): string {
  return back === 'drawn' ? 'In this what-if:' : 'You set this:'
}

/**
 * What the button at the end of a row a person set says: "Use the usual: 20 min"; for a number a what-if
 * holds: "Back to what is drawn: 20 min".
 */
export function backWords(usual?: string, back: BackTo = 'usual'): string {
  const words = back === 'drawn' ? 'Back to what is drawn' : 'Use the usual'
  return usual === undefined || usual === '' ? words : `${words}: ${usual}`
}

/** The word after a number, for one of them: "1 person", "1 agent"; anything longer than a word is left as it is. */
export function unitWords(unit: string | undefined, count: number | null): string | undefined {
  if (unit === undefined || count !== 1 || unit.includes(' ')) return unit
  if (unit === 'people') return 'person'
  return unit.endsWith('s') ? unit.slice(0, -1) : unit
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * The next time up or down the ladder of usual times; below its first step, the least the field holds.
 * `ladder`: the steps to walk, in rising order, where a field brings its own (`RunField.steps`).
 */
export function stepSpan(
  seconds: Seconds,
  by: 1 | -1,
  min: Seconds = 0,
  max: Seconds = FACTORY_LIMITS.seconds,
  ladder: readonly Seconds[] = SPAN_LADDER,
): Seconds {
  if (by > 0) {
    const up = ladder.find((rung) => rung > seconds + 1e-9)
    return up === undefined ? clamp(seconds, min, max) : clamp(up, min, max)
  }
  let down: Seconds | undefined
  for (const rung of ladder) if (rung < seconds - 1e-9) down = rung
  return clamp(down ?? Math.min(seconds, min), min, max)
}

/**
 * The time between two arrivals for a rate as it is typed: "2 an hour" is 30 min, "10 a day", "1 a week",
 * "3 per minute"; none in any time ("0 a day") is 0, which the row reads as "Only when asked". Null for what is
 * not a rate. It is the words folder's `parseRate`, the one reader of a rate,
 * under the name the row has always asked it by.
 */
export function everyOfRate(text: string): Seconds | null {
  return parseRate(text)
}

const HOUR = 3600
const DAY = 86_400

/**
 * The rates the small menu beside "Every" offers (the specification's 8.4: "a span, with a rate menu"), each
 * said by `formatRate` as every rate on screen is, with the time between two arrivals it stands for: "1 an
 * hour" is 1 h, "2 an hour" 30 min, "10 a day" 2.4 h, "1 a day" 1 day.
 */
export function rateChoices(): Array<{ every: Seconds; label: string }> {
  const rates: ReadonlyArray<{ count: number; over: Seconds; unit: 'hour' | 'day' }> = [
    { count: 1, over: HOUR, unit: 'hour' },
    { count: 2, over: HOUR, unit: 'hour' },
    { count: 10, over: DAY, unit: 'day' },
    { count: 1, over: DAY, unit: 'day' },
  ]
  return rates.map(({ count, over, unit }) => ({ every: over / count, label: formatRate(count, over, unit) }))
}

/** Which folded parts are open. Kept here, outside every component: a part stays as it was left when the selection changes. */
const folds = new Map<string, boolean>()
const foldListeners = new Set<() => void>()

function subscribeFolds(listener: () => void): () => void {
  foldListeners.add(listener)
  return () => foldListeners.delete(listener)
}

/** Whether the folded part with that name is open, and a way to open or fold it. It outlives the component. */
export function useFold(id: string, initially = false): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    subscribeFolds,
    () => folds.get(id) ?? initially,
    () => initially,
  )
  const set = (next: boolean) => {
    folds.set(id, next)
    for (const listener of [...foldListeners]) listener()
  }
  return [open, set]
}

/** Opens the folded part with that name from outside a component: a command that goes to a row inside it. */
export function unfold(id: string): void {
  folds.set(id, true)
  for (const listener of [...foldListeners]) listener()
}

/** Folds every part again, as when the app starts: for tests. */
export function resetFolds(): void {
  folds.clear()
  for (const listener of [...foldListeners]) listener()
}
