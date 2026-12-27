import { backgroundOf } from '../../../model/backgroundOf'
import { homeLoopsOf } from '../../../model/homeLoop'
import type { ArchDocument, Color, ID } from '../../../model/types'
import { laidHomeLoops } from '../../../sim/loopsPlay'
import { tintOn } from '../../edges/tint'

/** The ring of a home: how wide its line is on the screen, in pixels at every zoom, and its dashes along the outline, in world units. */
export const HOME_RING = { width: 2, dash: 10, gap: 7 }

/** A shape that wears the ring of a home: the loop that it is the home of, and the colour of the ring. */
export interface HomeRingWorn {
  homeLoopId: ID
  homeId: ID
  color: Color
}

/** What the rings of the homes are asked of. */
export interface HomeRingsAsked {
  doc: ArchDocument
  /** The shapes that are shown: a loop is drawn while both its shapes are. */
  shown: ReadonlySet<ID>
  /** The loop that is picked. */
  picked: ID | null
  /** The loop that a click would pick where the pointer rests. */
  lit: ID | null
  /** In front of a room the stage is for an audience: the marks of the editor are not drawn. */
  presenting: boolean
  /** A loop is drawn out of a shape, or an end of one is carried by its handle: that drag has marks of its own. */
  dragged: boolean
}

/**
 * The shapes that wear the dashed ring of a home, which says which of the two shapes of a loop it starts from:
 * the home of the picked loop and the home of the loop under the pointer. Two at the most, the picked one
 * first, and one where the two are the same loop. Each is in the colour that its loop is drawn in on this
 * background when it wears no mark, so the ring also says which colour a loop has that is drawn in the colour
 * of the selection or of the hover. A loop of which nothing is drawn has none: one that is gone, one whose home
 * or end is not shown, one with no room for its line.
 */
export function homeRings({ doc, shown, picked, lit, presenting, dragged }: HomeRingsAsked): HomeRingWorn[] {
  const asked = [...new Set([picked, lit])].filter((id) => id !== null)
  if (presenting || dragged || asked.length === 0) return []
  const laid = laidHomeLoops(doc, shown)
  const all = homeLoopsOf(doc)
  return asked.flatMap((id) => {
    const found = laid.get(id)?.unseen === false ? all.find((one) => one.id === id) : undefined
    return found && doc.nodes[found.home] ? [{ homeLoopId: id, homeId: found.home, color: tintOn(found.color, backgroundOf(doc)) }] : []
  })
}
