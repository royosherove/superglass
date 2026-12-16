import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { resolveNodeFactory } from '../../model/factory'
import { diagramIn } from '../../model/ownEntry'
import type { ArchDocument, DiagramContent, ID, StationId, StationRole, SubDiagram } from '../../model/types'
import { ENGINE_LIMITS } from './simulate'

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
  /**
   * Set where the count ended early: the drawing passed what a run takes (`ENGINE_LIMITS.placed`) with ways still
   * to walk. `placed` and `most` are then of what was counted until there.
   */
  cut?: true
}

/** A diagram as it is drawn: what one copy of it places, and the diagrams that its shapes open. */
interface Drawn {
  size: number
  /** One for each diagram opened, in the order of the first shape that opens it, with how many shapes do. */
  doors: Array<{ target: SubDiagram; first: ID; shapes: number }>
}

/** How the connectors of a diagram are counted: those that are placed, each asked for its two ends; or every one by its key, with no walk of them. */
type Connectors = 'placed' | 'atMost'

function drawnOf(content: DiagramContent, diagrams: Readonly<Record<ID, SubDiagram>>, connectors: Connectors): Drawn {
  const { nodes, edges } = content
  let size = 0
  const doors = new Map<SubDiagram, Drawn['doors'][number]>()
  // The ids of the diagram's own shapes, from the one walk of them: a connector's two ends are asked there, not of the drawing again.
  const here = connectors === 'placed' ? new Set<ID>() : null
  for (const [id, node] of Object.entries(nodes)) {
    here?.add(id)
    size++
    const target = diagramIn(diagrams, node.explodesTo)
    if (!target || !takesPart(resolveNodeFactory(content, node).role)) continue
    const door = doors.get(target)
    if (door) door.shapes++
    else doors.set(target, { target, first: node.id, shapes: 1 })
  }
  if (!here) size += Object.keys(edges).length
  else for (const edge of Object.values(edges)) if (here.has(edge.source.nodeId) && here.has(edge.target.nodeId)) size++
  return { size, doors: [...doors.values()] }
}

/**
 * Counts what `readFactory` places for the same drawing and the same `root`, without placing it. Every diagram is
 * read once as it is drawn; then the ways down are walked, not the copies: a diagram that many shapes open is
 * one step, times the shapes that open it. A drawing that passes what a run takes is counted no further.
 */
export function countPlaced(doc: ArchDocument, opts?: { root?: ID | null }): PlacedCount {
  return counted(doc, opts, 'placed')
}

/**
 * Asked before the count, so that a drawing far under what a run takes pays for no count: whether its diagrams
 * inside can bring what `readFactory` places past what a run takes. A drawing that holds no diagram is not walked.
 * Any other is counted with every connector of a diagram, its two ends not asked: no fewer than the count at
 * every step of the same ways, with no walk of the connectors. False: the count would be within what a run takes.
 */
export function mayPlaceTooMuch(doc: ArchDocument, opts?: { root?: ID | null }): boolean {
  if (Object.keys(subDiagramsOf(flattenToRoot(doc))).length === 0) return false
  const atMost = counted(doc, opts, 'atMost')
  return atMost.cut === true || atMost.placed > ENGINE_LIMITS.placed
}

/** The one walk of the ways down, for the count and for the question before it. */
function counted(doc: ArchDocument, opts: { root?: ID | null } | undefined, connectors: Connectors): PlacedCount {
  const flat = flattenToRoot(doc)
  const diagrams = subDiagramsOf(flat)
  const rootId = opts?.root ?? null
  const main: DiagramContent | undefined = rootId === null ? flat : diagramIn(diagrams, rootId)
  if (!main) return { placed: 0, most: null, ways: 0 }

  const drawn = new Map<DiagramContent, Drawn>()
  const read = (content: DiagramContent): Drawn => {
    let known = drawn.get(content)
    if (!known) drawn.set(content, (known = drawnOf(content, diagrams, connectors)))
    return known
  }
  /** Each diagram inside that is placed, in the order the placing first comes to it. */
  const inside = new Map<SubDiagram, { door: StationId; copies: number }>()
  let placed = 0
  let ways = 0
  let cut = false
  const walk = (content: DiagramContent, copies: number, path: ReadonlyArray<ID | null>, prefix: string): void => {
    const { size, doors } = read(content)
    placed += copies * size
    ways++
    // At the deepest level no shape opens its diagram: its doors are not asked one by one.
    if (path.length > ENGINE_LIMITS.depth) return
    for (const { target, first, shapes } of doors) {
      if (!goesDeeper(path, target)) continue
      if (placed > ENGINE_LIMITS.placed) {
        cut = true
        return
      }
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
  return cut ? { placed, most, ways, cut } : { placed, most, ways }
}
