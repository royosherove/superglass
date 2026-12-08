import { diagramAsDocument, flattenToRoot } from '../../model/diagrams'
import type { ArchDocument, ID } from '../../model/types'
import { insideTitle } from './deck'
import type { FlatDiagram, FlatLayer } from './types'

/**
 * The diagrams a paged export (PowerPoint, PDF) shows: the one that is open, then every sub-diagram a reader
 * can get to from it by following shapes that have a diagram inside.
 */

export interface DiagramSection {
  /** The sub-diagram's id; null for the root diagram. */
  diagramId: ID | null
  /** The diagram's own name. */
  name: string
  /** Title of the section's pages: the name for the first section, "Inside: <name>" for the others. */
  title: string
  /** The diagram as a stand-alone document. */
  doc: ArchDocument
  flat: FlatDiagram
  /** The section this diagram was first reached from: where "Back" leads. Null for the first section. */
  parent: DiagramSection | null
}

/**
 * The open diagram first, then every sub-diagram reachable from it through the shapes that are drawn, breadth
 * first, each once (several shapes may share a diagram, and diagrams may point back at each other).
 * A sub-diagram in which nothing is drawn (a shape that was looked into and left as it was) gets no section:
 * its shape keeps its mark and leads nowhere. With `includeSubDiagrams` off there is only the first.
 *
 * `flatOf` draws one diagram; `main` tells it which is the open one (the caller's layer choice applies there).
 */
export function collectSections(
  doc: ArchDocument,
  title: string,
  flatOf: (diagram: ArchDocument, main: boolean) => FlatDiagram,
  includeSubDiagrams: boolean,
): DiagramSection[] {
  const first: DiagramSection = { diagramId: doc.openDiagramId ?? null, name: title, title, doc, flat: flatOf(doc, true), parent: null }
  const sections = [first]
  if (!includeSubDiagrams) return sections
  // The sub-diagrams as they are now: while one is open its stored copy is stale, and this puts it back.
  const whole = flattenToRoot(doc)
  const seen = new Set<ID | null>([first.diagramId])
  // The list grows while it is walked, which is what makes the order breadth first.
  for (let i = 0; i < sections.length; i++) {
    const from = sections[i]
    for (const layer of from.flat.layers) {
      for (const shape of layer.shapes) {
        const id = shape.inside?.diagramId
        if (!id || seen.has(id)) continue
        seen.add(id)
        const diagram = diagramAsDocument(whole, id)
        if (!diagram) continue
        const flat = flatOf(diagram, false)
        if (isEmptyDiagram(flat)) continue
        sections.push({ diagramId: id, name: flat.name, title: insideTitle(flat.name), doc: diagram, flat, parent: from })
      }
    }
  }
  return sections
}

/** True when a diagram draws no shapes at all (and so no connectors either). */
export function isEmptyDiagram(flat: FlatDiagram): boolean {
  return flat.layers.every((layer) => layer.shapes.length === 0)
}

/**
 * The layers of a diagram that get a page of their own, bottom to top: those with something on them, when
 * there are several and pages per layer are wanted. (A page for a layer with nothing on it, or for the only
 * layer that has anything, would say nothing the page of the whole diagram does not.)
 */
export function layerPages(flat: FlatDiagram, perLayer: boolean): FlatLayer[] {
  if (!perLayer) return []
  const drawn = flat.layers.filter((layer) => layer.shapes.length > 0)
  return drawn.length > 1 ? drawn : []
}

/** How many pages a section takes: the whole diagram, then one per layer (see `layerPages`). */
export function sectionPageCount(section: DiagramSection, perLayer: boolean): number {
  return 1 + layerPages(section.flat, perLayer).length
}

/**
 * The page (or slide) number each section starts on, counting from 1, when `before` pages come before the
 * first section. Links have to know this before the pages they point at exist. `pages` says how many pages a
 * section takes, for an export that lays its sections out in a way of its own; `true` / `false` mean the
 * usual pages with and without one per layer.
 */
export function sectionStarts(
  sections: readonly DiagramSection[],
  pages: boolean | ((section: DiagramSection) => number),
  before: number,
): Map<DiagramSection, number> {
  const count = typeof pages === 'function' ? pages : (section: DiagramSection) => sectionPageCount(section, pages)
  const starts = new Map<DiagramSection, number>()
  let next = before + 1
  for (const section of sections) {
    starts.set(section, next)
    next += count(section)
  }
  return starts
}

/** Where a shape with a diagram inside leads: the first page of that diagram's section, by diagram id. */
export function linkTargets(starts: ReadonlyMap<DiagramSection, number>): Map<ID, number> {
  const targets = new Map<ID, number>()
  for (const [section, page] of starts) if (section.diagramId !== null) targets.set(section.diagramId, page)
  return targets
}
