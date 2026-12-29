import { beforeEach, describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { BEAT_MS, phaseAt } from '../../hoverFlow/pace'
import { createLayer, createNode } from '../../model/defaults'
import { neighboursOf } from '../../model/neighbours'
import { asPlainConnector, SANKEY_LIMITS } from '../../model/sankey'
import { drawing, wire } from '../../model/testing/drawing'
import { band, withSankeyOf, type Link } from '../../model/testing/sankeys'
import type { ArchDocument, ID } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../../ui/connectTo/reach'
import { sidesOf } from '../../ui/neighbours/map'
import { onStageOf, wayOfTile } from '../../ui/neighbours/ways'
import { shapeName } from '../../ui/wrap/words'
import { routeTable, sampleRoute } from '../flow/routeTable'
import { flowLines, placeDots, placeHeads, spaceDots } from './dots'
import type { FlowLine } from './dots'
import { HEAD_PER_DOT, MOST_A_LINE, SPACE_PX } from './figures'
import { kiln, KILN, kilnWithYard } from './testing'

/*
 * Which connectors of a shape get dots and where each dot stands at a moment of the beat: numbers alone, on a
 * drawing with one connector of each kind and the router's own routes. A pixel of the stage covers a quarter of
 * a unit of the drawing unless a row says otherwise, and every time is handed in.
 */

/** How many units of the drawing a pixel of the stage covers in these rows. */
const UNITS = 0.25

/** A drawing around "hub": a hand-off from "feeds" and one to "takes", a call to "asked", a use of "tool", a relation with "peer", arrows at both ends to "pair", an arrow at the start alone to "back". */
function oneOfEachKind(): ArchDocument {
  const doc = drawing(['feeds', 'hub', 'takes', 'asked', 'tool', 'peer', 'pair', 'back'], [
    wire('in', 'feeds', 'hub'),
    wire('out', 'hub', 'takes'),
    wire('call', 'hub', 'asked', '', { role: 'call' }),
    wire('use', 'hub', 'tool', '', { role: 'uses' }),
    wire('relation', 'hub', 'peer', '', { role: 'link' }),
    wire('bothEnds', 'hub', 'pair', '', undefined, { arrowStart: 'arrow', arrowEnd: 'arrow' }),
    wire('startAlone', 'hub', 'back', '', undefined, { arrowStart: 'arrow', arrowEnd: 'none' }),
  ])
  return doc
}

const everyShape = () => true
const noWait = () => false
/** A pixel of the stage covers this many units of the drawing, everywhere. */
const pixelOf = (units: number) => () => units

/** The lines of a shape's connectors that carry, spaced for a view in which a pixel covers `units`. */
function linesOf(doc: ArchDocument, shape: ID, { units = UNITS, plan = false, onStage = everyShape as (shape: { id: ID }) => boolean, wearsWait = noWait as (id: ID) => boolean } = {}): FlowLine[] {
  const lines = flowLines(doc, shape, getRoutes(doc), onStage, wearsWait)
  spaceDots(lines, pixelOf(units), plan)
  return lines
}

type Spot = { x: number; y: number; z: number }

/** Where the dots of each line stand at `phase`, by the line's connector. */
function dotsAt(lines: readonly FlowLine[], phase: number): Map<ID, Spot[]> {
  const out = new Float32Array(lines.reduce((sum, line) => sum + line.slots, 0) * 16)
  placeDots(lines, phase, out)
  return new Map(
    lines.map((line) => {
      const spots: Spot[] = []
      for (let slot = line.first; slot < line.first + line.slots; slot++) if (out[slot * 16] > 0) spots.push({ x: out[slot * 16 + 12], y: out[slot * 16 + 13], z: out[slot * 16 + 14] })
      return [line.id, spots]
    }),
  )
}

const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

/** How far along its line a dot is, in stretches of the line's table, counted from the end of the line that is at `shape`. */
function fromShapeAlong(doc: ArchDocument, shape: ID, line: FlowLine, dot: Spot): number {
  const { points, segments } = line.table
  const pointAt = (i: number) => ({ x: points[i * 3], z: points[i * 3 + 2] })
  let along = 0
  let least = Infinity
  for (let i = 0; i < segments; i++) {
    const [a, b] = [pointAt(i), pointAt(i + 1)]
    const span = (b.x - a.x) ** 2 + (b.z - a.z) ** 2
    const t = span > 0 ? Math.min(1, Math.max(0, ((dot.x - a.x) * (b.x - a.x) + (dot.z - a.z) * (b.z - a.z)) / span)) : 0
    const off = far(dot, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    if (off < least) [least, along] = [off, i + t]
  }
  const at = doc.nodes[shape].position
  return far(pointAt(0), at) < far(pointAt(segments), at) ? along : segments - along
}

/** How far along its line each dot of a connector is from a shape, at two moments a third of a beat apart. */
function fromShape(doc: ArchDocument, shape: ID, connector: ID): { before: number[]; after: number[] } {
  const lines = linesOf(doc, shape)
  const line = lines.find((one) => one.id === connector)!
  const along = (phase: number) => dotsAt(lines, phase).get(connector)!.map((dot) => fromShapeAlong(doc, shape, line, dot))
  return { before: along(0.2), after: along(0.5) }
}

/** How far `spot` is from the nearest stretch of a line's table: in space, or `fromAbove` as a camera that looks straight down sees it. */
function offRoute(spot: Spot, points: Float32Array, fromAbove: boolean): number {
  const up = fromAbove ? 0 : 1
  let least = Infinity
  for (let i = 0; i + 5 < points.length; i += 3) {
    const [ax, ay, az, bx, by, bz] = [points[i], points[i + 1], points[i + 2], points[i + 3], points[i + 4], points[i + 5]]
    const [dx, dy, dz] = [bx - ax, (by - ay) * up, bz - az]
    const span = dx * dx + dy * dy + dz * dz
    const t = span > 0 ? Math.min(1, Math.max(0, ((spot.x - ax) * dx + (spot.y - ay) * up * dy + (spot.z - az) * dz) / span)) : 0
    least = Math.min(least, Math.hypot(spot.x - ax - dx * t, (spot.y - ay) * up - dy * t, spot.z - az - dz * t))
  }
  return least
}

describe('which connectors of a shape get dots', () => {
  const doc = oneOfEachKind()

  it('a hand-off that comes in: its dots move toward the shape between two frames', () => {
    const { before, after } = fromShape(doc, 'hub', 'in')

    expect(before.length).toBeGreaterThan(0)
    before.forEach((was, dot) => expect(after[dot]).toBeLessThan(was))
  })

  it('a hand-off that goes out: its dots move away from the shape', () => {
    const { before, after } = fromShape(doc, 'hub', 'out')

    expect(before.length).toBeGreaterThan(0)
    before.forEach((was, dot) => expect(after[dot]).toBeGreaterThan(was))
  })

  it('a call: its dots move the way it asks', () => {
    const { before, after } = fromShape(doc, 'hub', 'call')

    expect(before.length).toBeGreaterThan(0)
    before.forEach((was, dot) => expect(after[dot]).toBeGreaterThan(was))
  })

  it('a use and a relation: no dot', () => {
    const ids = linesOf(doc, 'hub').map((line) => line.id)

    expect(ids).not.toContain('use')
    expect(ids).not.toContain('relation')
  })

  it('arrows at both ends: one row, the way of the connector', () => {
    expect(linesOf(doc, 'hub').filter((line) => line.id === 'bothEnds')).toHaveLength(1)
    const { before, after } = fromShape(doc, 'hub', 'bothEnds')
    before.forEach((was, dot) => expect(after[dot]).toBeGreaterThan(was))
  })

  it('an arrow at the start alone: no dot', () => {
    expect(linesOf(doc, 'hub').map((line) => line.id)).toEqual(['in', 'out', 'call', 'bothEnds'])
  })

  it('a connector that wears the sign of a wait: no dot', () => {
    expect(linesOf(doc, 'hub', { wearsWait: (id) => id === 'out' }).map((line) => line.id)).toEqual(['in', 'call', 'bothEnds'])
  })
})

describe('a neighbour that is not on the stage', () => {
  beforeEach(() => {
    const doc = drawing(['hub', 'seen'], [wire('toSeen', 'hub', 'seen'), wire('toUnseen', 'hub', 'unseen')])
    doc.layers.push({ ...createLayer('Closed', 1, 'closed'), visible: false })
    doc.nodes.unseen = createNode({ id: 'unseen', layerId: 'closed', kind: 'box', label: 'unseen', x: 0, z: 200 })
    useDoc.setState({ doc })
    useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] } })
  })

  it('on a layer whose eye is closed: no dot, and the stroke of the card wears no way', () => {
    const { doc } = useDoc.getState()
    const tiles = sidesOf(doc, neighboursOf(doc, 'hub'), keptFromHand(doc)).out

    expect(linesOf(doc, 'hub', { onStage: onStageOf(doc) as (shape: { id: ID }) => boolean }).map((line) => line.id)).toEqual(['toSeen'])
    expect(Object.fromEntries(tiles.map((tile) => [tile.other.id, wayOfTile(tile)]))).toEqual({ seen: 'one', unseen: null })
  })
})

