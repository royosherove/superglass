/**
 * "Mixed" values: what a field shows when the selected items do not agree on it.
 * A field reads `common(items, …)`; when it gets `MIXED` back it shows a "Mixed" placeholder,
 * and whatever the user enters next is applied to every selected item.
 */

export const MIXED: unique symbol = Symbol('mixed')
export type Mixed = typeof MIXED
export type MaybeMixed<T> = T | Mixed

export function isMixed<T>(value: MaybeMixed<T>): value is Mixed {
  return value === MIXED
}

/** The value itself, or `fallback` when the selection disagrees. */
export function unmix<T, F>(value: MaybeMixed<T>, fallback: F): T | F {
  return value === MIXED ? fallback : (value as T)
}

/** The value every item shares, or `MIXED` when they differ. An empty list has nothing in common. */
export function common<T, V>(
  items: readonly T[],
  read: (item: T) => V,
  same: (a: V, b: V) => boolean = (a, b) => a === b,
): MaybeMixed<V> {
  if (items.length === 0) return MIXED
  const first = read(items[0])
  for (let i = 1; i < items.length; i++) {
    if (!same(first, read(items[i]))) return MIXED
  }
  return first
}

/** Rounds to a number of decimals and turns −0 into 0, so a value reads the same wherever it is shown. */
export function roundTo(value: number, decimals: number): number {
  const scale = 10 ** decimals
  return Math.round(value * scale) / scale + 0
}

/**
 * `common` for numbers that have been through dragging and arithmetic: two values count as equal
 * when they would be displayed the same (100 and 100.0000001 are not "Mixed").
 */
export function commonNumber<T>(items: readonly T[], read: (item: T) => number, decimals = 2): MaybeMixed<number> {
  return common(items, (item) => roundTo(read(item), decimals))
}
