import type { ID } from '../model/types'
import type { Drawing } from './check'
import { LEAST_TRUSTED_ON_TOP } from './crossings'

/**
 * Whether one diagram shows levels of trust, and which. It does where it has more than one level, every level
 * holds a trust boundary, a zone or a line, and a flow that crosses a boundary ends on another level than it
 * began on. So a layer of notes laid over a drawing is not called a level of trust, and a drawing whose flows
 * stay on their layers says no levels. The one place of the question: whatever says the levels asks it here.
 */

/** The levels of trust that a diagram shows, from the least trusted one on; none where it shows none. */
export function levelsShown({ content, reading }: Pick<Drawing, 'content' | 'reading'>): readonly ID[] {
  const { levels } = reading
  if (levels.length < 2 || !reading.flows.some((flow) => flow.crosses.length > 0 && flow.move !== 'stays')) return []
  const bounded = new Set([...reading.boundaries.all, ...reading.lines].map((boundary) => content.nodes[boundary].layerId))
  if (!levels.every((level) => bounded.has(level))) return []
  return LEAST_TRUSTED_ON_TOP ? levels.toReversed() : levels
}
