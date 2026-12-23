import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument, ID, LinkRole, NodeFactory, SubDiagram } from '../../model/types'

/**
 * "Seed nursery": a small drawing with rows of all three levels, in the main diagram and inside a shape, for
 * the tests of marking every row as intended. Not for the app's own code. The same ids every time.
 *
 * The main diagram: Order form hands to Potting agent, Root check and Market stall; Potting agent calls
 * Spare trowel, which takes no part in a run (a row that will not run); Frost gauge is joined to nothing.
 * Root check stores two facts that a person wrote. Inside Potting agent (the diagram `potting`): Tray plan
 * hands to Label check, and nothing leads to Cold frame, which hands to Garden gate.
 */

type Shape = [id: ID, concept: string, label: string, run?: Partial<NodeFactory>]
type Line = [from: ID, to: ID, role: LinkRole]

/** The facts a person wrote on Root check. */
export const ROOT_FACTS: Readonly<Record<string, string>> = { bench: 'north', season: 'spring' }

function fill(content: Pick<ArchDocument, 'nodes' | 'edges'>, layerId: ID, theme: string, shapes: readonly Shape[], lines: readonly Line[]): void {
  shapes.forEach(([id, concept, label, run], index) => {
    const node = createNode({ id, concept, label, layerId, theme, x: index * 240, z: 0 })
    if (run) node.factory = run
    content.nodes[id] = node
  })
  for (const [from, to, role] of lines) {
    const edge = createEdge({ id: `${from}-${to}`, source: from, target: to })
    edge.factory = { role }
    content.edges[edge.id] = edge
  }
}

export function seedNurseryDoc(): ArchDocument {
  const doc = createDocument('Seed nursery')
  doc.id = 'seed-nursery'
  const theme = doc.settings.shapeTheme
  fill(
    doc,
    doc.groundLayerId,
    theme,
    [
      ['order', 'webhook', 'Order form'],
      ['potter', 'ephemeral-agent', 'Potting agent'],
      ['roots', 'unit-tests', 'Root check', { facts: { ...ROOT_FACTS } }],
      ['stall', 'production', 'Market stall'],
      ['trowel', 'monitoring', 'Spare trowel', { role: 'none' }],
      ['gauge', 'monitoring', 'Frost gauge'],
    ],
    [
      ['order', 'potter', 'flow'],
      ['potter', 'roots', 'flow'],
      ['roots', 'stall', 'flow'],
      ['potter', 'trowel', 'call'],
    ],
  )
  const inside: SubDiagram = { id: 'potting', name: 'Potting', layers: [{ ...doc.layers[0], id: 'potting-layer' }], groundLayerId: 'potting-layer', nodes: {}, edges: {}, views: [] }
  fill(
    inside,
    inside.groundLayerId,
    theme,
    [
      ['tray', 'planning', 'Tray plan'],
      ['label', 'unit-tests', 'Label check'],
      ['frame', 'staging', 'Cold frame'],
      ['gate', 'production', 'Garden gate'],
    ],
    [
      ['tray', 'label', 'flow'],
      ['frame', 'gate', 'flow'],
    ],
  )
  doc.diagrams = { potting: inside }
  doc.nodes.potter.explodesTo = 'potting'
  return doc
}
