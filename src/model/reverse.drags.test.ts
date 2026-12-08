import { describe, expect, it } from 'vitest'
import { getRoutes } from '../geometry/routing'
import { loadSample } from '../samples'
import { leftTheirLine, reversedInPlace, sidesWritten } from './reverse'
import type { DrawnLines, ReversedEdge } from './reverse'
import type { ArchDocument, EdgeEnd, EdgeItem, NodeItem, Vec2, Vec3 } from './types'

/**
 * No bend point that a person dragged makes a turned line jump: the model's turn with the app's own router, on
 * drags that this file generates. Each family drops a bend point of a walked connector somewhere a hand drops
 * one; after the turn the line is the line that stood, its text where it stood, and so again at a second turn.
 */

/** A repeatable source of numbers from 0 up to 1, so that a failure names a drag that can be made again. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

/** A place on a shape, beside it or on its outline: -1 and 1 are its outline, 1.15 is just outside it. */
const ACROSS = [-1.15, -1, -0.6, -0.25, 0, 0.3, 0.7, 1, 1.15]
const onShape = (node: NodeItem, rnd: () => number): Vec2 => {
  const pick = () => ACROSS[Math.floor(rnd() * ACROSS.length)]
  // Half of them on the app's grid of 20 units, as a drag with the grid on leaves them.
  const snap = rnd() < 0.5 ? 20 : 1
  return { x: Math.round((node.position.x + (pick() * node.size.width) / 2) / snap) * snap, z: Math.round((node.position.z + (pick() * node.size.depth) / 2) / snap) * snap }
}
const within = (reach: number, p: Vec2, rnd: () => number): Vec2 => ({ x: p.x + Math.round(((rnd() - 0.5) * reach) / 10) * 10, z: p.z + Math.round(((rnd() - 0.5) * reach) / 10) * 10 })

/** Where a hand drops a bend point: each family answers the bend points of the connector after its drag. */
type Family = (doc: ArchDocument, edge: EdgeItem, bend: number, rnd: () => number) => Vec2[]
const dropped = (edge: EdgeItem, bend: number, to: Vec2): Vec2[] => edge.waypoints!.map((p, at) => (at === bend ? to : p))
const FAMILIES: Record<string, Family> = {
  'on the shape its line starts from': (doc, edge, bend, rnd) => dropped(edge, bend, onShape(doc.nodes[edge.source.nodeId], rnd)),
  'on the shape its line ends at': (doc, edge, bend, rnd) => dropped(edge, bend, onShape(doc.nodes[edge.target.nodeId], rnd)),
  'on another shape': (doc, edge, bend, rnd) => {
    const others = Object.values(doc.nodes).filter((node) => node.layerId === doc.nodes[edge.source.nodeId].layerId)
    return dropped(edge, bend, onShape(others[Math.floor(rnd() * others.length)], rnd))
  },
  'anywhere within 240 units, past its end and across itself among them': (_, edge, bend, rnd) => dropped(edge, bend, within(480, edge.waypoints![bend], rnd)),
  'with the next bend point dragged too': (_, edge, bend, rnd) => {
    const next = (bend + 1) % edge.waypoints!.length
    return edge.waypoints!.map((p, at) => (at === bend || at === next ? within(240, p, rnd) : p))
  },
}

const tenth = ({ x, y, z }: Vec3) => [x, y, z].map((n) => Math.round(n * 10) / 10).join(' ')
/** A drawn line and where its text stands, to a tenth of a unit; the place of a text that is not there is not looked at. */
function drawn(doc: ArchDocument, id: string) {
  const route = getRoutes(doc).get(id)!
  return { line: route.points.map(tenth), text: doc.edges[id].label.trim() === '' ? null : tenth(route.labelAt) }
}
function turnedOnce(doc: ArchDocument, id: string): ArchDocument {
  return { ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], ...reversedInPlace(doc, [id], getRoutes).get(id)! } } }
}
/** Whether the model says of a connector that its turn does not leave it on its line, and whether the router draws it so. */
function leftAndSaid(doc: ArchDocument, id: string): { left: boolean; said: boolean } {
  const turns = reversedInPlace(doc, [id], getRoutes)
  const once = { ...doc, edges: { ...doc.edges, [id]: { ...doc.edges[id], ...turns.get(id)! } } }
  return { left: drawn(once, id).line.join() !== drawn(doc, id).line.toReversed().join(), said: leftTheirLine(doc, turns, getRoutes).includes(id) }
}

describe('a bend point that a person dragged, and then the turn', () => {
  /** How many drags of each family are made on each example: the whole sweep is the seat's script, not this file. */
  const DRAGS = 24

  describe.each(['ticket-to-pull-request', 'ai-software-factory', 'agent-platform-2027'])('%s', (sample) => {
    const base = loadSample(sample)!
    const walked = Object.values(base.edges).filter((edge) => edge.routing === 'orthogonal' && edge.waypoints?.length)

    it.each(Object.keys(FAMILIES))('dropped %s: the turned line is the line that stood, and its text stands where it stood', (family) => {
      const rnd = seeded(sample.length * 7919 + family.length)
      for (let drag = 0; drag < DRAGS; drag++) {
        const edge = walked[Math.floor(rnd() * walked.length)]
        const bend = Math.floor(rnd() * edge.waypoints!.length)
        const waypoints = FAMILIES[family](base, edge, bend, rnd)
        const doc: ArchDocument = { ...base, edges: { ...base.edges, [edge.id]: { ...edge, waypoints } } }
        const said = `${edge.id}, its bend points at ${waypoints.map((p) => `(${p.x}, ${p.z})`).join(' ')}`
        const before = drawn(doc, edge.id)
        const once = turnedOnce(doc, edge.id)
        expect(drawn(once, edge.id), said).toEqual({ line: before.line.toReversed(), text: before.text })
        expect(drawn(turnedOnce(once, edge.id), edge.id), `${said}, turned twice`).toEqual(before)
      }
    })
  })
})

