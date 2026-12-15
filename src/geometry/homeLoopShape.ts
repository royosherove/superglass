import { homeLoopWide, homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, ID } from '../model/types'
import { HOME_LOOP_RULES, crowdedHomeLoops, goesRoundItsPair, homeLoopPlainHalfWidth, layoutHomeLoops, takesRoomByHand } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'

/**
 * What a hand asks before it changes the shape of a loop. Nothing here writes: an answer says what to write, and
 * whoever asked writes it as one change of the loop.
 */

/** A loop that is dragged to within this many pixels of the screen of its plain width is plain again. The asker turns them into units of the plane. */
export const HOME_LOOP_SNAP_PIXELS = 4

/** What kept a loop from the width that was asked for: it is as thin as a loop gets, it is a full circle, or another loop would lose its room. */
export type HomeLoopWidthStop = 'thinnest' | 'circle' | 'neighbour'

/**
 * Why a hand gives a loop no width: the open diagram has no such loop (`noLoop`), nothing of it shows or one of its
 * ends is not shown (`unseen`), it goes round its two shapes and is as wide as their outlines say (`round`), or
 * it has no room as it stands and lies at the least width whatever it asks for (`crowded`).
 */
export type HomeLoopNoWidth = 'noLoop' | 'unseen' | 'round' | 'crowded'

/** What a hand that would make a loop wider or thinner is answered: the loop as it would lie, the width to write for it (null: none, the loop is plain) and what stopped it short of the width asked for; or why it takes no width. */
export type HomeLoopWidthByHand = { why: null; laid: LaidHomeLoop; wide: number | null; stopped: HomeLoopWidthStop | null } | { why: HomeLoopNoWidth }

/**
 * How a loop of the open diagram would lie at this half width, in units of the plane, among the loops that are
 * there and the shapes that are shown, and which width says so in the file.
 *
 * No hand makes a loop thinner than the least or wider than a full circle. Within `reach` of the width that a loop
 * has when it says none, the answer is that plain loop and no width. A loop never takes the room of a loop that had
 * room, and is never laid thinner than the hand asked: it waits at a width between the one it has and the one asked
 * for (found by halving, so where the widths that fit are several stretches it may not be the nearest to the ask).
 * A loop that a neighbour holds thinner than asked is answered at the width it lies at. The width to write is always
 * the one the loop is laid with here, so what the file says is what is seen. A half width that is no finite number
 * is answered with the loop as it lies. `crowdedBefore` is the loops that had no room already, for an asker that
 * asks at every move of a drag (`crowdedHomeLoops`); without it they are those of the diagram as it stands.
 *
 * One answer lays the loops twice where nothing stops the hand, and at most `halvings` times more.
 */
export function homeLoopWidthByHand(doc: ArchDocument, id: ID, halfWidth: number, shown: ReadonlySet<ID>, reach = 0, crowdedBefore?: ReadonlySet<ID>): HomeLoopWidthByHand {
  const was = homeLoopsOf(doc).find((loop) => loop.id === id)
  if (!was) return { why: 'noLoop' }
  const asItStands = layoutHomeLoops(doc, { shown })
  const now = asItStands.get(id)
  if (!now) return { why: 'unseen' }
  if (goesRoundItsPair(doc.nodes[was.home], doc.nodes[was.end])) return { why: 'round' }
  if (now.unseen) return { why: 'unseen' }
  if (now.crowded) return { why: 'crowded' }
  if (!Number.isFinite(halfWidth)) return { why: null, laid: now, wide: homeLoopWide(was) ?? null, stopped: null }

  const { rx } = now
  const least = HOME_LOOP_RULES.minHalfWidth
  const before = crowdedBefore ?? crowdedHomeLoops(asItStands)
  const laidWith = (wide: number | null): ReadonlyMap<ID, LaidHomeLoop> => {
    const loop = patchedHomeLoop(doc, id, { wide })
    if (!loop || loop === was) return asItStands
    const withIt = { ...doc }
    putHomeLoop(withIt, loop)
    return layoutHomeLoops(withIt, { shown })
  }
  const mine = (loops: ReadonlyMap<ID, LaidHomeLoop>): LaidHomeLoop => loops.get(id) ?? now
  const keepsRoom = (loops: ReadonlyMap<ID, LaidHomeLoop>): boolean => !takesRoomByHand(loops, id, before)
  /** True where nobody lost its room and the loop lies as wide as it asks: no neighbour holds it thinner. */
  const settled = (loops: ReadonlyMap<ID, LaidHomeLoop>): boolean => keepsRoom(loops) && mine(loops).ry === mine(loops).natural
  const answer = (loops: ReadonlyMap<ID, LaidHomeLoop>, half: number, stopped: HomeLoopWidthStop | null): HomeLoopWidthByHand => ({ why: null, laid: mine(loops), wide: half / rx, stopped })

  const asked = Math.max(least, Math.min(rx, halfWidth))
  let left: number = HOME_LOOP_RULES.halvings
  if (Math.abs(asked - homeLoopPlainHalfWidth(rx)) <= reach) {
    const plain = laidWith(null)
    if (keepsRoom(plain)) return { why: null, laid: mine(plain), wide: null, stopped: null }
    left--
  }
  let tooFar = asked
  const asAsked = laidWith(asked / rx)
  if (settled(asAsked)) return answer(asAsked, asked, halfWidth >= rx ? 'circle' : halfWidth <= least ? 'thinnest' : null)
  if (keepsRoom(asAsked) && asked > now.ry) {
    // Asked to be wider, a neighbour holds it thinner. The width that lies is the one to write: no wider one waits unseen for the neighbour to go.
    tooFar = mine(asAsked).ry
    const asLies = laidWith(tooFar / rx)
    if (settled(asLies)) return answer(asLies, tooFar, 'neighbour')
    left--
  }
  let fits = now.ry
  let stop: HomeLoopWidthByHand = { why: null, laid: now, wide: homeLoopWide(was) ?? null, stopped: 'neighbour' }
  for (; left > 0; left--) {
    const between = (fits + tooFar) / 2
    const loops = laidWith(between / rx)
    if (settled(loops)) {
      fits = between
      stop = answer(loops, between, 'neighbour')
    } else tooFar = between
  }
  return stop
}
