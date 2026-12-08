/**
 * A person's own choice of how the walls round a zone are drawn (their size is set in Settings):
 * whether they show and how large they are.
 * Pure: who keeps it in the browser is ./zoneWallChoices.ts. It is the person's and not the drawing's.
 */

import { NO_ZONE_WALLS, ZONE_WALLS_USUAL } from '../../geometry/zoneWall'
import { SHOWN } from '../../startEnd/flag/choice'
import type { Named, Shown } from '../../startEnd/flag/choice'

export type WallSize = 'small' | 'medium' | 'large' | 'extraLarge'

/** A size Settings offers, with how many usual walls it is. */
interface NamedSize extends Named<WallSize> {
  walls: number
}

/**
 * The sizes, smallest first: the slider's stops. Large is the usual wall; Medium is the wall as it was first
 * drawn, half of it; Small half of that; Extra large three times Medium.
 */
export const WALL_SIZES: readonly NamedSize[] = [
  { value: 'small', label: 'Small', walls: 0.25 },
  { value: 'medium', label: 'Medium', walls: 0.5 },
  { value: 'large', label: 'Large', walls: ZONE_WALLS_USUAL },
  { value: 'extraLarge', label: 'Extra large', walls: 1.5 },
]

export interface WallChoice {
  shown: Shown
  size: WallSize
}

export const DEFAULT_WALLS: WallChoice = Object.freeze({ shown: 'always', size: 'large' })

export function isDefaultWalls(choice: WallChoice): boolean {
  return choice.shown === DEFAULT_WALLS.shown && choice.size === DEFAULT_WALLS.size
}

/**
 * The choice from what a browser kept, read field by field: a field that is missing, or holds something no row
 * offers, is its default and costs the other field nothing.
 */
export function readWalls(kept: Record<string, unknown> | null): WallChoice {
  return {
    shown: SHOWN.find((choice) => choice.value === kept?.shown)?.value ?? DEFAULT_WALLS.shown,
    size: WALL_SIZES.find((choice) => choice.value === kept?.size)?.value ?? DEFAULT_WALLS.size,
  }
}

/** How large the walls of a choice are, as the geometry is told it (src/geometry/zoneWall.ts): none where they are never shown. */
export function wallsOf(choice: WallChoice): number {
  if (choice.shown === 'never') return NO_ZONE_WALLS
  return WALL_SIZES.find((size) => size.value === choice.size)!.walls
}
