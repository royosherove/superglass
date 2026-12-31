import { produce } from 'immer'
import { nameInMarksWhole } from '../../api/labelSaid'
import { readFactory } from '../../factory/engine'
import type { Station } from '../../factory/engine/types'
import { conceptById, KINDS } from '../../model/defaults'
import { resolveEdgeFactory, resolveNodeFactory } from '../../model/factory'
import { insideShape } from '../../model/insideEnds'
import type { ArchDocument, EdgeItem, ID, NodeItem } from '../../model/types'
import { applyWrap, waysInto } from '../../model/wrap'
import type { WrapPlan } from '../../model/wrap'
import { inSentence, WORK_KEEPS_ARRIVING } from '../factory/shellWords'
import { asRead, count, shapeName, someNames } from './words'

/**
 * What the dialog says under "For a run", before the wrap: where a run after it will not go as it went through
 * the shapes.
 *
 * A wrap keeps where every connector led (model/wrap.ts): one that crossed says the shape it had, so work goes in
 * at the shape it came to, a call that left a shape is made by that shape, a unit is held for that shape's visit,
 * work leaves by the connector of the shape it ended at, and a scenario's start stays at its shape. So a
 * scenario plays through the new shape as it played through the shapes, and most of what was said here before a
 * connector could say a shape inside is no longer so and is no longer said. What is left, in order: the ways in
 * and out that the diagram above holds into these shapes (they are one level deep, so they lead to the new
 * shape now), and the ways that connectors of this diagram say into one of these shapes (one level deep too:
 * they lead to that shape now); the new shape's kind (one that does no work lets no run inside; one with a limit of its own makes
 * work wait); a run that will not go inside; a shape that starts work by itself, which inside a shape it will
 * not (one line for all of them, so that the next is not pushed behind "and {n} more"; and, where no other shape
 * of the diagram starts work, that the engine lets a shape stand in as the start, at its own pace: the new shape,
 * or another that it names); and a shape that hands work on by several ways of equal standing, of which the ones
 * inside now come first. Where one of these holds, the wrap is still allowed, and a line says so.
 *
 * One pure function over the plan, the model's resolvers and the engine's reading of the document as it would
 * be. A shape of the open diagram is called what it is called in `drawn`, the document as the stage draws it; a
 * run reads `doc`. No lines when the engine throws: the wrap works all the same.
 */
export function runLines(doc: ArchDocument, plan: WrapPlan, drawn: ArchDocument): string[] {
  try {
    return linesOf(doc, plan, drawn)
  } catch {
    return []
  }
}

/** What a kind is called: the concept's name, else the basic shape's. */
function kindName(shape: NodeItem): string {
  return conceptById(shape.concept)?.name ?? KINDS[shape.kind]?.name ?? 'this shape'
}

/**
 * The ways in and out that the diagram above holds into the shapes (a wrap inside an open diagram): after the
 * wrap they lead to the new shape, and inside it the app chooses. Null when there is none.
 */
export function waysAboveLine(doc: ArchDocument, plan: WrapPlan): string | null {
  const above = waysInto(doc, doc, doc.openDiagramId ?? null, plan.inside)
  const connectors = new Set(above.map((way) => way.edge))
  if (connectors.size === 0) return null
  const shapes = [...new Set(above.map((way) => way.shape))]
  const one = connectors.size === 1
  const of = shapes.length === 1 ? ` of ${nameInMarksWhole(shapeName(shapes[0]))}` : ''
  return `${count(connectors.size, 'connector')}${of} ${one ? 'goes in at or comes out of' : 'go in at or come out of'} these shapes. After the wrap ${one ? 'it leads' : 'they lead'} to the new shape, and inside it the app chooses.`
}

/**
 * The ways in and out that connectors of this diagram say into one of the shapes (a wrap round a shape that has
 * a diagram inside): a way is one level deep, so after the wrap such a connector leads to that shape, inside the
 * new shape, and inside that shape the app chooses. Only the connectors that will end at the new shape: one
 * between two of the shapes goes inside with them and says what it said. `drawn`: as `runLines` is handed it. Null
 * when there is none.
 */
