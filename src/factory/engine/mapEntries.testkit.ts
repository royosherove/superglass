/** How many times a method of a built-in was called while something was done: a count of calls, read from no clock. */
export function callsMade<T extends object>(owner: T, method: keyof T, doing: () => void): number {
  const kept = owner[method] as (...given: unknown[]) => unknown
  let made = 0
  owner[method] = function counted(this: unknown, ...given: unknown[]): unknown {
    made++
    return kept.apply(this, given)
  } as T[keyof T]
  try {
    doing()
  } finally {
    owner[method] = kept as T[keyof T]
  }
  return made
}

/** How many entries were put into Maps while something was done. */
export function entriesMade(doing: () => void): number {
  return callsMade(Map.prototype, 'set', doing)
}
