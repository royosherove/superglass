import type { ID } from '../../model/types'
import type { StandOut } from '../../store/uiStore'
import type { ReachWay } from '../../threats/reach'

/**
 * WHICH REACH A SET THAT STANDS OUT SHOWS. The set (`UIState.standOut`) is ids alone; the lines of the reach
 * and the keys that step through it need the question that was asked. It is remembered for the very set that
 * was laid for it, so it is in no file and no undo step and ends where that set ends: by Escape, by another
 * view, by another drawing.
 */
export interface ReachShown {
  /** The shape asked about. */
  shape: ID
  way: ReachWay
  /** The reach is shown up to this step. */
  upTo: number
  /** How many steps the reach had when it was shown. */
  steps: number
}

const SHOWN = new WeakMap<StandOut, ReachShown>()

/** Says of a set that was just laid which reach it shows. */
export function showsReach(set: StandOut, shown: ReachShown): void {
  SHOWN.set(set, shown)
}

/** The reach that a set shows; undefined of no set and of a set that another view laid. */
export function reachShownBy(set: StandOut | null): ReachShown | undefined {
  return set ? SHOWN.get(set) : undefined
}
