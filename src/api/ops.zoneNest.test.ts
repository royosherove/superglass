import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { zoneOfNode } from '../model/factory'
import { footprintBounds } from '../model/geometry'
import type { Rect2 } from '../model/geometry'
import type { ArchDocument, NodeItem } from '../model/types'
import { OpError } from './fields'
import { ZONE_PADDING, ZONE_TITLE } from './layout'
import { LAYOUT_STRATEGY_NAMES } from './layoutStrategies'
import { applyOps } from './ops'
import type { Op } from './ops'
import { nested } from './testing/pastAFile'

/** Zones in zones laid by operations: a deployment node is a zone of 440 by 300, a container a box of 200 by 120. */
const zone = (label: string, into?: string, position?: { x: number; z: number }) => ({ op: 'addShape', concept: 'c4-deployment-node', label, ...(into && { in: into }), ...(position && { position }) })
const box = (label: string, into?: string, position?: { x: number; z: number }) => ({ op: 'addShape', concept: 'c4-container', label, ...(into && { in: into }), ...(position && { position }) })
const into = (shape: string, zoneNamed: string) => ({ op: 'updateShape', shape, in: zoneNamed })

const build = (ops: unknown[], from: ArchDocument = createDocument('Deployment')) => applyOps(from, ops as Op[])
const drawn = (ops: unknown[], from?: ArchDocument): ArchDocument => build(ops, from).doc

function byLabel(doc: ArchDocument, label: string): NodeItem {
  const node = Object.values(doc.nodes).find((one) => one.label === label)
  if (!node) throw new Error(`no shape labelled ${label}`)
  return node
}

const frame = (doc: ArchDocument, label: string): Rect2 => footprintBounds(byLabel(doc, label))

/** Which zone each shape stands in, by its label: the answer of the app's own rule on the drawing returned. */
function nest(doc: ArchDocument): Record<string, string | null> {
  return Object.fromEntries(Object.values(doc.nodes).map((node) => [node.label, zoneOfNode(doc, node)?.label ?? null]))
}

/** Whether the zone holds the other frame with the room of a zone around it. */
function holdsWithRoom(doc: ArchDocument, around: string, inside: string): boolean {
  const [outer, inner] = [frame(doc, around), frame(doc, inside)]
  return outer.minX <= inner.minX - ZONE_PADDING && outer.maxX >= inner.maxX + ZONE_PADDING && outer.minZ <= inner.minZ - ZONE_PADDING - ZONE_TITLE && outer.maxZ >= inner.maxZ + ZONE_PADDING
}

const lieOnEachOther = (a: Rect2, b: Rect2): boolean => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ

