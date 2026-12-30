import { settingsInside } from './backgroundOf'
import { createFirstLayer } from './defaults'
import { newId } from './ids'
import { cutTo } from './line'
import { sankeysCarried } from './sankey'
import { asDrawn } from './stageGaps'
import type { ArchDocument, DiagramContent, DiagramFrame, ID, NodeItem, SubDiagram } from './types'
import { LIMITS } from './fileLimits'

/**
 * Sub-diagrams ("exploding" a shape into a diagram of its own). Pure helpers; the store actions that use them
 * live in store/docStore.ts. Read the comment on `ArchDocument` in types.ts first: the top-level content of a
 * document is always the diagram that is open, and `trail` holds the diagrams underneath it.
 */

const NO_DIAGRAMS: Readonly<Record<ID, SubDiagram>> = Object.freeze({})
const NO_TRAIL: readonly DiagramFrame[] = Object.freeze([])

/** The document's sub-diagrams (never undefined). The entry of the open one is out of date while it is open. */
export function subDiagramsOf(doc: ArchDocument): Readonly<Record<ID, SubDiagram>> {
  return doc.diagrams ?? NO_DIAGRAMS
}

/** The diagrams underneath the open one, the root first (never undefined; empty at the root). */
export function trailOf(doc: ArchDocument): readonly DiagramFrame[] {
  return doc.trail ?? NO_TRAIL
}

/** True while a sub-diagram is open on the stage. */
export function isInsideSubDiagram(doc: ArchDocument): boolean {
  return !!doc.openDiagramId
}

/** How many levels below the root the open diagram is (0 at the root). */
export function diagramDepth(doc: ArchDocument): number {
  return trailOf(doc).length
}

/**
 * Just the content fields of a diagram, sharing the same objects (no copying). `loops` and `sankeys` are always
 * among them, also when the diagram has none: laid over another diagram's content it must take that diagram's
 * loops and Sankeys away.
 */
export function contentOf(d: DiagramContent): DiagramContent {
  return { layers: d.layers, groundLayerId: d.groundLayerId, nodes: d.nodes, edges: d.edges, loops: d.loops, ...sankeysCarried(d), views: d.views }
}

/** A new, empty sub-diagram with a single layer. */
export function newSubDiagram(name: string, id: ID = newId('g')): SubDiagram {
  const layer = createFirstLayer()
  return { id, name: name.trim() || 'Diagram', layers: [layer], groundLayerId: layer.id, nodes: {}, edges: {}, views: [] }
}

/** A good default name for the diagram inside a shape: its label on one line, or its kind. */
export function subDiagramNameFor(node: NodeItem): string {
  const label = node.label.replace(/\s+/g, ' ').trim()
  return label ? cutTo(`Inside ${label}`, LIMITS.name).trimEnd() : 'Inside this shape'
}

export interface Crumb {
  /** null for the root diagram. */
  diagramId: ID | null
  name: string
}

/** The path from the root to the open diagram, root first, open diagram last. One entry at the root. */
export function breadcrumbs(doc: ArchDocument): Crumb[] {
  const diagrams = subDiagramsOf(doc)
  const nameOf = (id: ID | null): string => (id === null ? doc.name : (diagrams[id]?.name ?? 'Diagram'))
  const crumbs: Crumb[] = trailOf(doc).map((frame) => ({ diagramId: frame.diagramId, name: nameOf(frame.diagramId) }))
  const open = doc.openDiagramId ?? null
  crumbs.push({ diagramId: open, name: nameOf(open) })
  return crumbs
}

/** Name of the diagram that is open on the stage (the document's name at the root). */
export function openDiagramName(doc: ArchDocument): string {
  const crumbs = breadcrumbs(doc)
  return crumbs[crumbs.length - 1].name
}

/**
 * The name of the shape whose diagram is open, which the trail of open diagrams has. Of a shape that has no name
 * it is the open diagram's own name, without its first word where that is `inside`, the word that is said before
 * the name, so that the word is said once. Undefined on the whole drawing. `drawnOf` answers the shape as the
 * stage draws it, where it may have another name; without it the name is the document's.
 */
export function openShapeNameAfter(doc: ArchDocument, inside: string, drawnOf: (shape: NodeItem) => NodeItem = (shape) => shape): string | undefined {
  const under = trailOf(doc)
  const above = under[under.length - 1]
  if (!isInsideSubDiagram(doc) || above === undefined) return undefined
  const via = above.nodes[above.viaNodeId]
  const shape = via && drawnOf(via).label.replace(/\s+/g, ' ').trim()
  if (shape) return shape
  const own = openDiagramName(doc)
  return own.startsWith(`${inside} `) ? own.slice(inside.length + 1) : own
}

/**
 * True when the shape can be exploded right now: it links to an existing sub-diagram which is not already open
 * somewhere on the trail (a diagram cannot be opened inside itself).
 */
export function canEnter(doc: ArchDocument, nodeId: ID): boolean {
  const target = doc.nodes[nodeId]?.explodesTo
  if (!target || !subDiagramsOf(doc)[target]) return false
  if (doc.openDiagramId === target) return false
  return !trailOf(doc).some((frame) => frame.diagramId === target)
}

/**
 * The document with the root diagram open: what gets written to files and what a fresh load starts from.
 * The open sub-diagram's live content is stored back into `diagrams`, the root content returns to the top level,
 * and the navigation fields are cleared. Returns the same object when the root is already open; a document that
 * it makes carries no room under layers, which was the open diagram's.
 */
