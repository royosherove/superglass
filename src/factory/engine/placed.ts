import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { resolveNodeFactory } from '../../model/factory'
import { shapeIn } from '../../model/neighbours'
import type { ArchDocument, DiagramContent, ID, StationId, StationRole, SubDiagram } from '../../model/types'
import { ENGINE_LIMITS } from './simulate'

/** A diagram of the drawing by its id. An id may be any word: the drawing's own entries alone are asked. */
export const diagramIn = (diagrams: Readonly<Record<ID, SubDiagram>>, id: ID | null | undefined): SubDiagram | undefined =>
  typeof id === 'string' && Object.hasOwn(diagrams, id) ? diagrams[id] : undefined

/** A shape that takes no part opens nothing, whatever it names. */
function takesPart(role: StationRole): boolean {
  return role !== 'none'
}

/** `path`: the diagrams from the one that is read down to the one a shape stands in. No deeper than the limit, and never into a diagram the way is already in. */
function goesDeeper(path: ReadonlyArray<ID | null>, target: SubDiagram): boolean {
  return path.length <= ENGINE_LIMITS.depth && !path.includes(target.id)
}

/**
 * The one rule of a diagram inside: whether a shape with this role, standing at the end of `path`, gets a copy
 * of its own of the diagram that it names. The placing asks it whole; the count asks its two halves, one of each
 * drawn shape and one of each way.
 */
export function opensInside(role: StationRole, target: SubDiagram | undefined, path: ReadonlyArray<ID | null>): target is SubDiagram {
  return !!target && takesPart(role) && goesDeeper(path, target)
}

/** What a reading of a drawing as a factory places, known before anything is placed. */
export interface PlacedCount {
  /** The shapes and the connectors with both ends, every copy of a diagram inside counted. */
  placed: number
  /** The diagram inside whose copies place most, with the first shape that opens it, named as the graph names it. */
  most: { diagram: ID; door: StationId; copies: number; adds: number } | null
  /** How many ways down the count walked, the diagram it starts from among them: with the drawn shapes, its own work. */
  ways: number
}

/** A diagram as it is drawn: what one copy of it places, and the diagrams that its shapes open. */
interface Drawn {
  size: number
  /** One for each diagram opened, in the order of the first shape that opens it, with how many shapes do. */
  doors: Array<{ target: SubDiagram; first: ID; shapes: number }>
}

function drawnOf(content: DiagramContent, diagrams: Readonly<Record<ID, SubDiagram>>): Drawn {
  const { nodes, edges } = content
  let size = 0
  const doors = new Map<SubDiagram, Drawn['doors'][number]>()
  for (const node of Object.values(nodes)) {
    size++
    const target = diagramIn(diagrams, node.explodesTo)
    if (!target || !takesPart(resolveNodeFactory(content, node).role)) continue
    const door = doors.get(target)
    if (door) door.shapes++
    else doors.set(target, { target, first: node.id, shapes: 1 })
  }
  for (const edge of Object.values(edges)) if (shapeIn(nodes, edge.source.nodeId) && shapeIn(nodes, edge.target.nodeId)) size++
  return { size, doors: [...doors.values()] }
}

/**
 * Counts what `readFactory` places for the same drawing and the same `root`, without placing it. Every diagram is
 * read once as it is drawn; then the ways down are walked, not the copies: a diagram that many shapes open is
 * one step, times the shapes that open it.
 */
export function countPlaced(doc: ArchDocument, opts?: { root?: ID | null }): PlacedCount {
  const flat = flattenToRoot(doc)
  const diagrams = subDiagramsOf(flat)
  const rootId = opts?.root ?? null
  const main: DiagramContent | undefined = rootId === null ? flat : diagramIn(diagrams, rootId)
  if (!main) return { placed: 0, most: null, ways: 0 }

  const drawn = new Map<DiagramContent, Drawn>()
  const read = (content: DiagramContent): Drawn => {
    let known = drawn.get(content)
    if (!known) drawn.set(content, (known = drawnOf(content, diagrams)))
    return known
  }
  /** Each diagram inside that is placed, in the order the placing first comes to it. */
  const inside = new Map<SubDiagram, { door: StationId; copies: number }>()
  let placed = 0
  let ways = 0
  const walk = (content: DiagramContent, copies: number, path: ReadonlyArray<ID | null>, prefix: string): void => {
    const { size, doors } = read(content)
    placed += copies * size
    ways++
    for (const { target, first, shapes } of doors) {
      if (!goesDeeper(path, target)) continue
      const opened = copies * shapes
      const so = inside.get(target)
      if (so) so.copies += opened
      else inside.set(target, { door: prefix + first, copies: opened })
      walk(target, opened, [...path, target.id], `${prefix}${first}/`)
    }
  }
  walk(main, 1, [rootId], '')

  let most: PlacedCount['most'] = null
  for (const [target, { door, copies }] of inside) {
    const adds = copies * read(target).size
    if (adds > (most?.adds ?? 0)) most = { diagram: target.id, door, copies, adds }
  }
  return { placed, most, ways }
}
