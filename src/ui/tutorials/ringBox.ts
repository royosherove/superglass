import type { PageBox } from './places'

/** How far outside a control the ring stands. */
export const AROUND = 3

/**
 * Where the ring is drawn round a box: `by` outside it (inside, where `by` is less than nothing), and whole in the
 * window. Its line is drawn outside its own box, as thick as the ring stands off a control: round a thing that
 * reaches the window's edge the ring keeps that far inside, so that none of its line is cut.
 */
export function drawnRound(box: PageBox, by: number, inside: { width: number; height: number }): { left: number; top: number; right: number; bottom: number } {
  const kept = (value: number, most: number): number => Math.round(Math.min(Math.max(value, AROUND), most - AROUND))
  return { left: kept(box.left - by, inside.width), top: kept(box.top - by, inside.height), right: kept(box.right + by, inside.width), bottom: kept(box.bottom + by, inside.height) }
}
