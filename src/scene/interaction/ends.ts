import type { ScreenPoint } from './marquee'

/**
 * A connector's ends as the pointer sees them (ARCHITECTURE.md 4.14): pressing on the last few pixels of a
 * connector takes hold of that end. Pure: positions are screen pixels.
 */

export type EdgeEndName = 'source' | 'target'

/** How close to an end, in screen pixels along the connector, a press takes hold of that end. */
export const END_REACH_PX = 14

/**
 * Which end of a connector a pointer position is on, if any. `source` and `target` are where the connector's
 * two ends are drawn on screen.
 *
 * On a short connector the reach shrinks to a third of its length, so that its middle third always stays "the
 * connector itself" (a press there selects it and nothing more).
 */
export function endAt(source: ScreenPoint, target: ScreenPoint, pointer: ScreenPoint, reach = END_REACH_PX): EdgeEndName | null {
  const length = Math.hypot(target.x - source.x, target.y - source.y)
  const within = Math.min(reach, length / 3)
  const toSource = Math.hypot(pointer.x - source.x, pointer.y - source.y)
  const toTarget = Math.hypot(pointer.x - target.x, pointer.y - target.y)
  if (within <= 0 || Math.min(toSource, toTarget) > within) return null
  return toSource <= toTarget ? 'source' : 'target'
}
