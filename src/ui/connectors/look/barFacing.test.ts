import { describe, expect, it } from 'vitest'
import { nodeFootprint, pointInOutline } from '../../../geometry/outline'
import { getRoutes } from '../../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../../model/defaults'
import { unrotateLocal } from '../../../model/geometry'
import type { ArchDocument, NodeItem, ShapeKind, Vec3 } from '../../../model/types'
import { loadSample, SAMPLES } from '../../../samples'
import { layoutEdge } from '../../../scene/edges/layout'
import type { HeadPlacement } from '../../../scene/edges/layout'
import { arrowSize } from '../../../scene/edges/look'
import { barFacing, barSeat } from './barFacing'
import type { BarSeat } from './barFacing'

/**
 * A bar lies against the shape it touches so that it shows. The layout knows the route and no shape, so it lays
 * a bar square to its line at the end and says whose end it is; `barSeat` lays it for whoever knows the shape.
 * Square to its line it stays wherever nearly all of it then shows. Where the two meet at a slant half of it
 * would be inside the shape (a straight connector nearly always, and any connector on the side of a diamond):
 * there it lies along the outline. And where the end stands in a dent of the shape, it lies across the dent.
 */

const REACH = arrowSize(2.5).width / 2

function shape(kind: ShapeKind, at: { x: number; z: number }, size: { width: number; depth: number }, rotation = 0): NodeItem {
  return createNode({ id: 'n', kind, layerId: 'l', x: at.x, z: at.z, size, rotation })
}

const near = (got: Vec3 | null, want: { x: number; z: number }) => {
  expect(got).not.toBeNull()
  expect(got!.x).toBeCloseTo(want.x, 6)
  expect(got!.y).toBe(0)
  expect(got!.z).toBeCloseTo(want.z, 6)
}

/**
 * The four corners of a bar on the plan, as the stage draws it: its far face on `at` (the end of the line where
 * nothing else is said), growing back from the shape. The two of the face come first.
 */
function corners(head: HeadPlacement, facing: Vec3, at: Vec3 = head.at): Array<{ x: number; z: number }> {
  const across = { x: -facing.z, z: facing.x }
  const half = head.width / 2
  return [0, head.length].flatMap((back) =>
    [-half, half].map((side) => ({
      x: at.x - facing.x * back + across.x * side,
      z: at.z - facing.z * back + across.z * side,
    })),
  )
}

/** How far a point of the plan is from the shape's outline. */
function offOutline(node: NodeItem, point: { x: number; z: number }): number {
  const outline = nodeFootprint(node)
  const p = unrotateLocal(node, point.x - node.position.x, point.z - node.position.z)
  let off = Infinity
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const ex = b.x - a.x
    const ez = b.z - a.z
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)))
    off = Math.min(off, Math.hypot(p.x - (a.x + ex * t), p.z - (a.z + ez * t)))
  }
  return off
}

/**
 * The share of a bar that lies under its shape, laid as `seat` says: 75 places of it, 15 across and 5 along its
 * line, each asked whether it is inside the outline (one within a fiftieth of a unit of the outline is not).
 */
function under(node: NodeItem, head: HeadPlacement, seat: { facing: Vec3; at: Vec3 }): number {
  const outline = nodeFootprint(node)
  const long = Math.hypot(seat.facing.x, seat.facing.z)
  const facing = { x: seat.facing.x / long, z: seat.facing.z / long }
  let inside = 0
  for (let i = 0; i < 15; i++) {
    for (let k = 0; k < 5; k++) {
      const across = ((i + 0.5) / 15 - 0.5) * head.width
      const back = ((k + 0.5) / 5) * head.length
      const place = { x: seat.at.x - facing.x * back - facing.z * across, z: seat.at.z - facing.z * back + facing.x * across }
      if (pointInOutline(outline, unrotateLocal(node, place.x - node.position.x, place.z - node.position.z)) && offOutline(node, place) > 0.02) inside++
    }
  }
  return inside / 75
}

