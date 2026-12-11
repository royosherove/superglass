import { describe, expect, it } from 'vitest'
import { checkDocument } from '../api/check'
import { CLASSIC_THEME, shapeThemes } from '../art/registry'
import { getRoutes } from '../geometry/routing'
import { resolveEdgeFlow } from '../model/defaults'
import { footprintBounds, nodeStandingHeight, sheetRect } from '../model/geometry'
import { layerElevation } from '../model/layers'
import type { ArchDocument, EdgeItem, NodeItem } from '../model/types'
import { eventPipeline, whenAnEventFails } from './eventPipeline'
import { SAMPLES } from './index'
import { flowShape, routingShare } from './quality'
import { registerTestThemes } from './testThemes'

/**
 * The shape themes every example is checked in, as samples.test.ts lists them: the classic shapes, the two
 * awkward themes made up for the tests, and every built-in theme. Registered before a drawing is built.
 */
registerTestThemes()
const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

const nodes = (doc: ArchDocument): NodeItem[] => Object.values(doc.nodes)
const edges = (doc: ArchDocument): EdgeItem[] => Object.values(doc.edges)
const layerNamed = (doc: ArchDocument, id: string): string => doc.layers.find((layer) => layer.id === id)?.name ?? ''
/** A connector as "Source -> Target", by the names of its shapes. */
const told = (doc: ArchDocument, edge: EdgeItem): string => `${doc.nodes[edge.source.nodeId].label} -> ${doc.nodes[edge.target.nodeId].label}`
/** True for a connector that joins two layers. */
const betweenLayers = (doc: ArchDocument, edge: EdgeItem): boolean => doc.nodes[edge.source.nodeId].layerId !== doc.nodes[edge.target.nodeId].layerId

const STORES = ['Warehouse', 'Search index', 'Alert history']
const BRANCHES = [
  { consumer: 'Analytics', store: 'Warehouse' },
  { consumer: 'Search indexer', store: 'Search index' },
  { consumer: 'Alerts', store: 'Alert history' },
]

describe('event pipeline', () => {
  it('stands as it is drawn here: ten shapes on two layers, each in its column and row', () => {
    const doc = eventPipeline()
    expect(nodes(doc).map((node) => [node.label, layerNamed(doc, node.layerId), node.position.x, node.position.z])).toEqual([
      ['Checkout', 'Producers', -560, -220],
      ['Web clicks', 'Producers', -560, 0],
      ['Devices', 'Producers', -560, 220],
      ['Event stream', 'Producers', -200, 0],
      ['Analytics', 'Consumers', 240, -220],
      ['Warehouse', 'Consumers', 580, -220],
      ['Search indexer', 'Consumers', 240, 0],
      ['Search index', 'Consumers', 580, 0],
      ['Alerts', 'Consumers', 240, 220],
      ['Alert history', 'Consumers', 580, 220],
    ])
  })

  it('joins them by nine curves from an east side to a west side, none with a weight of its own', () => {
    const doc = eventPipeline()
    expect(edges(doc).map((edge) => told(doc, edge))).toEqual([
      'Checkout -> Event stream',
      'Web clicks -> Event stream',
      'Devices -> Event stream',
      'Event stream -> Analytics',
      'Analytics -> Warehouse',
      'Event stream -> Search indexer',
      'Search indexer -> Search index',
      'Event stream -> Alerts',
      'Alerts -> Alert history',
    ])
    for (const edge of edges(doc)) {
      expect([edge.routing, edge.source.side, edge.target.side], edge.id).toEqual(['curved', 'e', 'w'])
      expect(edge.flow?.weight, edge.id).toBeUndefined()
    }
  })
})

/** Where two connectors cross on the plan, with the angle between them there. */
interface Crossing {
  failing: string
  good: string
  angle: number
}

/**
 * Every place where a connector of the failure path crosses another connector, as the router draws them. Two
 * connectors that end at one shape meet there and do not cross.
 */
