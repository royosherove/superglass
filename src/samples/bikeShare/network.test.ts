import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { describeChanges } from '../../api/diff'
import { describeDocument } from '../../api/outline'
import { CLASSIC_THEME } from '../../art/registry'
import { routeEdge } from '../../geometry/routing'
import { standsByDrawing } from '../../look/dashesTravel'
import { resolveEdgeFlow } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { saysNoWork } from '../../model/saysNoWork'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { packOfConcept } from '../../ui/rail/packGroups'
import { SAMPLES } from '../index'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { stationsOnTheNetwork } from './network'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => stationsOnTheNetwork(theme)
const shapes = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes)
const sites = (drawing: ArchDocument): NodeItem[] => shapes(drawing).filter((node) => node.kind === 'zone')
const devices = (drawing: ArchDocument): NodeItem[] => shapes(drawing).filter((node) => node.kind !== 'zone')
const labels = (nodes: NodeItem[]): string[] => nodes.map((node) => node.label)

/** True where the shape stands whole inside the site. */
function holds(site: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(site), footprintBounds(shape)]
  return site.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** A connector as "from > to: its word". */
const said = (drawing: ArchDocument, edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}: ${edge.label}`

/** What is there as of a phase, by the phase's name: the names of its devices, of its sites, and its connectors as they are said. */
function asOf(phaseName: string): { devices: string[]; sites: string[]; lines: string[] } {
  const drawing = doc()
  const phase = phasesOf(drawing).find((one) => one.name === phaseName)
  const there = thereIn(drawing, phase?.id ?? '', null)
  const nodes = there.shapes.map((id) => drawing.nodes[id])
  return { devices: labels(nodes.filter((node) => node.kind !== 'zone')).sort(), sites: labels(nodes.filter((node) => node.kind === 'zone')), lines: there.connectors.map((id) => said(drawing, drawing.edges[id])).sort() }
}

/** The route of the connector between two shapes named so, as the app draws it. */
function routeBetween(drawing: ArchDocument, from: string, to: string): Array<{ x: number; z: number }> {
  const edge = Object.values(drawing.edges).find((one) => drawing.nodes[one.source.nodeId].label === from && drawing.nodes[one.target.nodeId].label === to)
  return (edge && routeEdge(drawing, edge)?.points) || []
}

/** Points along a route, one every few units, its corners among them. */
function along(route: Array<{ x: number; z: number }>): Array<{ x: number; z: number }> {
  const STEP = 4
  return route.flatMap((point, index) => {
    const next = route[index + 1]
    if (!next) return [point]
    const steps = Math.ceil(Math.hypot(next.x - point.x, next.z - point.z) / STEP)
    return Array.from({ length: steps }, (_, n) => ({ x: point.x + ((next.x - point.x) * n) / steps, z: point.z + ((next.z - point.z) * n) / steps }))
  })
}

/** The least distance between two routes, in world units. */
function nearest(a: Array<{ x: number; z: number }>, b: Array<{ x: number; z: number }>): number {
  return Math.min(...along(a).flatMap((p) => along(b).map((q) => Math.hypot(p.x - q.x, p.z - q.z))))
}

const SITES = ['Park station', 'Market station', 'Depot', 'Office']
const STATIONS = ['Market dock', 'Market modem', 'Park dock', 'Park modem']
const INSIDE = ['Depot Wi-Fi', 'Depot switch', 'Office Wi-Fi', 'Office firewall', 'Office server', 'Office switch']
const MODEMS = ['Depot modem', 'Office modem']
const ROUTERS = ['Depot router', 'Office router']

/** The connectors that stay through every phase. */
const STAYING = [
  'Depot Wi-Fi > Depot switch: Cable',
  'Market dock > Market modem: Cable',
  'Market modem > Internet: 4G',
  'Office Wi-Fi > Office switch: Cable',
  'Office switch > Office firewall: Cable',
  'Office switch > Office server: Cable',
  'Park dock > Park modem: Cable',
  'Park modem > Internet: 4G',
]
const BY_MODEM = ['Depot modem > Internet: 4G', 'Depot switch > Depot modem: Cable', 'Office firewall > Office modem: Cable', 'Office modem > Internet: 4G']
const BY_ROUTER = ['Depot router > Internet: Fibre', 'Depot switch > Depot router: Cable', 'Office firewall > Office router: Cable', 'Office router > Internet: Fibre']
const SPARE = 'Depot router > Office router: Spare'

describe('bike stations on the network', () => {
  it('is named for what it shows and says nothing of how work runs: it has no scenario of its own', () => {
    const drawing = doc()
    expect(drawing.name).toBe('Bike stations on the network')
    expect(saysNoWork(drawing)).toBe(true)
    expect(drawing.factory).toBeUndefined()
  })

  it('draws nineteen shapes on one layer, with no saved view and no diagram inside a shape: four sites, the internet, four modems, two routers, two docks, two switches, two Wi-Fi access points, a firewall and a server', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Bike share network'])
    expect(labels(sites(drawing))).toEqual(SITES)
    expect(labels(devices(drawing)).sort()).toEqual(['Internet', ...STATIONS, ...INSIDE, ...MODEMS, ...ROUTERS].sort())
    expect(Object.keys(drawing.nodes)).toHaveLength(19)
    expect([drawing.views, Object.keys(drawing.diagrams ?? {})]).toEqual([[], []])
  })

  it('stands every device in the site it is named for, and the internet in none', () => {
    const drawing = doc()
    const within = Object.fromEntries(sites(drawing).map((site) => [site.label, labels(devices(drawing).filter((shape) => holds(site, shape))).sort()]))
    expect(within).toEqual({
      'Park station': ['Park dock', 'Park modem'],
      'Market station': ['Market dock', 'Market modem'],
      Depot: ['Depot Wi-Fi', 'Depot modem', 'Depot router', 'Depot switch'],
      Office: ['Office Wi-Fi', 'Office firewall', 'Office modem', 'Office router', 'Office server', 'Office switch'],
    })
    expect(sites(drawing).some((site) => holds(site, devices(drawing).find((shape) => shape.label === 'Internet') as NodeItem))).toBe(false)
  })

  it('says on its card the numbers of the drawing: three phases and one network, with two stations, a depot and an office on it', () => {
    const drawing = doc()
    expect(SAMPLES.find((sample) => sample.id === 'stations-on-the-network')).toMatchObject({
      name: 'Bike stations on the network',
      description: "A bike share's stations, depot and office on one network, in three phases: 4G only, then fibre, then a spare link.",
      category: 'network',
      opens: { mode: '2d' },
    })
    expect(phasesOf(drawing).map((phase) => phase.name)).toEqual(['4G only', 'Fibre', 'Spare link'])
    expect(drawing.layers).toHaveLength(1)
    expect(labels(sites(drawing)).map((name) => name.replace(/^\w+ station$/, 'station'))).toEqual(['station', 'station', 'Depot', 'Office'])
  })

  it('takes every site and every device from the pack Network: no shape comes from the pack of a vendor', () => {
    const drawing = doc()
    expect([...new Set(shapes(drawing).map((node) => `${node.concept} of ${packOfConcept(node.concept)}`))].sort()).toEqual([
      'net-access-point of Network',
      'net-firewall of Network',
      'net-internet of Network',
      'net-modem of Network',
      'net-router of Network',
      'net-server of Network',
      'net-site of Network',
      'net-switch of Network',
    ])
    expect(sites(drawing).map((site) => site.concept)).toEqual(['net-site', 'net-site', 'net-site', 'net-site'])
  })

  it('has three phases, each with a short name and one sentence about it', () => {
    const phases = phasesOf(doc())
    expect(phases.map((phase) => phase.name)).toEqual(['4G only', 'Fibre', 'Spare link'])
    for (const phase of phases) expect(phase.about, phase.name).toMatch(/^[A-Z][^.]+\.$/)
  })

  it('starts with a modem in every site; brings a router for the modem of the office and of the depot, with the lines of each; then one line more, between the two routers', () => {
    expect(asOf('4G only')).toEqual({ devices: ['Internet', ...STATIONS, ...INSIDE, ...MODEMS].sort(), sites: SITES, lines: [...STAYING, ...BY_MODEM].sort() })
    expect(asOf('Fibre')).toEqual({ devices: ['Internet', ...STATIONS, ...INSIDE, ...ROUTERS].sort(), sites: SITES, lines: [...STAYING, ...BY_ROUTER].sort() })
    expect(asOf('Spare link')).toEqual({ devices: ['Internet', ...STATIONS, ...INSIDE, ...ROUTERS].sort(), sites: SITES, lines: [...STAYING, ...BY_ROUTER, SPARE].sort() })
  })

  it('moves nothing and lets no site grow: a shape says one place and one size, and each router stands beside the modem that it replaces, in the same site, from the phase the modem is gone from', () => {
    const drawing = doc()
    for (const node of shapes(drawing)) expect(node.later, node.label).toBeUndefined()
    const named = (label: string): NodeItem => shapes(drawing).find((node) => node.label === label) as NodeItem
    for (const place of ['Depot', 'Office']) {
      const [modem, router] = [named(`${place} modem`), named(`${place} router`)]
      expect(Math.abs(router.position.x), place).toBeLessThan(Math.abs(modem.position.x))
      expect(router.position.z, place).toBeGreaterThan(modem.position.z)
      expect([modem.phase, router.until], place).toEqual([undefined, undefined])
      expect(router.phase, place).toBe(modem.until)
      expect(phasesOf(drawing).find((phase) => phase.id === modem.until)?.name, place).toBe('Fibre')
    }
  })

  it('lets every connector come and go with the shapes it joins, but the spare link: both routers are there from “Fibre”, and the line between them comes with “Spare link”', () => {
    const drawing = doc()
    const saying = Object.values(drawing.edges).filter((edge) => edge.phase !== undefined || edge.until !== undefined)
    expect(saying.map((edge) => [said(drawing, edge), edge.until])).toEqual([[SPARE, undefined]])
    expect(phasesOf(drawing).find((phase) => phase.id === saying[0].phase)?.name).toBe('Spare link')
    expect(Object.keys(drawing.edges)).toHaveLength(17)
  })

  it('says the kind of every line in one word: 4G by radio, dashed, and Fibre, Cable and Spare solid, each in the colour that the theme gives a line, with packets travelling along it', () => {
    const drawing = doc()
    const lines = Object.values(drawing.edges)
    expect(lines.map((edge) => said(drawing, edge)).sort()).toEqual([...STAYING, ...BY_MODEM, ...BY_ROUTER, SPARE].sort())
    for (const edge of lines) {
      expect(edge.style.dash, said(drawing, edge)).toBe(edge.label === '4G' ? 'dashed' : 'solid')
      expect(edge.style.color, said(drawing, edge)).toBe('auto')
      expect(resolveEdgeFlow(edge).enabled, said(drawing, edge)).toBe(true)
    }
  })

  it('lets the dashes of its four 4G lines travel, each from a modem toward the internet, and of no other line', () => {
    const drawing = doc()
    const lines = Object.values(drawing.edges)
    const travelling = lines.filter((edge) => standsByDrawing(edge.style) === null)
    expect(travelling.map((edge) => edge.label)).toEqual(['4G', '4G', '4G', '4G'])
    for (const edge of travelling) {
      expect(drawing.nodes[edge.source.nodeId].label, said(drawing, edge)).toMatch(/ modem$/)
      expect(drawing.nodes[edge.target.nodeId].label, said(drawing, edge)).toBe('Internet')
    }
    expect(lines.filter((edge) => edge.style.animate !== undefined)).toEqual(travelling)
  })

  it('tells whoever reads its outline which lines move: movement march once for each connector that says the word, and held against a copy of itself nothing changed', () => {
    const drawing = doc()
    const moving = Object.values(drawing.edges).filter((edge) => edge.style.animate === 'march')
    expect(moving.length).toBeGreaterThan(0)
    expect(describeDocument(drawing).split('\n').filter((line) => line.includes(', movement march'))).toHaveLength(moving.length)
    expect(describeChanges(drawing, structuredClone(drawing))).toEqual([])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('bike stations on the network, in the %s theme, with all phases at once', (theme) => {
  it('leaves the check of a drawing nothing to say: no two connectors read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('keeps the 4G line and the fibre line of the depot, and of the office, apart all the way to the internet', () => {
    const drawing = doc(theme)
    for (const place of ['Depot', 'Office']) {
      const [radio, fibre] = [routeBetween(drawing, `${place} modem`, 'Internet'), routeBetween(drawing, `${place} router`, 'Internet')]
      expect([radio.length, fibre.length], place).toEqual([2, 3])
      expect(nearest(radio, fibre), place).toBeGreaterThan(30)
    }
  })

  it('keeps every site a zone of the same size, whatever the theme draws', () => {
    const outline = (drawing: ArchDocument) => sites(drawing).map((site) => [site.label, site.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
  })

  it('has a data flow that starts at the docks and the Wi-Fi, ends at the internet and at the office server, and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map((node) => node.label).sort()).toEqual(['Depot Wi-Fi', 'Market dock', 'Office Wi-Fi', 'Park dock'])
    expect(flow.sinks.map((node) => node.label).sort()).toEqual(['Internet', 'Office server'])
    const ends = new Set(flow.sinks.map((node) => node.id))
    for (const reached of flow.reachable) {
      if (!ends.has(reached)) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // Everything but the four sites takes part: a site only holds.
    expect(flow.reachable.size).toBe(Object.keys(drawing.nodes).length - 4)
  })
})
