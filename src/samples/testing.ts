import { BASIC_KINDS, createDocument, createEdge, createLayer, createNode, KINDS } from '../model/defaults'
import { HOME_LOOP_COLORS, putHomeLoop, withMember } from '../model/homeLoop'
import type { ArchDocument } from '../model/types'

/**
 * Diagrams that exist for tests and screenshots rather than for people. Unit tests, e2e checks and the
 * screenshot harness address these by id and by the ids of their shapes, so their content is frozen:
 * add a new sample instead of changing one of these.
 */

/** Three shapes and two connectors on one layer. */
export function tiny(): ArchDocument {
  const doc = createDocument('Tiny example')
  const layer = doc.layers[0].id
  const a = createNode({ id: 'n_a', layerId: layer, x: -200, z: 0, label: 'Client', style: { fill: '#45b6ff' } })
  const b = createNode({ id: 'n_b', layerId: layer, kind: 'diamond', x: 40, z: 0, label: 'Route' })
  const c = createNode({ id: 'n_c', layerId: layer, kind: 'cylinder', x: 280, z: 0, label: 'Database' })
  for (const n of [a, b, c]) doc.nodes[n.id] = n
  for (const e of [
    createEdge({ id: 'e_ab', source: a.id, target: b.id }),
    createEdge({ id: 'e_bc', source: b.id, target: c.id }),
  ]) {
    doc.edges[e.id] = e
  }
  return doc
}

/** One home and three ends, to its east, its north and its south-west, with a loop from the home to each. No connector. */
export function homeLoops(): ArchDocument {
  const doc = createDocument('Home and three ends')
  // A layer of its own id: the same drawing at every load, so that two loads can be held against each other.
  const ground = createLayer('Layer 1', 0, 'l_ground')
  doc.layers = [ground]
  doc.groundLayerId = ground.id
  const layer = ground.id
  const home = createNode({ id: 'n_home', layerId: layer, x: 0, z: 0, label: 'Home' })
  const ends = [
    createNode({ id: 'n_east', layerId: layer, x: 560, z: 0, label: 'East' }),
    createNode({ id: 'n_north', layerId: layer, kind: 'cylinder', x: 0, z: -280, label: 'North' }),
    createNode({ id: 'n_southwest', layerId: layer, kind: 'hexagon', x: -460, z: 200, label: 'South-west' }),
  ]
  for (const n of [home, ...ends]) doc.nodes[n.id] = n
  ends.forEach((end, at) => putHomeLoop(doc, { id: `h_${end.id.slice(2)}`, home: home.id, end: end.id, color: HOME_LOOP_COLORS[at] }))
  return doc
}

/**
 * One home with three ends in a row to its east, one end north of it, and a loop from the last end of the row
 * onward: loops inside each other, loops beside each other, and a shape that is the end of one loop and the home
 * of another. Each shape is one of the house's own, with its name under it. No connector.
 */
export function nestedHomeLoops(): ArchDocument {
  const doc = createDocument('Loops inside each other')
  const ground = createLayer('Layer 1', 0, 'l_ground')
  doc.layers = [ground]
  doc.groundLayerId = ground.id
  const shapes = [
    ['n_agent', 'ephemeral-agent', 'Coding agent', 0, 0],
    ['n_checks', 'unit-tests', 'Checks', 300, 0],
    ['n_ci', 'ci-pipeline', 'CI', 580, 0],
    ['n_review', 'reviewer-agent', 'Review', 900, 0],
    ['n_ticket', 'new-ticket', 'Ticket', 0, -360],
    ['n_approver', 'reviewer', 'Approver', 1160, 300],
  ] as const
  for (const [id, concept, label, x, z] of shapes) doc.nodes[id] = createNode({ id, layerId: ground.id, concept, label, x, z })
  const loops = [
    ['n_agent', 'n_checks'],
    ['n_agent', 'n_ci'],
    ['n_agent', 'n_review'],
    ['n_agent', 'n_ticket'],
    ['n_review', 'n_approver'],
  ]
  loops.forEach(([home, end], at) => putHomeLoop(doc, { id: `h_${end.slice(2)}`, home, end, color: HOME_LOOP_COLORS[at] }))
  return doc
}

