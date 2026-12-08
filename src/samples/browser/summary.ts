import { subDiagramsOf } from '../../model/diagrams'
import type { ArchDocument } from '../../model/types'

/** What a card in the examples browser says about the size of a diagram. */
export interface DiagramSummary {
  layers: number
  shapes: number
  connectors: number
  /** Diagrams that shapes of this one explode into (at any depth). */
  diagrams: number
}

/** Counts what is in the diagram on top; the diagrams inside it are only counted, not added in. */
export function summarize(doc: ArchDocument): DiagramSummary {
  return {
    layers: doc.layers.length,
    shapes: Object.keys(doc.nodes).length,
    connectors: Object.keys(doc.edges).length,
    diagrams: Object.keys(subDiagramsOf(doc)).length,
  }
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/** "3 layers, 25 shapes", and ", 3 diagrams inside" when shapes explode into diagrams of their own. */
export function summaryText(summary: DiagramSummary): string {
  const size = `${count(summary.layers, 'layer', 'layers')}, ${count(summary.shapes, 'shape', 'shapes')}`
  return summary.diagrams > 0 ? `${size}, ${count(summary.diagrams, 'diagram', 'diagrams')} inside` : size
}
