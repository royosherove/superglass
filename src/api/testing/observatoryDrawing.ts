import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { applyOps } from '../ops'

/**
 * An observatory, for the rows that read view commands against diagrams that lie one inside the other. The
 * main diagram has a dome that opens "Under the dome" (g1), whose mount opens "The drive" (g2), whose gear
 * opens "Clockwork" (g3). The annex of the main diagram opens the drive too, and nothing opens the cellar.
 * "Lens" is written on a shape of the main diagram and on one under the dome. Every layer has an id that says
 * its diagram.
 */
export function observatory(): ArchDocument {
  const doc = structuredClone(
    applyOps(createDocument('Observatory'), [
      { op: 'addShape', id: 'dome', kind: 'box', label: 'Dome' },
      { op: 'addShape', id: 'annex', kind: 'box', label: 'Annex' },
      { op: 'addShape', id: 'gate', kind: 'box', label: 'Gate' },
      { op: 'addShape', id: 'finder', kind: 'box', label: 'Lens' },
      { op: 'createSubDiagram', shape: 'dome', name: 'Under the dome' },
      { op: 'addShape', id: 'mount', kind: 'box', label: 'Mount', diagram: 'g1' },
      { op: 'addShape', id: 'glass', kind: 'box', label: 'Lens', diagram: 'g1' },
      { op: 'addShape', id: 'chair', kind: 'box', label: 'Chair', diagram: 'g1' },
      { op: 'createSubDiagram', shape: 'mount', diagram: 'g1', name: 'The drive' },
      { op: 'addShape', id: 'gear', kind: 'box', label: 'Gear', diagram: 'g2' },
      { op: 'addShape', id: 'spring', kind: 'box', label: 'Spring', diagram: 'g2' },
      { op: 'createSubDiagram', shape: 'gear', diagram: 'g2', name: 'Clockwork' },
      { op: 'addShape', id: 'weight', kind: 'box', label: 'Weight', diagram: 'g3' },
      { op: 'addShape', id: 'anchor', kind: 'box', label: 'Anchor', diagram: 'g3' },
    ]).doc,
  )
  doc.nodes.annex.explodesTo = 'g2'
  const clockwork = doc.diagrams!.g3
  doc.diagrams!.cellar = { ...structuredClone(clockwork), id: 'cellar', name: 'The cellar', nodes: { cask: { ...structuredClone(clockwork.nodes.weight), id: 'cask', label: 'Cask' } } }
  // A layer is made with an id of chance: each gets one that says its diagram, so that every answer reads the same at every run.
  for (const [name, diagram] of [['main', doc] as const, ...Object.entries(doc.diagrams!)]) {
    const renamed = new Map(diagram.layers.map((layer, at) => [layer.id, `l_${name}_${at}`]))
    for (const layer of diagram.layers) layer.id = renamed.get(layer.id)!
    for (const node of Object.values(diagram.nodes)) node.layerId = renamed.get(node.layerId)!
    diagram.groundLayerId = renamed.get(diagram.groundLayerId)!
  }
  return doc
}
