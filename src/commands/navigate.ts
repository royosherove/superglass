import type { ArchDocument, EdgeItem, ID, NodeItem, Vec2 } from '../model/types'

/**
 * Moving the selection from the keyboard: the order Tab walks through (by places in Basic, `cycleOrder`; along
 * the connectors in AI factory, `flowOrder`), and which shape is "the one to the right". Pure functions of the
 * document; the `select.*` commands apply the result.
 */

/** Shapes whose centres are no further apart than this fraction of the row's first shape count as one row. */
const ROW_TOLERANCE = 0.5
const MIN_ROW_TOLERANCE = 10

/**
 * Shapes in reading order: row by row from the top of the layer (smallest z), left to right within a row.
 * Rows are found by eye rather than by exact coordinates: a diamond whose centre sits a little lower than the
 * boxes beside it is still read as part of their row.
 */
export function readingOrder(nodes: readonly NodeItem[]): NodeItem[] {
  const byDepth = [...nodes].sort((a, b) => a.position.z - b.position.z || a.position.x - b.position.x)
  const out: NodeItem[] = []
  let row: NodeItem[] = []
  let rowZ = 0
  let tolerance = 0
  const flush = () => {
    out.push(...row.sort((a, b) => a.position.x - b.position.x || a.position.z - b.position.z))
    row = []
  }
  for (const node of byDepth) {
    if (row.length > 0 && node.position.z - rowZ > tolerance) flush()
    if (row.length === 0) {
      rowZ = node.position.z
      tolerance = Math.max(MIN_ROW_TOLERANCE, node.size.depth * ROW_TOLERANCE)
    }
    row.push(node)
  }
  flush()
  return out
}

/**
 * The order Tab cycles through: layer by layer from the top of the stack down, each layer in reading order,
 * starting with the active layer and wrapping round to the layers above it.
 *
 * It is ONE cycle whichever layer is active: the active layer only decides where the list starts, never how
 * the layers follow each other. Tab makes the layer of the shape it lands on the active one, so an order that
 * put the active layer first and the rest behind it would re-sort itself under the walk, and a third layer
 * would never be reached.
 */
export function cycleOrder(doc: ArchDocument, activeLayerId: ID, candidates: readonly NodeItem[]): NodeItem[] {
  const byLayer = new Map<ID, NodeItem[]>()
  for (const node of candidates) {
    const list = byLayer.get(node.layerId)
    if (list) list.push(node)
    else byLayer.set(node.layerId, [node])
  }
  // Top of the stack first. The active layer leads even when it has no shape to stop at: the walk then starts
  // on the first layer below it that has one.
  const stack = doc.layers.map((layer) => layer.id).reverse()
  const start = Math.max(0, stack.indexOf(activeLayerId))
  const turned = [...stack.slice(start), ...stack.slice(0, start)]
  // Shapes whose layer the document does not list (it should not happen) still get their turn, at the end.
  const stray = [...byLayer.keys()].filter((id) => !stack.includes(id))
  return [...turned, ...stray].flatMap((id) => readingOrder(byLayer.get(id) ?? []))
}

/**
 * The order Tab walks in AI factory: along the connectors, from where work starts, for a
 * person to move fast. A person foresees "Tab goes where the arrow goes": every connector of
 * the diagram counts, from its source to its target, whatever it is in a run.
 *
 * ONE cycle through every candidate, the same whichever layer is in hand. The order by places (`cycleOrder`
 * with the lowest layer in hand) settles every choice: the walk begins at each START in that order (a shape
 * that connectors lead from and none leads to) and goes to the shape its first connector leads to, and on; at
 * a shape with two ways out it takes their targets in that order, the second after the first branch has ended.
 * A shape that was visited is not visited again, so a way back ends its branch and makes no ring. The shapes no
 * walk reached (a ring with no start, and whatever no connector touches: a text, a note, a zone, a picture)
 * follow in that same order.
 */
