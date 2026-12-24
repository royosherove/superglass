import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { resolveEdgeFlow } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { phasesOf } from '../../model/phases'
import { saysNoWork } from '../../model/saysNoWork'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { packOfConcept } from '../../ui/rail/packGroups'
import { SAMPLES } from '../index'
import { overlappingShapes } from '../quality'
import { drawingProblems } from '../standards'
import { themesUnderTest } from '../testThemes'
import { stationsOnTheNetwork } from './network'
import { officeInLayers } from './officeInLayers'

const THEMES = themesUnderTest()
const ID = 'office-network-in-layers'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => officeInLayers(theme)
const shapes = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes)
const zones = (drawing: ArchDocument): NodeItem[] => shapes(drawing).filter((node) => node.kind === 'zone')
const named = (drawing: ArchDocument, label: string): NodeItem => shapes(drawing).find((node) => node.label === label) as NodeItem
const layerOf = (drawing: ArchDocument, node: NodeItem): string => drawing.layers.find((layer) => layer.id === node.layerId)?.name ?? ''

/** A connector as "from > to: its word". */
const said = (drawing: ArchDocument, edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label} > ${drawing.nodes[edge.target.nodeId].label}: ${edge.label}`

/** True where the shape stands whole inside the zone. */
function holds(zone: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(zone), footprintBounds(shape)]
  return zone.id !== shape.id && inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

/** The zone that a shape stands whole in, by its name; none for a shape that stands in the open. */
const zoneOf = (drawing: ArchDocument, shape: NodeItem): string | undefined => zones(drawing).find((zone) => holds(zone, shape))?.label

/** The connectors that join shapes of two layers. */
const betweenLayers = (drawing: ArchDocument): EdgeItem[] => Object.values(drawing.edges).filter((edge) => drawing.nodes[edge.source.nodeId].layerId !== drawing.nodes[edge.target.nodeId].layerId)

/** Every shape that is reached from this one along the connectors, each from its source to its target. */
function reachedFrom(drawing: ArchDocument, start: NodeItem): string[] {
  const reached = new Set<string>()
  const next = [start.id]
  while (next.length > 0) {
    const at = next.pop() as string
    for (const edge of Object.values(drawing.edges)) {
      if (edge.source.nodeId !== at || reached.has(edge.target.nodeId)) continue
      reached.add(edge.target.nodeId)
      next.push(edge.target.nodeId)
    }
  }
  return [...reached].map((id) => drawing.nodes[id].label)
}

const BELOW = 'What is plugged into what'
const ABOVE = 'Who shares a network'
const END_DEVICES = ['Office server', 'Staff laptops', 'Guest phones']
const OF_THE_SITE = ['Office router', 'Office firewall', 'Office switch', 'Office Wi-Fi']
const CABLES = ['Office Wi-Fi > Office switch: Cable', 'Office switch > Office firewall: Cable', 'Office firewall > Office router: Cable', 'Office router > Internet: Fibre']
const HANGS_ON = ['Office server > Office switch: ', 'Staff laptops > Office Wi-Fi: ', 'Guest phones > Office Wi-Fi: ']

describe('an office network in layers', () => {
  it('has a card of the kind Network, the second of two on its tab: its name ends in layers, its one sentence says two layers, and it opens in 3D on its saved view of the whole', () => {
    expect(SAMPLES.find((sample) => sample.id === ID)).toMatchObject({
      name: 'An office network in layers',
      description: 'An office network on two layers: staff and guests are on separate networks above, and dotted lines lead down to the one Wi-Fi and switch they share.',
      category: 'network',
      opens: { mode: '3d', view: 'Overview' },
    })
    expect(SAMPLES.filter((sample) => sample.category === 'network').map((sample) => sample.id)).toEqual(['stations-on-the-network', ID])
    expect(doc().name).toBe('An office network in layers')
  })

  it('leaves every example of before where it stood in the list: the new one stands between the bike stations on the network and the five loops', () => {
    const ids = SAMPLES.map((sample) => sample.id)
    const at = ids.indexOf(ID)
    expect([ids[at - 1], ids[at + 1], ids.filter((id) => id === ID).length]).toEqual(['stations-on-the-network', 'five-loops', 1])
  })

  it('has two layers, each named for the one question it answers, with no phases, no scenario and no diagram inside a shape: it says nothing of how work runs', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual([BELOW, ABOVE])
    for (const layer of drawing.layers) expect(layer.name.split(' ').length, layer.name).toBeLessThanOrEqual(5)
    expect([phasesOf(drawing), Object.keys(drawing.diagrams ?? {}), drawing.factory]).toEqual([[], [], undefined])
    expect(saysNoWork(drawing)).toBe(true)
  })

  it('draws below the site Office with its router, firewall, switch and Wi-Fi and the internet outside it; above, two networks with the three things that are in them: nine boxes on a sheet at the most', () => {
    const drawing = doc()
    const on = (layer: string): string[] => shapes(drawing).filter((node) => layerOf(drawing, node) === layer).map((node) => node.label)
    expect(on(BELOW)).toEqual(['Internet', 'Office', ...OF_THE_SITE])
    expect(on(ABOVE)).toEqual(['Staff network', 'Guest network', ...END_DEVICES])
    for (const layer of [BELOW, ABOVE]) expect(on(layer).length, layer).toBeLessThanOrEqual(9)
  })

  it('stands each end device whole in the zone of its network and each device of the site whole in the site, and the internet in none', () => {
    const drawing = doc()
    const within = Object.fromEntries(shapes(drawing).filter((node) => node.kind !== 'zone').map((node) => [node.label, zoneOf(drawing, node)]))
    expect(within).toEqual({
      Internet: undefined,
      'Office router': 'Office',
      'Office firewall': 'Office',
      'Office switch': 'Office',
      'Office Wi-Fi': 'Office',
      'Office server': 'Staff network',
      'Staff laptops': 'Staff network',
      'Guest phones': 'Guest network',
    })
    expect(zones(drawing).map((zone) => [zone.label, zone.concept])).toEqual([['Office', 'net-site'], ['Staff network', 'net-vlan'], ['Guest network', 'net-vlan']])
  })

  it('stands nothing over anything on the plan: 0 pairs of shapes overlap when the two layers are laid flat, and the row of the networks stands north of the site', () => {
    const drawing = doc()
    expect(overlappingShapes(drawing)).toEqual([])
    const site = footprintBounds(named(drawing, 'Office'))
    for (const zone of ['Staff network', 'Guest network']) expect(footprintBounds(named(drawing, zone)).maxZ, zone).toBeLessThan(site.minZ)
  })

  it('takes every shape from the pack Network where it has one: the laptops and the phones, which it has not, are shapes of the Library, and none comes from the pack of a vendor', () => {
    const drawing = doc()
    expect(shapes(drawing).map((node) => `${node.label}: ${node.concept} of ${packOfConcept(node.concept)}`)).toEqual([
      'Internet: net-internet of Network',
      'Office: net-site of Network',
      'Office router: net-router of Network',
      'Office firewall: net-firewall of Network',
      'Office switch: net-switch of Network',
      'Office Wi-Fi: net-access-point of Network',
      'Staff network: net-vlan of Network',
      'Guest network: net-vlan of Network',
      'Office server: net-server of Network',
      'Staff laptops: local-computer of Environments',
      'Guest phones: client of Architecture',
    ])
  })

  it('draws each cable solid, with its one word, in the colour that the theme gives a line and with packets travelling along it', () => {
    const drawing = doc()
    const cables = Object.values(drawing.edges).filter((edge) => !betweenLayers(drawing).includes(edge))
    expect(cables.map((edge) => said(drawing, edge))).toEqual(CABLES)
    for (const edge of cables) expect([edge.style.dash, edge.style.color, resolveEdgeFlow(edge).enabled], said(drawing, edge)).toEqual(['solid', 'auto', true])
  })

  it('joins the two layers by three lines of one family, one from each end device: dotted, with no word and nothing travelling; 0 lines join the two networks', () => {
    const drawing = doc()
    const down = betweenLayers(drawing)
    expect(down.map((edge) => said(drawing, edge))).toEqual(HANGS_ON)
    for (const edge of down) expect([edge.style.dash, edge.style.color, resolveEdgeFlow(edge).enabled], said(drawing, edge)).toEqual(['dotted', 'auto', false])
    const networkOfEnd = (id: string): string | undefined => (drawing.nodes[id].kind === 'zone' ? drawing.nodes[id].label : zoneOf(drawing, drawing.nodes[id]))
    const joining = Object.values(drawing.edges).filter((edge) => {
      const [from, to] = [networkOfEnd(edge.source.nodeId), networkOfEnd(edge.target.nodeId)]
      return from?.endsWith('network') && to?.endsWith('network')
    })
    expect(joining).toEqual([])
  })

  it('keeps every line off the south side of a shape, where its name stands: each dotted line leaves its end device by the east or the west side and arrives by the north side, and the two that reach the Wi-Fi each say an offset', () => {
    const drawing = doc()
    const ends = Object.values(drawing.edges).flatMap((edge) => [edge.source.side, edge.target.side])
    expect(ends).not.toContain('s')
    expect(betweenLayers(drawing).map((edge) => [edge.source.side, edge.target.side, edge.target.offset ?? 0])).toEqual([['e', 'n', 0], ['e', 'n', -0.5], ['w', 'n', 0.5]])
  })

  it('says what one flat sheet hides: the laptops and the phones stand in two networks, and from each of the three end devices the one Office switch is reached, down its dotted line and along the cables: 3 of 3', () => {
    const drawing = doc()
    expect([zoneOf(drawing, named(drawing, 'Staff laptops')), zoneOf(drawing, named(drawing, 'Guest phones'))]).toEqual(['Staff network', 'Guest network'])
    const reaching = END_DEVICES.filter((label) => reachedFrom(drawing, named(drawing, label)).includes('Office switch'))
    expect(reaching).toEqual(END_DEVICES)
    expect(shapes(drawing).filter((node) => node.concept === 'net-switch').map((node) => node.label)).toEqual(['Office switch'])
  })

  it('is one bike share with the flat card: each name that both drawings say is worn by a shape of the same concept in both', () => {
    const concepts = (drawing: ArchDocument): Map<string, string | undefined> => new Map(shapes(drawing).map((node) => [node.label, node.concept]))
    const [here, flat] = [concepts(doc()), concepts(stationsOnTheNetwork(CLASSIC_THEME))]
    const both = [...here.keys()].filter((label) => flat.has(label))
    expect(both).toEqual(['Internet', 'Office', 'Office router', 'Office firewall', 'Office switch', 'Office Wi-Fi', 'Office server'])
    expect(both.map((label) => here.get(label))).toEqual(both.map((label) => flat.get(label)))
  })

  it('keeps one saved view, “Overview”: the whole from the south, from 57 degrees up or more', () => {
    const views = doc().views
    expect(views.map((view) => view.name)).toEqual(['Overview'])
    const { position, target, projection } = views[0].pose
    expect([projection, position[0] - target[0]]).toEqual(['perspective', 0])
    const [south, up] = [position[2] - target[2], position[1] - target[1]]
    expect(south).toBeGreaterThan(0)
    expect((Math.atan2(up, south) * 180) / Math.PI).toBeGreaterThanOrEqual(57)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })

  it('opens from its saved text as the drawing that was saved: no repair, no warning, and the same text when it is saved again', () => {
    const saved = serializeDocument(doc())
    const opened = parseDocument(saved)
    expect([opened.repairs, opened.warnings]).toEqual([0, []])
    expect(serializeDocument(opened.doc)).toBe(saved)
  })
})

describe.each(THEMES)('an office network in layers, in the %s theme', (theme) => {
  it('leaves the check of a drawing and the standards of the examples nothing to say: 0 findings and 0 sentences', () => {
    const drawing = doc(theme)
    expect(checkDocument(drawing).map((finding) => finding.message)).toEqual([])
    expect(drawingProblems(drawing)).toEqual([])
  })

  it('keeps the site and the two networks zones of the same size, whatever the theme draws', () => {
    const outline = (drawing: ArchDocument) => zones(drawing).map((zone) => [zone.label, zone.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
  })
})
