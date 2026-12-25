/**
 * The breath of a halo: the share of its strength at which the standing halo of a connector whose style says
 * `pulse` is drawn, for a sum of milliseconds that the drawing has moved. It imports nothing: whoever draws a halo
 * or says what one does may ask.
 */

/** How long one breath takes, in milliseconds: down to the low share and back. */
export const BREATH_MS = 3000

/** The lowest share of its strength that a halo breathes down to. It is never drawn stronger than it stands. */
export const BREATH_LOW = 0.35

/**
 * The share of its strength, from BREATH_LOW to 1, at which a halo that breathes is drawn after `sumMs`
 * milliseconds of movement: a smooth wave that begins whole, is at its lowest half a breath later and whole
 * again after each breath. Where nothing has moved yet it is 1 to the bit, as for a sum that is no number or lies
 * under nought.
 */
export function breathShare(sumMs: number): number {
  if (typeof sumMs !== 'number' || !Number.isFinite(sumMs) || sumMs <= 0) return 1
  const into = (sumMs % BREATH_MS) / BREATH_MS
  const down = (1 - Math.cos(2 * Math.PI * into)) / 2
  return Math.min(1, Math.max(BREATH_LOW, 1 - (1 - BREATH_LOW) * down))
}