function refusal(ops: unknown[], from: ArchDocument): string {
  try {
    build(ops, from)
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return 'not refused'
}

const SERVER_OF_THREE = [zone('Region'), zone('Server', 'Region'), box('Web app', 'Server'), box('API', 'Server'), box('Worker', 'Server')]
const FOUR_DEEP = [zone('Region'), zone('Zone', 'Region'), zone('Server', 'Zone'), box('Web app', 'Server')]
const TWO_SERVERS = [zone('Region'), zone('A', 'Region'), zone('B', 'Region'), box('Web app', 'A'), box('API', 'A'), box('Worker', 'B')]

const NESTS = {
  'a server with three containers in a region': { ops: SERVER_OF_THREE, nest: { Region: null, Server: 'Region', 'Web app': 'Server', API: 'Server', Worker: 'Server' } },
  'a region, a zone, a server and a web app': { ops: FOUR_DEEP, nest: { Region: null, Zone: 'Region', Server: 'Zone', 'Web app': 'Server' } },
  'two servers in a region, containers in each': { ops: TWO_SERVERS, nest: { Region: null, A: 'Region', B: 'Region', 'Web app': 'A', API: 'A', Worker: 'B' } },
}

describe('a zone put in a zone', () => {
  it('a second zone put in a zone is not laid on the first: both stand in the zone, on different places', () => {
    const doc = drawn([zone('Region'), zone('A', 'Region'), zone('B', 'Region')])
    expect(nest(doc)).toEqual({ Region: null, A: 'Region', B: 'Region' })
    expect(lieOnEachOther(frame(doc, 'A'), frame(doc, 'B'))).toBe(false)
  })

  it.each(Object.entries(NESTS))('%s: every shape stands in the zone that its operation named', (_, { ops, nest: asked }) => {
    expect(nest(drawn(ops))).toEqual(asked)
  })

  it('a zone that grows makes the zone around it grow: the region holds the server with its room at two containers and at three', () => {
    for (const containers of [2, 3]) {
      const doc = drawn(SERVER_OF_THREE.slice(0, 2 + containers))
      expect(holdsWithRoom(doc, 'Region', 'Server'), `${containers} containers`).toBe(true)
    }
    const deep = drawn(FOUR_DEEP)
    expect(holdsWithRoom(deep, 'Region', 'Zone') && holdsWithRoom(deep, 'Zone', 'Server')).toBe(true)
  })

  it('what stands beside a zone that grows gives way: as far from its edge as before, on nothing, and the zone that grew holds no empty row', () => {
    const before = drawn(TWO_SERVERS.slice(0, 3))
    const doc = drawn(TWO_SERVERS)
    const [a, b] = [frame(doc, 'A'), frame(doc, 'B')]
    expect(lieOnEachOther(a, b)).toBe(false)
    expect(b.minZ - a.maxZ).toBe(frame(before, 'B').minZ - frame(before, 'A').maxZ)
    // The second container stands in the row under the first, not beyond the other server.
    const [first, second] = [frame(doc, 'Web app'), frame(doc, 'API')]
    expect(second.minX).toBe(first.minX)
    expect(second.minZ).toBe(first.maxZ + ZONE_PADDING)
    expect(a.maxZ).toBe(second.maxZ + ZONE_PADDING)
    expect(holdsWithRoom(doc, 'Region', 'A') && holdsWithRoom(doc, 'Region', 'B')).toBe(true)
  })

  it.each(Object.entries(NESTS))('%s: a layout as the last operation keeps the nest, in every strategy', (_, { ops, nest: asked }) => {
    for (const strategy of LAYOUT_STRATEGY_NAMES) expect(nest(drawn([...ops, { op: 'layout', strategy, force: true }])), strategy).toEqual(asked)
  })

  it('a place given north-west of the zone named moves its north and west edges alone, and what stood beyond them goes that far', () => {
    const start = drawn([zone('Region'), zone('Server', 'Region', { x: 600, z: 600 }), box('West', 'Region', { x: 200, z: 600 }), box('North', 'Region', { x: 600, z: 300 }), box('East', 'Region', { x: 1000, z: 600 })])
    const doc = drawn([box('Web app', 'Server', { x: 400, z: 460 })], start)
    const [was, is] = [frame(start, 'Server'), frame(doc, 'Server')]
    expect([is.maxX, is.maxZ]).toEqual([was.maxX, was.maxZ])
    const [west, north] = [was.minX - is.minX, was.minZ - is.minZ]
    expect(west).toBeGreaterThan(0)
    expect(north).toBeGreaterThan(0)
    expect(byLabel(doc, 'West').position).toEqual({ x: 200 - west, z: 600 })
    expect(byLabel(doc, 'North').position).toEqual({ x: 600, z: 300 - north })
    expect(byLabel(doc, 'East').position).toEqual({ x: 1000, z: 600 })
    const [around, grown] = [frame(start, 'Region'), frame(doc, 'Region')]
    expect([grown.maxX, grown.maxZ]).toEqual([around.maxX, around.maxZ])
    expect(nest(doc)).toEqual({ Region: null, Server: 'Region', West: 'Region', North: 'Region', East: 'Region', 'Web app': 'Server' })
  })

  it('shapes that stood outside are put in a nest one by one with updateShape: each stands in the one before', () => {
    const apart = [zone('Region'), zone('Zone'), zone('Server'), box('Web app')]
    expect(nest(drawn([...apart, into('Zone', 'Region'), into('Server', 'Zone'), into('Web app', 'Server')]))).toEqual(NESTS['a region, a zone, a server and a web app'].nest)
  })

  it('a zone that the same batch added is found as the zone around, also on a drawing whose zones were asked before', () => {
    const start = drawn([zone('Region')])
    expect(zoneOfNode(start, byLabel(start, 'Region'))).toBeNull()
    const doc = drawn([zone('Server', 'Region'), box('Web app', 'Server'), box('API', 'Server'), box('Worker', 'Server')], start)
    expect(nest(doc)).toEqual({ Region: null, Server: 'Region', 'Web app': 'Server', API: 'Server', Worker: 'Server' })
  })
})

describe('what a drawing without a zone in a zone keeps', () => {
  it('seven shapes put in a zone of the open layer stand where they stood, and so does the free shape beside it', () => {
    const seven = Array.from({ length: 7 }, (_, at) => box(`Step ${at + 1}`, 'Yard'))
    const doc = drawn([box('Free'), zone('Yard'), box('Beside'), ...seven])
    const placed = Object.fromEntries(Object.values(doc.nodes).map((node) => [node.label, [node.position.x, node.position.z, node.size.width, node.size.depth]]))
    expect(placed).toEqual({
      Free: [0, 0, 200, 120],
      Yard: [620, 545, 440, 1190],
      Beside: [260, 0, 200, 120],
      ...Object.fromEntries(seven.map((_, at) => [`Step ${at + 1}`, [540, 80 + at * 160, 200, 120]])),
    })
  })

  it('in a nest in which the shape fits nothing but the shape moves', () => {
    const start = drawn([zone('Region'), zone('Server', 'Region'), zone('Other', 'Region')])
    const doc = drawn([box('Web app', 'Server')], start)
    const { [byLabel(doc, 'Web app').id]: placed, ...rest } = doc.nodes
    expect(zoneOfNode(doc, placed)?.label).toBe('Server')
    expect(rest).toEqual(start.nodes)
  })

  it('an edge that nothing pushed stays where it stood, also where a shape stands close to it', () => {
    const start = drawn([zone('Region'), zone('Server', 'Region'), box('Web app', 'Server'), { op: 'addShape', kind: 'box', label: 'Close', size: { width: 20, depth: 20 } }, into('Close', 'Region')])
    const close = drawn([{ op: 'updateShape', shape: 'Close', position: { x: frame(start, 'Region').minX + 15, z: frame(start, 'Server').minZ + 20 } }], start)
    const doc = drawn([box('API', 'Server'), box('Worker', 'Server')], close)
    const [was, is] = [frame(close, 'Region'), frame(doc, 'Region')]
    expect(is.maxZ).toBeGreaterThan(was.maxZ)
    expect([is.minX, is.maxX, is.minZ]).toEqual([was.minX, was.maxX, was.minZ])
    expect(byLabel(doc, 'Close').position).toEqual(byLabel(close, 'Close').position)
  })
})

describe('a nest that cannot be made as asked', () => {
  it('a turned zone around does not grow, and one warning names the zone that reaches out of it', () => {
    const start = drawn([zone('Region'), zone('Server', 'Region'), { op: 'updateShape', shape: 'Region', rotation: 90 }])
    const region = byLabel(start, 'Region')
    const { doc, warnings } = build([box('Web app', 'Server'), box('API', 'Server'), box('Worker', 'Server')], start)
    expect(byLabel(doc, 'Region')).toEqual(region)
    const said = `"Server" (${byLabel(doc, 'Server').id}) grew and now reaches out of "Region" (${region.id}), a turned zone, which does not grow: make it larger or turn it back.`
    // The first container fits; of the two that make the server grow the first says it, once for the batch.
    expect(warnings).toEqual([`ops[1] (addShape): ${said}`])
  })

  it('a locked shape beside a zone that grows stays, and one warning names it where the zone now lies on it', () => {
    const start = drawn([...TWO_SERVERS.slice(0, 3), { op: 'updateShape', shape: 'B', locked: true }])
    const { doc, warnings } = build([box('Web app', 'A'), box('API', 'A')], start)
    expect(byLabel(doc, 'B').position).toEqual(byLabel(start, 'B').position)
    expect(warnings).toEqual([`ops[1] (addShape): "A" (${byLabel(doc, 'A').id}) grew and now lies on "B" (${byLabel(doc, 'B').id}), which may not move (locked, or on a locked or hidden layer).`])
  })

  it('a shape is put in the innermost of zones 100 deep, and refused in one sentence in zones 101 deep, the drawing as it was', () => {
    const taken = drawn([box('Web app', 'Z99')], nested(100))
    expect(zoneOfNode(taken, byLabel(taken, 'Web app'))?.label).toBe('Z99')
    const doc = nested(101)
    const was = structuredClone(doc)
    // Its zones are counted where the zone named must grow: a box as deep as the zone needs room.
    const needsRoom = { op: 'addShape', concept: 'c4-container', label: 'Web app', in: 'Z100', size: { width: 200, depth: byLabel(doc, 'Z100').size.depth } }
    expect(refusal([needsRoom], doc)).toBe('ops[0] (addShape): "in" "Z100" (z100): this drawing has zones more than 100 deep inside one another, which is more than a layout arranges. Take zones out of one another first.')
    expect(doc).toEqual(was)
    // A zone 50 deep in the same drawing is not too deep. Its zones lie 15 apart and the outermost is as long as a side may be: a shape at a place is taken, one that needs room is refused for the side.
    expect(Object.values(drawn([box('Web app', 'Z50', { x: 0, z: 0 })], doc).nodes).some((node) => node.label === 'Web app')).toBe(true)
    expect(refusal([box('Web app', 'Z50')], doc)).toBe('ops[0] (addShape): "in" "Z50" (z50): "Z27" (z27) would have to grow larger than a side may be (100000), so nothing is changed.')
  })
})

describe('a zone with shapes in it that is put in a zone', () => {
  const SERVER_FIRST = [zone('Server'), box('Web app', 'Server'), box('API', 'Server'), box('Worker', 'Server'), zone('Region')]

  it('takes along what stands in it: the containers stand in the server as they stood, and the server in the region', () => {
    const start = drawn(SERVER_FIRST)
    const doc = drawn([into('Server', 'Region')], start)
    expect(nest(doc)).toEqual({ Region: null, Server: 'Region', 'Web app': 'Server', API: 'Server', Worker: 'Server' })
    expect(holdsWithRoom(doc, 'Region', 'Server')).toBe(true)
    const from = (in_: ArchDocument, label: string) => ({ x: byLabel(in_, label).position.x - byLabel(in_, 'Server').position.x, z: byLabel(in_, label).position.z - byLabel(in_, 'Server').position.z })
    for (const label of ['Web app', 'API', 'Worker']) expect(from(doc, label), label).toEqual(from(start, label))
  })

  it('takes it along to a place given, too', () => {
    const doc = drawn([...SERVER_FIRST, { op: 'updateShape', shape: 'Server', in: 'Region', position: { x: 2000, z: 2000 } }])
    expect(byLabel(doc, 'Server').position).toEqual({ x: 2000, z: 2000 })
    expect(nest(doc)).toEqual({ Region: null, Server: 'Region', 'Web app': 'Server', API: 'Server', Worker: 'Server' })
  })

  it('is refused in one sentence where the zone named stands inside it, the drawing as it was', () => {
    const doc = drawn([zone('Region'), zone('Zone', 'Region'), zone('Server', 'Zone')])
    const was = structuredClone(doc)
    const [region, server] = [byLabel(doc, 'Region'), byLabel(doc, 'Server')]
    expect(refusal([into('Region', 'Server')], doc)).toBe(`ops[0] (updateShape): "in" "Server" (${server.id}) stands inside "Region" (${region.id}): a zone cannot be put into a zone that it holds. Take it out first with "in": null.`)
    expect(doc).toEqual(was)
  })
})