export function flattenToRoot(doc: ArchDocument): ArchDocument {
  const trail = trailOf(doc)
  if (!doc.openDiagramId && trail.length === 0) return doc
  const diagrams: Record<ID, SubDiagram> = { ...subDiagramsOf(doc) }
  // Walk up the trail, storing each level's live content back where it belongs.
  let live: DiagramContent = contentOf(doc)
  let liveId: ID | null = doc.openDiagramId ?? null
  for (let i = trail.length - 1; i >= 0; i--) {
    if (liveId !== null && diagrams[liveId]) diagrams[liveId] = { ...diagrams[liveId], ...live }
    live = contentOf(trail[i])
    liveId = trail[i].diagramId
  }
  const { trail: _trail, openDiagramId: _open, ...rest } = asDrawn(doc)
  const out: ArchDocument = { ...rest, ...live }
  if (Object.keys(diagrams).length > 0) out.diagrams = diagrams
  else delete out.diagrams
  return out
}

/**
 * A stand-alone document that shows one sub-diagram as if it were the root (for exporters and thumbnails).
 * Uses the live content when that sub-diagram is the open one, and never carries the room under layers of the
 * diagram on the stage. A colour that the sub-diagram is drawn on alone is the background of the document that
 * is made. Null when the id is unknown.
 */
export function diagramAsDocument(doc: ArchDocument, diagramId: ID): ArchDocument | null {
  const flat = flattenToRoot(doc)
  // An id may be any word: the drawing's own entries alone are asked.
  const sub = Object.hasOwn(subDiagramsOf(flat), diagramId) ? subDiagramsOf(flat)[diagramId] : undefined
  if (!sub) return null
  return { ...asDrawn(flat), ...contentOf(sub), settings: settingsInside(flat.settings, sub), id: sub.id, name: sub.name }
}

/**
 * A shape among all that a document holds, as one word: its id for a shape of the main diagram, and for one of a
 * diagram inside a shape the id of that diagram, "/" and its own. Two levels may give their shapes the same id,
 * and no id holds a "/".
 */
export type Spot = string

export const spotOf = (diagramId: ID | null, nodeId: ID): Spot => (diagramId === null ? nodeId : `${diagramId}/${nodeId}`)

/** The word that names the main diagram wherever an agent names a diagram. */
export const ROOT_DIAGRAM = 'root'

/** The diagram and the id that a spot says. */
export function spotSaid(spot: Spot): { diagramId: ID | null; nodeId: ID } {
  const cut = spot.indexOf('/')
  return cut < 0 ? { diagramId: null, nodeId: spot } : { diagramId: spot.slice(0, cut), nodeId: spot.slice(cut + 1) }
}

export interface PlacedNode {
  /** The diagram the shape lives in: null for the root. */
  diagramId: ID | null
  node: NodeItem
}

/** Every shape in the document: the root's and every sub-diagram's. */
export function allNodes(doc: ArchDocument): PlacedNode[] {
  const flat = flattenToRoot(doc)
  const out: PlacedNode[] = Object.values(flat.nodes).map((node) => ({ diagramId: null, node }))
  for (const sub of Object.values(subDiagramsOf(flat))) {
    for (const node of Object.values(sub.nodes)) out.push({ diagramId: sub.id, node })
  }
  return out
}

/** How many shapes anywhere in the document explode into the given sub-diagram. */
export function countLinks(doc: ArchDocument, diagramId: ID): number {
  return allNodes(doc).filter((p) => p.node.explodesTo === diagramId).length
}

/** What "the same" means when a shape's diagram is applied to similar shapes. */
export type SimilarBy = 'type' | 'shape' | 'text' | 'colour'

function sameText(a: string, b: string): boolean {
  return a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Other shapes in the OPEN diagram that are "the same" as the given one:
 * - type:   created from the same concept (falls back to the same shape kind when it has no concept)
 * - shape:  the same shape kind
 * - text:   the same label, ignoring case and spacing (never matches an empty label)
 * - colour: the same fill colour
 */
export function similarNodes(doc: ArchDocument, node: NodeItem, by: SimilarBy): NodeItem[] {
  const others = Object.values(doc.nodes).filter((n) => n.id !== node.id)
  switch (by) {
    case 'type':
      return node.concept ? others.filter((n) => n.concept === node.concept) : others.filter((n) => !n.concept && n.kind === node.kind)
    case 'shape':
      return others.filter((n) => n.kind === node.kind)
    case 'text':
      return node.label.trim() ? others.filter((n) => sameText(n.label, node.label)) : []
    case 'colour':
      return others.filter((n) => n.style.fill.toLowerCase() === node.style.fill.toLowerCase())
  }
}

/**
 * The diagrams a person can reach, by id: the open one and the ones underneath it, and every diagram that a
 * shape of a diagram a person can reach opens. A diagram the document keeps after the last shape that opened
 * it was deleted or cut is not among them, and neither is one that only its shapes open.
 */
export function openedDiagrams(doc: ArchDocument): Set<ID> {
  const trail = trailOf(doc)
  const subs = subDiagramsOf(doc)
  const opened = new Set<ID>([doc.openDiagramId, ...trail.map((frame) => frame.diagramId)].filter((id) => typeof id === 'string'))
  // The entries of the open diagram and of the ones underneath it are out of date: their shapes are the document's and the trail's.
  const unread: Array<Record<ID, NodeItem>> = [doc.nodes, ...trail.map((frame) => frame.nodes)]
  for (let nodes = unread.pop(); nodes; nodes = unread.pop()) {
    for (const { explodesTo } of Object.values(nodes)) {
      if (explodesTo === undefined || opened.has(explodesTo) || !Object.hasOwn(subs, explodesTo)) continue
      opened.add(explodesTo)
      unread.push(subs[explodesTo].nodes)
    }
  }
  return opened
}
