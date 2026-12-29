import { countLinks, trailOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'
import { nameOf } from './ends'
import { shapeThere } from './shapeThere'

/**
 * The shape a person came through into the open diagram, by the name that the stage draws, when several shapes open that diagram;
 * else null. A diagram one shape alone opens needs no such word: its name says where a person is. Where six
 * agents share "Inside an agent", the ways in and out that the inside shows are those of the shape that was
 * opened, and the breadcrumb says which.
 */
export function cameThrough(doc: ArchDocument): string | null {
  const trail = trailOf(doc)
  const frame = trail[trail.length - 1]
  const open = doc.openDiagramId
  if (!frame || !open) return null
  const shape = frame.nodes[frame.viaNodeId]
  if (!shape || countLinks(doc, open) < 2) return null
  return nameOf(shapeThere(doc, shape))
}

/** What the open diagram's name in the breadcrumb says on pointing: where a diagram is shared, through which shape. */
export function openCrumbWords(name: string, through: string | null): string {
  return through === null ? 'Rename this diagram' : `${name}, through ${through}. Rename this diagram`
}
