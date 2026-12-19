import { readFactory } from '../../factory/engine/graph'
import { inReadingOrder } from '../../factory/engine/readingOrder'
import type { ConceptGroup } from '../../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../../model/diagrams'
import { resolveNodeFactory } from '../../model/factory'
import type { ArchDocument, DiagramContent, ID, LinkRole, NodeItem } from '../../model/types'
import { nameByWords } from '../../model/nameByWords'
import { pathPart } from './pathPart'
import { groupOf, placeOf } from './places'
import type { Place } from './places'

/**
 * THE READING OF A DRAWING FOR ITS STARTER (docs/scaffold.md, "Every shape once"): the main diagram and each
 * diagram a working shape opens, walked from the main one, each once; every shape that works, in the order its
 * diagram is read, with its one home; and who hands work to whom, read from the factory's graph.
 */

/** A shape that works, with its place in the starter. */
export interface Shape {
  node: NodeItem
  diagram: Diagram
  /** Its name on one line. */
  name: string
  group: ConceptGroup | undefined
  /** The place it has of its own (a folder or a file); null: it is a heading in a page it shares. */
  own: Place | null
  /** The file that is its home: its own, or the page that holds its heading. */
  home: string
}

export interface Diagram {
  /** Null: the main diagram. */
  id: ID | null
  name: string
  content: DiagramContent
  /** Its shapes that work, in reading order. */
  shapes: Shape[]
  /** The working shapes that open it, in the order the walk met them. None for the main diagram. */
  openedBy: Shape[]
  /** The page a diagram inside is written on, once. Empty for the main diagram. */
  page: string
}

/** One connector at a shape: what it is in a run, the outcome that sends work along it, and the shape at its other end. */
export interface Join {
  role: LinkRole
  /** The outcome that sends work this way; empty: any that no other connector asks for. */
  on: string
  /** True: it leaves this shape. */
  out: boolean
  /** The other end where it is a shape that works; else its name alone. */
  other: Shape | string
}

export interface Reading {
  /** The drawing with its main diagram open. */
  doc: ArchDocument
  /** The main diagram first, then each diagram inside in the order the walk met it. */
  diagrams: Diagram[]
  /** Every shape that works, diagram by diagram. */
  shapes: Shape[]
  /** The diagrams the document keeps that the walk did not reach. */
  leftOut: number
  joins: (shape: Shape) => readonly Join[]
  /** The shapes of the main diagram where work starts, as the graph reads them. */
  starts: Shape[]
}

/** The page a folder opens on: the starter's own, and the page of a shape that has a folder. */
export const README = 'README.md'

const INSIDE = 'inside'

/** Gives each name of a folder once: the later of two alike gets "-2", "-3". */
function namer(): (folder: string, part: string) => string {
  const taken = new Set<string>()
  return (folder, part) => {
    let name = part
    for (let n = 2; taken.has(`${folder}/${name}`); n++) name = `${part}-${n}`
    taken.add(`${folder}/${name}`)
    return name
  }
}

/** The walk: every diagram reached from the main one through a working shape, each once, with its working shapes. */
function walk(doc: ArchDocument): Diagram[] {
  const subs = subDiagramsOf(doc)
  const found = new Map<ID, Diagram>()
  const diagrams: Diagram[] = [{ id: null, name: doc.name, content: doc, shapes: [], openedBy: [], page: '' }]
  for (const diagram of diagrams) {
    for (const node of inReadingOrder(diagram.content)) {
      if (resolveNodeFactory(diagram.content, node).role === 'none') continue
      const shape: Shape = { node, diagram, name: nameByWords(node), group: groupOf(node), own: null, home: '' }
      diagram.shapes.push(shape)
      const id = node.explodesTo
      if (id === undefined || !Object.hasOwn(subs, id)) continue
      let inner = found.get(id)
      if (!inner) {
        inner = { id, name: subs[id].name, content: subs[id], shapes: [], openedBy: [], page: '' }
        found.set(id, inner)
        diagrams.push(inner)
      }
      inner.openedBy.push(shape)
    }
  }
  return diagrams
}

/** Gives every diagram inside its page and every shape its home. An agent and a harness have a folder wherever they stand. */
function place(diagrams: readonly Diagram[]): void {
  const unique = namer()
  const named = (shape: Shape, folder: string): string => unique(folder, pathPart(shape.node.label, pathPart(shape.node.concept ?? '', 'shape')))
  for (const diagram of diagrams) {
    if (diagram.id !== null) diagram.page = `${INSIDE}/${unique(INSIDE, pathPart(diagram.name, 'diagram'))}.md`
    for (const shape of diagram.shapes) {
      const at = placeOf(shape.node)
      if (at.form === 'folder') {
        shape.own = at
        shape.home = `${at.at}/${named(shape, at.at)}/${README}`
      } else if (diagram.id !== null) shape.home = diagram.page
      else if (at.form === 'file') {
        shape.own = at
        shape.home = `${at.at}/${named(shape, at.at)}.md`
      } else shape.home = at.at
    }
  }
}

const keyOf = (diagram: ID | null, node: ID): string => `${diagram ?? ''}\n${node}`

/** The connectors at each shape, each connector of a diagram once however many shapes open that diagram. */
function joinsOf(doc: ArchDocument, diagrams: readonly Diagram[], shapes: ReadonlyMap<string, Shape>): { joins: Map<Shape, Join[]>; starts: Shape[] } {
  const graph = readFactory(doc)
  const byId = new Map(diagrams.map((diagram) => [diagram.id, diagram]))
  const joins = new Map<Shape, Join[]>()
  const seen = new Set<string>()
  const end = (diagram: Diagram, node: ID): Shape | string | undefined => shapes.get(keyOf(diagram.id, node)) ?? (Object.hasOwn(diagram.content.nodes, node) ? nameByWords(diagram.content.nodes[node]) : undefined)
  for (const link of graph.links.values()) {
    const diagram = byId.get(link.diagram)
    const from = graph.stations.get(link.from)
    const to = graph.stations.get(link.to)
    if (!diagram || !from || !to || seen.has(keyOf(link.diagram, link.edgeId))) continue
    seen.add(keyOf(link.diagram, link.edgeId))
    const ends = [end(diagram, from.nodeId), end(diagram, to.nodeId)]
    ends.forEach((here, index) => {
      const other = ends[1 - index]
      if (typeof here !== 'object' || other === undefined) return
      joins.set(here, [...(joins.get(here) ?? []), { role: link.role, on: link.on, out: index === 0, other }])
    })
  }
  const starts = graph.entries.flatMap((id) => {
    const station = graph.stations.get(id)
    return (station && shapes.get(keyOf(station.diagram, station.nodeId))) ?? []
  })
  return { joins, starts }
}

const NO_JOINS: readonly Join[] = []

/** Reads a drawing for its starter. It never throws on a drawing. */
export function readDrawing(document: ArchDocument): Reading {
  const doc = flattenToRoot(document)
  const diagrams = walk(doc)
  place(diagrams)
  const shapes = diagrams.flatMap((diagram) => diagram.shapes)
  const { joins, starts } = joinsOf(doc, diagrams, new Map(shapes.map((shape) => [keyOf(shape.diagram.id, shape.node.id), shape])))
  return { doc, diagrams, shapes, leftOut: Object.keys(subDiagramsOf(doc)).length - (diagrams.length - 1), joins: (shape) => joins.get(shape) ?? NO_JOINS, starts }
}
