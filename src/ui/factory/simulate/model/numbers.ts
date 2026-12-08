import type { FactoryGraph } from '../../../../factory/engine'
import { formatCount } from '../../../../factory/words'
import { flattenToRoot, subDiagramsOf } from '../../../../model/diagrams'
import type { ArchDocument, DiagramContent, ID } from '../../../../model/types'

/**
 * How much of a run stands on usual numbers, the ones nobody has set (docs/design/ai-factory-spec.md, 10.4 "The
 * foot" and 10.9: "All 34 shapes run on usual numbers."). Pure: no React, no store.
 */

/**
 * The shapes that take part in a run, and how many of them run on their concept's numbers alone. A shape counts
 * as set when its stored `factory` has any field but `facts`. A shape of a diagram inside another shape is
 * counted once, however many shapes open that diagram. "All 34 shapes run on usual numbers."
 */
export function numbersNobodySet(doc: ArchDocument, graph: FactoryGraph): { taking: number; unset: number; say: string } {
  const flat = flattenToRoot(doc)
  const diagrams = subDiagramsOf(flat)
  const seen = new Set<string>()
  let taking = 0
  let unset = 0
  for (const station of graph.stations.values()) {
    if (station.role === 'none') continue
    const key = `${station.diagram ?? ''}\n${station.nodeId}`
    if (seen.has(key)) continue
    seen.add(key)
    taking++
    const content: DiagramContent | undefined = station.diagram === null ? flat : diagrams[station.diagram as ID]
    const stored = content?.nodes[station.nodeId]?.factory as Record<string, unknown> | undefined
    const set = stored !== undefined && Object.keys(stored).some((field) => field !== 'facts' && stored[field] !== undefined)
    if (!set) unset++
  }
  return { taking, unset, say: sentence(taking, unset) }
}

function sentence(taking: number, unset: number): string {
  if (taking === 0) return 'No shape takes part in a run.'
  if (unset === 0) return taking === 1 ? 'The one shape has a number somebody set.' : `Each of the ${formatCount(taking)} shapes has a number somebody set.`
  if (unset === taking) {
    if (taking === 1) return 'The one shape runs on usual numbers.'
    return taking === 2 ? 'Both shapes run on usual numbers.' : `All ${formatCount(taking)} shapes run on usual numbers.`
  }
  return `${formatCount(unset)} of ${formatCount(taking)} shapes ${unset === 1 ? 'runs' : 'run'} on usual numbers.`
}