export function waysBelowLine(doc: ArchDocument, plan: WrapPlan, drawn: ArchDocument): string | null {
  const crossing = new Set(plan.crossing)
  const going = new Set(plan.inside)
  const connectors = new Set<ID>()
  const shapes = new Set<ID>()
  for (const edge of Object.values(doc.edges)) {
    if (!crossing.has(edge.id)) continue
    for (const end of ['source', 'target'] as const) {
      const at = edge[end]
      if (!going.has(at.nodeId) || !insideShape(doc, doc, at)) continue
      connectors.add(edge.id)
      shapes.add(at.nodeId)
    }
  }
  if (connectors.size === 0) return null
  const one = connectors.size === 1
  const only = shapes.size === 1 ? nameInMarksWhole(shapeName(drawn.nodes[[...shapes][0]])) : null
  return `${count(connectors.size, 'connector')} ${one ? 'goes in at or comes out of' : 'go in at or come out of'} a shape inside ${only ?? 'one of these shapes'}. After the wrap ${one ? 'it leads' : 'they lead'} to ${only ?? 'that shape'}, and inside it the app chooses.`
}

/** The name of the shape that stands in as the start: the one that is drawn where the stage draws it otherwise than the file, else the one that a run reads. */
function nameOfStandIn({ diagram, nodeId, label }: Station, doc: ArchDocument, drawn: ArchDocument): string {
  const shape = diagram === (doc.openDiagramId ?? null) ? drawn.nodes[nodeId] : undefined
  return shape && shape !== doc.nodes[nodeId] ? shapeName(shape) : label.replace(/\s+/g, ' ').trim()
}

function linesOf(doc: ArchDocument, plan: WrapPlan, drawn: ArchDocument): string[] {
  const diagramId = doc.openDiagramId ?? null
  const inner = 'g-as-it-would-be'
  const after = produce(doc, (draft) => {
    applyWrap(draft as ArchDocument, draft as ArchDocument, diagramId, plan, { diagram: inner, layers: plan.layers.map((_, i) => `l-as-it-would-be-${i}`) })
  })
  const shape = after.nodes[plan.shape.id]
  const kind = `As ${nameInMarksWhole(kindName(shape))} it`
  const read = resolveNodeFactory(after, shape)

  const lines: string[] = []
  // One level deep: what the diagram above said of these shapes, it says of the new shape.
  const above = waysAboveLine(doc, plan)
  if (above) lines.push(above)
  // And what connectors of this diagram said inside one of these shapes, they say of that shape.
  const below = waysBelowLine(doc, plan, drawn)
  if (below) lines.push(below)

  // The kind: one that does no work lets no run inside, and nothing else of a run is worth saying then.
  const apart = read.role === 'none' ? 'takes no part in a run' : read.role === 'wait' ? 'only holds work' : read.role === 'source' ? 'starts work and sends it on' : null
  if (apart) return [...lines, `${kind} ${apart}: a run will not go inside it.`]

  const limits = [read.workers > 0 ? `takes ${read.workers} at a time` : '', read.hours === 'office' ? 'works in office hours' : ''].filter(Boolean)
  if (limits.length > 0) lines.push(`${kind} ${limits.join(' and ')}: work waits for it before it goes inside.`)

  // Whether a run goes inside at all: the engine's to say.
  const graph = readFactory(after)
  const station = [...graph.stations.values()].find((one) => one.nodeId === shape.id && one.diagram === diagramId)
  if (station && (!station.inner || !graph.stations.get(station.inner.entries[0]))) {
    lines.push('A run will not go inside the new shape: work that comes to it is done by the shape itself.')
  }

  // Shapes that start work by themselves: inside a shape nothing does. One line for all of them: the dialog
  // shows three lines, and the one after this says what a run does instead.
  const starters = asRead(doc, plan.inside).filter((node) => resolveNodeFactory(doc, node).role === 'source')
  const names = someNames(starters.map(({ id }) => shapeName(drawn.nodes[id]))).text
  if (starters.length === 1) lines.push(`${names} starts work by itself. Inside the new shape it will not.`)
  else if (starters.length > 1) lines.push(`${names} start work by themselves. Inside the new shape they will not.`)
  // Where they were the only ones: a drawing in which nothing starts work has the shape that takes the work
  // first stand in as the start (the engine's rule; it says "Nothing starts work here" of it): the new shape,
  // or another shape of the diagram. A scenario's own start stays at its shape inside, but a stream of work
  // comes from the shape that stands in, every so often by the app's rule and at all hours, not as the shapes
  // inside sent it. Said wherever the drawing as it would be has nothing that starts work and the drawing as
  // it is has something.
  const none = (problems: ReadonlyArray<{ code: string }>): boolean => problems.some((problem) => problem.code === 'noSource')
  if (starters.length > 0 && none(graph.problems) && !none(readFactory(doc).problems)) {
    const standIn = graph.entries.length === 1 ? graph.stations.get(graph.entries[0]) : undefined
    const sent = `not as ${names} sent it`
    // What a scenario whose load is a stream does, in the window's own words for it.
    const arriving = inSentence(WORK_KEEPS_ARRIVING)
    if (!standIn) lines.push(`After the wrap nothing on this diagram starts work by itself, and no shape stands in as the start: no ${arriving}, where ${names} sent it.`)
    else lines.push(`After the wrap nothing on this diagram starts work by itself, so ${station && standIn.id === station.id ? 'the new shape' : nameOfStandIn(standIn, doc, drawn) || 'another shape'} stands in as the start: ${arriving} at the app’s own pace, ${sent}.`)
  }

  // Ways of equal standing, inside and outside: a shape's own ways come first, then the ones that leave the new shape.
  for (const one of equalWays(doc, plan)) {
    lines.push(`${shapeName(drawn.nodes[one.from])} hands work on by ${one.ways} ways of equal standing, inside and outside the new shape: after the wrap the ones inside come first.`)
  }
  return lines
}

