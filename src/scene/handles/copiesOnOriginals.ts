import type { ID, Vec2 } from '../../model/types'
import { moveStartsIn } from './laterShape'

/** A drag writes a place to the thousandth of a unit: two places nearer than half of that are one place. */
const SAME_PLACE = 0.0005

/**
 * THE ONE QUESTION of a drag that copies, asked where it ends: do its copies stand where their originals stand.
 * A drag lays each copy exactly on its original (with a later phase in hand, where that phase draws it), so they
 * do where every copy stands where it was laid. Such a drag made nothing, and ends as one that was called off.
 *
 * @param laid where each copy was laid, as the drag read it when it began to move them
 * @param fromPhaseOn whether the drag counts from the phase in hand on (`movesFromPhaseOn`)
 */
export function copiesOnOriginals(laid: ReadonlyMap<ID, Vec2>, fromPhaseOn: boolean): boolean {
  const { nodes } = moveStartsIn(fromPhaseOn)
  for (const [id, start] of laid) {
    const now = nodes[id]?.position
    if (now && (Math.abs(now.x - start.x) >= SAME_PLACE || Math.abs(now.z - start.z) >= SAME_PLACE)) return false
  }
  return true
}
