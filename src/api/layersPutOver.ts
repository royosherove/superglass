import { footprintBounds } from '../model/geometry'
import type { ArchDocument, DiagramContent, ID, NodeItem } from '../model/types'
import { LAY_APART_TYPED } from './layersOver'

/**
 * What a batch says ONCE, at its end, where it puts shapes of different layers over one another: how many pairs,
 * and the operation that lays the layers apart in the flat view. Nothing where the drawing lays them apart, and
 * nothing of a pair that lay so before the batch.
 */
export function layersPutOver(before: ArchDocument, after: ArchDocument): string | null {
  if (after.settings.layersApart || before.settings.layersApart) return null
  // By id alone: a shape that the batch took into another diagram is the shape that it was.
  const were = new Map(diagramsOf(before).flatMap((content) => Object.entries(content.nodes)))
  const pairs = diagramsOf(after).reduce((sum, content) => sum + newPairs(content, were), 0)
  if (pairs === 0) return null
  const lie = pairs === 1 ? '1 pair of shapes on different layers lies' : `${pairs} pairs of shapes on different layers lie`
  return `${lie} over one another in the flat view. Right in 3D; to read both: ${LAY_APART_TYPED}.`
}

const diagramsOf = (doc: ArchDocument): DiagramContent[] => [doc, ...Object.values(doc.diagrams ?? {})]

/** Whether a shape stands on the ground otherwise than it did. */
const changed = (node: NodeItem, was: NodeItem | undefined): boolean =>
  !was || was.layerId !== node.layerId || was.rotation !== node.rotation || was.position.x !== node.position.x || was.position.z !== node.position.z || was.size.width !== node.size.width || was.size.depth !== node.size.depth

/** Shapes that touch do not lie over one another. */
const TOUCH = 1

type Box = ReturnType<typeof footprintBounds>

/** Whether two boxes of the flat view lie over one another. */
const over = (one: Box, other: Box): boolean =>
  Math.min(one.maxX, other.maxX) - Math.max(one.minX, other.minX) > TOUCH && Math.min(one.maxZ, other.maxZ) - Math.max(one.minZ, other.minZ) > TOUCH

/** How far the boxes are spread along an axis: its length over the sum of what each takes of it. */
const spread = (boxes: readonly Box[], from: 'minX' | 'minZ', to: 'maxX' | 'maxZ'): number => {
  let [least, most, taken] = [Infinity, -Infinity, 0]
  for (const box of boxes) {
    least = Math.min(least, box[from])
    most = Math.max(most, box[to])
    taken += box[to] - box[from]
  }
  return (most - least) / (taken || 1)
}

/**
 * How many pairs of shown shapes of a diagram lie over one another that did not before, zones and texts left out.
 * The box of each is reckoned once, and the walk goes along the axis on which fewer of them stand side by side: a
 * drawing of thousands of shapes in one column is walked along the column.
 */
function newPairs(content: DiagramContent, were: ReadonlyMap<ID, NodeItem>): number {
  const shown = new Set(content.layers.filter((layer) => layer.visible).map((layer) => layer.id))
  const shapes = Object.values(content.nodes).filter((node) => shown.has(node.layerId) && node.kind !== 'zone' && node.kind !== 'text')
  if (!shapes.some((node) => changed(node, were.get(node.id))) || new Set(shapes.map((node) => node.layerId)).size < 2) return 0
  const row = shapes.map((node) => {
    const was = were.get(node.id)
    const moved = changed(node, was)
    const box = footprintBounds(node)
    return { layer: node.layerId, box, moved, was: was && { layer: was.layerId, box: moved ? footprintBounds(was) : box } }
  })
  const boxes = row.map(({ box }) => box)
  const alongX = spread(boxes, 'minX', 'maxX') >= spread(boxes, 'minZ', 'maxZ')
  const [from, to] = alongX ? (['minX', 'maxX'] as const) : (['minZ', 'maxZ'] as const)
  row.sort((a, b) => a.box[from] - b.box[from])
  let pairs = 0
  row.forEach((one, at) => {
    for (let k = at + 1; k < row.length && row[k].box[from] < one.box[to]; k++) {
      const other = row[k]
      if (one.layer === other.layer || (!one.moved && !other.moved) || !over(one.box, other.box)) continue
      const [a, b] = [one.was, other.was]
      if (!a || !b || a.layer === b.layer || !over(a.box, b.box)) pairs++
    }
  })
  return pairs
}
