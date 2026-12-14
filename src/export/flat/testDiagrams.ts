import { registerShapeTheme } from '../../art'
import ROBOT from '../../art/testing/robot.svg?raw'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { NewNodeInput } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { HOME_LOOP_COLORS, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, EdgeItem, NodeItem, SubDiagram } from '../../model/types'
import { BLACK_PIXEL } from '../testing/reckonedAlike'

/** Documents for the exporters' own tests (nothing in the app uses this file). */

function fill(diagram: Pick<ArchDocument, 'nodes' | 'edges'>, nodes: NodeItem[], edges: EdgeItem[]): void {
  for (const node of nodes) diagram.nodes[node.id] = node
  for (const edge of edges) diagram.edges[edge.id] = edge
}

/**
 * A document whose shapes have diagrams inside:
 *
 *   Shop (the root; layers "Services" below "Clients")
 *     Orders and Billing share the diagram "Service internals"; Shopper has none
 *   Service internals (one layer)
 *     Worker has the diagram "Worker loop"; Queue has none
 *   Worker loop (layers "Steps" below "Checks")
 *     Handle points back at "Service internals"; Poll has none
 */
export function nestedDocument(): ArchDocument {
  const doc = createDocument('Shop')
  const services = doc.layers[0]
  services.name = 'Services'
  const clients = createLayer('Clients', 1, 'l_clients')
  doc.layers.push(clients)

  const internals: SubDiagram = newSubDiagram('Service internals', 'g_service')
  const loop: SubDiagram = newSubDiagram('Worker loop', 'g_loop')
  loop.layers[0].name = 'Steps'
  const checks = createLayer('Checks', 1, 'l_checks')
  loop.layers.push(checks)
  doc.diagrams = { [internals.id]: internals, [loop.id]: loop }

  fill(
    doc,
    [
      { ...createNode({ id: 'orders', layerId: services.id, x: 0, z: 0, label: 'Orders' }), explodesTo: internals.id },
      { ...createNode({ id: 'billing', layerId: services.id, kind: 'diamond', x: 320, z: 0, label: 'Billing' }), explodesTo: internals.id },
      createNode({ id: 'shopper', layerId: clients.id, kind: 'person', x: 0, z: -220, label: 'Shopper' }),
    ],
    [createEdge({ id: 'e_pay', source: 'orders', target: 'billing', label: 'charge' }), createEdge({ id: 'e_buy', source: 'shopper', target: 'orders' })],
  )
  fill(
    internals,
    [
      createNode({ id: 'queue', layerId: internals.layers[0].id, kind: 'pipe', x: 0, z: 0, label: 'Queue' }),
      { ...createNode({ id: 'worker', layerId: internals.layers[0].id, x: 320, z: 0, label: 'Worker' }), explodesTo: loop.id },
    ],
    [createEdge({ id: 'e_take', source: 'queue', target: 'worker' })],
  )
  fill(
    loop,
    [
      createNode({ id: 'poll', layerId: loop.layers[0].id, kind: 'ellipse', x: 0, z: 0, label: 'Poll' }),
      { ...createNode({ id: 'handle', layerId: checks.id, kind: 'box', x: 300, z: 0, label: 'Handle' }), explodesTo: internals.id },
    ],
    [createEdge({ id: 'e_next', source: 'poll', target: 'handle' })],
  )
  return doc
}

/** The example artwork (src/art/testing/robot.svg): 96 by 96, a green body with a face plate that has two holes. */
export const ROBOT_ART: string = ROBOT

/** Artwork that asks for its name on its face: a dark tile, 160 by 90, with a small yellow disc. */
export const TILE_ART = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" data-height="16" data-label="face">
  <rect x="2" y="2" width="156" height="86" rx="12" fill="#1f3a8a" stroke="#0b1740" stroke-width="3" data-role="body"/>
  <circle cx="20" cy="20" r="9" fill="#ffd23f"/>
