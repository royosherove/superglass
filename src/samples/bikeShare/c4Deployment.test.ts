import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { conceptById, conceptLook } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { c4Deployment } from './c4Deployment'
import { c4Model } from './c4Model'
import { BALANCER, CALLS, CAST, NODES, RUNS_IN } from './cast'
import type { NodeKey } from './cast'
import { kindOf, NAME } from './inside/deployment.testkit'
import { NODES_INSIDE } from './insides'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => c4Deployment(theme)
/** The first line of a shape's name: what the thing is called. */
const called = (node: NodeItem): string => node.label.split('\n')[0]
const shapes = (drawing: ArchDocument, concept: string): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.concept === concept)
const nodes = (drawing: ArchDocument): NodeItem[] => shapes(drawing, 'c4-deployment-node')

/** True where the shape stands whole inside the node. */
function holds(node: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(node), footprintBounds(shape)]
  return node.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** The nodes that a shape stands in, the innermost first. */
function standsIn(drawing: ArchDocument, shape: NodeItem): string[] {
  const size = (node: NodeItem): number => node.size.width * node.size.depth
  return nodes(drawing).filter((node) => holds(node, shape)).sort((a, b) => size(a) - size(b)).map(called)
}

/** The first line of the words of a container or of the load balancer, by its key in the cast. */
const named = (key: keyof typeof RUNS_IN): string => (key === 'balancer' ? BALANCER.label : CAST[key].label).split('\n')[0]

/** The nodes that stand in the cloud region: the three devices and the region itself stand in no node. */
const IN_REGION: readonly NodeKey[] = ['cluster', 'database_server', 'payments_server']

