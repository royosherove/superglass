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

/** A bar that stands by hand as it would be seen where the layout lays it. */
export interface BarAsLaid {
  box: Box
  /** In the 3D view: the corners of its block. */
  body?: readonly Pt[]
  /** What its name is placed by (`NameAsk.shape`), and the top of a name that lies under it (`NameAsk.top`). */
  shape: Box
  top?: number
}

/**
 * The side that the readable name of each of `bars` has in the drawing as laid: the names are laid once more as
 * on a page left alone (`namesAlone`), with every bar that stands by hand back where the layout lays it, as it
 * would be seen there (`laid`): in the 3D view a bar nearer the eye is larger, so it is seen anew and not moved.
 * The stage hands the sides to the layout that it draws (`NameAsk.asLaid`), so the name of a bar does not change
 * sides because a neighbour was moved out of its way.
 * With no bar by hand nothing is laid and nothing is said.
 */
export function sidesAsLaid(
  shapes: ReadonlyArray<NameRank & { ask: NameAsk }>,
  stage: NameStage,
  laid: ReadonlyMap<ID, BarAsLaid>,
  bars: ReadonlySet<ID>,
  opts: Parameters<typeof namesAlone>[2] = {},
): Map<ID, NamePlace> {
  const sides = new Map<ID, NamePlace>()
  if (laid.size === 0) return sides
  const places = namesAlone(
    shapes.map((shape) => {
      const bar = laid.get(shape.id)
      return bar ? { ...shape, ask: { ...shape.ask, shape: bar.shape, top: bar.top } } : shape
    }),
    {
      ...stage,
      shapes: stage.shapes.map((shape) => {
        const bar = laid.get(shape.id)
        return bar ? { id: shape.id, box: bar.box, body: bar.body } : shape
      }),
    },
    opts,
  )
  for (const [id, place] of places) if (bars.has(id)) sides.set(id, place)
  return sides
}
