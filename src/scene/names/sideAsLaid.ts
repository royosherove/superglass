import { sankeyLaid, sankeysLaid } from '../../geometry/sankeyLaid'
import type { SankeyLaid } from '../../geometry/sankeyLaid'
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
  /** For each bar that lies elsewhere with no bar of its Sankey by hand: how far from where it stands. */
  back: ReadonlyMap<ID, Ground>
  /** Every bar of a Sankey in which a bar stands by hand. */
  bars: ReadonlySet<ID>
}

/** A bar that lies nearer than this to where it stands, in units of the drawing, stands there: a written place is rounded to a hundredth. */
const SAME_PLACE = 0.01

/** Where the bars of a Sankey lie with none by hand, for every laying that was asked for. */
const layings = new WeakMap<SankeyLaid, ReadonlyMap<ID, Ground>>()

/**
 * Where each bar of a Sankey lies with no bar by hand, measured from the corner of its frame. The layout pulls the
 * other bars about one that stands by hand, and that one itself to where its bands run level: so the Sankey is laid
 * once more without the places by hand, its bars in the order of their columns.
 */
function laidWithNoHand(doc: ArchDocument, laid: SankeyLaid): ReadonlyMap<ID, Ground> {
  let places = layings.get(laid)
  if (!places) {
    const { sankey, hand } = laid
    const inOrder = [...hand].map(([bar, { laid: at }]) => [bar, { ...doc.nodes[bar], position: { x: sankey.at.x + at.x, z: sankey.at.z + at.z } }] as const)
    const bare = { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(inOrder) }, sankeys: { [sankey.id]: { ...sankey, hand: undefined } } }
    layings.set(laid, (places = (sankeyLaid(bare, sankey.id) ?? laid).layout.bars))
  }
  return places
}

/**
 * The bars of a drawing that lie elsewhere because a hand put one somewhere, and all the bars of their Sankeys. A
 * place by hand that is not followed moves no bar, and a height by hand moves none either: such a bar is none of them.
 */
export function barsByHand(doc: ArchDocument): BarsByHand {
  const back = new Map<ID, Ground>()
  const bars = new Set<ID>()
  for (const laid of sankeysLaid(doc)) {
    const { hand, layout } = laid
    const moved = [...hand].some(([bar, { laid: at, followed }]) => {
      const stands = layout.bars.get(bar)
      return followed && stands !== undefined && (stands.x !== at.x || stands.z !== at.z)
    })
    if (!moved) continue
    const places = laidWithNoHand(doc, laid)
    for (const [bar, stands] of layout.bars) {
      bars.add(bar)
      const at = places.get(bar) ?? stands
      const by = { x: at.x - stands.x, z: at.z - stands.z }
      if (Math.hypot(by.x, by.z) > SAME_PLACE) back.set(bar, by)
    }
  }
  return { back, bars }
}

/** A bar as it would be seen where it lies with no bar by hand. */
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
 * on a page left alone (`namesAlone`), with every bar back where it lies with no bar by hand, as it would be seen
 * there (`laid`): in the 3D view a bar nearer the eye is larger, so it is seen anew and not moved.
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
