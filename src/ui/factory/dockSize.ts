import { DOCK_MIN_HEIGHT } from '../../store/uiStore'

/**
 * How tall the dock under the stage may be (docs/design/ai-factory-core.md, 1.2): from 120 px to 60% of the
 * room the stage and the dock share. And how a view's dock starts in a browser that has not chosen for it
 * (docs/design/ai-factory-spec.md, 5.7). Pure.
 */

export const DOCK_MIN = DOCK_MIN_HEIGHT
/** The share of the stage (the stage and the dock together) the dock may take at most. */
export const DOCK_SHARE = 0.6
/** What one press of an arrow key on the dock's edge changes, as the side panel's edge has it. */
export const DOCK_STEP = 16
/** The height a double-click on the edge puts back: what every dock starts with. */
export const DOCK_STANDARD = 240

/** A window lower than this many pixels is a low one: a dock starts lower there, to leave the stage its room. */
export const LOW_WINDOW = 800
/** The tallest a dock starts in a low window. */
export const DOCK_START_LOW = 200

/**
 * How a view's dock starts in a browser that has not chosen for it (docs/design/ai-factory-spec.md, 2.9 and
 * 5.7): as the view registered it (`FactoryViewParts.dock`), closed at the standard height when it registered
 * none, and in a window under 800 px high 200 px tall at the most. Never lower than a dock can be.
 */
export function dockStart(
  wanted: { open: boolean; height: number } | undefined,
  windowHeight: number,
): { open: boolean; height: number } {
  const asked = wanted && Number.isFinite(wanted.height) ? Math.round(wanted.height) : DOCK_STANDARD
  const most = windowHeight < LOW_WINDOW ? DOCK_START_LOW : Number.POSITIVE_INFINITY
  return { open: wanted?.open === true, height: Math.max(DOCK_MIN, Math.min(asked, most)) }
}

/**
 * The views this browser keeps a dock for, read from what it keeps (`superglass.dock.2`, written by the store): the
 * ones with an entry of their own. For a view that is not among them nobody has chosen yet, and its dock starts
 * as `dockStart` says. Nothing kept, or something that is not what the store writes, is no view at all.
 */
export function viewsWithKeptDock<View extends string>(kept: string | null | undefined, views: readonly View[]): Set<View> {
  const found = new Set<View>()
  if (!kept) return found
  let all: unknown
  try {
    all = JSON.parse(kept)
  } catch {
    return found
  }
  if (typeof all !== 'object' || all === null) return found
  for (const view of views) {
    const entry = (all as Record<string, unknown>)[view]
    if (typeof entry === 'object' && entry !== null) found.add(view)
  }
  return found
}

/** The lowest and the tallest the dock may be in `room` px of stage and dock together. */
export function dockLimits(room: number): { min: number; max: number } {
  const max = Number.isFinite(room) && room > 0 ? Math.floor(room * DOCK_SHARE) : Number.POSITIVE_INFINITY
  // A window so low that 60% of it is under the least: the least wins, the dock is never unusable.
  return { min: DOCK_MIN, max: Math.max(DOCK_MIN, max) }
}

/** A height for the dock that fits `room`: the one asked for, as far as the limits let it. */
export function clampDock(height: number, room: number): number {
  const { min, max } = dockLimits(room)
  if (!Number.isFinite(height)) return Math.min(max, Math.max(min, DOCK_STANDARD))
  return Math.min(max, Math.max(min, Math.round(height)))
}

/**
 * The height a key on the dock's edge asks for, or null for a key that is not the edge's. The edge is the
 * dock's top: Arrow up makes the dock taller, Arrow down lower; Home is the least, End the most.
 */
export function dockKey(key: string, height: number, room: number): number | null {
  const { min, max } = dockLimits(room)
  if (key === 'ArrowUp') return clampDock(height + DOCK_STEP, room)
  if (key === 'ArrowDown') return clampDock(height - DOCK_STEP, room)
  if (key === 'Home') return min
  if (key === 'End') return Number.isFinite(max) ? max : clampDock(height, room)
  return null
}
