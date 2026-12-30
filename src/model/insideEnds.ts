import { subDiagramsOf, trailOf } from './diagrams'
import type { ArchDocument, DiagramContent, EdgeEnd, EdgeItem, ID, NodeItem } from './types'

/**
 * The shape inside that an end of a connector says (`EdgeEnd.inside`): which shape it names, which ends must
 * let go of what they said, and which did. Pure.
 *
 * An end may say a shape of the diagram that the end's shape opens, one level deep: the way in on a `target`,
 * the way out on a `source`. It is the first reference from one diagram into another that a connector holds,
 * so what an edit takes away in one diagram can leave an end of another diagram saying a shape that is not
 * there. Every reader takes such an end for one that says nothing; the store lets go of it in the same undo
 * step (`withoutLostInsides`) and the person is told (`lostInsides`), since a run changes with it.
 */

type Content = Pick<DiagramContent, 'nodes' | 'edges' | 'loops'>

/** One end of one connector of one diagram of a document. */
export interface EndAt {
  /** The diagram the connector is in: null for the main diagram. */
  diagram: ID | null
  edge: ID
  end: 'source' | 'target'
  /** The shape the end is at: the one with the diagram inside. */
  shape: ID
}

/**
 * Every diagram of a document as it stands, each once, with its id (null: the main diagram): the open one,
 * the ones above it, and the ones that are closed. The entries of `diagrams` for the open diagram and the ones
 * above it are out of date until they are closed, and are passed over.
 */
export function liveDiagrams(doc: ArchDocument): Array<{ id: ID | null; content: DiagramContent }> {
  const out: Array<{ id: ID | null; content: DiagramContent }> = [{ id: doc.openDiagramId ?? null, content: doc }]
  const live = new Set<ID | null>([doc.openDiagramId ?? null])
  for (const frame of trailOf(doc)) {
    out.push({ id: frame.diagramId, content: frame })
    live.add(frame.diagramId)
  }
  for (const sub of Object.values(subDiagramsOf(doc))) if (!live.has(sub.id)) out.push({ id: sub.id, content: sub })
  return out
}

/** The shapes of one diagram of a document as it stands, by the diagram's id. */
function shapesOf(doc: ArchDocument, diagram: ID): Record<ID, NodeItem> | undefined {
  if (doc.openDiagramId === diagram) return doc.nodes
  const frame = trailOf(doc).find((one) => one.diagramId === diagram)
  return frame ? frame.nodes : subDiagramsOf(doc)[diagram]?.nodes
}

/**
 * The shape an end says: a shape of the diagram that the end's shape opens. Undefined where the end says none,
 * where its shape is not in `content` or opens no diagram, and where that diagram has no such shape.
 */
export function insideShape(doc: ArchDocument, content: Pick<DiagramContent, 'nodes'>, end: EdgeEnd): NodeItem | undefined {
  if (end.inside === undefined) return undefined
  const opens = content.nodes[end.nodeId]?.explodesTo
  if (!opens) return undefined
  const shapes = shapesOf(doc, opens)
  return shapes && Object.hasOwn(shapes, end.inside) ? shapes[end.inside] : undefined
}

/**
 * Where a way stands while nobody has said a shape, as the diagram's own connectors tell it: of `shapes`, those
 * that no connector of the diagram comes into (a way `in` begins there) or that none leaves (a way `out` ends
 * there). A connector from a shape to itself, or with an end at a shape that is not there, tells nothing. Where
 * no shape is such a one (a ring), every shape handed in: whoever asks chooses among them as among several.
 */
export function endShapes(content: Content, way: 'in' | 'out', shapes: readonly NodeItem[]): NodeItem[] {
  const taken = new Set<ID>()
  for (const edge of Object.values(content.edges)) {
    const from = edge.source.nodeId
    const to = edge.target.nodeId
    if (from === to || !Object.hasOwn(content.nodes, from) || !Object.hasOwn(content.nodes, to)) continue
    taken.add(way === 'in' ? to : from)
  }
  const open = shapes.filter((shape) => !taken.has(shape.id))
  return open.length > 0 ? open : [...shapes]
}

