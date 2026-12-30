import { copyOffsetAmong, liesOn } from '../geometry/copyBeside'
import { shapeIn } from '../model/neighbours'
import type { ID, NodeItem, Vec2 } from '../model/types'
import { apartOnStage, downOnStage } from '../store/apartOnStage'
import { currentDoc, shapesThere } from './context'

export { COPY_GAP, placeBeside, placeBeyond } from '../geometry/copyBeside'
export type { Line, Standing, ZoneThere } from '../geometry/copyBeside'

/** The shapes that copies of `nodes` can meet: what a dropped shape sees on each of their layers (`shapesThere` of ./context.ts). */
function seenFrom(nodes: readonly NodeItem[], counts: (other: NodeItem) => boolean): NodeItem[] {
  const seen = new Map<ID, NodeItem>()
  for (const layerId of new Set(nodes.map((node) => node.layerId))) {
    for (const node of shapesThere(layerId, counts)) seen.set(node.id, node)
  }
  return [...seen.values()]
}

/**
 * How far Duplicate moves the copies of `nodes` from their originals, as the drawing stands: where a copy goes
 * is the rule of ../geometry/copyBeside.ts.
 */
export function copyOffset(nodes: readonly NodeItem[]): Vec2 {
  const doc = apartOnStage(currentDoc())
  const copied = new Set(nodes.map((node) => node.id))
  return copyOffsetAmong(
    doc,
    nodes.map((node) => shapeIn(doc.nodes, node.id) ?? node),
    seenFrom(nodes, (other) => !copied.has(other.id)),
  )
}

/**
 * How far a paste moves the copies of `nodes` from where they were copied, as the drawing stands now: the same
 * rule, asked for a place.
 *
 * Under the pointer, where that is over the stage: there only a copy that the same clipboard laid before turns
 * them aside. But where a shape that they were copied from is in their way there, the pointer asked for
 * nothing, and with the pointer off the stage neither: the place asked for is where the copied shapes stand
 * now, so the copies stand beside them as Duplicate lays them. The block goes as the first copied shape that
 * still stands in the drawing has moved since the copy; where none stands, the place is where they stood.
 *
 * @param pointed how far the pointer asks them moved, or null where it is not over the stage
 * @param laid the copies that the same clipboard laid before
 * @returns `offset`: how far they are moved; `beside`: the shapes they were copied from that they stand beside
 */
export function pasteOffset(nodes: readonly NodeItem[], pointed: Vec2 | null, laid: ReadonlySet<ID>): { offset: Vec2; beside: ID[] } {
  const doc = currentDoc()
  const down = downOnStage(doc)
  const there = seenFrom(nodes, () => true)
  /** The copies where the stage would draw them. */
  const at = (by: Vec2): NodeItem[] => nodes.map((node) => ({ ...node, position: { x: node.position.x + by.x, z: node.position.z + by.z + (down?.get(node.layerId) ?? 0) } }))
  const from = (by: Vec2, turns?: (other: NodeItem) => boolean): Vec2 => {
    const further = copyOffsetAmong(apartOnStage(doc), at(by), there, { turns })
    return { x: by.x + further.x, z: by.z + further.z }
  }
  const copied = new Set(nodes.map((node) => node.id))
  const originals = there.filter((other) => copied.has(other.id))
  if (pointed && !liesOn(at(pointed), originals)) return { offset: from(pointed, (other) => laid.has(other.id)), beside: [] }
  const still = nodes.find((node) => shapeIn(doc.nodes, node.id))
  const since = still ? { x: doc.nodes[still.id].position.x - still.position.x, z: doc.nodes[still.id].position.z - still.position.z } : { x: 0, z: 0 }
  return { offset: from(since), beside: originals.map((original) => original.id) }
}