function crossings(doc: ArchDocument, failing: readonly EdgeItem[]): Crossing[] {
  const routes = getRoutes(doc)
  const out: Crossing[] = []
  for (const a of failing) {
    for (const b of edges(doc)) {
      if (a === b || (failing.includes(b) && a.id > b.id)) continue
      const [pa, pb] = [routes.get(a.id)?.samples ?? [], routes.get(b.id)?.samples ?? []]
      for (let i = 1; i < pa.length; i++) {
        for (let j = 1; j < pb.length; j++) {
          const [p, u] = [pa[i - 1], pb[j - 1]]
          const [d, e] = [{ x: pa[i].x - p.x, z: pa[i].z - p.z }, { x: pb[j].x - u.x, z: pb[j].z - u.z }]
          const cross = d.x * e.z - d.z * e.x
          if (Math.abs(cross) < 1e-9) continue
          const s = ((u.x - p.x) * e.z - (u.z - p.z) * e.x) / cross
          const t = ((u.x - p.x) * d.z - (u.z - p.z) * d.x) / cross
          // Strictly inside both stretches: an end that rests on the other line is a meeting at a shape.
          if (s <= 1e-6 || s >= 1 - 1e-6 || t <= 1e-6 || t >= 1 - 1e-6) continue
          const angle = Math.abs((Math.atan2(cross, d.x * e.x + d.z * e.z) * 180) / Math.PI)
          out.push({ failing: told(doc, a), good: told(doc, b), angle: Math.round(Math.min(angle, 180 - angle)) })
        }
      }
    }
  }
  return out
}

describe('when an event fails', () => {
  const doc = whenAnEventFails()
  const first = eventPipeline()
  const [below, above] = doc.layers
  const added = edges(doc).filter((edge) => !Object.hasOwn(first.edges, edge.id))

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect(doc.name).toBe('When an event fails')
    expect({ ...whenAnEventFails(), id: '' }).toEqual({ ...doc, id: '' })
  })

  it('has two layers, each named for what stands on it: "The path of an event" above "Failed events"', () => {
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Failed events', 'The path of an event'])
    expect(layerElevation(doc, above.id)).toBeGreaterThan(layerElevation(doc, below.id))
  })

  it('draws the ten shapes of "Event pipeline" on the upper layer by the same keys, 160 units north and otherwise as they are there', () => {
    for (const shape of nodes(first)) {
      const here = doc.nodes[shape.id]
      expect(here, shape.id).toBeDefined()
      expect({ ...here, layerId: '' }, shape.id).toEqual({ ...shape, layerId: '', position: { ...shape.position, z: shape.position.z - 160 } })
      expect(here.layerId, shape.id).toBe(above.id)
    }
  })

  it('draws the nine connectors of "Event pipeline" by the same keys, and says of a line to a store only that nine events in ten take it', () => {
    for (const line of edges(first)) {
      const here = doc.edges[line.id]
      expect(here, line.id).toBeDefined()
      const toStore = STORES.includes(doc.nodes[here.target.nodeId].label)
      expect(here, line.id).toEqual(toStore ? { ...line, flow: { ...line.flow, weight: 9 } } : line)
    }
  })

  it('adds three shapes in one row on the lower layer: Replay, Dead letters and On call', () => {
    const lower = nodes(doc).filter((node) => node.layerId === below.id)
    expect(lower.map((node) => [node.label, node.position.x, node.position.z])).toEqual([
      ['Replay', -340, 340],
      ['Dead letters', 400, 340],
      ['On call', 680, 340],
    ])
    expect(nodes(doc)).toHaveLength(13)
  })

  it('adds six connectors, each with its words: three "fails", and from Dead letters "after a fix" and "tells", and from Replay "puts back"', () => {
    expect(added.map((edge) => [told(doc, edge), edge.label])).toEqual([
      ['Analytics -> Dead letters', 'fails'],
      ['Search indexer -> Dead letters', 'fails'],
      ['Alerts -> Dead letters', 'fails'],
      ['Dead letters -> Replay', 'after a fix'],
      ['Dead letters -> On call', 'tells'],
      ['Replay -> Event stream', 'puts back'],
    ])
    expect(edges(doc)).toHaveLength(15)
  })

  it('joins the layers by four connectors with one look for each meaning: a "fails" is solid in the colour of its branch and carries packets, "puts back" is dotted and carries none', () => {
    const joining = edges(doc).filter((edge) => betweenLayers(doc, edge))
    expect(joining.map((edge) => edge.label)).toEqual(['fails', 'fails', 'fails', 'puts back'])
    for (const edge of joining) {
      const fails = edge.label === 'fails'
      expect(edge.style.dash, told(doc, edge)).toBe(fails ? 'solid' : 'dotted')
      expect(resolveEdgeFlow(edge).enabled, told(doc, edge)).toBe(fails)
      if (fails) expect(edge.style.color, told(doc, edge)).toBe(doc.nodes[edge.source.nodeId].style.fill)
    }
    // What stays on the lower layer only points as well.
    for (const edge of added.filter((one) => !betweenLayers(doc, one))) expect([edge.style.dash, resolveEdgeFlow(edge).enabled], told(doc, edge)).toEqual(['dotted', false])
  })

  it.each(BRANCHES)('sends one event in ten from $consumer down its line "fails", and nine on to $store', ({ consumer, store }) => {
    const from = nodes(doc).find((node) => node.label === consumer) as NodeItem
    const share = (target: string) => routingShare(doc, from.id, (edges(doc).find((edge) => told(doc, edge) === `${consumer} -> ${target}`) as EdgeItem).id)
    expect(share('Dead letters')).toBeCloseTo(0.1)
    expect(share(store)).toBeCloseTo(0.9)
  })

  it('comes with two saved views, and its card names the dead-letter queue and opens in 3D on the view that shows both sheets', () => {
    expect(doc.views.map((view) => view.name)).toEqual(['Overview', 'What fails'])
    const card = SAMPLES.find((sample) => sample.id === 'when-an-event-fails')
    expect(card?.opens).toEqual({ mode: '3d', view: 'Overview' })
    expect(card?.description).toBe('The event pipeline with a second layer under it: failed events wait in a dead-letter queue until they are replayed.')
  })
})

