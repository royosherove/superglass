import { produce } from 'immer'
import { applyMoves } from '../../../commands/move'
import type { ArchDocument, ID, Vec2 } from '../../../model/types'
import { bendsBesideMoved, isBesideMoved, keepBends, movedShapeSays } from '../../../scene/handles/bendRemoval'

/**
 * Rule D of the connectors' handling for shapes moved by a COMMAND (Align or Space evenly that takes a zone along): a corner beside a shape stays behind when that shape moves alone, and the line may then loop back
 * on itself, exactly as after a drag with the pointer. The bend points that would make it loop are given back
 * in the command's own undo step, and one toast says how many went.
 *
 * The question is asked before anything is written, of the document the moves WILL leave, so that the command
 * writes the shapes and the bend points in its one `apply`. The arrow keys ask after their move is written,
 * as a drag does (`giveBackBesideMoved`). Nothing here knows the stage.
 */
export interface BendsGivenBack {
  /** Writes what goes, in the draft the command's own `apply` hands it, after the shapes have moved there. */
  write: (draft: ArchDocument) => void
  /** How many bend points go. */
  gone: number
  /** What the toast says, or null when none goes. */
  says: string | null
}

const NONE: BendsGivenBack = { write: () => {}, gone: 0, says: null }

/**
 * What rule D gives back when the shapes of `moves` travel that far in `doc` (`planMoves` of
 * src/commands/move.ts: how far each shape goes, by id).
 */
export function bendsGivenBack(doc: ArchDocument, moves: ReadonlyMap<ID, Vec2>): BendsGivenBack {
  // Most moves are beside no bent right-angled connector: nothing to ask.
  if (moves.size === 0 || !Object.values(doc.edges).some((edge) => isBesideMoved(edge, moves))) return NONE
  const starts = new Map<ID, Vec2>()
  for (const id of moves.keys()) {
    const node = doc.nodes[id]
    if (node) starts.set(id, { x: node.position.x, z: node.position.z })
  }
  // The document as the moves leave it; what does not move is shared, so only the lines that hang on a moved
  // shape are routed again.
  const after = produce(doc, (draft) => applyMoves(draft, moves))
  const { left, gone } = bendsBesideMoved(after, starts)
  if (gone === 0) return NONE
  return { write: (draft) => keepBends(draft, left), gone, says: movedShapeSays(gone) }
}
