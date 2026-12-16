import type { DiagramContent, ID, NodeItem, NodeRef, StationId, SubDiagram } from '../../model/types'
import { PROBLEM_LEVELS } from './problems'
import type { FactoryGraph, FactoryProblem } from './types'

/**
 * A drawing that comes to more shapes and connectors than a run takes (`EngineLimits.placed`) is read as its
 * page alone: no shape opens its diagram, the list of problems holds this one and no other, no story is checked
 * and no run is worked out. Under that size nothing here is asked.
 */

/**
 * The one problem of a graph whose diagrams inside shapes were left out, where they were. Whoever would run such
 * a graph, check a story on it or say more of the drawing asks this first: what the page alone would answer is
 * not what was drawn.
 */
export function insideLeftOut(graph: Pick<FactoryGraph, 'problems'>): FactoryProblem | undefined {
  return graph.problems.find((problem) => problem.code === 'tooMuchInside')
}

/** What the count found of the diagram inside that adds most, as the sentence says it. */
export interface TooMuchInside {
  /** The first shape that opens that diagram, and how it is called. */
  at: NodeRef
  name: string
  /** How often that diagram is placed. */
  copies: number
  /** Every one of those copies is opened by a shape of the diagram that is read: "opened from N shapes" is then true. */
  fromThePage: boolean
  /** The shapes and connectors the drawing comes to. */
  placed: number
  /** The count ended where the drawing passed what a run takes: `copies` and `placed` are of what was counted until there. */
  cut: boolean
}

/**
 * The shape that the count names as a door (the shapes that lead to it from the diagram that is read, joined by
 * "/"), with the diagram it stands in: found down those shapes, since the page alone is placed.
 */
export function shapeOfDoor(main: DiagramContent, root: ID | null, diagrams: Readonly<Record<ID, SubDiagram>>, door: StationId): { id: ID; diagram: ID | null; node: NodeItem | undefined } {
  const steps = door.split('/')
  const id = steps.pop() as ID
  let content = main
  let diagram = root
  for (const step of steps) {
    const opens = content.nodes[step]?.explodesTo
    const inside = opens ? diagrams[opens] : undefined
    if (!inside) break
    content = inside
    diagram = inside.id
  }
  return { id, diagram, node: content.nodes[id] }
}

const figure = (count: number): string => count.toLocaleString('en-US')
const counted = (count: number, one: string, many: string): string => `${figure(count)} ${count === 1 ? one : many}`

/** The problem that stands alone in the list of a drawing too large to run: what makes it so, in its own figures, and what to do. */
export function tooMuchInside(found: TooMuchInside, most: number): FactoryProblem {
  const { at, name, copies, placed } = found
  const cut = found.cut || !Number.isSafeInteger(placed)
  const opened = cut ? `opened at least ${counted(copies, 'time', 'times')}` : found.fromThePage ? `opened from ${counted(copies, 'shape', 'shapes')}` : `opened ${counted(copies, 'time', 'times')} in all`
  const makes = cut ? `more than ${figure(Math.min(placed, Number.MAX_SAFE_INTEGER))}` : figure(placed)
  const say = `This drawing is too large to run: the diagram inside ${name} is ${opened}, which makes ${makes} shapes and connectors, and a run takes ${figure(most)} at the most. Open it from fewer shapes, or make it smaller.`
  return { level: PROBLEM_LEVELS.tooMuchInside, code: 'tooMuchInside', at, say }
}