describe.each(THEMES)('when an event fails, in the %s theme', (theme) => {
  const doc = whenAnEventFails(theme)
  const failing = edges(doc).filter((edge) => !Object.hasOwn(eventPipeline().edges, edge.id))

  it('leaves the check of a drawing nothing to say', () => {
    expect(checkDocument(doc).map((finding) => finding.message)).toEqual([])
  })

  it('has a data flow that starts at the three producers, ends in the three stores and in Dead letters, and strands nothing on the way', () => {
    const flow = flowShape(doc)
    expect(flow.sources.map((node) => node.label)).toEqual(['Checkout', 'Web clicks', 'Devices'])
    expect(flow.sinks.map((node) => node.label)).toEqual([...STORES, 'Dead letters'])
    const sinks = new Set(flow.sinks.map((node) => node.id))
    for (const reached of flow.reachable) {
      if (!sinks.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // Replay and On call take no part: what reaches them only points.
    expect(flow.reachable.size).toBe(11)
  })

  it('lets a line "fails" cross the line to a store of a row south of it, at a right angle, and nothing else cross', () => {
    expect(crossings(doc, failing)).toEqual([
      { failing: 'Analytics -> Dead letters', good: 'Search indexer -> Search index', angle: 90 },
      { failing: 'Analytics -> Dead letters', good: 'Alerts -> Alert history', angle: 90 },
      { failing: 'Search indexer -> Dead letters', good: 'Alerts -> Alert history', angle: 90 },
    ])
  })

  it.each(['Overview', 'What fails'])('looks in its saved view "%s" from where no edge of the upper sheet is seen across a shape of the lower one', (name) => {
    const [below, above] = doc.layers.map((layer) => layerElevation(doc, layer.id))
    const [cx, cy, cz] = (doc.views.find((view) => view.name === name) as ArchDocument['views'][number]).pose.position
    const sheet = sheetRect(doc)
    /** The point of the level `from` that the camera sees where it sees [x, z] of the level `to`. */
    const seenAt = (x: number, z: number, from: number, to: number) => {
      const k = (cy - to) / (cy - from)
      return { x: cx + (x - cx) * k, z: cz + (z - cz) * k }
    }
    const south = seenAt(sheet.maxX, sheet.maxZ, above, below).z
    const east = seenAt(sheet.maxX, sheet.maxZ, above, below).x
    for (const node of nodes(doc).filter((one) => one.layerId === doc.layers[0].id)) {
      const foot = footprintBounds(node)
      // The shape's top is seen north of its foot: the edge must pass north of that, or east of the shape.
      const top = seenAt(foot.minX, foot.minZ, below + nodeStandingHeight(node), below)
      expect(south, `${node.label}: the south edge`).toBeLessThan(Math.min(foot.minZ, top.z))
      expect(east, `${node.label}: the east edge`).toBeGreaterThan(foot.maxX)
    }
  })
})
