import { blocksOf, matesOf } from '../../model/group'
import type { DiagramContent, ID } from '../../model/types'

/**
 * What of a group the selected shapes hold: the one answer that the status line, the title of Properties and
 * the commands that line shapes up all read. Pure: it is handed the diagram, the selection and the rule of
 * what can be selected now, and reads a group through the doors of the model alone.
 */
export type GroupHeld =
  /** Every shape of one group that can be selected now, and no other shape. `shapes`: all shapes of the group. */
  | { kind: 'whole'; shapes: number; notSelected: number }
  /** One shape of a group and nothing else. `shapes`: all shapes of its group. */
  | { kind: 'one'; shapes: number }
  | null

/**
 * `can`: whether a shape can be selected now; a shape that a phase or "show only" keeps off the stage cannot,
 * so a group is whole without it. Connectors selected beside a whole group do not count; beside one shape they
 * do. An id that is no shape is passed over.
 */
export function groupHeld(content: Pick<DiagramContent, 'nodes'>, selected: { nodeIds: readonly ID[]; edgeIds: readonly ID[] }, can: (id: ID) => boolean): GroupHeld {
  const shapes = [...new Set(selected.nodeIds)].filter((id) => Object.hasOwn(content.nodes, id))
  if (shapes.length === 0) return null
  const mates = matesOf(content, shapes[0])
  if (mates.length === 0) return null
  if (shapes.length === 1) return selected.edgeIds.length === 0 ? { kind: 'one', shapes: mates.length } : null
  // Two shapes or more that make one block: a group that is whole without its shapes that cannot be selected now.
  const whole = blocksOf(content, shapes, can).length === 1
  return whole ? { kind: 'whole', shapes: mates.length, notSelected: mates.length - shapes.length } : null
}
