import { allNodes, flattenToRoot } from '../model/diagrams'
import type { PlacedNode } from '../model/diagrams'
import type { ArchDocument, ID } from '../model/types'

/** One level of a drawing: its main diagram, or a diagram inside a shape. */
export interface Level {
  /** The diagram: null for the main one, else the id of a diagram inside a shape. */
  diagram: ID | null
  /** Of a diagram inside: its name. */
  name?: string
  /** Of a diagram inside: the label of the shape it is inside, on one line. */
  inside?: string
  shapes: number
  connectors: number
}

/**
 * The shapes that open each diagram inside, by the id of that diagram: those of the main diagram first, then
 * those of every diagram inside, in the order of the file. A diagram that no shape opens is absent.
 */
export function openersOf(doc: ArchDocument): Map<ID, PlacedNode[]> {
  const openers = new Map<ID, PlacedNode[]>()
  for (const placed of allNodes(doc)) {
    const { explodesTo } = placed.node
    if (explodesTo === undefined) continue
    const those = openers.get(explodesTo)
    if (those) those.push(placed)
    else openers.set(explodesTo, [placed])
  }
  return openers
}

/**
 * Every level of a drawing, whichever diagram is open: the main one first, then every diagram inside, in the
 * order of the file. THE ONE LIST for whoever goes through a whole drawing. A diagram that several shapes open is
 * one level, inside the first of them; one that no shape opens any more is a level too, for the file keeps it.
 */
export function levelsOf(doc: ArchDocument, openers: ReadonlyMap<ID, readonly PlacedNode[]> = openersOf(doc)): Level[] {
  const flat = flattenToRoot(doc)
  return [
    { diagram: null, shapes: Object.keys(flat.nodes).length, connectors: Object.keys(flat.edges).length },
    ...Object.values(flat.diagrams ?? {}).map((sub) => {
      const inside = openers.get(sub.id)?.[0].node.label.replace(/\s+/g, ' ').trim()
      return { diagram: sub.id, name: sub.name, ...(inside ? { inside } : {}), shapes: Object.keys(sub.nodes).length, connectors: Object.keys(sub.edges).length }
    }),
  ]
}