/** How far a bar is turned off square to its line, in degrees, on the plan. */
function degreesOff(head: HeadPlacement, seat: { facing: Vec3 }): number {
  const line = Math.hypot(head.direction.x, head.direction.z)
  const face = Math.hypot(seat.facing.x, seat.facing.z)
  const cos = (head.direction.x * seat.facing.x + head.direction.z * seat.facing.z) / (line * face)
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
}

/** How many of the bar's corners lie inside the shape (a hair inside counts as on the outline). */
function hidden(node: NodeItem, head: HeadPlacement, facing: Vec3): number {
  const outline = nodeFootprint(node)
  return corners(head, facing).filter((corner) => {
    // Pulled a hair towards the outside, so that a corner lying on the outline itself is not counted.
    const local = unrotateLocal(node, corner.x - facing.x * 0.01 - node.position.x, corner.z - facing.z * 0.01 - node.position.z)
    return pointInOutline(outline, local)
  }).length
}

describe('the way a bar faces where its connector meets a shape', () => {
  it('is square to a straight side, at whatever slant the line arrives', () => {
    const box = shape('box', { x: 0, z: 0 }, { width: 160, depth: 80 })
    const onEast = { x: 80, y: 12, z: 10 }
    for (const toward of [
      { x: -1, y: 0, z: 0 },
      { x: -Math.SQRT1_2, y: 0, z: Math.SQRT1_2 },
      { x: -0.2, y: 0, z: -0.98 },
    ]) {
      near(barFacing(box, onEast, toward, REACH), { x: -1, z: 0 })
    }
    near(barFacing(box, { x: -30, y: 12, z: 40 }, { x: 0.6, y: 0, z: -0.8 }, REACH), { x: 0, z: -1 })
  })

  it('is square to the slanted side of a diamond, not to the line that meets it', () => {
    const diamond = shape('diamond', { x: 40, z: 0 }, { width: 150, depth: 110 })
    // Half way down the south-west side, which runs from the south tip (40, 55) to the west tip (-35, 0).
    const at = { x: 2.5, y: 12, z: 27.5 }
    const facing = barFacing(diamond, at, { x: 1, y: 0, z: 0 }, REACH)
    const long = Math.hypot(75, 55)
    near(facing, { x: 55 / long, z: -75 / long })
  })

  it('rests on both sides alike at a corner: at a diamond\'s tip it stands square to the way out of the shape', () => {
    const diamond = shape('diamond', { x: 40, z: 0 }, { width: 150, depth: 110 })
    near(barFacing(diamond, { x: -35, y: 12, z: 0 }, { x: 1, y: 0, z: 0 }, REACH), { x: 1, z: 0 })
    near(barFacing(diamond, { x: 40, y: 12, z: 55 }, { x: 0, y: 0, z: -1 }, REACH), { x: 0, z: -1 })
  })

  it('lies on the side it stands on next to a corner, and reaches past the corner into the open', () => {
    const diamond = shape('diamond', { x: 40, z: 0 }, { width: 150, depth: 110 })
    const long = Math.hypot(75, 55)
    // Six units from the west tip, on the south-west side: square to its line, two fifths of it would be inside.
    const at = { x: -35 + (75 / long) * 6, y: 12, z: (55 / long) * 6 }
    near(barFacing(diamond, at, { x: 1, y: 0, z: 0 }, REACH), { x: 55 / long, z: -75 / long })
  })

  it('stays square to its line where nearly all of it then shows: two units from a diamond\'s tip', () => {
    const diamond = shape('diamond', { x: 40, z: 0 }, { width: 150, depth: 110 })
    const long = Math.hypot(75, 55)
    const at = { x: -35 + (75 / long) * 2, y: 12, z: (55 / long) * 2 }
    const seat = barSeat(diamond, at, { x: 1, y: 0, z: 0 }, REACH, 2.5)
    near(seat!.facing, { x: 1, z: 0 })
    expect(seat!.at).toEqual(at)
    // A line that slopes down to the shape: the bar is level, square to the line as the plan shows it.
    const slope = Math.hypot(0.9, 0.436)
    near(barFacing(diamond, at, { x: 0.9 / slope, y: -0.436 / slope, z: 0 }, REACH), { x: 1, z: 0 })
  })

  it('follows a round shape and a rounded corner: square to the outline where it stands', () => {
    const round = shape('ellipse', { x: 0, z: 0 }, { width: 120, depth: 120 })
    for (const degrees of [10, 75, 200, 300]) {
      const angle = (degrees * Math.PI) / 180
      const at = { x: Math.cos(angle) * 60, y: 12, z: Math.sin(angle) * 60 }
      const facing = barFacing(round, at, { x: -Math.cos(angle), y: 0, z: -Math.sin(angle) }, REACH)
      expect(facing, `${degrees}`).not.toBeNull()
      // Within the few degrees one side of the drawn outline spans.
      expect(facing!.x * -Math.cos(angle) + facing!.z * -Math.sin(angle), `${degrees}`).toBeGreaterThan(0.995)
    }
  })

  it('turns with a shape that is turned', () => {
    const turned = shape('box', { x: 100, z: 50 }, { width: 160, depth: 80 }, 90)
    // Turned a quarter clockwise, the east side faces south: its middle is at (100, 130).
    near(barFacing(turned, { x: 100, y: 12, z: 130 }, { x: 0.3, y: 0, z: -0.95 }, REACH), { x: 0, z: -1 })
  })

  it('rests on the lobes either side of a dent, one higher than the other: between the lobes of a cloud none of it is under the cloud', () => {
    const cloud = shape('cloud', { x: 0, z: 0 }, { width: 200, depth: 120 })
    const outline = nodeFootprint(cloud)
    const head: HeadPlacement = { kind: 'bar', at: { x: 0, y: 12, z: 0 }, direction: { x: 1, y: 0, z: 0 }, length: 2.5, width: REACH * 2, thickness: 2.5 }
    let dents = 0
    let turned = 0
    for (let i = 0; i < outline.length; i++) {
      const before = outline[(i + outline.length - 1) % outline.length]
      const here = outline[i]
      const after = outline[(i + 1) % outline.length]
      // The outline runs clockwise on the screen: where it turns the other way by a good deal, two lobes meet.
      let bend = Math.atan2(after.z - here.z, after.x - here.x) - Math.atan2(here.z - before.z, here.x - before.x)
      while (bend > Math.PI) bend -= 2 * Math.PI
      while (bend < -Math.PI) bend += 2 * Math.PI
      if (bend > -0.3) continue
      dents++
      // A line that comes straight into the dent: half way between the two sides' own ways in.
      const one = Math.hypot(here.x - before.x, here.z - before.z)
      const two = Math.hypot(after.x - here.x, after.z - here.z)
      const into = { x: -(here.z - before.z) / one - (after.z - here.z) / two, z: (here.x - before.x) / one + (after.x - here.x) / two }
      const long = Math.hypot(into.x, into.z)
      const at = { x: here.x, y: 12, z: here.z }
      const toward = { x: into.x / long, y: 0, z: into.z / long }
      const laid: HeadPlacement = { ...head, at, direction: toward }
      // At the end of its line, square to it, a quarter of the bar and more is under the lobes.
      expect(under(cloud, laid, { facing: toward, at }), `${i}`).toBeGreaterThan(0.2)
      const seat = barSeat(cloud, at, toward, REACH, 2.5)
      expect(seat, `${i}`).not.toBeNull()
      const off = Math.hypot(seat!.at.x - at.x, seat!.at.z - at.z)
      expect(off, `${i}`).toBeGreaterThan(1)
      expect(off, `${i}`).toBeLessThan(REACH)
      expect(seat!.at.y, `${i}`).toBe(12)
      expect(under(cloud, laid, seat!), `${i}`).toBe(0)
      // It rests on the higher lobe: one end of its face is on the outline.
      expect(Math.min(...corners(laid, seat!.facing, seat!.at).slice(0, 2).map((corner) => offOutline(cloud, corner))), `${i}`).toBeLessThan(0.4)
      if (degreesOff(laid, seat!) > 3) turned++
    }
    expect(dents).toBe(8)
    // Most of these dents are lopsided: the ruler leans a few degrees to rest on both lobes.
    expect(turned).toBeGreaterThanOrEqual(4)
  })

  it('has no say where the line stands on end, where the end is not on the outline, or where the line comes from inside', () => {
    const box = shape('box', { x: 0, z: 0 }, { width: 160, depth: 80 })
    // On a shape's top, and coming steeply down onto its edge: there the bar is a plate (`barThickness`, layout.ts).
    expect(barFacing(box, { x: 0, y: 28, z: 0 }, { x: 0, y: -1, z: 0 }, REACH)).toBeNull()
    expect(barFacing(box, { x: 80, y: 20, z: 10 }, { x: -0.6, y: -0.8, z: 0 }, REACH)).toBeNull()
    near(barFacing(box, { x: 80, y: 20, z: 10 }, { x: -0.9, y: -0.436, z: 0 }, REACH), { x: -1, z: 0 })
    // Ten units off the side.
    expect(barFacing(box, { x: 90, y: 12, z: 0 }, { x: -1, y: 0, z: 0 }, REACH)).toBeNull()
    near(barFacing(box, { x: 80.5, y: 12, z: 0 }, { x: -1, y: 0, z: 0 }, REACH), { x: -1, z: 0 })
    // Out of the shape through its side, and along the side.
    expect(barFacing(box, { x: 80, y: 12, z: 0 }, { x: 1, y: 0, z: 0 }, REACH)).toBeNull()
    expect(barFacing(box, { x: 80, y: 12, z: 0 }, { x: 0, y: 0, z: 1 }, REACH)).toBeNull()
  })
})

