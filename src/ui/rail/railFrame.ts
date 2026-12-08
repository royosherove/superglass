import { createContext } from 'react'
import type { RefObject } from 'react'

/**
 * The rail's own element, for the flyouts that hang beside it.
 *
 * The rail stands beside the stage and starts where the stage starts: under the top bar in the Basic
 * interface, under the strip of views and scenarios in AI factory. A flyout keeps to that height, so it
 * never lies over the bar or the strip above the stage: it asks the rail where its top edge is rather than
 * knowing what the shell puts above it.
 */
export const RailFrame = createContext<RefObject<HTMLElement | null> | null>(null)

/** Name of the custom property a flyout's frame carries: where the stage starts, in px from the top of the window. */
export const STAGE_TOP = '--rail-stage-top'

/**
 * Where the stage starts, as a CSS length, from the rail's top edge in the window; null when there is no
 * rail to ask (the flyout then keeps clear of the top bar alone, as its styles say).
 */
export function stageTop(rail: Pick<Element, 'getBoundingClientRect'> | null | undefined): string | null {
  if (!rail) return null
  const top = rail.getBoundingClientRect().top
  return Number.isFinite(top) && top >= 0 ? `${Math.round(top)}px` : null
}
