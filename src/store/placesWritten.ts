import { isSankeyBar } from '../geometry/sankeyBar'
import { sankeysOf } from '../model/sankey'
import type { ArchDocument, EdgeItem, ID, NodeItem, Vec2 } from '../model/types'

/*
 * Whether a change writes a place of the open diagram. While the flat view draws the layers apart
 * (./apartOnStage.ts) a hand works on places that are not those of the file, so the store asks here before it
 * keeps a change (`apply`, ./docStore.ts) and keeps none that writes a place. Pure.
 */

const samePlace = (a: Vec2, b: Vec2): boolean => a === b || (a.x === b.x && a.z === b.z)

/** True where the shape stands elsewhere than before, now or from a later phase on. A later place that is gone writes none. */
function movedShape(before: NodeItem, now: NodeItem): boolean {
  if (!samePlace(before.position, now.position)) return true
  if (before.later === now.later) return false
  const had = new Map((before.later ?? []).map((entry) => [entry.from, entry.position]))
  return (now.later ?? []).some(({ from, position }) => position !== undefined && !samePlace(had.get(from) ?? before.position, position))
}

/** True where a connector has bend points that it had not. Bend points that are gone write none. */
function bent(before: EdgeItem | undefined, now: EdgeItem): boolean {
  const had = before?.waypoints
  return now.waypoints !== undefined && now.waypoints !== had && now.waypoints.some((point, at) => !had?.[at] || !samePlace(had[at], point))
}

/**
 * True where `after` gives a shape of the open diagram another place than `before`, brings a new shape or a new
 * Sankey, or bends a connector. A bar that the layout of its Sankey lays anew is no
 * such place, because it is reckoned from the place of the Sankey: it counts where the change is of a `hand`.
 */
export function writesPlaces(before: ArchDocument, after: ArchDocument, hand: boolean): boolean {
  if (before.openDiagramId !== after.openDiagramId) return false
  const sankeys = new Map(sankeysOf(before).map((sankey) => [sankey.id, sankey.at]))
  if (
    sankeysOf(after).some(({ id, at }) => {
      const stood = sankeys.get(id)
      return !stood || !samePlace(stood, at)
    })
  )
    return true
  const laidByItsSankey = (id: ID): boolean => !hand && isSankeyBar(after, id)
  if (before.nodes !== after.nodes) {
    for (const [id, now] of Object.entries(after.nodes)) {
      const was = before.nodes[id]
      if (now !== was && (was === undefined || movedShape(was, now)) && !laidByItsSankey(id)) return true
    }
  }
  return before.edges !== after.edges && Object.entries(after.edges).some(([id, now]) => now !== before.edges[id] && bent(before.edges[id], now))
}
