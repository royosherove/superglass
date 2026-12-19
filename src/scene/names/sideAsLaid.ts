import { sankeysLaid } from '../../geometry/sankeyLaid'
import type { ArchDocument, ID } from '../../model/types'
import type { Box } from '../factory/plateLayout'
import { namesAlone } from './nameRules'
import type { NameAsk, NamePlace, NameRank, NameStage, Pt } from './nameRules'

/** A place of the drawing, in its own units. */
interface Ground {
  x: number
  z: number
}

/** The bars whose readable names keep the side they have in the drawing as laid. */
export interface BarsByHand {
  /** For each bar that stands by hand: how far from where it stands the layout lays it. */
  back: ReadonlyMap<ID, Ground>
  /** Every bar of a Sankey in which such a bar stands. */
  bars: ReadonlySet<ID>
}

/**
 * The bars of a drawing that stand where a hand put them, and the bars of their Sankeys. A place by hand that is
 * not followed moves no bar, and a height by hand moves none either: such a bar is none of them.
 */
export function barsByHand(doc: ArchDocument): BarsByHand {
  const back = new Map<ID, Ground>()
  const bars = new Set<ID>()
  for (const { hand, layout, bars: ofSankey } of sankeysLaid(doc)) {
    const before = back.size
    for (const [bar, { laid, followed }] of hand) {
      const stands = layout.bars.get(bar)
      if (followed && stands && (stands.x !== laid.x || stands.z !== laid.z)) back.set(bar, { x: laid.x - stands.x, z: laid.z - stands.z })
    }
    if (back.size > before) for (const bar of ofSankey) bars.add(bar.id)
  }
  return { back, bars }
}

/**
 * How far on the screen a bar that stands by hand is from where the layout lays it. `see`: where a place of the
 * ground that the bar stands on is seen; nothing where either place is out of sight.
 */
export function backAsSeen(stands: Ground, back: Ground, see: (x: number, z: number) => Pt | null): Pt | null {
  const here = see(stands.x, stands.z)
  const there = see(stands.x + back.x, stands.z + back.z)
  return here && there ? { x: there.x - here.x, y: there.y - here.y } : null
}

/**
 * The side that the readable name of each of `bars` has in the drawing as laid: the names are laid once more as
 * on a page left alone (`namesAlone`), with every bar that stands by hand back where the layout lays it (`back`:
 * how far that is on the screen, `backAsSeen`). The stage hands it to the layout that it draws
 * (`NameAsk.asLaid`), so the name of a bar does not change sides because a neighbour was moved out of its way.
 * With no bar by hand nothing is laid and nothing is said.
 */
export function sidesAsLaid(
  shapes: ReadonlyArray<NameRank & { ask: NameAsk }>,
  stage: NameStage,
  back: ReadonlyMap<ID, Pt>,
  bars: ReadonlySet<ID>,
  opts: Parameters<typeof namesAlone>[2] = {},
): Map<ID, NamePlace> {
  const sides = new Map<ID, NamePlace>()
  if (back.size === 0) return sides
  const laid = (box: Box, by: Pt): Box => ({ ...box, x: box.x + by.x, y: box.y + by.y })
  const asLaid = shapes.map((shape) => {
    const by = back.get(shape.id)
    return by ? { ...shape, ask: { ...shape.ask, shape: laid(shape.ask.shape, by), top: shape.ask.top === undefined ? undefined : shape.ask.top + by.y } } : shape
  })
  const places = namesAlone(
    asLaid,
    {
      ...stage,
      shapes: stage.shapes.map((shape) => {
        const by = back.get(shape.id)
        return by ? { id: shape.id, box: laid(shape.box, by) } : shape
      }),
    },
    opts,
  )
  for (const [id, place] of places) if (bars.has(id)) sides.set(id, place)
  return sides
}
