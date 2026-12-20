import { decisionsOf } from '../../model/decisions'
import type { ArchDocument } from '../../model/types'
import { bare, inQuotes, sectionsRead } from './namesApart'
import { SECTIONS } from './sections'
import { tellingOf } from './telling'
import type { Telling } from './telling'
import type { DesignDocument, DocBlock, DocSection, DocumentHolds, DocumentTold, SectionId } from './types'

/** The names of the shapes a block tells nothing more of, a shape's own block looked into. */
function quietIn(block: DocBlock): number {
  if (block.block === 'others') return block.names.length
  return block.block === 'together' ? block.blocks.reduce((sum, inner) => sum + quietIn(inner), 0) : 0
}

/** What the document holds and lacks, counted from the drawing as it was read and from the sections as they were written. */
function holdsOf({ doc, inside, graph, findings }: Telling, sections: readonly DocSection[]): DocumentHolds {
  return {
    shapes: Object.keys(doc.nodes).length,
    layers: doc.layers.length,
    shapesInside: inside.reduce((sum, { diagram }) => sum + Object.keys(diagram.nodes).length, 0),
    diagramsInside: inside.length,
    decisions: decisionsOf(doc).length,
    toFix: graph ? findings.filter((finding) => finding.level !== 'hint').length : null,
    quiet: sections.reduce((sum, section) => sum + section.blocks.reduce((within, block) => within + quietIn(block), 0), 0),
  }
}

/**
 * THE ONE FUNCTION: the design document of a drawing, as data. Pure: the same drawing and the same `made` give
 * the same document, in the page, on a server and by every door. It reads the drawing once, runs each scenario
 * by the doors' own run (the load where it has one, else its one piece of work; no what-if; its own seed) and
 * writes the sections that have something to say, in the document's order. A section with nothing under it is
 * left out. It never throws because a run was refused: the scenario then says the engine's sentence. On a
 * drawing with phases it says which phase it is of, and runs each scenario as the roadmap runs it (asOf.ts).
 * The sections are written once, each name of the drawing held apart (namesApart.ts), and read twice: bare
 * for the page, in quotes for a text.
 */
export function designDocument(document: ArchDocument, told: DocumentTold): DesignDocument {
  const wanted = new Set<SectionId>(told.sections ?? SECTIONS.map((section) => section.id))
  const telling = tellingOf(document, told, wanted)
  const written = SECTIONS.filter((section) => wanted.has(section.id))
    .map((section) => ({ id: section.id, blocks: section.write(telling) }))
    .filter((section) => section.blocks.length > 0)
  const sections = sectionsRead(written, bare)
  return { name: telling.doc.name, made: told.made, sections, forText: sectionsRead(written, inQuotes), scenariosRun: new Set(telling.runs.filter((run) => run.ran !== undefined).map((run) => run.scenario.id)).size, holds: holdsOf(telling, sections) }
}
