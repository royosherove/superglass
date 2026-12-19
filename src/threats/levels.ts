import type { ID } from '../model/types'
import type { Drawing } from './check'
import { LEAST_TRUSTED_ON_TOP } from './crossings'
import type { Flow } from './crossings'

type Read = Pick<Drawing, 'content' | 'reading'>

/**
 * Whether one diagram shows levels of trust, and which. It does where it has more than one level, every level
 * holds a trust boundary, a zone or a line, and a flow that crosses a boundary ends on another level than it
 * began on. So a layer of notes laid over a drawing is not called a level of trust, and a drawing whose flows
 * stay on their layers says no levels. Whether a flow skips a level is asked of the flow itself, by the layers
 * that hold a trust boundary. The one place of both questions: whatever says the levels, or a flow that skips
 * one, asks it here.
 */

/** The layers of a diagram that hold a trust boundary, a zone or a line. */
function fenced({ content, reading }: Read): ReadonlySet<ID> {
  return new Set([...reading.boundaries.all, ...reading.lines].map((boundary) => content.nodes[boundary].layerId))
}

/** The levels of trust that a diagram shows, from the least trusted one on; none where it shows none. */
export function levelsShown(drawing: Read): readonly ID[] {
  const { levels, flows } = drawing.reading
  if (levels.length < 2 || !flows.some((flow) => flow.crosses.length > 0 && flow.move !== 'stays')) return []
  const holds = fenced(drawing)
  if (!levels.every((level) => holds.has(level))) return []
  return LEAST_TRUSTED_ON_TOP ? levels.toReversed() : levels
}

/**
 * The flows of a diagram that skip a level of trust, in the order of the file. A flow skips one where it
 * crosses a trust boundary, the two layers that it joins each hold a trust boundary and so does a layer that
 * it passes. A layer without a trust boundary is no level: a flow that begins or ends on one skips nothing, a
 * flow past such layers alone skips nothing, and such a layer elsewhere in the diagram changes no answer.
 * Each flow is answered with `past` as the levels of trust that it skips: the passed layers that hold a
 * trust boundary.
 */
export function levelSkips(drawing: Read): readonly Flow[] {
  const holds = fenced(drawing)
  // The flows from one level to another share one list of passed layers: its levels of trust are found once.
  const skipped = new Map<Flow['past'], Flow['past']>()
  const skippedOf = (past: Flow['past']): Flow['past'] => {
    const known = skipped.get(past) ?? past.filter((layer) => holds.has(layer))
    skipped.set(past, known)
    return known
  }
  return drawing.reading.flows.flatMap((flow) => {
    if (flow.crosses.length === 0 || !holds.has(flow.from) || !holds.has(flow.to)) return []
    const past = skippedOf(flow.past)
    return past.length > 0 ? [{ ...flow, past }] : []
  })
}
