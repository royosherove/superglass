import { contentOf, trailOf } from '../model/diagrams'
import { insideShape } from '../model/insideEnds'
import type { ArchDocument, Color, DiagramFrame, EdgeItem, ID } from '../model/types'
import { buildTopology } from './topology'
import type { BroughtIn, FlowNode, FlowTopology } from './topology'

/**
 * WHAT COMES IN FROM OUTSIDE, in its one place: while a diagram inside a shape is on the stage, the colours
 * that data wears in the diagram above as it reaches that shape, each with the shape where that data starts,
 * by the starting point of the open diagram at which it comes in. The graph of the flow asks once as it is built
 * (runtime.ts) and keeps the answer (`FlowTopology.comesIn`); the dots, the block above the flow's bar and the
 * row of the properties read it from that graph. Nothing of it is stored.
 *
 * The diagram above is read as it would play by itself, by the same `buildTopology`, so a colour is the one
 * that Auto or a mark gives it there. Where that diagram is itself inside a shape, what comes into it from
 * further up is handed on: the walk goes up the trail of the open diagram and nowhere else.
 */

/** The shape of the diagram inside at which a connector of the diagram above comes in; none where it is tied to no shape. */
export type WayIn = (edge: EdgeItem) => ID | null

/** What arrives on each connector that ends at the shape a person came through. */
type Arrivals = ReadonlyArray<{ edge: EdgeItem; brings: readonly BroughtIn[] }>

const NOTHING: ReadonlyMap<ID, readonly BroughtIn[]> = new Map()

/** A diagram that is not on the stage has no drawn routes: each of its connectors counts, and no colour hangs on a length. */
const NOT_DRAWN = { get: () => ({ length: 1 }) }

/** What was reckoned for the diagrams above, kept while they and the settings are the same objects: a drag inside changes neither. */
let kept: { trail: readonly DiagramFrame[]; settings: ArchDocument['settings']; arrives: Arrivals } | null = null

/**
 * The colours that come in from outside at each starting point of the open diagram, and the shape each is
 * from, in the order in which the block of the diagram above lists them. `wayIn` says where a connector of the
 * diagram above comes in: the stage's own answer, the shape its rim arrow is tied to. Empty where no diagram
 * is above the open one.
 */
export function comingIn(doc: ArchDocument, wayIn: WayIn): ReadonlyMap<ID, readonly BroughtIn[]> {
  const trail = trailOf(doc)
  if (trail.length === 0) return NOTHING
  if (kept?.trail !== trail || kept.settings !== doc.settings) kept = { trail, settings: doc.settings, arrives: arrivesThrough(doc, trail) }
  return landed(kept.arrives, wayIn)
}

/** What comes in at any starting point of a graph, each once, in the order of the block of the diagram above. */
export function allComingIn(graph: Pick<FlowTopology, 'comesIn'>): BroughtIn[] {
  const all = new Map<number, BroughtIn>()
  for (const list of graph.comesIn?.values() ?? []) for (const one of list) all.set(one.place, one)
  return [...all.values()].sort((a, b) => a.place - b.place)
}

/**
 * What arrives at the shape of the last diagram of a trail, from the root down. A diagram further up has no
 * rim on the stage, so a connector there comes in only at the shape that its end says.
 */
function arrivesThrough(doc: ArchDocument, trail: readonly DiagramFrame[]): Arrivals {
  let arrives: Arrivals = []
  trail.forEach((frame, level) => {
    const above = trail[level - 1]
    const comesIn = above ? landed(arrives, (edge) => insideShape(doc, above, edge.target)?.id ?? null) : NOTHING
    arrives = arriving(buildTopology({ ...doc, ...contentOf(frame) }, NOT_DRAWN, undefined, comesIn), frame)
  })
  return arrives
}

/** What arrives, by the shape at which it comes in: each once, in the order of the block of the diagram above. */
function landed(arrives: Arrivals, wayIn: WayIn): Map<ID, BroughtIn[]> {
  const at = new Map<ID, Set<BroughtIn>>()
  for (const { edge, brings } of arrives) {
    const shape = brings.length > 0 ? wayIn(edge) : null
    if (shape === null) continue
    const there = at.get(shape) ?? new Set<BroughtIn>()
    at.set(shape, there)
    for (const one of brings) there.add(one)
  }
  return new Map([...at].map(([shape, there]) => [shape, [...there].sort((a, b) => a.place - b.place)]))
}