describe('a connector that the phase in hand has not', () => {
  const doc = oneOfEachKind()
  const shapes = Object.keys(doc.nodes)
  const lined = () => linesOf(doc, 'hub').map((line) => line.id)

  beforeEach(() => {
    useDoc.setState({ doc })
    useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null })
    return () => useUI.getState().holdPhase(null)
  })

  it('gone from the phase, with the shapes at both its ends there: no dot, and the others keep theirs', () => {
    useUI.getState().holdPhase({ phase: 'later', shapes, gone: ['in'] })
    expect(lined()).toEqual(['out', 'call', 'bothEnds'])
  })

  it('no phase in hand, and a phase that has every connector: every line that carries has its dots', () => {
    expect(lined()).toEqual(['in', 'out', 'call', 'bothEnds'])
    useUI.getState().holdPhase({ phase: 'later', shapes, gone: [] })
    expect(lined()).toEqual(['in', 'out', 'call', 'bothEnds'])
  })
})

describe('how many dots a line gets', () => {
  const doc = oneOfEachKind()
  const count = (units: number) => dotsAt(linesOf(doc, 'hub', { units }), 0.5).get('out')!.length

  it('a line shorter than two spaces on the screen: no dot', () => {
    const [line] = linesOf(doc, 'hub').filter((one) => one.id === 'out')
    const short = (line.table.length / (2 * SPACE_PX)) * 1.01

    expect(count(short)).toBe(0)
    expect(count(short / 1.02)).toBeGreaterThan(0)
  })

  it('a long line: the most and no more', () => {
    for (const phase of [0, 0.25, 0.5, 0.999]) expect(dotsAt(linesOf(doc, 'hub', { units: 0.001 }), phase).get('out')).toHaveLength(MOST_A_LINE)
  })
})