/**
 * The wrapped shapes that hand work on, for one outcome and with one share, by a connector that stays inside
 * and by one that crosses, where the diagram lists a crossing one before one that stays inside: each with how
 * many such ways it has. Among ways of equal standing the first listed is the first taken (a single piece of
 * work takes it; a draw falls on them in that order), and inside the new shape a shape's own ways are read
 * before the ones that leave the new shape. A shape that sends to all its ways sends to all of them still.
 */
export function equalWays(doc: ArchDocument, plan: WrapPlan): Array<{ from: ID; ways: number }> {
  const between = new Set(plan.between)
  const crossing = new Set(plan.crossing)
  const going = new Set(plan.inside)
  const groups = new Map<string, { from: ID; edges: EdgeItem[] }>()
  for (const edge of Object.values(doc.edges)) {
    if (!going.has(edge.source.nodeId) || (!between.has(edge.id) && !crossing.has(edge.id))) continue
    const link = resolveEdgeFactory(doc, edge)
    if (link.role !== 'flow') continue
    const key = `${edge.source.nodeId}\u0000${link.on}\u0000${link.share}`
    const group = groups.get(key) ?? { from: edge.source.nodeId, edges: [] }
    group.edges.push(edge)
    groups.set(key, group)
  }
  const out = new Map<ID, number>()
  for (const { from, edges } of groups.values()) {
    if (resolveNodeFactory(doc, doc.nodes[from]).sends === 'all') continue
    const firstCrossing = edges.findIndex((edge) => crossing.has(edge.id))
    const lastInside = edges.findLastIndex((edge) => between.has(edge.id))
    if (firstCrossing < 0 || lastInside < firstCrossing) continue
    out.set(from, Math.max(out.get(from) ?? 0, edges.length))
  }
  return asRead(doc, [...out.keys()]).map((node) => ({ from: node.id, ways: out.get(node.id) as number }))
}