/** The app's router with the sides that ends are drawn on left unsaid: asked of it, the turn writes no side and holds a line by bend points alone. */
const sidesUnsaid: DrawnLines = (doc) => new Map([...getRoutes(doc)].map(([id, { points, samples, labelAt }]) => [id, { points, samples, labelAt }]))

/** Connectors with an end that leaves its side to the app, as a hand makes them: each family answers the connectors it makes of one. */
type FreeEnds = (doc: ArchDocument, edge: EdgeItem, rnd: () => number) => EdgeItem[]
const free = (end: EdgeEnd): EdgeEnd => ({ nodeId: end.nodeId, side: 'auto' })
/** One end let go over the middle of its shape, then the other, then both. */
const letGo = (edge: EdgeItem): EdgeItem[] => [
  { ...edge, source: free(edge.source) },
  { ...edge, target: free(edge.target) },
  { ...edge, source: free(edge.source), target: free(edge.target) },
]
const FREE_ENDS: Record<string, FreeEnds> = {
  'an end let go over the middle of its shape': (_, edge) => (edge.waypoints?.length ? letGo(edge) : []),
  'an end let go, and a bend point dragged': (doc, edge, rnd) => {
    if (!edge.waypoints?.length) return []
    const bend = Math.floor(rnd() * edge.waypoints.length)
    return letGo({ ...edge, waypoints: FAMILIES['anywhere within 240 units, past its end and across itself among them'](doc, edge, bend, rnd) })
  },
  'drawn as the Connect tool draws it, and a new bend point dragged out of its longest stretch': (doc, edge, rnd) => {
    const drawnNew: EdgeItem = { ...edge, source: free(edge.source), target: free(edge.target), routing: 'orthogonal', waypoints: undefined }
    const line = getRoutes({ ...doc, edges: { ...doc.edges, [edge.id]: drawnNew } }).get(edge.id)!.points
    const longest = line.slice(1).map((to, at) => ({ from: line[at], to })).toSorted((p, q) => Math.hypot(q.to.x - q.from.x, q.to.z - q.from.z) - Math.hypot(p.to.x - p.from.x, p.to.z - p.from.z))[0]
    return [{ ...drawnNew, waypoints: [within(240, { x: (longest.from.x + longest.to.x) / 2, z: (longest.from.z + longest.to.z) / 2 }, rnd)] }]
  },
}

describe('an end that leaves its side to the app, and then the turn', () => {
  describe.each(['ticket-to-pull-request', 'ai-software-factory', 'agent-platform-2027'])('%s', (sample) => {
    const base = loadSample(sample)!

    it.each(Object.keys(FREE_ENDS))('%s: a side is written only where neither the plain turn nor bend points hold the line; where they do, the turn is the one that writes no side, to the byte', (family) => {
      const rnd = seeded(sample.length * 104729 + family.length)
      let written = 0
      let kept = 0
      for (const from of Object.values(base.edges)) {
        for (const edge of FREE_ENDS[family](base, from, rnd)) {
          const doc: ArchDocument = { ...base, edges: { ...base.edges, [edge.id]: edge } }
          const said = `${edge.id}, ${edge.source.side} to ${edge.target.side}, its bend points at ${(edge.waypoints ?? []).map((p) => `(${p.x}, ${p.z})`).join(' ')}`
          const before = drawn(doc, edge.id)
          const stands = (turn: ReversedEdge) => drawn({ ...doc, edges: { ...doc.edges, [edge.id]: { ...edge, ...turn } } }, edge.id).line.join() === before.line.toReversed().join()
          const turns = reversedInPlace(doc, [edge.id], getRoutes)
          const turn = turns.get(edge.id)!
          const noSide = reversedInPlace(doc, [edge.id], sidesUnsaid).get(edge.id)!
          if (stands(noSide)) {
            expect(turn, said).toEqual(noSide)
            kept++
          } else if (sidesWritten(edge, turn).length > 0) {
            expect(stands(turn), said).toBe(true)
            written++
          } else {
            // Nothing holds it: the plain turn, and the model names it.
            expect(leftTheirLine(doc, turns, getRoutes), said).toEqual([edge.id])
          }
        }
      }
      expect(kept).toBeGreaterThan(written)
    })
  })
})

describe('a line that nothing holds at the turn is named by the model, and no other', () => {
  it('names no connector of an example as it stands', () => {
    for (const sample of ['ticket-to-pull-request', 'layered-system', 'agent-platform-2027']) {
      const doc = loadSample(sample)!
      const ids = Object.keys(doc.edges)
      expect(leftTheirLine(doc, reversedInPlace(doc, ids, getRoutes), getRoutes), sample).toEqual([])
    }
  })

  it('names a connector between two layers whose bend point was dragged so that its line moves', () => {
    const base = loadSample('layered-system')!
    const edge = base.edges.e_web_app_to_api_gateway
    const doc: ArchDocument = { ...base, edges: { ...base.edges, [edge.id]: { ...edge, waypoints: [{ x: -240, z: -540 }] } } }
    expect(leftAndSaid(doc, edge.id)).toEqual({ left: true, said: true })
  })
})
