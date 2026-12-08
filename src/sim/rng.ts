/**
 * A small seeded pseudo-random number generator (mulberry32).
 *
 * The simulation never touches `Math.random`: every "random" choice comes from one of these, so the same seed
 * replays the same run, which is what makes an exported video match what was on screen.
 */

/** Spreads a seed over all 32 bits (murmur3 finaliser), so neighbouring seeds give unrelated sequences. */
function scramble(seed: number): number {
  const safe = Number.isFinite(seed) ? seed : 0
  const whole = Math.trunc(safe)
  // Fold in the fraction too, so 1.5 and 1 are different seeds.
  let h = (whole | 0) ^ Math.imul(Math.floor((safe - whole) * 0x100000), 0x9e3779b1)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return h | 0
}

export class Rng {
  private state: number

  constructor(seed: number) {
    this.state = scramble(seed)
  }

  /** Restarts the sequence from a seed. */
  reseed(seed: number): void {
    this.state = scramble(seed)
  }

  /** Where the sequence stands, as a number `load` takes back. */
  save(): number {
    return this.state
  }

  /** Carries on from a place `save` returned. */
  load(state: number): void {
    this.state = state | 0
  }

  /** Uniform in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  /** Uniform in [min, max). */
  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }
}

/**
 * Index chosen with probability proportional to its weight, given a uniform `u` in [0, 1).
 * Negative and non-finite weights count as 0; when every weight is 0 the choice is uniform.
 */
export function weightedIndex(weights: readonly number[], u: number): number {
  const n = weights.length
  if (n <= 1) return 0
  let total = 0
  for (const w of weights) total += w > 0 && Number.isFinite(w) ? w : 0
  if (total <= 0) return Math.min(n - 1, Math.floor(u * n))
  let mark = u * total
  let last = 0
  for (let i = 0; i < n; i++) {
    const w = weights[i] > 0 && Number.isFinite(weights[i]) ? weights[i] : 0
    if (w <= 0) continue
    if (mark < w) return i
    mark -= w
    last = i
  }
  // Rounding left a sliver past the end: fall back to the last entry that can be chosen.
  return last
}
