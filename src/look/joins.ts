import type { EdgeItem, ID, NodeItem, SubDiagram } from '../model/types'
import { connectorIntoBrand, shapeIntoBrand } from './brand'
import type { InBrand } from './brand'
import { connectorTurned, lookGround, shapeIntoLook, shapeTurned } from './palette'
import type { Look, LookAsked, LookOf } from './palette'

/**
 * A new shape comes in the brand of its drawing (./brand.ts), and over it in the look. Whatever makes a new shape
 * (a press, a key, an operation, a wrap, a fix) makes it as it does with neither and hands it here before it lays
 * it into the drawing: the shape then is what the look laid on the whole drawing leaves of it, and "As drawn" gives
 * it back as it was made. A colour that it was made in and that a look writes is kept beside itself: it comes back
 * as it was given.
 *
 * A copy does not pass here: a paste hands it to `copyTurned` and an insert hands its block to `blockTurned`, and
 * a copy laid in the drawing that it was made in is as its original, with what is kept beside it.
 *
 * @returns the very shape where the drawing is in no brand and no look
 */
export function joinsLook(node: NodeItem, drawing: LookOf & InBrand): NodeItem {
  const branded = shapeIntoBrand(node, drawing)
  return drawing.palette === undefined ? branded : shapeIntoLook(branded, drawing)
}

/**
 * A new connector comes in the brand of its drawing and over it in the look, whoever makes it: the operation, the
 * Connect tool, a command, a pull that is still in the hand. In a drawing with no brand it is the very connector.
 */
export function connectorJoins(edge: EdgeItem, drawing: LookOf & InBrand): EdgeItem {
  if (drawing.brand === undefined) return edge
  const branded = connectorIntoBrand(edge, drawing)
  return drawing.palette === undefined ? branded : connectorTurned(branded, { background: drawing.background }, drawing)
}

/** What a paste holds of a copy: the look that it says, its shapes, its connectors and the diagrams that came along. */
export interface CopyInLook {
  palette?: LookAsked
  nodes: NodeItem[]
  edges: EdgeItem[]
  diagrams?: Record<ID, SubDiagram>
}

const eachOf = <T>(items: Record<ID, T>, turn: (item: T) => T): Record<ID, T> => Object.fromEntries(Object.entries(items).map(([id, item]) => [id, turn(item)]))

/**
 * A copy comes in the look of the drawing that it is pasted into: each shape and each connector of it, and of
 * the diagrams that came along, goes once through the turn from the look that the copy says to the look of the
 * drawing, as the whole drawing it was copied from would. The canvas of the look that a copy says is the ground
 * of that look.
 *
 * @returns the very copy where it does not say a look, or says the look of the drawing: the same look laid
 *   again would take in a colour that a person gave while it stood
 */
export function copyTurned<T extends CopyInLook>(copy: T, drawing: LookOf): T {
  const said = copy.palette
  if (said === undefined || said === (drawing.palette ?? 'none')) return copy
  const from: LookOf = said === 'none' ? { background: drawing.background } : { palette: said, background: lookGround(said) }
  const shape = (node: NodeItem): NodeItem => shapeTurned(node, from, drawing)
  const connector = (edge: EdgeItem): EdgeItem => connectorTurned(edge, from, drawing)
  const turned: T = { ...copy, nodes: copy.nodes.map(shape), edges: copy.edges.map(connector) }
  if (copy.diagrams) turned.diagrams = eachOf(copy.diagrams, (diagram) => ({ ...diagram, nodes: eachOf(diagram.nodes, shape), edges: eachOf(diagram.edges, connector) }))
  return turned
}

/** What an insert holds of a block: the diagram that lands, its wires, and by their ids the wires that are drawn as the connector that the block lands on is. */
export interface BlockInLook {
  diagram: SubDiagram
  wires: EdgeItem[]
  asLandedOn: ID[]
}

/**
 * A block comes in the look of the drawing that it is inserted into as a copy that says the look of the block's
 * own document does: each shape and each connector of its diagram, and each wire that is drawn as the block's own
 * hand-offs are. A wire that is drawn as the connector that the block lands on is a copy laid in the drawing that
 * it was made in: it stays as its original, with what is kept beside it.
 *
 * @returns the very plan where the block says the look of the drawing, or both say none
 */
export function blockTurned<T extends BlockInLook>(plan: T, said: Look | undefined, drawing: LookOf): T {
  const copy = { palette: said ?? 'none', nodes: [], edges: plan.wires.filter((wire) => !plan.asLandedOn.includes(wire.id)), diagrams: { [plan.diagram.id]: plan.diagram } } satisfies CopyInLook
  const turned = copyTurned(copy, drawing)
  if (turned === copy) return plan
  const wires = new Map(turned.edges.map((wire) => [wire.id, wire]))
  return { ...plan, diagram: turned.diagrams[plan.diagram.id], wires: plan.wires.map((wire) => wires.get(wire.id) ?? wire) }
}
