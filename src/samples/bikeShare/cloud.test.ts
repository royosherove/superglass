import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { resolveEdgeFlow, SHIPPED_PACKS } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { SAMPLES } from '../index'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { oneServerToTwoRegions } from './cloud'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => oneServerToTwoRegions(theme)
const zones = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'zone')
const labels = (nodes: NodeItem[]): string[] => nodes.map((node) => node.label)

/** True where the shape stands whole inside the zone. */
function holds(zone: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(zone), footprintBounds(shape)]
  return zone.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** The zones that a shape stands in, the innermost first. */
function standsIn(drawing: ArchDocument, shape: NodeItem): string[] {
  const size = (zone: NodeItem): number => zone.size.width * zone.size.depth
  return labels(zones(drawing).filter((zone) => holds(zone, shape)).sort((a, b) => size(a) - size(b)))
}

/** The pack of builtin/ that a shape's concept comes from. */
const packOf = (node: NodeItem): string | undefined => SHIPPED_PACKS.find((pack) => pack.shapes.some((shape) => shape.id === node.concept))?.id

/** What is there as of a phase, by the phase's name: the names of its shapes that are no zones, the names of its zones, and how many connectors. */
function asOf(phaseName: string): { things: string[]; zones: string[]; connectors: number } {
  const drawing = doc()
  const phase = phasesOf(drawing).find((one) => one.name === phaseName)
  const there = thereIn(drawing, phase?.id ?? '', null)
  const shapes = there.shapes.map((id) => drawing.nodes[id])
  return { things: labels(shapes.filter((node) => node.kind !== 'zone')).sort(), zones: labels(shapes.filter((node) => node.kind === 'zone')), connectors: there.connectors.length }
}

const IN_THE_ACCOUNT = ['Cloud account: Bike share']
/** The zones round what stands in each subnet of a region, the innermost first. */
const inSubnet = (subnet: 'Public' | 'Private', region: 'West' | 'East'): string[] => [`${subnet} subnet: ${region}`, `Virtual network: ${region}`, `Region: ${region}`, ...IN_THE_ACCOUNT]

const NORTH_ZONES = ['Region: West', 'Virtual network: West', 'Public subnet: West', 'Private subnet: West']
const SOUTH_ZONES = ['Region: East', 'Virtual network: East', 'Public subnet: East', 'Private subnet: East']
const BALANCED = ['Riders', 'West database', 'West load balancer', 'West server 1', 'West server 2']
const SECOND_REGION = ['East database', 'East load balancer', 'East server 1', 'East server 2', 'Region router']