describe('where a bike share runs', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('Where a bike share runs')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws sixteen shapes on one sheet: seven deployment nodes, the eight containers and one infrastructure node', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Deployment'])
    expect(nodes(drawing).map(called)).toEqual(["Rider's phone", "Mechanic's laptop", 'Dock in the street', 'Cloud region', 'Service cluster', 'Database server', 'Payments server'])
    expect(shapes(drawing, 'c4-infrastructure-node').map(called)).toEqual(['Load balancer'])
    expect(Object.keys(drawing.nodes)).toHaveLength(16)
  })

  it('opens each container into the diagram that it opens in “A bike share in three levels” and each machine in the list of the machines that open into a diagram of its own, and no other shape opens', () => {
    const drawing = doc()
    const inModel = Object.values(c4Model().diagrams?.g_containers.nodes ?? {}).map((node) => [node.label, node.explodesTo])
    expect(inModel.filter(([, opens]) => opens)).toHaveLength(8)
    const machines = NODES_INSIDE.flatMap((row) => row.opens.map((shape) => [drawing.nodes[`n_${shape}`].label, `g_${row.key}`]))
    const opening = [...inModel, ...machines]
    expect(Object.values(drawing.nodes).filter((node) => node.explodesTo).map((node) => [node.label, node.explodesTo]).sort()).toEqual(opening.sort())
    expect(Object.keys(drawing.diagrams ?? {}).sort()).toEqual(opening.map(([, opens]) => opens).sort())
  })

  it('says of each call between two containers the shape inside that it comes out of and the one that it goes in at, as the model says them; a line that reaches the load balancer goes in at its web firewall, and the line that leaves it says none', () => {
    const drawing = doc()
    const ends = (edge: EdgeItem | undefined) => [edge?.source.inside, edge?.target.inside]
    const inModel = c4Model().diagrams?.g_containers.edges ?? {}
    const calls = CALLS.filter((call) => RUNS_IN[call.from].includes('region')).map((call) => `${call.from}_to_${call.to}`)
    for (const call of calls) expect(ends(drawing.edges[`e_${call}`]), call).toEqual(ends(inModel[`e_containers_${call}`]))
    expect(calls.map((call) => ends(drawing.edges[`e_${call}`])).flat().filter(Boolean)).toHaveLength(6)
    const balancer = Object.values(drawing.edges).filter((edge) => [edge.source.nodeId, edge.target.nodeId].includes('n_balancer'))
    const firewall = Object.values(drawing.diagrams?.g_n_balancer.nodes ?? {}).find((node) => called(node) === 'Web firewall')?.id
    expect(firewall).toBeDefined()
    expect(balancer.map(ends)).toEqual([[undefined, firewall], [undefined, firewall], [undefined, firewall], [undefined, undefined]])
  })

  it('draws the eight containers of the cast with the C4 shape, the words and the size of a C4 shape', () => {
    const inCast = Object.values(CAST).map(({ label, concept }) => [label, concept, conceptLook(conceptById(concept) as ConceptSpec, CLASSIC_THEME).size])
    const here = Object.values(doc().nodes).filter((node) => node.kind !== 'zone' && node.concept !== 'c4-infrastructure-node')
    expect(inCast).toHaveLength(8)
    expect(here.map((node) => [node.label, node.concept, node.size]).sort()).toEqual(inCast.sort())
  })

  it('stands each container in the nodes that run it, as the cast says, and a node inside a node: the phone, the laptop and the dock each run one, and the cloud region holds the load balancer, the service cluster with three, the database server with one and the payments server with one', () => {
    const drawing = doc()
    const runs = (Object.keys(RUNS_IN) as Array<keyof typeof RUNS_IN>).map((key) => [named(key), RUNS_IN[key].map((node) => NODES[node].name)])
    const held = (Object.keys(NODES) as NodeKey[]).map((key) => [NODES[key].name, IN_REGION.includes(key) ? [NODES.region.name] : []])
    expect(Object.values(drawing.nodes).map((shape) => [called(shape), standsIn(drawing, shape)]).sort()).toEqual([...runs, ...held].sort())
  })

  it('words a node as C4 does: its name, and under it in square brackets what it is, with its technology after a colon where it has one', () => {
    const drawing = doc()
    for (const node of [...nodes(drawing), ...shapes(drawing, 'c4-infrastructure-node')]) {
      const [first, second, ...more] = node.label.split('\n')
      expect(first, node.label).toMatch(NAME)
      expect(second, node.label).toMatch(kindOf(node))
      expect(more, node.label).toEqual([])
    }
    expect(nodes(drawing).filter((node) => !node.label.includes(':')).map(called)).toEqual(['Cloud region'])
  })

  it('draws nine solid lines, each with how it goes in square brackets: the three devices reach the load balancer, the load balancer the gateway, and from there run the five calls of the cast that leave a container in the cloud, Rentals to Payments among them', () => {
    const drawing = doc()
    const lines = Object.values(drawing.edges).map((edge) => [called(drawing.nodes[edge.source.nodeId]), called(drawing.nodes[edge.target.nodeId]), edge.label, edge.style.dash])
    const inCloud = CALLS.filter((call) => RUNS_IN[call.from].includes('region')).map((call) => [named(call.from), named(call.to), `[${call.how}]`, 'solid'])
    expect(inCloud).toContainEqual(['Rentals', 'Payments', '[JSON/HTTPS]', 'solid'])
    expect(lines).toEqual([
      ["Rider's app", 'Load balancer', '[HTTPS]', 'solid'],
      ['Workshop page', 'Load balancer', '[HTTPS]', 'solid'],
      ['Dock', 'Load balancer', '[HTTPS]', 'solid'],
      ['Load balancer', 'Gateway', '[HTTPS]', 'solid'],
      ...inCloud,
    ])
    expect(lines).toHaveLength(9)
  })

  it('is one sheet no wider than 1,500 units and no deeper than 680', () => {
    const bounds = Object.values(doc().nodes).map(footprintBounds)
    expect(Math.max(...bounds.map((one) => one.maxX)) - Math.min(...bounds.map((one) => one.minX))).toBeLessThanOrEqual(1500)
    expect(Math.max(...bounds.map((one) => one.maxZ)) - Math.min(...bounds.map((one) => one.minZ))).toBeLessThanOrEqual(680)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('where a bike share runs, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: no two lines read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('stays the plain C4 outline: every shape is drawn as its own kind, with no picture', () => {
    const outline = (drawing: ArchDocument) => Object.values(drawing.nodes).map((node) => [node.label, node.kind, node.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
    expect(Object.values(doc(theme).nodes).filter((node) => node.art)).toEqual([])
  })

  it('has a data flow that starts at the three devices’ containers, ends in Payments and in the database and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map(called)).toEqual(["Rider's app", 'Workshop page', 'Dock'])
    expect(flow.sinks.map(called)).toEqual(['Payments', 'Rentals database'])
    const ends = new Set(flow.sinks.map((node) => node.id))
    for (const reached of flow.reachable) {
      if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // The eight containers and the load balancer take part; a node only holds.
    expect(flow.reachable.size).toBe(9)
  })
})