describe('a bar on a connector as the router lays it', () => {
  function drawing(kind: ShapeKind, routing: 'straight' | 'orthogonal', targetAt: { x: number; z: number }): ArchDocument {
    const doc = createDocument('bars')
    const layerId = doc.layers[0].id
    doc.nodes.a = createNode({ id: 'a', kind: 'roundedBox', layerId, x: -200, z: 80, size: { width: 160, depth: 80 } })
    doc.nodes.b = createNode({ id: 'b', kind, layerId, x: targetAt.x, z: targetAt.z, size: { width: 150, depth: 110 } })
    doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', routing, style: { arrowStart: 'bar', arrowEnd: 'bar' } })
    return doc
  }

  it('says whose end it is, so that the shape can be found', () => {
    const doc = drawing('diamond', 'straight', { x: 40, z: 0 })
    const { heads } = layoutEdge(getRoutes(doc).get('ab')!, doc.edges.ab.style, { sheets: [], label: null })
    expect(heads.map((head) => head.of)).toEqual([
      { edge: 'ab', end: 'source' },
      { edge: 'ab', end: 'target' },
    ])
    const arrows = layoutEdge(getRoutes(doc).get('ab')!, { ...doc.edges.ab.style, arrowStart: 'arrow', arrowEnd: 'dot' }, { sheets: [], label: null })
    expect(arrows.heads.map((head) => head.of)).toEqual(heads.map((head) => head.of))
  })

  const cases: Array<[string, ShapeKind, 'straight' | 'orthogonal', { x: number; z: number }]> = [
    ['a straight connector to a diamond', 'diamond', 'straight', { x: 40, z: 0 }],
    ['a straight connector to a box', 'box', 'straight', { x: 40, z: -150 }],
    ['a straight connector to a round shape', 'ellipse', 'straight', { x: 60, z: -90 }],
    ['a straight connector to a hexagon', 'hexagon', 'straight', { x: 10, z: 260 }],
    ['a right-angled connector to a diamond', 'diamond', 'orthogonal', { x: 40, z: 0 }],
  ]
  it.each(cases)('%s: square to the line some of the bar is inside a shape; as it is laid a tenth of it at the most', (_name, kind, routing, targetAt) => {
    const doc = drawing(kind, routing, targetAt)
    const { heads } = layoutEdge(getRoutes(doc).get('ab')!, doc.edges.ab.style, { sheets: [], label: null })
    let inside = 0
    let turned = 0
    for (const head of heads) {
      const node = doc.nodes[doc.edges.ab[head.of!.end].nodeId]
      inside += hidden(node, head, head.direction)
      const seat = barSeat(node, head.at, head.direction, head.width / 2, head.length)
      // Where the outline has no say the bar is as the layout has it.
      if (seat === null) continue
      expect(Math.hypot(seat.facing.x, seat.facing.z)).toBeCloseTo(1, 9)
      // None of these shapes has a dent: the bar is at the end of its line.
      expect(seat.at).toEqual(head.at)
      if (degreesOff(head, seat) < 0.01) {
        // Square to its line: nearly all of it shows.
        expect(under(node, head, seat), `${head.of!.end}`).toBeLessThanOrEqual(0.1)
      } else {
        // Along the outline: no corner of it is inside the shape.
        turned++
        expect(under(node, head, { facing: head.direction, at: head.at }), `${head.of!.end}`).toBeGreaterThan(0.1)
        expect(hidden(node, head, seat.facing), `${head.of!.end}`).toBe(0)
        expect(under(node, head, seat), `${head.of!.end}`).toBe(0)
      }
    }
    // The case is one where it matters: as the layout alone has it, a corner of a bar is under a shape.
    if (routing === 'straight') expect(inside).toBeGreaterThan(0)
    // On a straight side met at a slant it lies along the side.
    if (routing === 'straight' && (kind === 'diamond' || kind === 'box')) expect(turned).toBeGreaterThan(0)
  })
})