describe('where the first dot of a line stands as the beat goes', () => {
  const doc = oneOfEachKind()
  const lines = linesOf(doc, 'hub')
  const [line] = lines.filter((one) => one.id === 'out')
  const start = { x: line.table.points[0], z: line.table.points[2] }
  const first = (now: number) => far(dotsAt(lines, phaseAt(now, 1000)).get('out')![0], start)

  it('nothing gone of the beat: at the start of its line', () => {
    expect(first(1000)).toBeCloseTo(0, 3)
  })

  it('half a beat gone: half a space on', () => {
    expect(first(1000 + BEAT_MS / 2)).toBeCloseTo((SPACE_PX * UNITS) / 2, 3)
  })

  it('a whole beat gone: a dot is at the start anew, and the one before it stands a space on', () => {
    expect(first(1000 + BEAT_MS)).toBeCloseTo(0, 3)
    expect(far(dotsAt(lines, 0).get('out')![1], start)).toBeCloseTo(SPACE_PX * UNITS, 3)
  })
})

describe('every dot is a point of its route', () => {
  it('on one layer and between two layers: in 3D in space, and in the flat view as the camera that looks straight down sees it', () => {
    const doc = drawing(['low', 'beside'], [wire('level', 'low', 'beside'), wire('climbs', 'low', 'high')])
    doc.layers.push(createLayer('Above', 1, 'above'))
    doc.nodes.high = createNode({ id: 'high', layerId: 'above', kind: 'box', label: 'high', x: 400, z: 300 })

    for (const plan of [true, false]) {
      const lines = linesOf(doc, 'low', { plan })
      expect(lines.map((line) => line.id)).toEqual(['level', 'climbs'])
      for (const phase of [0, 0.3, 0.9]) {
        const dots = dotsAt(lines, phase)
        for (const one of lines) {
          expect(dots.get(one.id)!.length).toBeGreaterThan(1)
          // A tenth of a unit: a dot between two points of a table cuts a rounded corner by less.
          for (const dot of dots.get(one.id)!) expect(offRoute(dot, one.table.points, plan)).toBeLessThan(0.1)
        }
      }
    }
  })

  it('seen from straight above the dots of a line that climbs are evenly spaced on the ground', () => {
    const doc = drawing(['low'], [wire('climbs', 'low', 'high')])
    doc.layers.push(createLayer('Above', 1, 'above'))
    doc.nodes.high = createNode({ id: 'high', layerId: 'above', kind: 'box', label: 'high', x: 400, z: 300 })
    const dots = dotsAt(linesOf(doc, 'low', { plan: true, units: 1 }), 0.5).get('climbs')!
    const table = linesOf(doc, 'low', { plan: true, units: 1 })[0].table.plan!
    const ground = (dot: Spot) => {
      // How far along the ground the dot is: the place of the nearest point of the table that is spaced by the ground.
      let best = 0
      for (let i = 0; i <= table.segments; i++) if (far(dot, { x: table.points[i * 3], z: table.points[i * 3 + 2] }) < far(dot, { x: table.points[best * 3], z: table.points[best * 3 + 2] })) best = i
      return (best / table.segments) * table.length
    }
    const steps = dots.slice(1).map((dot, at) => ground(dot) - ground(dots[at]))

    expect(steps.length).toBeGreaterThan(1)
    for (const step of steps) expect(Math.abs(step - SPACE_PX)).toBeLessThan(4.5)
  })
})

