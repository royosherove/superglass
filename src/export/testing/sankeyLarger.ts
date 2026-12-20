import { applyOps } from '../../api/ops'
import { sankeysOf, withSankey } from '../../model/sankey'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../../samples'

/**
 * An example with the frame of each of its Sankeys made `times` as long and as wide by the operation that sets
 * the size of a frame: the bars are laid anew in it, so they move with the frame, and so do the bands.
 */
export function exampleWithFramesLarger(id: string, times: number): ArchDocument {
  const start = loadSample(id) as ArchDocument
  return applyOps(start, sankeysOf(start).map(({ id: sankey, along, across }) => ({ op: 'setSankey', sankey, size: { width: along * times, depth: across * times } }))).doc
}

/**
 * An example with the frame of each of its Sankeys written `away` to the east in its record alone, as a hand
 * writes it into a file: the bars stay where they stood, and the bands lie away from them.
 */
export function exampleWithFramesAway(id: string, away: number): ArchDocument {
  const start = loadSample(id) as ArchDocument
  return sankeysOf(start).reduce((doc, sankey) => withSankey(doc, { ...sankey, at: { x: sankey.at.x + away, z: sankey.at.z } }), start)
}
