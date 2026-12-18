/*
 * The chance of a line drawn by hand. A text is its seed, so the same shape draws the same line at every draw,
 * at every zoom and on every machine: nothing here asks for a number that no seed gave, and nothing reads a clock.
 */

/** Takes the next number of a generator: from 0 to under 1. */
export type Next = () => number

/** The seed of a text: FNV-1a over its code units, as an unsigned number of 32 bits. */
export function seedOf(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return hash >>> 0
}

/** The generator of a seed (mulberry32): one state of 32 bits and one step a number. */
export function chance(seed: number): Next {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** One number of a generator, from -x to +x. */
export function within(next: Next, x: number): number {
  return (next() * 2 - 1) * x
}

/**
 * A wave between -1 and 1 with straight flanks: nought at 0, 1 at 1, nought at 2, -1 at 3, and so on every 4.
 * It reads a number that a generator gave once more, as another number: no number more is taken.
 */
export function wave(x: number): number {
  const along = x - 4 * Math.floor((x + 1) / 4)
  return along <= 1 ? along : 2 - along
}