type Head = Spot & { px: number; along: Spot }

/** The still arrowhead of each line that has one, by the line's connector: where it stands, how long it is and what it points along. */
function headsOf(lines: readonly FlowLine[]): Map<ID, Head> {
  const out = new Float32Array(lines.reduce((sum, line) => sum + line.slots, 0) * 16)
  placeHeads(lines, out)
  const heads = new Map<ID, Head>()
  for (const line of lines) {
    const at = line.first * 16
    if (line.slots > 0 && out[at] > 0) heads.set(line.id, { px: out[at], x: out[at + 12], y: out[at + 13], z: out[at + 14], along: { x: out[at + 1], y: out[at + 2], z: out[at + 3] } })
  }
  return heads
}

/** A point a tenth of a unit on from an arrowhead, the way it points. */
const ahead = (head: Head): Spot => ({ x: head.x + head.along.x / 10, y: head.y + head.along.y / 10, z: head.z + head.along.z / 10 })

/** How far up a line a point of it is, in stretches of the line's table, in space. */
function upLine(points: Float32Array, spot: Spot): number {
  let [least, up] = [Infinity, 0]
  for (let i = 0; i + 5 < points.length; i += 3) {
    const [dx, dy, dz] = [points[i + 3] - points[i], points[i + 4] - points[i + 1], points[i + 5] - points[i + 2]]
    const span = dx * dx + dy * dy + dz * dz
    const t = span > 0 ? Math.min(1, Math.max(0, ((spot.x - points[i]) * dx + (spot.y - points[i + 1]) * dy + (spot.z - points[i + 2]) * dz) / span)) : 0
    const off = Math.hypot(spot.x - points[i] - dx * t, spot.y - points[i + 1] - dy * t, spot.z - points[i + 2] - dz * t)
    if (off < least) [least, up] = [off, i / 3 + t]
  }
  return up
}