/** Whether what arrives at a shape leaves it again: not at an end point. */
const passesOn = (node: FlowNode): boolean => node.role !== 'sink' && node.out.length > 0

/**
 * The lines of the block of a diagram as it plays, in their order: the shapes marked by hand, what comes in
 * from outside, the starting points that Auto colours. `of` says which lines a shape gives what leaves it.
 */
function blockLines(graph: FlowTopology, frame: DiagramFrame): { lines: BroughtIn[]; of: Map<ID, readonly BroughtIn[]> } {
  const lines: BroughtIn[] = []
  const of = new Map<ID, readonly BroughtIn[]>()
  const line = (color: Color, from: string): BroughtIn => {
    const one = { color, from, place: lines.length }
    lines.push(one)
    return one
  }
  const own = (id: ID, color: Color): void => {
    of.set(id, [line(color, frame.nodes[id]?.label ?? '')])
  }
  for (const node of graph.nodes.values()) if (node.mark !== null) own(node.id, node.mark)
  const handedOn = new Map(allComingIn(graph).map((one) => [one, line(one.color, one.from)]))
  for (const [id, list] of graph.comesIn ?? []) of.set(id, list.map((one) => handedOn.get(one)!))
  for (const id of graph.sources) {
    const { auto } = graph.nodes.get(id)!
    if (auto !== null) own(id, auto)
  }
  return { lines, of }
}

/** The marked shapes whose mark a dot wears: one that data starts at, and one that a dot reaches with no mark. */
function marksWorn(graph: FlowTopology): Set<ID> {
  const worn = new Set<ID>()
  const reached = new Set<ID>(graph.sources)
  const next = [...graph.sources]
  for (let id = next.pop(); id !== undefined; id = next.pop()) {
    const node = graph.nodes.get(id)!
    if (node.mark !== null) {
      worn.add(id)
      continue
    }
    for (const edgeId of node.out) {
      const to = graph.nodes.get(graph.edges.get(edgeId)!.to)!
      if (reached.has(to.id)) continue
      reached.add(to.id)
      if (to.mark !== null || passesOn(to)) next.push(to.id)
    }
  }
  return worn
}

/**
 * What a dot can wear as it arrives on each connector that ends at the shape a person came through
 * (`frame.viaNodeId`), by the engine's own order (`colourOn`): the mark of the first marked shape it left, else
 * the colour of the starting point it left first, and nothing where it would arrive in its connector's colour.
 *
 * Walked backwards from the connector, once for each shape such a connector leaves. A shape is passed in one
 * of two states: `plain` while no marked shape lies between it and the connector, so that a starting point
 * found there brings its colours, and marked, where only a mark further back still shows.
 */
function arriving(graph: FlowTopology, frame: DiagramFrame): Arrivals {
  const { lines, of } = blockLines(graph, frame)
  if (lines.length === 0) return []
  const worn = marksWorn(graph)
  const walked = new Map<string, readonly BroughtIn[]>()

  const walk = (from: ID, plainStart: boolean): readonly BroughtIn[] => {
    const found = new Set<BroughtIn>()
    const plainSeen = new Set<ID>()
    const markedSeen = new Set<ID>()
    const next: Array<[ID, boolean]> = [[from, plainStart]]
    for (let step = next.pop(); step !== undefined; step = next.pop()) {
      const [id, plain] = step
      // A walk in the plain state finds every mark further back too: a shape it has passed is not passed again.
      if (plainSeen.has(id) || (!plain && markedSeen.has(id))) continue
      ;(plain ? plainSeen : markedSeen).add(id)
      const node = graph.nodes.get(id)!
      const marked = node.mark !== null
      if (marked ? worn.has(id) : plain) for (const one of of.get(id) ?? []) found.add(one)
      for (const edgeId of node.in) {
        const back = graph.nodes.get(graph.edges.get(edgeId)!.from)!
        if (back.role !== 'sink') next.push([back.id, plain && !marked])
      }
    }
    return [...found].sort((a, b) => a.place - b.place)
  }

  const arrives: Array<{ edge: EdgeItem; brings: readonly BroughtIn[] }> = []
  for (const edgeId of graph.nodes.get(frame.viaNodeId)?.in ?? []) {
    const { from, ownColor } = graph.edges.get(edgeId)!
    const key = `${ownColor ? 'own' : 'plain'} ${from}`
    const brings = walked.get(key) ?? walk(from, !ownColor)
    walked.set(key, brings)
    arrives.push({ edge: frame.edges[edgeId], brings })
  }
  return arrives
}
