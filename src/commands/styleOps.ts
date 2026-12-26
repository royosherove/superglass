import { connectorTextSize } from '../model/textSize'
import type { SaysTextSize } from '../model/textSize'
import type {
  ArrowHead,
  DashStyle,
  DocSettings,
  EdgeRouting,
  EdgeStyle,
  NodeStyle,
} from '../model/types'
import { knownEdgeStyle, knownNodeStyle } from '../model/validate'
import { BRACKETS } from '../model/zoneWords'

/** The maths behind the `style.*` commands: steps, cycles and conversions, with no store access. */

/** Label sizes the larger / smaller commands step through, like the size list of a text editor. */
export const FONT_STEPS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96, 128]

/** The next size up or down the ladder from any size (sizes off the ladder step onto it). */
export function stepFontSize(size: number, direction: 1 | -1): number {
  if (direction > 0) return FONT_STEPS.find((s) => s > size + 1e-6) ?? Math.max(size, FONT_STEPS[FONT_STEPS.length - 1])
  for (let i = FONT_STEPS.length - 1; i >= 0; i--) {
    if (FONT_STEPS[i] < size - 1e-6) return FONT_STEPS[i]
  }
  return Math.min(size, FONT_STEPS[0])
}

/**
 * The size that the text of a connector takes one step up or down the ladder from the size at which it is drawn,
 * or null where the step changes nothing: at an end of the ladder and beyond it.
 */
export function steppedConnectorTextSize(
  edge: SaysTextSize,
  settings: Pick<DocSettings, 'connectorFontSize'>,
  direction: 1 | -1,
): number | null {
  const drawn = connectorTextSize(edge, settings)
  const stepped = stepFontSize(drawn, direction)
  return stepped === drawn ? null : stepped
}

export const DASH_CYCLE: readonly DashStyle[] = ['solid', 'dashed', 'dotted']

/** What a person chooses for the outline of a zone: one of the dashes of a line, or corner brackets as its frame. */
export type ZoneOutline = DashStyle | typeof BRACKETS

/** The round of the outline of a zone: the round of a line, then corner brackets. */
export const ZONE_DASH_CYCLE: readonly ZoneOutline[] = [...DASH_CYCLE, BRACKETS]
export const ROUTING_CYCLE: readonly EdgeRouting[] = ['orthogonal', 'straight', 'curved']

/** Arrowheads as a pair [start, end], in the order "change arrowheads" steps through them. */
export const ARROW_CYCLE: ReadonlyArray<readonly [ArrowHead, ArrowHead]> = [
  ['none', 'arrow'],
  ['arrow', 'arrow'],
  ['none', 'none'],
  ['arrow', 'none'],
]

/** The entry after `current`, wrapping round; the first entry when `current` is not in the cycle. */
export function nextInCycle<T>(cycle: readonly T[], current: T): T {
  return cycle[(cycle.indexOf(current) + 1) % cycle.length]
}

export function nextArrows(style: Pick<EdgeStyle, 'arrowStart' | 'arrowEnd'>): readonly [ArrowHead, ArrowHead] {
  const at = ARROW_CYCLE.findIndex(([start, end]) => start === style.arrowStart && end === style.arrowEnd)
  return ARROW_CYCLE[(at + 1) % ARROW_CYCLE.length]
}

/* ---------------------------------------------------------- style clipboard */

export interface ConnectorLook {
  style: EdgeStyle
  routing: EdgeRouting
}

let copiedShapeStyle: NodeStyle | null = null
let copiedConnectorLook: ConnectorLook | null = null

/**
 * Remembers the look of a shape and / or a connector for `style.paste`: what this build knows of it, and no
 * property that it keeps without knowing. Passing null keeps what was there.
 */
export function holdStyle(shape: NodeStyle | null, connector: ConnectorLook | null): void {
  if (shape) copiedShapeStyle = knownNodeStyle(shape)
  if (connector) copiedConnectorLook = { style: knownEdgeStyle(connector.style), routing: connector.routing }
}

export function heldShapeStyle(): NodeStyle | null {
  return copiedShapeStyle
}

export function heldConnectorLook(): ConnectorLook | null {
  return copiedConnectorLook
}

/** Forgets the copied styles (used by tests). */
export function clearHeldStyle(): void {
  copiedShapeStyle = null
  copiedConnectorLook = null
}