/** How much farther from `shape` along its line the point ahead of a line's arrowhead is than the arrowhead, in stretches of the line's table: under nought, it points toward the shape. */
function pointsAway(doc: ArchDocument, shape: ID, line: FlowLine, head: Head): number {
  const { points, segments } = line.table
  const gain = upLine(points, ahead(head)) - upLine(points, head)
  const at = doc.nodes[shape].position
  const leaves = far({ x: points[0], z: points[2] }, at) < far({ x: points[segments * 3], z: points[segments * 3 + 2] }, at)
  return leaves ? gain : -gain
}

/** The stretches of a table as directions of length 1, each once. */
function stretchesOf(points: Float32Array): string[] {
  const seen = new Set<string>()
  for (let i = 0; i + 5 < points.length; i += 3) {
    const [x, y, z] = [points[i + 3] - points[i], points[i + 4] - points[i + 1], points[i + 5] - points[i + 2]]
    const span = Math.hypot(x, y, z)
    if (span > 0) seen.add([x, y, z].map((part) => (part / span).toFixed(2)).join(' '))
  }
  return [...seen]
}

describe('the still arrowhead of a line', () => {
  const doc = oneOfEachKind()
  const lines = linesOf(doc, 'hub')
  const heads = headsOf(lines)
  const lineOf = (id: ID) => lines.find((line) => line.id === id)!

  it('a hand-off that comes in: its arrowhead points toward the shape', () => {
    expect(pointsAway(doc, 'hub', lineOf('in'), heads.get('in')!)).toBeLessThan(0)
  })

  it('a hand-off that goes out: its arrowhead points away from the shape', () => {
    expect(pointsAway(doc, 'hub', lineOf('out'), heads.get('out')!)).toBeGreaterThan(0)
  })

  it('exactly the lines that have dots have one, arrows at both ends too, and it points the way of the connector', () => {
    expect([...heads.keys()]).toEqual(['in', 'out', 'call', 'bothEnds'])
    expect(pointsAway(doc, 'hub', lineOf('bothEnds'), heads.get('bothEnds')!)).toBeGreaterThan(0)
  })

  it('stands at the middle of the table that the dots of its line are placed by, and is longer than a dot of that line is wide', () => {
    const middle = new Float32Array(3)
    for (const line of lines) {
      const head = heads.get(line.id)!
      sampleRoute(line.along!, 0.5, middle, 0)

      expect([head.x, head.y, head.z], line.id).toEqual([...middle])
      expect(head.px, line.id).toBe(HEAD_PER_DOT * line.px)
      expect(head.px, line.id).toBeGreaterThan(line.px)
    }
  })

  it('a line shorter than two spaces of dots on the screen: no arrowhead', () => {
    const short = (lineOf('out').table.length / (2 * SPACE_PX)) * 1.01

    expect(headsOf(linesOf(doc, 'hub', { units: short })).has('out')).toBe(false)
    expect(headsOf(linesOf(doc, 'hub', { units: short / 1.02 })).has('out')).toBe(true)
  })

  it('one arrowhead a line: every other slot of the line has no size', () => {
    const out = new Float32Array(lines.reduce((sum, line) => sum + line.slots, 0) * 16).fill(7)

    expect(placeHeads(lines, out)).toBe(lines.length)
    for (const line of lines) {
      expect(line.slots).toBeGreaterThan(1)
      for (let slot = line.first; slot < line.first + line.slots; slot++) expect(out[slot * 16] > 0, `${line.id} ${slot}`).toBe(slot === line.first)
    }
  })

  it('a line that turns a corner: it points along the stretch it stands on', () => {
    const bent = drawing(['low'], [wire('turns', 'low', 'aside')])
    bent.nodes.aside = createNode({ id: 'aside', layerId: bent.layers[0].id, kind: 'box', label: 'aside', x: 400, z: 300 })
    const [line] = linesOf(bent, 'low')
    const head = headsOf([line]).get('turns')!
    const turns = stretchesOf(line.table.points)

    expect(turns.length).toBeGreaterThan(1)
    expect(turns).toContain([head.along.x, head.along.y, head.along.z].map((part) => part.toFixed(2)).join(' '))
    expect(offRoute(ahead(head), line.table.points, false)).toBeLessThan(0.01)
  })

  it('between two layers: in 3D it stands on its route in space, and seen from straight above on the line as that camera sees it, where it has a way on the ground', () => {
    const tall = drawing(['low'], [wire('climbs', 'low', 'high')])
    tall.layers.push(createLayer('Above', 1, 'above'))
    tall.nodes.high = createNode({ id: 'high', layerId: 'above', kind: 'box', label: 'high', x: 400, z: 300 })

    for (const plan of [true, false]) {
      const [line] = linesOf(tall, 'low', { plan })
      const head = headsOf([line]).get('climbs')!

      expect(offRoute(head, line.table.points, plan), `${plan}`).toBeLessThan(0.1)
      expect(Math.hypot(head.along.x, head.along.y, head.along.z), `${plan}`).toBeCloseTo(1, 5)
      expect(pointsAway(tall, 'low', line, head), `${plan}`).toBeGreaterThan(0)
    }
    const [seenFromAbove] = linesOf(tall, 'low', { plan: true })
    const { along } = headsOf([seenFromAbove]).get('climbs')!
    expect(Math.hypot(along.x, along.z)).toBeGreaterThan(0.01)
  })
})

