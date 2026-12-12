import { beforeEach, describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { BEAT_MS, phaseAt } from '../../hoverFlow/pace'
import { createLayer, createNode } from '../../model/defaults'
import { neighboursOf } from '../../model/neighbours'
import { drawing, wire } from '../../model/testing/drawing'
import type { ArchDocument, ID } from '../../model/types'
import { agentPlatform } from '../../samples/factory/agentPlatform'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../../ui/connectTo/reach'
import { sidesOf } from '../../ui/neighbours/map'
import { onStageOf, wayOfTile } from '../../ui/neighbours/ways'
import { shapeName } from '../../ui/wrap/words'
import { flowLines, placeDots, spaceDots } from './dots'
import type { FlowLine } from './dots'
import { MOST_A_LINE, SPACE_PX } from './figures'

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
})