/** Whether an edit can have left an end saying a shape that is not there: a shape or a diagram left, a shape opens another diagram or none, or a connector came that says one. */
function mayHaveLost(prev: ArchDocument, next: ArchDocument): boolean {
  if (prev.diagrams !== next.diagrams || prev.trail !== next.trail || (prev.openDiagramId ?? null) !== (next.openDiagramId ?? null)) return true
  if (prev.nodes !== next.nodes) {
    for (const node of Object.values(prev.nodes)) {
      const now = next.nodes[node.id]
      if (!now || now.explodesTo !== node.explodesTo) return true
    }
  }
  if (prev.edges !== next.edges) {
    for (const edge of Object.values(next.edges)) {
      if (!prev.edges[edge.id] && (edge.source.inside !== undefined || edge.target.inside !== undefined)) return true
    }
  }
  return false
}

/** The connectors of a diagram with every `inside` taken off that names no shape; null when none had to go. */
function tidied(doc: ArchDocument, content: Content): Record<ID, EdgeItem> | null {
  let edges: Record<ID, EdgeItem> | null = null
  for (const edge of Object.values(content.edges)) {
    let fixed: EdgeItem | null = null
    for (const end of ['source', 'target'] as const) {
      const at: EdgeEnd = edge[end]
      if (at.inside === undefined || insideShape(doc, content, at)) continue
      const rest: EdgeEnd = { ...at }
      delete rest.inside
      delete rest.insideAt
      fixed = { ...(fixed ?? edge), [end]: rest }
    }
    if (!fixed) continue
    edges ??= { ...content.edges }
    edges[edge.id] = fixed
  }
  return edges
}

/**
 * The document after an edit, with every end let go that no longer says a shape of the diagram its shape
 * opens: after a shape inside was deleted (or its layer), a shape lost its diagram or was pointed at another,
 * a diagram left the document, or a connector came by a paste without the diagram its end names. Every
 * diagram is read: the open one, the ones above it, the closed ones. `next` itself when nothing had to go, and
 * nothing is read at all when the edit took no shape and no diagram away, changed no shape's diagram and
 * brought no connector that says a shape. Changes nothing in place.
 */
export function withoutLostInsides(prev: ArchDocument, next: ArchDocument): ArchDocument {
  if (next === prev || next.id !== prev.id || !mayHaveLost(prev, next)) return next
  let out = next
  const open = tidied(next, next)
  if (open) out = { ...out, edges: open }
  const trail = trailOf(next)
  const frames = trail.map((frame) => {
    const edges = tidied(next, frame)
    return edges ? { ...frame, edges } : frame
  })
  if (frames.some((frame, index) => frame !== trail[index])) out = { ...out, trail: frames }
  const stale = new Set<ID | null>([next.openDiagramId ?? null, ...trail.map((frame) => frame.diagramId)])
  let diagrams = next.diagrams
  for (const sub of Object.values(next.diagrams ?? {})) {
    if (stale.has(sub.id)) continue
    const edges = tidied(next, sub)
    if (edges) diagrams = { ...diagrams, [sub.id]: { ...sub, edges } }
  }
  if (diagrams !== next.diagrams) out = { ...out, diagrams }
  return out
}

/**
 * The ends that lost what they said between two states of a document: an end that said a shape inside, says
 * nothing now, is still at the same shape, and whose shape inside is no longer there (gone, or no longer in
 * the diagram that shape opens). Not an end that was given another shape, nor one a person took the way off.
 */
export function lostInsides(before: ArchDocument, after: ArchDocument): EndAt[] {
  if (before === after || before.id !== after.id) return []
  // An end lives in a connector: where no diagram's connectors changed (a shape was moved), nothing was lost.
  if (before.edges === after.edges && before.trail === after.trail && before.diagrams === after.diagrams) return []
  const now = new Map(liveDiagrams(after).map((one) => [one.id, one.content]))
  const out: EndAt[] = []
  for (const { id, content } of liveDiagrams(before)) {
    const later = now.get(id)
    if (!later || later.edges === content.edges) continue
    for (const edge of Object.values(content.edges)) {
      const next = later.edges[edge.id]
      if (!next || next === edge) continue
      for (const end of ['source', 'target'] as const) {
        const was = edge[end]
        const is = next[end]
        if (was.inside === undefined || is.inside !== undefined || is.nodeId !== was.nodeId) continue
        if (insideShape(after, later, { ...is, inside: was.inside })) continue
        out.push({ diagram: id, edge: edge.id, end, shape: was.nodeId })
      }
    }
  }
  return out
}