describe('the example "Agent platform 2027" as it stands', () => {
  const doc = agentPlatform()
  const idOf = (name: string): ID => Object.values(doc.nodes).find((node) => shapeName(node) === name)!.id
  const routes = getRoutes(doc)

  it('"Lead agent": seven connectors have dots, one toward it and six away', () => {
    const lead = idOf('Lead agent')
    const lines = flowLines(doc, lead, routes, everyShape, noWait)
    const toward = lines.filter((line) => doc.edges[line.id].target.nodeId === lead)

    expect(lines).toHaveLength(7)
    expect(toward).toHaveLength(1)
    expect(lines.filter((line) => doc.edges[line.id].source.nodeId === lead)).toHaveLength(6)
  })

  it('"Cloud computers": none', () => {
    expect(flowLines(doc, idOf('Cloud computers'), routes, everyShape, noWait)).toEqual([])
  })

  it('"Lead agent" with room for each line: seven arrowheads, one toward it and six away', () => {
    const lead = idOf('Lead agent')
    const lines = linesOf(doc, lead, { units: 0.1 })
    const ways = lines.map((line) => Math.sign(pointsAway(doc, lead, line, headsOf(lines).get(line.id)!)))

    expect(ways.filter((way) => way < 0)).toHaveLength(1)
    expect(ways.filter((way) => way > 0)).toHaveLength(6)
    expect(lines.filter((line, at) => (doc.edges[line.id].target.nodeId === lead) === ways[at] < 0)).toHaveLength(7)
  })
})

