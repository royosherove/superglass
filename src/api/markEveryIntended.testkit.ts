import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument, ID, LinkRole, NodeFactory, SubDiagram } from '../model/types'

/**
 * "Kiln yard": a small drawing for the tests of the operation that marks every finding as intended. Not for the
 * app's own code. The same ids every time.
 *
 * The main diagram: Clay delivery hands to Wheel agent, which hands to Glaze check, then Packing check, then Shop
 * shelf. Work ends badly at Glaze check in three ways (failed, rejected, denied) and nothing leaves it for any. Wheel
 * agent calls Spare tongs, which takes no part in a run. Cone gauge is joined to nothing. Glaze check stores two
 * facts that a person wrote. Inside Wheel agent (the diagram `throwing`): Slab plan hands to Trim check, and
 * nothing leads to Drying rack, which hands to Yard door.
 *
 * Under To fix it lists five findings that can be left as they are, at four shapes, and one that will not run
 * (the call). The five: failed work stops at Wheel agent; failed work stops at Glaze check and Packing check
 * (one finding of the two shapes); rejected work stops at Glaze check; denied work stops at Glaze check; nothing
 * leads to Drying rack.
 */

type Shape = [id: ID, concept: string, label: string, run?: Partial<NodeFactory>]
type Line = [from: ID, to: ID, role: LinkRole]

/** The facts a person wrote on Glaze check. */
export const GLAZE_FACTS: Readonly<Record<string, string>> = { shelf: 'east', batch: 'blue' }

/** The diagram inside Wheel agent. */
export const THROWING = 'throwing'

function fill(content: Pick<ArchDocument, 'nodes' | 'edges'>, layerId: ID, theme: string, shapes: readonly Shape[], lines: readonly Line[]): void {
  shapes.forEach(([id, concept, label, run], index) => {
    const node = createNode({ id, concept, label, layerId, theme, x: index * 260, z: 0 })
    if (run) node.factory = run
    content.nodes[id] = node
  })
  for (const [from, to, role] of lines) {
    const edge = createEdge({ id: `${from}-${to}`, source: from, target: to })
    edge.factory = { role }
    content.edges[edge.id] = edge
  }
}

/** The scenario of the drawing with a story: its one step names a connector that nothing travels along. */
export const RUSH = { op: 'setScenario', scenario: 'Rush order', steps: [{ hop: 'Wheel agent -> Spare tongs', say: 'It asks.' }] }

export function kilnYardDoc(): ArchDocument {
  const doc = createDocument('Kiln yard')
  doc.id = 'kiln-yard'
  const theme = doc.settings.shapeTheme
  fill(
    doc,
    doc.groundLayerId,
    theme,
    [
      ['clay', 'webhook', 'Clay delivery'],
      ['wheel', 'ephemeral-agent', 'Wheel agent'],
      ['glaze', 'unit-tests', 'Glaze check', { facts: { ...GLAZE_FACTS }, outcomes: { passed: 0.7, failed: 0.1, rejected: 0.1, denied: 0.1 } }],
      ['pack', 'unit-tests', 'Packing check'],
      ['shop', 'production', 'Shop shelf'],
      ['tongs', 'monitoring', 'Spare tongs', { role: 'none' }],
      ['cone', 'monitoring', 'Cone gauge'],
    ],
    [
      ['clay', 'wheel', 'flow'],
      ['wheel', 'glaze', 'flow'],
      ['glaze', 'pack', 'flow'],
      ['pack', 'shop', 'flow'],
      ['wheel', 'tongs', 'call'],
    ],
  )
  const inside: SubDiagram = { id: THROWING, name: 'Throwing', layers: [{ ...doc.layers[0], id: 'throwing-layer' }], groundLayerId: 'throwing-layer', nodes: {}, edges: {}, views: [] }
  fill(
    inside,
    inside.groundLayerId,
    theme,
    [
      ['slab', 'planning', 'Slab plan'],
      ['trim', 'unit-tests', 'Trim check'],
      ['rack', 'staging', 'Drying rack'],
      ['door', 'production', 'Yard door'],
    ],
    [
      ['slab', 'trim', 'flow'],
      ['rack', 'door', 'flow'],
    ],
  )
  doc.diagrams = { [THROWING]: inside }
  doc.nodes.wheel.explodesTo = THROWING
  return doc
}