describe('from one server to two regions', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('From one server to two regions')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws twenty shapes on one layer, with no saved view and no diagram inside a shape: nine zones, the riders, the first server, two load balancers, four servers, two databases and a router', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Booking site'])
    expect(labels(zones(drawing))).toEqual([...IN_THE_ACCOUNT, ...NORTH_ZONES, ...SOUTH_ZONES])
    expect(labels(Object.values(drawing.nodes).filter((node) => node.kind !== 'zone')).sort()).toEqual(['Booking server', ...BALANCED, ...SECOND_REGION].sort())
    expect(Object.keys(drawing.nodes)).toHaveLength(20)
    expect([drawing.views, Object.keys(drawing.diagrams ?? {})]).toEqual([[], []])
  })

  it('says on its card the numbers of the drawing: three phases, one layer and twenty shapes; one server first, then a load balancer and two servers, then a second region', () => {
    expect(SAMPLES.find((sample) => sample.id === 'one-server-to-two-regions')).toMatchObject({
      name: 'From one server to two regions',
      description: "A bike share's booking site in the cloud grows in three phases: one server, then a load balancer and two servers, then a second region.",
      category: 'cloud',
      opens: { mode: '2d' },
    })
    const servers = (phase: string) => asOf(phase).things.filter((name) => /server/.test(name))
    expect(servers('One server')).toEqual(['Booking server'])
    expect(asOf('Balanced').things.filter((name) => name !== 'Riders' && name !== 'West database')).toEqual(['West load balancer', 'West server 1', 'West server 2'])
    expect(asOf('Two regions').zones.filter((name) => name.startsWith('Region: '))).toEqual(['Region: West', 'Region: East'])
  })

  it('takes every zone from the pack Cloud, the two load balancers from the pack Network and every other shape from the packs Architecture and People: no shape comes from the pack of a vendor', () => {
    const drawing = doc()
    expect(zones(drawing).map((zone) => [zone.concept, packOf(zone)])).toEqual([
      ['cloud-account', 'cloud'],
      ...['west', 'east'].flatMap(() => [['cloud-region', 'cloud'], ['cloud-virtual-network', 'cloud'], ['cloud-public-subnet', 'cloud'], ['cloud-private-subnet', 'cloud']]),
    ])
    const others = Object.values(drawing.nodes).filter((node) => node.kind !== 'zone')
    const madeFrom = (node: NodeItem): string => `${node.concept} of ${packOf(node)}`
    expect([...new Set(others.map(madeFrom))].sort()).toEqual(['database of architecture', 'gateway of architecture', 'net-load-balancer of network', 'service of architecture', 'user of people'])
    const balancers = others.filter((node) => node.label.endsWith('load balancer'))
    expect(balancers.map((node) => [node.label, madeFrom(node)])).toEqual([['West load balancer', 'net-load-balancer of network'], ['East load balancer', 'net-load-balancer of network']])
    expect(others.filter((node) => node.concept === 'gateway').map((node) => node.label)).toEqual(['Region router'])
  })

  it('nests the zones four deep and names each so that its kind is read first: the account holds a region, the region a virtual network, the network a public and a private subnet', () => {
    const drawing = doc()
    for (const zone of zones(drawing)) expect(zone.label).toMatch(/^(Cloud account|Region|Virtual network|Public subnet|Private subnet): [A-Z][a-z ]+$/)
    const within = Object.fromEntries(Object.values(drawing.nodes).map((shape) => [shape.label, standsIn(drawing, shape)]))
    expect(within).toEqual({
      'Cloud account: Bike share': [],
      Riders: [],
      'Region router': IN_THE_ACCOUNT,
      ...Object.fromEntries(
        (['West', 'East'] as const).flatMap((region) => [
          [`Region: ${region}`, IN_THE_ACCOUNT],
          [`Virtual network: ${region}`, inSubnet('Public', region).slice(2)],
          [`Public subnet: ${region}`, inSubnet('Public', region).slice(1)],
          [`Private subnet: ${region}`, inSubnet('Private', region).slice(1)],
          [`${region} load balancer`, inSubnet('Public', region)],
          [`${region} server 1`, inSubnet('Private', region)],
          [`${region} server 2`, inSubnet('Private', region)],
          [`${region} database`, inSubnet('Private', region)],
        ]),
      ),
      'Booking server': inSubnet('Public', 'West'),
    })
  })

  it('has three phases, each with a short name and one sentence about it', () => {
    const phases = phasesOf(doc())
    expect(phases.map((phase) => phase.name)).toEqual(['One server', 'Balanced', 'Two regions'])
    for (const phase of phases) expect(phase.about, phase.name).toMatch(/^[A-Z][^.]+\.$/)
  })

  it('starts with the riders, one server and its database inside the western region; brings a load balancer and two servers for the one server; then a second region with a load balancer, two servers and a database of its own, and a router', () => {
    expect(asOf('One server')).toEqual({ things: ['Booking server', 'Riders', 'West database'], zones: [...IN_THE_ACCOUNT, ...NORTH_ZONES], connectors: 2 })
    expect(asOf('Balanced')).toEqual({ things: BALANCED, zones: [...IN_THE_ACCOUNT, ...NORTH_ZONES], connectors: 5 })
    expect(asOf('Two regions')).toEqual({ things: [...BALANCED, ...SECOND_REGION].sort(), zones: [...IN_THE_ACCOUNT, ...NORTH_ZONES, ...SOUTH_ZONES], connectors: 11 })
  })

  it('moves nothing and lets no zone grow: a shape says one place and one size, and the load balancer stands straight south of the server that it replaces, in the same subnet, from the phase the server is gone from', () => {
    const drawing = doc()
    for (const node of Object.values(drawing.nodes)) expect(node.later, node.label).toBeUndefined()
    const named = (label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label) as NodeItem
    const [server, balancer] = [named('Booking server'), named('West load balancer')]
    expect(balancer.position.x).toBe(server.position.x)
    expect(balancer.position.z).toBeGreaterThan(server.position.z)
    expect([server.phase, balancer.until]).toEqual([undefined, undefined])
    expect(balancer.phase).toBe(server.until)
    expect(phasesOf(drawing).find((phase) => phase.id === server.until)?.name).toBe('Balanced')
  })

  it('lets every connector come and go with the shapes it joins, but the one from the riders straight to the western load balancer: it is gone from “Two regions”, where the router stands between them', () => {
    const drawing = doc()
    const saying = Object.values(drawing.edges).filter((edge) => edge.phase !== undefined || edge.until !== undefined)
    expect(saying.map((edge) => [drawing.nodes[edge.source.nodeId].label, drawing.nodes[edge.target.nodeId].label, edge.phase])).toEqual([['Riders', 'West load balancer', undefined]])
    expect(phasesOf(drawing).find((phase) => phase.id === saying[0].until)?.name).toBe('Two regions')
    expect(Object.keys(drawing.edges)).toHaveLength(14)
  })

  it('draws every connector as a request: solid, in the colour that the theme gives a line, with work travelling along it', () => {
    for (const edge of Object.values(doc().edges)) {
      expect(edge.style.dash, edge.id).toBe('solid')
      expect(edge.style.color, edge.id).toBe('auto')
      expect(resolveEdgeFlow(edge).enabled, edge.id).toBe(true)
    }
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('from one server to two regions, in the %s theme, with all phases at once', (theme) => {
  it('leaves the check of a drawing nothing to say: no two connectors read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('keeps every zone a zone of the same size, whatever the theme draws', () => {
    const outline = (drawing: ArchDocument) => zones(drawing).map((zone) => [zone.label, zone.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
  })

  it('has a data flow that starts at the riders, ends in the two databases and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map((node) => node.label)).toEqual(['Riders'])
    expect(flow.sinks.map((node) => node.label)).toEqual(['West database', 'East database'])
    const ends = new Set(flow.sinks.map((node) => node.id))
    for (const reached of flow.reachable) {
      if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // Everything but the nine zones takes part: a zone only holds.
    expect(flow.reachable.size).toBe(Object.keys(drawing.nodes).length - 9)
  })
})