</svg>`

/** The shape theme the artwork document is drawn in: it has artwork for one concept, the always-on agent. */
export const TEST_THEME = 'export-test'

/**
 * A document of shapes made of artwork:
 *
 *   Tokens (the ground layer)
 *     robot    the robot as drawn, with the diagram "Inside the robot"
 *     turned   the robot stretched to 144 by 96, turned 30 degrees, its body red
 *     faded    the robot at half opacity
 *     tile     the tile, whose name lies on its face
 *     lost     an artwork shape whose artwork does not exist
 *     box      an ordinary box
 *   Themed (above it)
 *     agent    the always-on agent concept, which the test theme draws as the robot
 *   Inside the robot (one layer)
 *     head     the robot again
 */
export function artworkDocument(): ArchDocument {
  registerShapeTheme({ id: TEST_THEME, name: 'Export test', description: '' }, { 'always-on-agent': ROBOT_ART })
  const doc = createDocument('Artwork')
  doc.settings.shapeTheme = TEST_THEME
  const tokens = doc.layers[0]
  tokens.name = 'Tokens'
  const themed = createLayer('Themed', 1, 'l_themed')
  doc.layers.push(themed)

  const inside: SubDiagram = newSubDiagram('Inside the robot', 'g_robot')
  doc.diagrams = { [inside.id]: inside }
  fill(inside, [createNode({ id: 'head', layerId: inside.layers[0].id, artSvg: ROBOT_ART, label: 'Head' })], [])

  fill(
    doc,
    [
      { ...createNode({ id: 'robot', layerId: tokens.id, x: 0, z: 0, artSvg: ROBOT_ART, label: 'Robot' }), explodesTo: inside.id },
      createNode({ id: 'turned', layerId: tokens.id, x: 260, z: 0, artSvg: ROBOT_ART, label: 'Turned robot', rotation: 30, size: { width: 144, depth: 96 }, style: { fill: '#e5484d' } }),
      createNode({ id: 'faded', layerId: tokens.id, x: 520, z: 0, artSvg: ROBOT_ART, label: 'Faded robot', style: { opacity: 0.5 } }),
      createNode({ id: 'tile', layerId: tokens.id, x: 0, z: 240, artSvg: TILE_ART, label: 'On the face' }),
      { ...createNode({ id: 'lost', layerId: tokens.id, kind: 'art', x: 260, z: 240, label: 'Lost artwork' }), art: 'no-such-theme/no-such-concept' },
      createNode({ id: 'box', layerId: tokens.id, x: 520, z: 240, label: 'Box' }),
      createNode({ id: 'agent', layerId: themed.id, x: 0, z: -240, concept: 'always-on-agent', theme: TEST_THEME }),
    ],
    [
      createEdge({ id: 'e_talk', source: 'robot', target: 'turned', label: 'talks to' }),
      createEdge({ id: 'e_fade', source: 'turned', target: 'faded' }),
      createEdge({ id: 'e_tile', source: 'robot', target: 'tile' }),
      createEdge({ id: 'e_agent', source: 'agent', target: 'robot' }),
    ],
  )
  return doc
}

/**
 * A crowded drawing made from numbers: 400 shapes laid as a grid on ten layers, with `connectors` connectors and
 * `loops` loops among them (15,600 of each at the most), each between two shapes of one layer. A deck draws it
 * in parts, and again layer by layer.
 */
export function crowdedDocument(connectors: number, loops: number): ArchDocument {
  const doc = createDocument('Crowded')
  for (let at = 1; at < 10; at++) doc.layers.push(createLayer(`Layer ${at + 1}`, at, `l_crowded_${at}`))
  for (let at = 0; at < 400; at++) {
    doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[at % 10].id, x: (at % 20) * 400, z: Math.floor(at / 20) * 400, label: `S${at}` })
  }
  // Each pair of shapes is met once: every shape with the shape 10, 20, ... 390 places on.
  const ends = (at: number): { source: string; target: string } => ({ source: `n_${at % 400}`, target: `n_${((at % 400) + 10 * (1 + Math.floor(at / 400))) % 400}` })
  for (let at = 0; at < connectors; at++) doc.edges[`e_${at}`] = createEdge({ id: `e_${at}`, ...ends(at) })
  for (let at = 0; at < loops; at++) {
    const { source, target } = ends(at)
    putHomeLoop(doc, { id: `h_${at}`, home: source, end: target, color: HOME_LOOP_COLORS[0] })
  }
  return doc
}

/**
 * A plain drawing made from numbers: `shapes` shapes laid as a grid on one layer, each joined to the next by a
 * connector, as far as `connectors` go.
 */
export function gridDocument(shapes: number, connectors: number): ArchDocument {
  const doc = createDocument('Grid')
  const wide = Math.ceil(Math.sqrt(shapes))
  for (let at = 0; at < shapes; at++) {
    doc.nodes[`n_${at}`] = createNode({ id: `n_${at}`, layerId: doc.layers[0].id, x: (at % wide) * 260, z: Math.floor(at / wide) * 200, label: `S${at}` })
  }
  for (let at = 0; at < connectors; at++) doc.edges[`e_${at}`] = createEdge({ id: `e_${at}`, source: `n_${at % shapes}`, target: `n_${(at + 1) % shapes}` })
  return doc
}

/** The turns that the rows of the exports give a shape: two between the quarters, a quarter, and one past a half turn. */
export const TURNS = [30, 45, 90, 200] as const

/**
 * One shape for each way a name is laid, every one turned by `rotation` degrees: a box with a long name on its
 * face, a picture and artwork with their names under them, artwork that carries its name on its face, a zone with
 * a title, a can, a pipe, a standing figure and free text. Each has its kind as its id.
 */
export function turnedDocument(rotation: number): ArchDocument {
  const doc = createDocument('Turned')
  const layerId = doc.layers[0].id
  const turned = (input: Omit<NewNodeInput, 'layerId' | 'rotation'>) => createNode({ ...input, layerId, rotation })
  fill(
    doc,
    [
      turned({ id: 'box', kind: 'box', x: 0, z: 0, size: { width: 160, depth: 80 }, label: 'A name of six words here' }),
      turned({ id: 'image', kind: 'image', x: 300, z: 0, size: { width: 160, depth: 80 }, label: 'Picture with four words', imageSrc: BLACK_PIXEL }),
      turned({ id: 'art', x: 600, z: 0, artSvg: ROBOT_ART, size: { width: 144, depth: 96 }, label: 'Artwork with a name' }),
      turned({ id: 'tile', x: 900, z: 0, artSvg: TILE_ART, label: 'On the face' }),
      turned({ id: 'text', kind: 'text', x: 1200, z: 0, size: { width: 180, depth: 50 }, label: 'Free text of four words' }),
      turned({ id: 'zone', kind: 'zone', x: 100, z: 400, size: { width: 280, depth: 160 }, label: 'Zone with a title' }),
      turned({ id: 'cylinder', kind: 'cylinder', x: 500, z: 400, size: { width: 160, depth: 100 }, label: 'A can' }),
      turned({ id: 'pipe', kind: 'pipe', x: 800, z: 400, size: { width: 190, depth: 64 }, label: 'A pipe' }),
      turned({ id: 'actor', kind: 'actor', x: 1100, z: 400, label: 'Standing figure' }),
    ],
    [],
  )
  return doc
}