describe('a band of a Sankey: the fade says its flow', () => {
  const ids = (lines: readonly FlowLine[]) => lines.map((line) => line.id)

  it('a bar whose connectors are all bands, each with a route to be drawn on: no line', () => {
    const doc = kiln()
    const routes = getRoutes(doc)
    const atKiln = ['e-Quarry-Kiln', 'e-Pit-Kiln', 'e-Kiln-Bricks', 'e-Kiln-Tiles']

    expect(atKiln.map((id) => routeTable(routes.get(id)!).segments > 0)).toEqual([true, true, true, true])
    expect(ids(flowLines(doc, 'Kiln', routes, everyShape, noWait))).toEqual([])
  })

  it('a bar with bands and one plain hand-off to a plain shape: one line, the plain one, and its dots move away from the bar', () => {
    const doc = kilnWithYard()
    const { before, after } = fromShape(doc, 'Kiln', 'toYard')

    expect(ids(linesOf(doc, 'Kiln'))).toEqual(['toYard'])
    expect(before.length).toBeGreaterThan(0)
    before.forEach((was, dot) => expect(after[dot]).toBeGreaterThan(was))
  })

  it('the plain shape at the other end of that hand-off keeps its line, and its dots move toward it', () => {
    const doc = kilnWithYard()
    const { before, after } = fromShape(doc, 'Yard', 'toYard')

    expect(ids(linesOf(doc, 'Yard'))).toEqual(['toYard'])
    expect(before.length).toBeGreaterThan(0)
    before.forEach((was, dot) => expect(after[dot]).toBeLessThan(was))
  })

  it('where arrowheads stand still: none on a band, one on the plain hand-off', () => {
    expect([...headsOf(linesOf(kiln(), 'Kiln')).keys()]).toEqual([])
    expect([...headsOf(linesOf(kilnWithYard(), 'Kiln')).keys()]).toEqual(['toYard'])
  })
})

describe('a connector that the model reads as a plain one keeps its dots beside the bands of its bar', () => {
  /** The Sankey of the kiln with its bars at one place. */
  const unsettled = () => withSankeyOf(drawing([], []), KILN)
  const drawnOnce = getRoutes(drawing(['from', 'to'], [wire('one', 'from', 'to')])).get('one')!
  /** The lines of a shape where every connector of the drawing is handed the same route: nothing is routed. */
  const idsAt = (doc: ArchDocument, shape: ID) => flowLines(doc, shape, new Map(Object.keys(doc.edges).map((id) => [id, drawnOnce])), everyShape, noWait).map((line) => line.id)

  it('it says an amount and names a Sankey that the drawing does not hold', () => {
    const doc = unsettled()
    doc.edges.stray = band('gone', ['Kiln', 'Glass', 5], 'stray')

    expect(idsAt(doc, 'Kiln')).toEqual(['stray'])
  })

  it('it stands at a bar of an earlier Sankey and names a later one', () => {
    const doc = withSankeyOf(unsettled(), [['Mill', 'Loom', 9]], 'later')
    doc.edges.across = band('later', ['Kiln', 'Loom', 7], 'across')

    expect(idsAt(doc, 'Kiln')).toEqual(['across'])
    expect(idsAt(doc, 'Loom')).toEqual(['across'])
  })

  it('it comes after the most bands that a Sankey has', () => {
    const links = Array.from({ length: SANKEY_LIMITS.bands + 1 }, (_, at): Link => [`a${at % 50}`, `b${Math.floor(at / 50)}`, 1 + (at % 5)])
    const doc = withSankeyOf(drawing([], []), links)

    expect(Object.keys(doc.edges)).toHaveLength(SANKEY_LIMITS.bands + 1)
    expect(idsAt(doc, 'a0')).toEqual(['e-a0-b40'])
    expect(idsAt(doc, 'a1')).toEqual([])
  })

  it('it joins two bars of one Sankey and says no amount', () => {
    const doc = unsettled()
    doc.edges.plain = wire('plain', 'Quarry', 'Bricks')

    expect(idsAt(doc, 'Quarry')).toEqual(['plain'])
  })

  it('it was a band and was made a plain connector again', () => {
    const doc = unsettled()
    doc.edges['e-Quarry-Kiln'] = asPlainConnector(doc.edges['e-Quarry-Kiln'])

    expect(idsAt(doc, 'Quarry')).toEqual(['e-Quarry-Kiln'])
    expect(idsAt(doc, 'Kiln')).toEqual(['e-Quarry-Kiln'])
  })
})
