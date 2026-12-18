import type { ID } from '../model/types'

/** A band as the walk reads it: the bar it leaves and the bar it reaches. */
export interface ReachBand {
  id: ID
  source: { nodeId: ID }
  target: { nodeId: ID }
}

/** What the walk starts from: a bar or a band of the Sankey. */
export type ReachFrom = { bar: ID } | { band: ID }

/**
 * The bands up and down the flow from a bar or a band of a Sankey: from a bar, every band that brings
 * something to it, however many bars before it, and every band that takes something on from it; from a band,
 * the band itself, what comes to the bar it leaves and what goes on from the bar it reaches. Up the flow the
 * walk goes only up and down the flow only down: a band that leaves a bar further up is not of the reach.
 *
 * In a ring the walk comes back to a bar that it has met: it stops there, so it ends on every Sankey. A bar
 * or a band that is not of these bands reaches nothing.
 */
export function sankeyReach(bands: readonly ReachBand[], from: ReachFrom): Set<ID> {
  const reach = new Set<ID>()
  if ('bar' in from) {
    walk(bands, from.bar, 'target', reach)
    walk(bands, from.bar, 'source', reach)
    return reach
  }
  const band = bands.find((one) => one.id === from.band)
  if (!band) return reach
  reach.add(band.id)
  walk(bands, band.source.nodeId, 'target', reach)
  walk(bands, band.target.nodeId, 'source', reach)
  return reach
}

/** Walks from a bar along every band whose `near` end is at the bar met, on to the bar at its other end, and lays each band into the reach. A bar is walked from once. */
function walk(bands: readonly ReachBand[], from: ID, near: 'source' | 'target', reach: Set<ID>): void {
  const far = near === 'source' ? 'target' : 'source'
  const at = new Map<ID, ReachBand[]>()
  for (const band of bands) {
    const here = at.get(band[near].nodeId)
    if (here) here.push(band)
    else at.set(band[near].nodeId, [band])
  }
  const met = new Set<ID>([from])
  const open = [from]
  for (let bar = open.pop(); bar !== undefined; bar = open.pop()) {
    for (const band of at.get(bar) ?? []) {
      reach.add(band.id)
      const next = band[far].nodeId
      if (met.has(next)) continue
      met.add(next)
      open.push(next)
    }
  }
}
