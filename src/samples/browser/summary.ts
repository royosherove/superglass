import { subDiagramsOf } from '../../model/diagrams'
import { phasesOf } from '../../model/phases'
import type { ArchDocument } from '../../model/types'

/** What a card in the examples browser says about the size of a diagram. */
export interface DiagramSummary {
  /** The drawing's phases: 0 where it has none. */
  phases: number
  layers: number
  shapes: number
  connectors: number
  /** Diagrams that shapes of this one explode into (at any depth). */
  diagrams: number
}

/** Counts what is in the diagram on top; the diagrams inside it are only counted, not added in. */
export function summarize(doc: ArchDocument): DiagramSummary {
  return {
    phases: phasesOf(doc).length,
    layers: doc.layers.length,
    shapes: Object.keys(doc.nodes).length,
    connectors: Object.keys(doc.edges).length,
    diagrams: Object.keys(subDiagramsOf(doc)).length,
  }
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * "3 layers, 25 shapes", and ", 3 diagrams inside" when shapes explode into diagrams of their own. A drawing
 * with phases says them first, "3 phases, 1 layer, 7 shapes": stepping through it will show something.
 */
export function summaryText(summary: DiagramSummary): string {
  const phases = summary.phases > 0 ? `${count(summary.phases, 'phase', 'phases')}, ` : ''
  const size = `${count(summary.layers, 'layer', 'layers')}, ${count(summary.shapes, 'shape', 'shapes')}`
  const inside = summary.diagrams > 0 ? `, ${count(summary.diagrams, 'diagram', 'diagrams')} inside` : ''
  return `${phases}${size}${inside}`
}