export function flowOrder(doc: ArchDocument, candidates: readonly NodeItem[]): NodeItem[] {
  const byPlace = cycleOrder(doc, doc.layers[0]?.id ?? '', candidates)
  const place = new Map(byPlace.map((node, index) => [node.id, index]))
  const waysOut = new Map<ID, ID[]>()
  const ledTo = new Set<ID>()
  for (const edge of Object.values(doc.edges)) {
    const from = edge.source.nodeId
    const to = edge.target.nodeId
    if (from === to || !place.has(from) || !place.has(to)) continue
    ledTo.add(to)
    const targets = waysOut.get(from)
    if (!targets) waysOut.set(from, [to])
    else if (!targets.includes(to)) targets.push(to)
  }
  const inOrder = (a: ID, b: ID) => (place.get(a) ?? 0) - (place.get(b) ?? 0)
  for (const targets of waysOut.values()) targets.sort(inOrder)

  const out: NodeItem[] = []
  const visited = new Set<ID>()
  const visit = (node: NodeItem) => {
    visited.add(node.id)
    out.push(node)
  }
  for (const start of byPlace) {
    if (ledTo.has(start.id) || !waysOut.has(start.id)) continue
    // Depth first: what is still to be walked, the next shape on top.
    const ahead: ID[] = [start.id]
    for (let id = ahead.pop(); id !== undefined; id = ahead.pop()) {
      if (visited.has(id)) continue
      visit(byPlace[place.get(id) ?? 0])
      ahead.push(...[...(waysOut.get(id) ?? [])].reverse())
    }
  }
  for (const node of byPlace) if (!visited.has(node.id)) visit(node)
  return out
}

/** The item after (or before) `currentId` in `order`, wrapping round. Starts at the first (or last) when there is no current item. */
export function stepIn<T extends { id: ID }>(order: readonly T[], currentId: ID | undefined, direction: 1 | -1): T | null {
  if (order.length === 0) return null
  const at = currentId === undefined ? -1 : order.findIndex((item) => item.id === currentId)
  if (at < 0) return direction > 0 ? order[0] : order[order.length - 1]
  return order[(at + direction + order.length) % order.length]
}

/**
 * The nearest shape in a direction on the layer plane.
 *
 * Only shapes inside a quarter-circle cone around the direction count. Among those, a shape straight ahead
 * beats a slightly nearer one off to the side (distance sideways counts double), which is what makes repeated
 * presses walk along a row instead of zig-zagging. Shapes on the same layer as `from` are preferred; other
 * layers are searched only when that layer has nothing in the cone.
 *
 * @param direction unit vector on the layer plane
 */
export function pickInDirection(from: NodeItem, direction: Vec2, candidates: readonly NodeItem[]): NodeItem | null {
  const best = (pool: readonly NodeItem[]): NodeItem | null => {
    let winner: NodeItem | null = null
    let winnerCost = Infinity
    for (const node of pool) {
      if (node.id === from.id) continue
      const dx = node.position.x - from.position.x
      const dz = node.position.z - from.position.z
      const ahead = dx * direction.x + dz * direction.z
      const sideways = Math.abs(dz * direction.x - dx * direction.z)
      if (ahead <= 1e-6 || sideways > ahead) continue
      const cost = ahead + 2 * sideways
      if (cost < winnerCost) {
        winner = node
        winnerCost = cost
      }
    }
    return winner
  }
  return (
    best(candidates.filter((n) => n.layerId === from.layerId)) ?? best(candidates.filter((n) => n.layerId !== from.layerId))
  )
}

/** Connectors in reading order of their midpoints (between the centres of the shapes they join). */
export function edgeReadingOrder(doc: ArchDocument, edges: readonly EdgeItem[]): EdgeItem[] {
  const middle = (edge: EdgeItem): Vec2 => {
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    if (!a || !b) return { x: 0, z: 0 }
    return { x: (a.position.x + b.position.x) / 2, z: (a.position.z + b.position.z) / 2 }
  }
  return edges
    .map((edge) => ({ edge, at: middle(edge) }))
    .sort((p, q) => p.at.z - q.at.z || p.at.x - q.at.x)
    .map((p) => p.edge)
}