/**
 * The loops of `nestedHomeLoops` on a drawing that plays: its six shapes and five loops, with a connector from each
 * shape to the next, from "Ticket" to "Approver". The data flow of Basic begins at "Ticket", and so does a run in
 * AI factory.
 */
export function playingHomeLoops(): ArchDocument {
  const doc = nestedHomeLoops()
  doc.name = 'Loops on a drawing that plays'
  doc.nodes.n_ticket.sim = { role: 'source', rate: 0.5 }
  const row = ['n_ticket', 'n_agent', 'n_checks', 'n_ci', 'n_review', 'n_approver']
  row.slice(1).forEach((target, at) => {
    const edge = createEdge({ id: `e_${target.slice(2)}`, source: row[at], target })
    doc.edges[edge.id] = edge
  })
  return doc
}

/**
 * Two starting points whose data never meets, and a loop: "Orders" sends to "Pack" and on to "Ship", "Returns"
 * sends to "Inspect" and on to "Restock", and a loop goes from "Pack" to "Inspect". The data flow of Basic gives
 * each starting point a colour of its own, so the list of colours above the flow's bar has two lines.
 */
export function twoFlowsAndALoop(): ArchDocument {
  const doc = createDocument('Two starting points and a loop')
  const ground = createLayer('Layer 1', 0, 'l_ground')
  doc.layers = [ground]
  doc.groundLayerId = ground.id
  const rows = [
    [
      ['n_orders', 'Orders'],
      ['n_pack', 'Pack'],
      ['n_ship', 'Ship'],
    ],
    [
      ['n_returns', 'Returns'],
      ['n_inspect', 'Inspect'],
      ['n_restock', 'Restock'],
    ],
  ]
  rows.forEach((row, down) => {
    row.forEach(([id, label], along) => {
      doc.nodes[id] = createNode({ id, layerId: ground.id, label, x: along * 380, z: down * 360 })
      if (along === 0) return
      const edge = createEdge({ id: `e_${id.slice(2)}`, source: row[along - 1][0], target: id })
      doc.edges[edge.id] = edge
    })
    doc.nodes[row[0][0]].sim = { role: 'source', rate: 1 }
  })
  putHomeLoop(doc, { id: 'h_pack', home: 'n_pack', end: 'n_inspect', color: HOME_LOOP_COLORS[0] })
  return doc
}

/**
 * Four loops that each pass a third shape, between two shapes that stand 560 apart, and one loop of two shapes.
 * Half-way along, the ring of such a loop lies about 135 from the line between its two shapes. "Check" stands on
 * the ring of its loop, on the trip out (to a fiftieth of a unit, on the grid of 10); "Estimate" about 55 outside
 * the ring of its loop, on the trip back; "Scan", a shape of the house with its name under it, about 65 inside, on
 * the trip out; "Search" in a row with its two, on the trip back. Two connectors and a shape that starts work, so
 * that the drawing plays.
 */
export function loopsThroughShapes(): ArchDocument {
  const doc = createDocument('A loop through three shapes')
  const ground = createLayer('Layer 1', 0, 'l_ground')
  doc.layers = [ground]
  doc.groundLayerId = ground.id
  const shapes = [
    ['n_write', 'Write', 0, 0],
    ['n_check', 'Check', 340, -130],
    ['n_merge', 'Merge', 560, 0],
    ['n_plan', 'Plan', 900, 0],
    ['n_estimate', 'Estimate', 1180, 190],
    ['n_approve', 'Approve', 1460, 0],
    ['n_build', 'Build', 0, 520],
    ['n_scan', 'Scan', 280, 450, 'unit-tests'],
    ['n_ship', 'Ship', 560, 520],
    ['n_ask', 'Ask', 900, 520],
    ['n_search', 'Search', 1180, 520],
    ['n_answer', 'Answer', 1460, 520],
  ] as const
  for (const [id, label, x, z, concept] of shapes) doc.nodes[id] = createNode({ id, layerId: ground.id, x, z, label, ...(concept && { concept }) })
  // Each loop with the shape that it passes right after its home, on the trip out, or right after its end, on the trip back.
  const passing = [
    ['h_merge', 'n_write', 'n_merge', 'n_check', 'n_write'],
    ['h_approve', 'n_plan', 'n_approve', 'n_estimate', 'n_approve'],
    ['h_ship', 'n_build', 'n_ship', 'n_scan', 'n_build'],
    ['h_answer', 'n_ask', 'n_answer', 'n_search', 'n_answer'],
  ] as const
  passing.forEach(([id, home, end, passed, after], at) => putHomeLoop(doc, withMember({ id, home, end, color: HOME_LOOP_COLORS[at] }, passed, after)))
  putHomeLoop(doc, { id: 'h_between', home: 'n_approve', end: 'n_answer', color: HOME_LOOP_COLORS[4] })
  doc.nodes.n_merge.sim = { role: 'source', rate: 0.5 }
  for (const [source, target] of [['n_merge', 'n_plan'], ['n_ship', 'n_ask']]) {
    const edge = createEdge({ id: `e_${target.slice(2)}`, source, target })
    doc.edges[edge.id] = edge
  }
  return doc
}

