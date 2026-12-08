import type { LinkId, StationId } from '../../model/types'
import { Rng } from '../../sim/rng'

/**
 * Chance belongs to the piece of work (docs/design/ai-factory-spec.md, 4.4; it replaces R18, one stream of random
 * numbers for each shape). Every draw of a run (how long a visit takes, how it ends, which way the work goes on,
 * whether a call is made, whether and when a visit crashes, whether work is flawed, whether a flaw is caught) is
 * one number worked out from five things: the run's seed, the shape's id, the name of the piece of work, the lap
 * it is on, and what the draw is for. A name does not depend on the order things happen in, so a change at one
 * shape changes what happens at that shape and nothing else by luck.
 */

/** `call>e9`: whether the call along that connector is made. One draw for each connector, or two calls of one visit would always come and go together. */
export type DrawFor = 'takes' | 'outcome' | 'way' | `call>${LinkId}` | 'crash' | 'crashAt' | 'flaw' | 'catch'

/** FNV-1a over a text, as an unsigned 32-bit number. */
export function hashText(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** One generator for every draw: it is put where the hash says before each step, so it keeps nothing between two draws. */
const DICE = new Rng(0)

/** 0 to 1. FNV-1a over `${seed}|${station}|${work}|${lap}|${what}`, then one step of the generator in src/sim/rng.ts. */
export function draw(seed: number, station: StationId, work: string, lap: number, what: DrawFor): number {
  DICE.load(hashText(`${seed}|${station}|${work}|${lap}|${what}`) | 0)
  return DICE.next()
}

const A = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239]
const B = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1]
const C = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783]
const D = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416]
const TAIL = 0.02425

/**
 * The inverse of the normal distribution: the standard normal value that a share `p` of all values lie below
 * (Acklam's rational approximation, good to nine places). A time takes one number of chance through it.
 */
export function normalAt(p: number): number {
  const q = Math.min(1 - 1e-12, Math.max(1e-12, p))
  if (q < TAIL || q > 1 - TAIL) {
    const r = Math.sqrt(-2 * Math.log(q < TAIL ? q : 1 - q))
    const value = (((((C[0] * r + C[1]) * r + C[2]) * r + C[3]) * r + C[4]) * r + C[5]) / ((((D[0] * r + D[1]) * r + D[2]) * r + D[3]) * r + 1)
    return q < TAIL ? value : -value
  }
  const r = q - 0.5
  const s = r * r
  return ((((((A[0] * s + A[1]) * s + A[2]) * s + A[3]) * s + A[4]) * s + A[5]) * r) / (((((B[0] * s + B[1]) * s + B[2]) * s + B[3]) * s + B[4]) * s + 1)
}
