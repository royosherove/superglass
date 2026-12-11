import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME, shapeThemes } from '../../art/registry'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { registerTestThemes } from '../testThemes'
import { c4Deployment } from './c4Deployment'
import { c4Model } from './c4Model'

/**
 * The shape themes every example is checked in, as samples.test.ts lists them: the classic shapes, the two
 * awkward themes made up for the tests, and every built-in theme. Registered before a drawing is built.
 */
registerTestThemes()
const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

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

/** Where each thing runs: the nodes round it, the innermost first. */
const RUNS_IN: ReadonlyArray<readonly [string, readonly string[]]> = [
  ["Rider's app", ["Rider's phone"]],
  ['Workshop page', ["Mechanic's laptop"]],
  ['Dock', ['Dock in the street']],
  ['Load balancer', ['Cloud region']],
  ['Gateway', ['Service cluster', 'Cloud region']],
  ['Dock events', ['Service cluster', 'Cloud region']],
  ['Rentals', ['Service cluster', 'Cloud region']],
  ['Rentals database', ['Database server', 'Cloud region']],
  ['Service cluster', ['Cloud region']],
  ['Database server', ['Cloud region']],
  ["Rider's phone", []],
  ["Mechanic's laptop", []],
  ['Dock in the street', []],
  ['Cloud region', []],
]

describe('where a bike share runs', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('Where a bike share runs')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws fourteen shapes on one sheet: six deployment nodes, the seven containers and one infrastructure node, and no shape opens', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Deployment'])
    expect(nodes(drawing).map(called)).toEqual(["Rider's phone", "Mechanic's laptop", 'Dock in the street', 'Cloud region', 'Service cluster', 'Database server'])
    expect(shapes(drawing, 'c4-infrastructure-node').map(called)).toEqual(['Load balancer'])
    expect(Object.keys(drawing.nodes)).toHaveLength(14)
    expect(Object.values(drawing.nodes).filter((node) => node.explodesTo)).toEqual([])
    expect(drawing.diagrams).toBeUndefined()
  })

  it('draws seven of the eight containers of “A bike share in three levels”, all but Payments, with the very shapes and words they have there', () => {
    const inModel = Object.values(c4Model().diagrams?.g_containers.nodes ?? {}).filter((node) => called(node) !== 'Payments').map((node) => [node.label, node.concept, node.size])
    const here = Object.values(doc().nodes).filter((node) => node.kind !== 'zone' && node.concept !== 'c4-infrastructure-node')
    expect(inModel).toHaveLength(7)
    expect(here.map((node) => [node.label, node.concept, node.size]).sort()).toEqual(inModel.sort())
  })

  it('stands each container in the node that runs it and a node inside a node: the phone, the laptop and the dock each run one, and the cloud region holds the load balancer, the service cluster with three and the database server with one', () => {
    const drawing = doc()
    const all = Object.values(drawing.nodes)
    expect(all.map((shape) => [called(shape), standsIn(drawing, shape)]).sort()).toEqual(RUNS_IN.map(([name, inside]) => [name, [...inside]]).sort())
  })

  it('words a node as C4 does: its name, and under it in square brackets what it is, with its technology after a colon where it has one', () => {
    const drawing = doc()
    for (const node of [...nodes(drawing), ...shapes(drawing, 'c4-infrastructure-node')]) {
      const [first, second, ...more] = node.label.split('\n')
      expect(first, node.label).toMatch(/^[A-Z][A-Za-z' ]+$/)
      expect(second, node.label).toMatch(node.kind === 'zone' ? /^\[Deployment node(: [^\]]+)?\]$/ : /^\[Infrastructure node\]$/)
      expect(more, node.label).toEqual([])
    }
    expect(nodes(drawing).filter((node) => !node.label.includes(':')).map(called)).toEqual(['Cloud region'])
  })

  it('draws eight solid lines, each with how it goes in square brackets: the three devices reach the load balancer, and from there the lines of the containers run as in the model', () => {
    const drawing = doc()
    const lines = Object.values(drawing.edges).map((edge) => [called(drawing.nodes[edge.source.nodeId]), called(drawing.nodes[edge.target.nodeId]), edge.label, edge.style.dash])
    expect(lines).toEqual([
      ["Rider's app", 'Load balancer', '[HTTPS]', 'solid'],
      ['Workshop page', 'Load balancer', '[HTTPS]', 'solid'],
      ['Dock', 'Load balancer', '[HTTPS]', 'solid'],
      ['Load balancer', 'Gateway', '[HTTPS]', 'solid'],
      ['Gateway', 'Rentals', '[JSON/HTTPS]', 'solid'],
      ['Gateway', 'Dock events', '[AMQP]', 'solid'],
      ['Dock events', 'Rentals', '[AMQP]', 'solid'],
      ['Rentals', 'Rentals database', '[SQL]', 'solid'],
    ])
  })

  it('is one sheet no wider than 1,500 units and no deeper than 640', () => {
    const bounds = Object.values(doc().nodes).map(footprintBounds)
    expect(Math.max(...bounds.map((one) => one.maxX)) - Math.min(...bounds.map((one) => one.minX))).toBeLessThanOrEqual(1500)
    expect(Math.max(...bounds.map((one) => one.maxZ)) - Math.min(...bounds.map((one) => one.minZ))).toBeLessThanOrEqual(640)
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

  it('has a data flow that starts at the three devices’ containers, ends in the database and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map(called)).toEqual(["Rider's app", 'Workshop page', 'Dock'])
    expect(flow.sinks.map(called)).toEqual(['Rentals database'])
    const sink = flow.sinks[0].id
    for (const reached of flow.reachable) {
      if (reached !== sink) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // The seven containers and the load balancer take part; a node only holds.
    expect(flow.reachable.size).toBe(8)
  })
})
