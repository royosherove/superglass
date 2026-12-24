import { describe, expect, it, vi } from 'vitest'
import { freehandSet } from '../../freehand/on'
import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import { homeLoopsOf, patchedHomeLoop, putHomeLoop } from '../../model/homeLoop'
import type { ArchDocument, EdgeItem, NodeItem, Vec3 } from '../../model/types'
import { buildFlatDiagram, shapeExtent } from './build'
import { distanceToPolyline, polylineLength } from './connectors'
import { FREEHAND_ROLE } from './freehand'
import { homeLoopBox, homeLoopHeadPath } from './homeLoops'
import { clipPolyline, readableParts, typicalNameSize } from './parts'
import { flatten, pathBox } from './path'
import { symbolParts, zoneDashes } from './symbols'
import type { FlatConnector, FlatDiagram } from './types'

// These tests are about cutting a diagram into parts, not about routing: connectors run straight from centre
// to centre.
vi.mock('../../geometry/routing', async () => {
  const { edgeAttachY } = await import('../../model/geometry')
  const routeEdge = (doc: ArchDocument, edge: EdgeItem) => {
    const a = doc.nodes[edge.source.nodeId]
    const b = doc.nodes[edge.target.nodeId]
    if (!a || !b) return null
    const p0: Vec3 = { x: a.position.x, y: edgeAttachY(doc, a), z: a.position.z }
    const p1: Vec3 = { x: b.position.x, y: edgeAttachY(doc, b), z: b.position.z }
    const mid: Vec3 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, z: (p0.z + p1.z) / 2 }
    return { id: edge.id, points: [p0, p1], samples: [p0, p1], length: 1, pointAt: () => mid, tangentAt: () => ({ x: 1, y: 0, z: 0 }), labelAt: mid, sourceSide: 'e', targetSide: 'w' }
  }
  const getRoutes = (doc: ArchDocument) => {
    const routes = new Map()
    for (const edge of Object.values(doc.edges)) {
      const route = routeEdge(doc, edge)
      if (route) routes.set(edge.id, route)
    }
    return routes
  }
  return { routeEdge, getRoutes, exactRoutes: getRoutes }
})

/** The room for a diagram on a 16:9 slide, in inches. */
const ROOM = { width: 12.4, height: 6.15 }
/** Names of 15 units at 6 points: inches per unit. */
const MIN_SCALE = 6 / (15 * 72)

function docWith(nodes: NodeItem[], edges: EdgeItem[] = []): ArchDocument {
  const doc = createDocument('Parts')
  for (const n of nodes) doc.nodes[n.id] = { ...n, layerId: doc.layers[0].id }
  for (const e of edges) doc.edges[e.id] = e
  return doc
}

/** `columns` by `rows` boxes, 400 apart across and 300 down, each connected to the next one in its row. */
function grid(columns: number, rows: number): ArchDocument {
  const nodes: NodeItem[] = []
  const edges: EdgeItem[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      nodes.push(createNode({ id: `n${r}_${c}`, layerId: 'x', x: c * 400, z: r * 300, label: `Box ${r}.${c}` }))
      if (c > 0) edges.push(createEdge({ id: `e${r}_${c}`, source: `n${r}_${c - 1}`, target: `n${r}_${c}`, label: c === 1 ? 'first' : '' }))
    }
  }
  return docWith(nodes, edges)
}

const scaleOf = (part: FlatDiagram) => Math.min(ROOM.width / part.bounds.width, ROOM.height / part.bounds.height)
const shapesOf = (part: FlatDiagram) => part.layers.flatMap((l) => l.shapes)
const connectorsOf = (part: FlatDiagram) => part.layers.flatMap((l) => l.connectors)