/** Every shape kind, every connector style, two layers and cross-layer connectors: for testing rendering. */
export function kitchen(): ArchDocument {
  const doc = createDocument('Kitchen sink')
  const base = doc.layers[0]
  base.name = 'Shapes'
  const upper = createLayer('Upper', 1, 'l_upper')
  doc.layers.push(upper)

  // A zone behind the first row
  const zone = createNode({ id: 'n_zone', layerId: base.id, kind: 'zone', x: -40, z: -150, label: 'Zone', size: { width: 900, depth: 190 } })
  doc.nodes[zone.id] = zone

  // Every kind in a grid, 5 per row
  const kinds = BASIC_KINDS.filter((k) => k !== 'zone')
  kinds.forEach((kind, i) => {
    const col = i % 5
    const row = Math.floor(i / 5)
    const node = createNode({
      id: `n_${kind}`,
      layerId: base.id,
      kind,
      x: -400 + col * 200,
      z: -150 + row * 190,
      label: KINDS[kind].name,
    })
    doc.nodes[node.id] = node
  })

  const link = (id: string, source: string, target: string, extra: Partial<Parameters<typeof createEdge>[0]> = {}) => {
    const e = createEdge({ id, source, target, ...extra })
    doc.edges[e.id] = e
  }
  link('e_1', 'n_roundedBox', 'n_box', { label: 'solid' })
  link('e_2', 'n_box', 'n_diamond', { style: { dash: 'dashed', color: '#2f5fd0' }, label: 'dashed' })
  link('e_3', 'n_diamond', 'n_ellipse', { style: { dash: 'dotted', color: '#e5383b' } })
  link('e_4', 'n_ellipse', 'n_hexagon', { style: { arrowStart: 'arrow', arrowEnd: 'arrow' } })
  link('e_5', 'n_roundedBox', 'n_parallelogram', { routing: 'straight', label: 'straight' })
  link('e_6', 'n_box', 'n_cylinder', { routing: 'curved', label: 'curved' })
  link('e_7', 'n_parallelogram', 'n_pipe', { routing: 'orthogonal', sourceSide: 's', targetSide: 'w' })
  link('e_8', 'n_cloud', 'n_cylinder', { style: { arrowEnd: 'dot', width: 4 } })
  link('e_9', 'n_person', 'n_actor', { style: { arrowEnd: 'none' } })

  // Upper layer with cross-layer connectors
  const up1 = createNode({ id: 'n_up1', layerId: upper.id, x: -400, z: -150, label: 'Directly above', style: { fill: '#8f7df2' } })
  const up2 = createNode({ id: 'n_up2', layerId: upper.id, kind: 'hexagon', x: 100, z: 60, label: 'Upper layer' })
  const up3 = createNode({ id: 'n_up3', layerId: upper.id, kind: 'cloud', x: 420, z: -150, label: 'Lifted', lift: 60, rotation: 20 })
  for (const n of [up1, up2, up3]) doc.nodes[n.id] = n
  link('e_x1', 'n_roundedBox', 'n_up1', { label: 'riser' })
  link('e_x2', 'n_up2', 'n_cylinder', { style: { dash: 'dashed', color: '#f08a24' } })
  link('e_x3', 'n_up1', 'n_up2')
  link('e_x4', 'n_up2', 'n_up3', { routing: 'curved' })
  return doc
}