describe('a bar on the drawings that ship, each connector as it is routed', () => {
  interface Laid { edge: string; end: 'source' | 'target'; node: NodeItem; head: HeadPlacement; seat: BarSeat | null }

  /** Every bar of a drawing whose every end wears one, with the shape it lies against. */
  function bars(id: string): Laid[] {
    const sample = loadSample(id)
    if (!sample) return []
    const doc: ArchDocument = {
      ...sample,
      edges: Object.fromEntries(Object.entries(sample.edges).map(([key, edge]) => [key, { ...edge, style: { ...edge.style, arrowStart: 'bar' as const, arrowEnd: 'bar' as const } }])),
    }
    const routes = getRoutes(doc)
    const out: Laid[] = []
    for (const edge of Object.values(doc.edges)) {
      const route = routes.get(edge.id)
      if (!route) continue
      for (const head of layoutEdge(route, edge.style, { sheets: [], label: null }).heads) {
        if (head.kind !== 'bar' || !head.of) continue
        const node = doc.nodes[edge[head.of.end].nodeId]
        out.push({ edge: edge.id, end: head.of.end, node, head, seat: barSeat(node, head.at, head.direction, head.width / 2, head.length) })
      }
    }
    return out
  }
  const named = (node: NodeItem) => node.label.replace(/\s+/g, ' ')

  it('lies across the dent its end stands in: Pull request and CI pipeline of "Ticket to pull request"', () => {
    const all = bars('ticket-to-pull-request')
    const inADent = [
      all.find((bar) => bar.edge === 'e_agent_to_pull_request' && bar.end === 'target')!,
      all.find((bar) => bar.edge === 'e_pull_request_to_ci' && bar.end === 'source')!,
      all.find((bar) => bar.edge === 'e_pull_request_to_ci' && bar.end === 'target')!,
    ]
    expect(inADent.map((bar) => named(bar.node))).toEqual(['Pull request', 'Pull request', 'CI pipeline'])
    for (const { node, head, seat, edge, end } of inADent) {
      const name = `${edge} ${end}`
      // At the end of its line, in the bite of the artwork, a third of it and more is under the shape.
      expect(under(node, head, { facing: head.direction, at: head.at }), name).toBeGreaterThan(0.3)
      expect(seat, name).not.toBeNull()
      // It is still square to its line, and stands back along it: out of the dent, no further than half its width.
      expect(degreesOff(head, seat!), name).toBeLessThan(0.01)
      const back = { x: head.at.x - seat!.at.x, y: head.at.y - seat!.at.y, z: head.at.z - seat!.at.z }
      const off = Math.hypot(back.x, back.y, back.z)
      expect(off, name).toBeGreaterThan(1.5)
      expect(off, name).toBeLessThan(head.width / 2)
      expect((back.x * head.direction.x + back.y * head.direction.y + back.z * head.direction.z) / off, name).toBeCloseTo(1, 6)
      // No place of it is inside the shape, and each end of its face rests on the shape.
      expect(under(node, head, seat!), name).toBe(0)
      for (const corner of corners(head, seat!.facing, seat!.at).slice(0, 2)) expect(offOutline(node, corner), name).toBeLessThan(0.4)
    }
  })

  it('stays square to its line on a rounded outline: every connector that leaves Coding agent', () => {
    const leaving = bars('ticket-to-pull-request').filter((bar) => named(bar.node) === 'Coding agent' && bar.end === 'source')
    expect(leaving.length).toBeGreaterThanOrEqual(7)
    for (const { node, head, seat, edge } of leaving) {
      expect(seat, edge).not.toBeNull()
      expect(degreesOff(head, seat!), edge).toBeLessThan(0.01)
      expect(seat!.at, edge).toEqual(head.at)
      expect(under(node, head, seat!), edge).toBeLessThanOrEqual(0.1)
    }
  })

  it('lies along the outline where square to its line more than a tenth of it would be under the shape: DECISION MODEL of "Dev workflow"', () => {
    const { node, head, seat } = bars('dev-workflow').find((bar) => bar.edge === 'e_decide_coding_to_agent_coding' && bar.end === 'source')!
    expect(named(node)).toBe('DECISION MODEL')
    expect(under(node, head, { facing: head.direction, at: head.at })).toBeGreaterThan(0.3)
    expect(degreesOff(head, seat!)).toBeGreaterThan(30)
    expect(under(node, head, seat!)).toBe(0)
  })

  it('on no drawing is more than a tenth of a bar under its shape, and none stands further from its end than half its width', () => {
    let count = 0
    let turned = 0
    let off = 0
    for (const info of SAMPLES) {
      for (const { node, head, seat, edge, end } of bars(info.id)) {
        // Where the line stands on end the bar is a plate, and where the outline has no say it is the layout's.
        if (seat === null) continue
        count++
        const name = `${info.id} ${edge} ${end}`
        expect(under(node, head, seat), name).toBeLessThanOrEqual(0.1)
        const away = Math.hypot(seat.at.x - head.at.x, seat.at.y - head.at.y, seat.at.z - head.at.z)
        expect(away, name).toBeLessThan(head.width / 2)
        if (away > 0.01) off++
        if (degreesOff(head, seat) > 10) turned++
      }
    }
    expect(count).toBeGreaterThan(500)
    // A few stand in a dent; fewer than one in ten is turned off square (every one of them on a slanted outline).
    expect(off).toBeGreaterThan(20)
    expect(turned).toBeLessThan(count / 10)
  })

  it('is turned off square only where square to its line more than a tenth of it would be under its shape: every bar of every drawing', () => {
    let turned = 0
    for (const info of SAMPLES) {
      for (const { node, head, seat, edge, end } of bars(info.id)) {
        if (seat === null || degreesOff(head, seat) < 0.01) continue
        turned++
        expect(under(node, head, { facing: head.direction, at: head.at }), `${info.id} ${edge} ${end}`).toBeGreaterThan(0.1)
      }
    }
    expect(turned).toBeGreaterThan(0)
  })
})