describe('readableParts', () => {
  it('leaves a diagram that can be read on one page as it is', () => {
    const flat = buildFlatDiagram(grid(4, 3))
    expect(scaleOf(flat)).toBeGreaterThan(MIN_SCALE)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts).toHaveLength(1)
    expect(parts[0]).toBe(flat)
    // a single shape cannot be split, however large
    const one = buildFlatDiagram(docWith([createNode({ id: 'big', layerId: 'x', size: { width: 9000, depth: 80 }, label: 'Big' })]))
    expect(readableParts(one, ROOM, MIN_SCALE)).toEqual([one])
  })

  it('splits a diagram that is too large into parts that can each be read, every shape whole and on one part', () => {
    const flat = buildFlatDiagram(grid(12, 8)) // 4400 by 2100 units between centres
    expect(scaleOf(flat)).toBeLessThan(MIN_SCALE)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) expect(scaleOf(part)).toBeGreaterThanOrEqual(MIN_SCALE * 0.999)
    const ids = parts.flatMap((part) => shapesOf(part).map((s) => s.id))
    expect(ids).toHaveLength(96)
    expect(new Set(ids).size).toBe(96)
    // every shape lies within the frame of its part, with everything it draws
    for (const part of parts) {
      const { x, y, width, height } = part.bounds
      for (const shape of shapesOf(part)) {
        const box = shapeExtent(shape)
        expect(box.minX).toBeGreaterThanOrEqual(x)
        expect(box.maxX).toBeLessThanOrEqual(x + width)
        expect(box.minY).toBeGreaterThanOrEqual(y)
        expect(box.maxY).toBeLessThanOrEqual(y + height)
      }
    }
    // reading order: the first part holds the top-left shape, the last one the bottom-right
    expect(shapesOf(parts[0]).some((s) => s.id === 'n0_0')).toBe(true)
    expect(shapesOf(parts[parts.length - 1]).some((s) => s.id === 'n7_11')).toBe(true)
    // the parts keep the diagram's name, colours and layers
    expect(parts.every((part) => part.name === flat.name && part.ink === flat.ink && part.layers.length === flat.layers.length)).toBe(true)
  })

  it('draws a connector in every part it runs through, stopping at the frame without a head', () => {
    const flat = buildFlatDiagram(grid(12, 1))
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    const [first, second] = parts
    const last = shapesOf(first).length - 1
    // the connector that leaves the first part: it starts at its shape and ends on the frame, without its arrowhead
    const leaving = connectorsOf(first).find((c) => c.id === `e0_${last + 1}`)!
    expect(leaving.endHead).toBe('none')
    expect(leaving.points[leaving.points.length - 1].x).toBeCloseTo(first.bounds.x + first.bounds.width, 6)
    // … and arrives in the second part from its frame, with its arrowhead
    const arriving = connectorsOf(second).find((c) => c.id === `e0_${last + 1}`)!
    expect(arriving.endHead).toBe('arrow')
    expect(arriving.points[0].x).toBeCloseTo(second.bounds.x, 6)
    // connectors inside a part are untouched, and a label stays with its connector
    const whole = connectorsOf(first).find((c) => c.id === 'e0_1')!
    expect(whole).toEqual(connectorsOf(flat).find((c) => c.id === 'e0_1'))
    expect(whole.label?.text).toBe('first')
    expect(parts.flatMap(connectorsOf).filter((c) => c.label).map((c) => c.label!.text)).toEqual(['first'])
  })

  const loopsOf = (part: FlatDiagram) => part.layers.flatMap((l) => l.homeLoops)
  /** Three rows of twelve boxes with two loops in the middle row: between its first two boxes, and from its first to its last. */
  const gridWithLoops = (): ArchDocument => {
    const doc = grid(12, 3)
    putHomeLoop(doc, { id: 'h_near', home: 'n1_0', end: 'n1_1', color: '#41e0ff' })
    putHomeLoop(doc, { id: 'h_far', home: 'n1_0', end: 'n1_11', color: '#3ddc97' })
    return doc
  }

  it('draws a loop between two shapes of a part whole, and nothing of it in a part that it does not run through', () => {
    const flat = buildFlatDiagram(gridWithLoops())
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(2)
    const near = loopsOf(flat).find((loop) => loop.id === 'h_near')!
    expect(loopsOf(parts[0]).find((loop) => loop.id === 'h_near')).toEqual(near)
    const { x, y, width, height } = parts[0].bounds
    const box = homeLoopBox(near)
    expect([box.minX >= x, box.minY >= y, box.maxX <= x + width, box.maxY <= y + height]).toEqual([true, true, true, true])
    expect(loopsOf(parts[parts.length - 1]).map((loop) => loop.id)).toEqual(['h_far'])
  })

  it('draws a loop in every part it runs through, cut at the frame, with an arrowhead only where the whole head lies in the frame', () => {
    const flat = buildFlatDiagram(gridWithLoops())
    const whole = loopsOf(flat).find((loop) => loop.id === 'h_far')!
    expect(whole.heads).toHaveLength(2)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    const pieces = parts.map((part) => loopsOf(part).find((loop) => loop.id === 'h_far')!)
    let heads = 0
    parts.forEach((part, at) => {
      const { x, y, width, height } = part.bounds
      const inFrame = (p: { x: number; y: number }) => p.x >= x - 1e-6 && p.x <= x + width + 1e-6 && p.y >= y - 1e-6 && p.y <= y + height + 1e-6
      expect(pieces[at].stretches.length).toBeGreaterThan(0)
      expect(pieces[at].stretches.flat().every(inFrame)).toBe(true)
      // Cut, not whole: no part holds the loop from its home to its end.
      expect(pieces[at].stretches).not.toEqual(whole.stretches)
      for (const head of pieces[at].heads) {
        const box = pathBox(homeLoopHeadPath(head, whole.width))!
        expect(inFrame({ x: box.minX, y: box.minY }) && inFrame({ x: box.maxX, y: box.maxY })).toBe(true)
        heads++
      }
      expect([pieces[at].id, pieces[at].name, pieces[at].color]).toEqual([whole.id, whole.name, whole.color])
    })
    // Its two arrowheads stand about the middle of the rows: the part there draws both, the first and the last part none.
    expect(heads).toBe(2)
    expect([pieces[0].heads, pieces[pieces.length - 1].heads]).toEqual([[], []])
    // A stretch that leaves a part ends on its frame.
    const first = parts[0].bounds
    expect(pieces[0].stretches.some((run) => Math.abs(run[run.length - 1].x - (first.x + first.width)) < 1e-6 || Math.abs(run[0].x - (first.x + first.width)) < 1e-6)).toBe(true)
  })

  it('draws a text of a loop in the one part that holds its place, and in no other part that the loop runs through', () => {
    const doc = gridWithLoops()
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toContain('h_far')
    putHomeLoop(doc, patchedHomeLoop(doc, 'h_far', { outLabel: 'asks', backLabel: 'answers' })!)
    const flat = buildFlatDiagram(doc)
    expect(loopsOf(flat).find((loop) => loop.id === 'h_far')!.labels).toHaveLength(2)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    const drawn = parts.flatMap((part) => {
      const { x, y, width, height } = part.bounds
      const labels = loopsOf(part).find((loop) => loop.id === 'h_far')?.labels ?? []
      for (const label of labels) expect(label.x >= x && label.x <= x + width && label.y >= y && label.y <= y + height).toBe(true)
      return labels.map((label) => label.text)
    })
    expect(parts.length).toBeGreaterThan(1)
    expect(drawn.filter((text) => text === 'asks').length).toBeLessThanOrEqual(1)
    expect(drawn.filter((text) => text === 'answers').length).toBeLessThanOrEqual(1)
    expect(drawn.length).toBeGreaterThanOrEqual(1)
  })

  it('draws nothing of a loop in a part whose frame the loop swings past', () => {
    // One row of boxes: the loop from the first to the last swings further above and below the row than a part is high.
    const doc = grid(12, 1)
    putHomeLoop(doc, { id: 'h_far', home: 'n0_0', end: 'n0_11', color: '#3ddc97' })
    const parts = readableParts(buildFlatDiagram(doc), ROOM, MIN_SCALE)
    expect(parts.map((part) => loopsOf(part).length)).toEqual([1, 0, 1])
  })

  /** The part that draws the shape. */
  const partWith = (parts: FlatDiagram[], id: string) => parts.find((part) => shapesOf(part).some((s) => s.id === id))!
  /** Sends a connector on a detour `rise` units above its two ends. */
  const detour = (connector: FlatConnector, rise: number) => {
    const a = connector.points[0]
    const b = connector.points[connector.points.length - 1]
    connector.points = [a, { x: a.x, y: a.y - rise }, { x: b.x, y: b.y - rise }, b]
  }

  it('draws a connector between two shapes of a part whole, however far it swings out, while the part can still be read', () => {
    const flat = buildFlatDiagram(grid(12, 1))
    const near = connectorsOf(flat).find((c) => c.id === 'e0_1')!
    const far = connectorsOf(flat).find((c) => c.id === 'e0_2')!
    // one route swings 300 units above the row of boxes, the other further than a page is tall at this scale
    detour(near, 300)
    detour(far, 3000)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    const part = partWith(parts, 'n0_0')
    expect(shapesOf(part).map((s) => s.id)).toEqual(expect.arrayContaining(['n0_1', 'n0_2']))
    // the first is drawn as it is, and the frame has grown to hold it with the padding around it
    expect(connectorsOf(part).filter((c) => c.id === 'e0_1')).toEqual([near])
    expect(connectorsOf(part).find((c) => c.id === 'e0_1')).toBe(near)
    expect(part.bounds.y).toBeLessThanOrEqual(-300 - 40)
    expect(scaleOf(part)).toBeGreaterThanOrEqual(MIN_SCALE * 0.999)
    // the second would make the part too small to read: it stops at the frame, with its head where it ends
    const stubs = connectorsOf(part).filter((c) => c.id === 'e0_2')
    expect(stubs).toHaveLength(2)
    expect(stubs.map((c) => c.endHead)).toEqual(['none', 'arrow'])
    expect(stubs[0].points[stubs[0].points.length - 1].y).toBeCloseTo(part.bounds.y, 6)
    expect(part.bounds.y).toBeGreaterThan(-3000)
  })

  it('draws the short line of a connector between two shapes that stand one over the other whole, on the part of its shape and on no other', () => {
    const doc = grid(12, 1)
    const upper = createLayer('Upper', 1)
    doc.layers.push(upper)
    doc.nodes.over = createNode({ id: 'over', layerId: upper.id, x: 0, z: 0, label: 'Over' })
    doc.edges.down = createEdge({ id: 'down', source: 'over', target: 'n0_0', label: 'checks' })
    const flat = buildFlatDiagram(doc)
    const line = connectorsOf(flat).find((c) => c.id === 'down')!
    expect(line.upright).toBe(true)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.filter((part) => connectorsOf(part).some((c) => c.id === 'down'))).toEqual([partWith(parts, 'over')])
    expect(connectorsOf(partWith(parts, 'over')).find((c) => c.id === 'down')).toEqual(line)
  })

  it('draws a zone that holds shapes of one part only whole on that part', () => {
    const doc = grid(12, 1)
    // around the first two boxes, and reaching far above them
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 200, z: -100, size: { width: 700, depth: 440 }, label: 'Two of them' })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id }
    const flat = buildFlatDiagram(doc)
    const whole = shapesOf(flat).find((s) => s.id === 'zone')!
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    const part = partWith(parts, 'n0_0')
    expect(shapesOf(part)[0]).toBe(whole)
    expect(part.bounds.y).toBeLessThanOrEqual(-320 - 40)
    expect(scaleOf(part)).toBeGreaterThanOrEqual(MIN_SCALE * 0.999)
    // no other part has anything of it
    expect(parts.filter((other) => shapesOf(other).some((s) => s.id === 'zone'))).toEqual([part])
  })

  it('gives a stretch its connector’s head only on the part that draws what the head points at', () => {
    const doc = grid(12, 1)
    // a wide box in the second part that reaches back to within the first part's frame, and a connector to it
    doc.nodes.n0_4 = { ...doc.nodes.n0_4, size: { ...doc.nodes.n0_4.size, width: 700 } }
    doc.edges.far = createEdge({ id: 'far', source: 'n0_1', target: 'n0_4' })
    const flat = buildFlatDiagram(doc)
    const whole = connectorsOf(flat).find((c) => c.id === 'far')!
    const end = whole.points[whole.points.length - 1]
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    const from = partWith(parts, 'n0_1')
    const to = partWith(parts, 'n0_4')
    expect(from).not.toBe(to)
    // the connector ends inside the first part's frame, where the wide box is not drawn: no head there
    expect(end.x).toBeLessThan(from.bounds.x + from.bounds.width)
    const leaving = connectorsOf(from).filter((c) => c.id === 'far')
    expect(leaving).toHaveLength(1)
    expect(leaving[0].points[leaving[0].points.length - 1]).toEqual(end)
    expect(leaving[0].endHead).toBe('none')
    // … and it has its head on the part that draws the box
    const arriving = connectorsOf(to).filter((c) => c.id === 'far')
    expect(arriving).toHaveLength(1)
    expect(arriving[0].endHead).toBe('arrow')
    expect(arriving[0].points[arriving[0].points.length - 1]).toEqual(end)
  })

  it('keeps a label whose place lies between the parts, on the nearest stretch of its connector', () => {
    const doc = grid(12, 1)
    const flat = buildFlatDiagram(doc)
    const [first, second] = readableParts(flat, ROOM, MIN_SCALE)
    const last = shapesOf(first).length - 1
    // label the connector that leaves the first part: the middle of it is in neither part's frame
    doc.edges[`e0_${last + 1}`].label = 'across'
    const labelled = buildFlatDiagram(doc)
    const spot = connectorsOf(labelled).find((c) => c.id === `e0_${last + 1}`)!.label!
    expect(spot.x).toBeGreaterThan(first.bounds.x + first.bounds.width)
    expect(spot.x).toBeLessThan(second.bounds.x)

    const parts = readableParts(labelled, ROOM, MIN_SCALE)
    const carrying = parts.flatMap((part) => connectorsOf(part).filter((c) => c.label?.text === 'across').map((c) => ({ part, piece: c })))
    expect(carrying).toHaveLength(1)
    const [{ part, piece }] = carrying
    const label = piece.label!
    // it lies on its stretch, with all of it inside the part's frame
    expect(distanceToPolyline({ x: label.x, y: label.y }, piece.points)).toBeLessThan(1e-6)
    expect(label.x - label.width / 2).toBeGreaterThanOrEqual(part.bounds.x)
    expect(label.x + label.width / 2).toBeLessThanOrEqual(part.bounds.x + part.bounds.width)
    expect({ ...label, x: 0, y: 0 }).toEqual({ ...spot, x: 0, y: 0 })
    // the other labels are where they were
    expect(parts.flatMap(connectorsOf).filter((c) => c.label).map((c) => c.label!.text).sort()).toEqual(['across', 'first'])
  })

  it('draws a zone in every part that has shapes on it, cut to the frame, with its title in the corner', () => {
    const doc = grid(12, 1)
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 2200, z: 0, size: { width: 4800, depth: 300 }, label: 'Everything' })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id }
    const far = createNode({ id: 'far', layerId: 'x', kind: 'zone', x: 0, z: 900, size: { width: 200, depth: 100 }, label: 'Far away' })
    doc.nodes.far = { ...far, layerId: doc.layers[0].id }
    const parts = readableParts(buildFlatDiagram(doc), ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const zones = shapesOf(part).filter((s) => s.kind === 'zone')
      // the zone that holds nothing of this part is left out
      expect(zones.map((z) => z.id)).toEqual(['zone'])
      const [cut] = zones
      expect(cut.width).toBeLessThan(4800)
      expect(cut.cx - cut.width / 2).toBeGreaterThan(part.bounds.x)
      expect(cut.cx + cut.width / 2).toBeLessThan(part.bounds.x + part.bounds.width)
      // zones stay first, under the shapes
      expect(shapesOf(part)[0]).toBe(cut)
      expect(cut.label).toMatchObject({ text: 'Everything', x: -cut.width / 2 + 12, y: -cut.height / 2 + 12 })
      // The wall's band is cut with its zone: it runs along the cut frame's own edge.
      expect(cut.parts.map((part) => part.role)).toEqual(['wall', 'body'])
      expect(Math.max(...cut.parts[0].path.flatMap((c) => ('x' in c ? [c.x] : [])))).toBeCloseTo(cut.width / 2, 6)
    }
  })

  it('cuts a zone that says a corner radius with the corner of the whole zone, at most half of what is left of it', () => {
    const doc = grid(12, 1)
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 2200, z: 0, size: { width: 4800, depth: 300 }, label: 'Everything', style: { radius: 90 } })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id }
    const parts = readableParts(buildFlatDiagram(doc), ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const cut = shapesOf(part).find((s) => s.id === 'zone')!
      expect(cut.width).toBeLessThan(4800)
      expect(cut.parts.map((piece) => piece.path)).toEqual(symbolParts('zone', cut.width, cut.height, undefined, 90).map((piece) => piece.path))
      expect(cut.parts.map((piece) => piece.path)).not.toEqual(symbolParts('zone', cut.width, cut.height).map((piece) => piece.path))
    }
  })

  it('seats the mark of a cut zone\'s state at the bottom left of what is left of it on every part', () => {
    const doc = grid(12, 1)
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 2200, z: 0, size: { width: 4800, depth: 300 }, label: 'Everything' })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id, state: 'planned' }
    const parts = readableParts(buildFlatDiagram(doc, { states: true }), ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const [cut] = shapesOf(part).filter((s) => s.kind === 'zone')
      expect(cut.marks).toHaveLength(1)
      const [mark] = cut.marks ?? []
      expect(mark).toMatchObject({ form: 'planned', says: 'State: planned' })
      // The mark that a whole zone of the cut frame's size wears, at that frame's own corner.
      const whole = createNode({ id: 'whole', layerId: 'x', kind: 'zone', size: { width: cut.width, depth: cut.height } })
      expect(cut.marks).toEqual(buildFlatDiagram(docWith([{ ...whole, state: 'planned' }]), { states: true }).layers[0].shapes[0].marks)
      expect(mark.x).toBeLessThan(-cut.width / 2 + 2 * mark.radius)
      expect(mark.y).toBeGreaterThan(cut.height / 2 - 2 * mark.radius)
      expect(shapeExtent(cut).minX).toBeLessThanOrEqual(cut.cx + mark.x - mark.radius)
    }
  })

  it('cuts a zone whose line is drawn by hand with an exact line round the cut frame, along the edge of its floor', () => {
    const doc = grid(12, 1)
    doc.settings.shapeTheme = freehandSet()!
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 2200, z: 0, size: { width: 4800, depth: 300 }, label: 'Everything' })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id }
    const flat = buildFlatDiagram(doc)
    const whole = shapesOf(flat).find((s) => s.id === 'zone')!
    expect(whole.parts.map((one) => one.role)).toEqual(['wall', 'body', FREEHAND_ROLE])
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const cut = shapesOf(part).find((s) => s.id === 'zone')!
      expect(cut.width).toBeLessThan(4800)
      expect(cut.parts.map((one) => one.role)).toEqual(['wall', 'body', FREEHAND_ROLE])
      const [, floor, line] = cut.parts
      expect(line.path).toEqual(floor.path)
      expect(pathBox(line.path)?.maxX).toBeCloseTo(cut.width / 2, 6)
      expect(line).toMatchObject({ fill: null, stroke: whole.parts[2].stroke, strokeWidth: 2 })
      expect(floor.stroke).toBeNull()
    }
  })

  it('cuts a dashed zone whose dashes are drawn by hand with whole exact dashes round the cut frame: the pen drew the whole zone', () => {
    const doc = grid(12, 1)
    doc.settings.shapeTheme = freehandSet()!
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 2200, z: 0, size: { width: 4800, depth: 300 }, label: 'Everything', style: { dash: 'dashed' } })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id }
    const flat = buildFlatDiagram(doc)
    const whole = shapesOf(flat).find((s) => s.id === 'zone')!
    expect(whole.parts[1].path).not.toEqual(zoneDashes(4800, 300, 2, 'dashed').path)
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const cut = shapesOf(part).find((s) => s.id === 'zone')!
      expect(cut.width).toBeLessThan(4800)
      expect(cut.parts.map((one) => one.role)).toEqual(['body', 'dashes'])
      const exact = zoneDashes(cut.width, cut.height, 2, 'dashed')
      expect(cut.parts[1]).toMatchObject({ path: exact.path, dash: exact.pattern, strokeWidth: exact.wide, stroke: whole.parts[1].stroke })
    }
  })

  it('cuts a dashed zone with its dashes: the floor and one line of whole dashes round the cut frame', () => {
    const doc = grid(12, 1)
    const zone = createNode({ id: 'zone', layerId: 'x', kind: 'zone', x: 2200, z: 0, size: { width: 4800, depth: 300 }, label: 'Everything', style: { dash: 'dashed' } })
    doc.nodes.zone = { ...zone, layerId: doc.layers[0].id }
    const parts = readableParts(buildFlatDiagram(doc), ROOM, MIN_SCALE)
    expect(parts.length).toBeGreaterThan(1)
    for (const part of parts) {
      const cut = shapesOf(part).find((s) => s.id === 'zone')!
      expect(cut.width).toBeLessThan(4800)
      expect(cut.parts.map((one) => one.role)).toEqual(['body', 'dashes'])
      const [floor, frame] = cut.parts
      expect(pathBox(floor.path)!.maxX).toBeCloseTo(cut.width / 2, 6)
      expect(pathBox(frame.path)!.maxX).toBeCloseTo(cut.width / 2 - frame.strokeWidth / 2, 6)
      // The dashes close round the frame that is drawn, not round the whole zone's.
      const [points] = flatten(frame.path, 64)
      const turns = polylineLength([...points, points[0]]) / (frame.dash![0] + frame.dash![1])
      expect(Math.abs(turns - Math.round(turns))).toBeLessThan(0.01)
    }
  })

  it('joins a shape that the grid leaves alone to the part next to it, when the two can be read together', () => {
    // three columns of three, a single box 300 past them, a wide gap, and three more columns of three
    const column = (x: number, tag: string) => [0, 1, 2].map((r) => createNode({ id: `${tag}${r}`, layerId: 'x', x, z: r * 300, label: `${tag}${r}` }))
    const lone = createNode({ id: 'lone', layerId: 'x', x: 1900, z: 0, label: 'Alone' })
    const left = [...column(0, 'a'), ...column(400, 'b'), ...column(800, 'c')]
    const right = [...column(3800, 'd'), ...column(4200, 'e'), ...column(4600, 'f')]
    const flat = buildFlatDiagram(docWith([...left, lone, ...right], [createEdge({ id: 'e', source: 'c0', target: 'lone' })]))
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    // the grid has three cells across and the middle one holds the single box: it is no part of its own
    expect(parts.map((part) => shapesOf(part).length)).toEqual([10, 9])
    expect(shapesOf(parts[0]).map((s) => s.id)).toContain('lone')
    for (const part of parts) expect(scaleOf(part)).toBeGreaterThanOrEqual(MIN_SCALE * (1 - 1e-6))
    // its connector is whole on that part now, where it would have been two stubs
    const [connector] = connectorsOf(parts[0])
    expect([connector.endHead, connectorsOf(parts[1])]).toEqual(['arrow', []])
    expect(connector.points).toEqual(connectorsOf(flat)[0].points)
  })

  it('leaves a shape or two on a part of their own when no neighbour can be read with them', () => {
    const column = (x: number, tag: string) => [0, 1, 2].map((r) => createNode({ id: `${tag}${r}`, layerId: 'x', x, z: r * 300, label: `${tag}${r}` }))
    const far = createNode({ id: 'far', layerId: 'x', x: 2600, z: 0, label: 'Far away' })
    const flat = buildFlatDiagram(docWith([...column(0, 'a'), ...column(400, 'b'), ...column(800, 'c'), ...column(1200, 'd'), far]))
    const parts = readableParts(flat, ROOM, MIN_SCALE)
    expect(parts.map((part) => shapesOf(part).length)).toEqual([12, 1])
    for (const part of parts) expect(scaleOf(part)).toBeGreaterThanOrEqual(MIN_SCALE * (1 - 1e-6))
    // … nor with a tolerance of a fifth: together the names would be under 5 points here
    expect(readableParts(flat, ROOM, MIN_SCALE, 1.2).map((part) => shapesOf(part).length)).toEqual([12, 1])
  })

  it('joins a shape that would stay alone to a neighbour it can nearly be read with, when given a tolerance', () => {
    // as above, but the single box is 1300 past the left columns: with them, the names come out at 5.7 points
    const column = (x: number, tag: string) => [0, 1, 2].map((r) => createNode({ id: `${tag}${r}`, layerId: 'x', x, z: r * 300, label: `${tag}${r}` }))
    const lone = createNode({ id: 'lone', layerId: 'x', x: 2100, z: 0, label: 'Alone' })
    const left = [...column(0, 'a'), ...column(400, 'b'), ...column(800, 'c')]
    const right = [...column(3800, 'd'), ...column(4200, 'e'), ...column(4600, 'f')]
    const flat = buildFlatDiagram(docWith([...left, lone, ...right], [createEdge({ id: 'e', source: 'c0', target: 'lone' })]))
    // held to the smallest size, the box is a part of its own, with a stub of its connector
    const strict = readableParts(flat, ROOM, MIN_SCALE)
    expect(strict.map((part) => shapesOf(part).length)).toEqual([9, 1, 9])
    expect(connectorsOf(strict[1])).toHaveLength(1)
    expect(connectorsOf(strict[1])[0].points[0].x).toBeCloseTo(strict[1].bounds.x, 6)

    const parts = readableParts(flat, ROOM, MIN_SCALE, 1.2)
    expect(parts.map((part) => shapesOf(part).length)).toEqual([10, 9])
    expect(shapesOf(parts[0]).map((s) => s.id)).toContain('lone')
    // the part that took it in is under the smallest size by less than the tolerance; the other is untouched
    expect(scaleOf(parts[0])).toBeLessThan(MIN_SCALE)
    expect(scaleOf(parts[0])).toBeGreaterThanOrEqual(MIN_SCALE / 1.2)
    expect(parts[1]).toEqual(strict[2])
    // its connector is whole there
    const [connector] = connectorsOf(parts[0])
    expect([connector.endHead, connectorsOf(parts[1])]).toEqual(['arrow', []])
    expect(connector.points).toEqual(connectorsOf(flat)[0].points)
  })

  it('takes the size of the names from the diagram: the size three quarters of them reach, and never under 12', () => {
    const sized = (sizes: number[]) => buildFlatDiagram(docWith(sizes.map((fontSize, i) => createNode({ id: `n${i}`, layerId: 'x', x: i * 300, label: 'Name', style: { fontSize } }))))
    expect(typicalNameSize(sized([15, 15, 15, 15]))).toBe(15)
    expect(typicalNameSize(sized([8, 20, 20, 20, 20, 20, 20, 20]))).toBe(20)
    expect(typicalNameSize(sized([4, 4, 4, 4]))).toBe(12)
    expect(typicalNameSize(buildFlatDiagram(createDocument('Empty')))).toBe(15)
  })
})

describe('clipPolyline', () => {
  const box = { minX: 0, minY: 0, maxX: 100, maxY: 100 }

  it('keeps a path inside the box whole, and says that it is', () => {
    const points = [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }]
    expect(clipPolyline(points, box)).toEqual([{ points, fromStart: true, toEnd: true }])
  })

  it('cuts a path where it crosses the box, into as many stretches as lie in it', () => {
    const pieces = clipPolyline([{ x: -50, y: 50 }, { x: 150, y: 50 }, { x: 150, y: 20 }, { x: 50, y: 20 }], box)
    expect(pieces).toEqual([
      { points: [{ x: 0, y: 50 }, { x: 100, y: 50 }], fromStart: false, toEnd: false },
      { points: [{ x: 100, y: 20 }, { x: 50, y: 20 }], fromStart: false, toEnd: true },
    ])
    expect(clipPolyline([{ x: -50, y: -50 }, { x: -10, y: 200 }], box)).toEqual([])
  })
})
