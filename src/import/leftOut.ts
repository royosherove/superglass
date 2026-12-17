import type { LeftOut } from './result'

/** What a diagram does not carry of a file, as the kinds that every format shares. One list, in the order in which two equal counts are said. */
export const SHARED_KINDS = ['icons', 'pictures', 'otherShapes', 'styles', 'looseConnectors', 'links', 'merged', 'notRead'] as const

/** The count of each kind while a file is read: the shared kinds, and those of the format's own. A kind is a key of a `Map`, so any name is a kind like another. */
export type Tally = Map<string, number>

/** Whether a number counts things: a whole number above nought that is still exact. */
const counts = (count: number): boolean => Number.isSafeInteger(count) && count > 0

/** Counts things of one kind as left out. A count that is no whole number above nought counts nothing. */
export function leaveOut(tally: Tally, kind: string, count = 1): void {
  if (counts(count)) tally.set(kind, Math.min(Number.MAX_SAFE_INTEGER, (tally.get(kind) ?? 0) + count))
}

/** The kinds that count something, the larger count first; of equal counts the shared kinds in the order of their list, then the format's own in the order in which they were first counted. */
export function leftOutOf(tally: ReadonlyMap<string, number>): LeftOut[] {
  const shared = new Set<string>(SHARED_KINDS)
  const kinds = [...SHARED_KINDS, ...[...tally.keys()].filter((kind) => !shared.has(kind))]
  return kinds
    .map((kind) => ({ kind, count: tally.get(kind) ?? 0 }))
    .filter((one) => counts(one.count))
    .sort((a, b) => b.count - a.count)
}
