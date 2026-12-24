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
import { overlappingShapes, plannedRoute } from '../quality'
import { drawingProblems } from '../standards'
import { themesUnderTest } from '../testThemes'
import { betweenLayers, crossings, holds, layerOf, named, said, shapes, zones } from './bikeShareTestkit'
import { bookingSiteInLayers, EAST_OF_NAME } from './bookingSiteInLayers'
import { oneServerToTwoRegions } from './cloud'

const THEMES = themesUnderTest()
const ID = 'booking-site-in-layers'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => bookingSiteInLayers(theme)

const ABOVE = 'What a booking passes through'
const BELOW = 'Which zone runs each part'
const REGION = 'Region: West'
const ZONES = ['Availability zone: West A', 'Availability zone: West B']
const PARTS = ['Riders', 'Booking site', 'Bookings']
const MACHINES = ['West server 1', 'West server 2', 'West database']
const REQUESTS = ['Riders > Booking site: ', 'Booking site > Bookings: ']
const RUNS_ON = ['Booking site > West server 1: ', 'Booking site > West server 2: ', 'Bookings > West database: ']

/** The zones that a shape stands whole in, from the outermost in. */
const within = (drawing: ArchDocument, shape: NodeItem): string[] => zones(drawing).filter((zone) => holds(zone, shape)).map((zone) => zone.label)

/** The machines below that a part above drops a line to. */
function machinesOf(drawing: ArchDocument, part: string): NodeItem[] {
  return betweenLayers(drawing).filter((edge) => drawing.nodes[edge.source.nodeId].label === part).map((edge) => drawing.nodes[edge.target.nodeId])
}

/** A copy of the drawing in which an availability zone has failed: the zone, what stands whole in it and every line that ends there are gone. */
function without(drawing: ArchDocument, zone: string): ArchDocument {
  const failed = named(drawing, zone)
  const gone = new Set(shapes(drawing).filter((node) => node.id === failed.id || holds(failed, node)).map((node) => node.id))
  const nodes = Object.fromEntries(Object.entries(drawing.nodes).filter(([id]) => !gone.has(id)))
  const edges = Object.fromEntries(Object.entries(drawing.edges).filter(([, edge]) => !gone.has(edge.source.nodeId) && !gone.has(edge.target.nodeId)))
  return { ...drawing, nodes, edges }
}

/** The availability zones that may fail while a line still drops from the part to a machine of this concept. */
const mayFail = (drawing: ArchDocument, part: string, concept: string): string[] => ZONES.filter((zone) => machinesOf(without(drawing, zone), part).some((machine) => machine.concept === concept))

/** Where a line between the layers comes down: the stretch that ends on its machine. */
function comesDown(drawing: ArchDocument, edge: EdgeItem): { x: number; straight: boolean } {
  const route = plannedRoute(drawing, edge) ?? []
  const [before, end] = route.slice(-2)
  return { x: end.x, straight: before.x === end.x }
}

describe('a booking site in layers', () => {
  it('has a card of the kind Cloud, the third of three on its tab: its name ends in layers, its one sentence says two layers, and it opens in 3D on its saved view of the whole', () => {
    expect(SAMPLES.find((sample) => sample.id === ID)).toMatchObject({
      name: 'A booking site in layers',
      description: 'A booking site in the cloud on two layers: dotted lines lead down from the site to a server in each of two zones, and from its bookings to a database in only one of them.',
      category: 'cloud',
      opens: { mode: '3d', view: 'Overview' },
    })
    expect(SAMPLES.filter((sample) => sample.category === 'cloud').map((sample) => sample.id)).toEqual(['one-server-to-two-regions', 'moving-to-the-cloud', ID])
    expect(doc().name).toBe('A booking site in layers')
  })

  it('leaves every example of before where it stood in the list: the new one stands once, between the move to the cloud and the bike stations on the network', () => {
    const ids = SAMPLES.map((sample) => sample.id)
    const at = ids.indexOf(ID)
    expect([ids[at - 1], ids[at + 1], ids.filter((id) => id === ID).length]).toEqual(['moving-to-the-cloud', 'stations-on-the-network', 1])
  })

  it('has two layers, each named for the one question it answers, with no phases, no scenario and no diagram inside a shape: it says nothing of how work runs', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual([BELOW, ABOVE])
    for (const layer of drawing.layers) expect(layer.name.split(' ').length, layer.name).toBeLessThanOrEqual(5)
    expect([phasesOf(drawing), Object.keys(drawing.diagrams ?? {}), drawing.factory]).toEqual([[], [], undefined])
    expect(saysNoWork(drawing)).toBe(true)
  })

  it('draws above the riders, the booking site and its bookings; below, the region with its two availability zones, a server in each and the one database: nine shapes in all', () => {
    const drawing = doc()
    const on = (layer: string): string[] => shapes(drawing).filter((node) => layerOf(drawing, node) === layer).map((node) => node.label)
    expect(on(ABOVE)).toEqual(PARTS)
    expect(on(BELOW)).toEqual([REGION, ...ZONES, ...MACHINES])
    expect(shapes(drawing)).toHaveLength(9)
  })

  it('stands each machine whole in its availability zone and each availability zone whole in the region, and the three parts above in no zone', () => {
    const drawing = doc()
    expect(Object.fromEntries([...PARTS, ...ZONES, ...MACHINES].map((label) => [label, within(drawing, named(drawing, label))]))).toEqual({
      Riders: [],
      'Booking site': [],
      Bookings: [],
      'Availability zone: West A': [REGION],
      'Availability zone: West B': [REGION],
      'West server 1': [REGION, ZONES[0]],
      'West server 2': [REGION, ZONES[1]],
      'West database': [REGION, ZONES[1]],
    })
  })

  it('stands nothing over anything on the plan: 0 pairs of shapes of two layers overlap when the layers are laid flat, and the upper row stands north of the region', () => {
    const drawing = doc()
    expect(overlappingShapes(drawing)).toEqual([])
    const region = footprintBounds(named(drawing, REGION))
    for (const part of PARTS) expect(footprintBounds(named(drawing, part)).maxZ, part).toBeLessThan(region.minZ)
  })

  it('draws the way of a booking above as two request lines, each solid, with no word and with packets travelling along it; 0 lines join two shapes below', () => {
    const drawing = doc()
    const flat = Object.values(drawing.edges).filter((edge) => !betweenLayers(drawing).includes(edge))
    expect(flat.map((edge) => said(drawing, edge))).toEqual(REQUESTS)
    for (const edge of flat) expect([edge.style.dash, resolveEdgeFlow(edge).enabled, layerOf(drawing, drawing.nodes[edge.source.nodeId])], said(drawing, edge)).toEqual(['solid', true, ABOVE])
  })

  it('joins the two layers by three lines of one family, two from the booking site and one from the bookings: dotted, with no word and nothing travelling', () => {
    const drawing = doc()
    const down = betweenLayers(drawing)
    expect(down.map((edge) => said(drawing, edge))).toEqual(RUNS_ON)
    for (const edge of down) expect([edge.style.dash, edge.style.color, resolveEdgeFlow(edge).enabled], said(drawing, edge)).toEqual(['dotted', 'auto', false])
  })

  it('keeps every line off the south side of a shape, where its name stands: each dotted line leaves its part by the east or the west side and arrives by the north side, and beside a request line it alone says an offset, on the south half of the side', () => {
    const drawing = doc()
    const ends = Object.values(drawing.edges).flatMap((edge) => [edge.source, edge.target])
    expect(ends.map((end) => end.side)).not.toContain('s')
    expect(betweenLayers(drawing).map((edge) => [edge.source.side, edge.source.offset ?? 0, edge.target.side, edge.target.offset ?? 0])).toEqual([['w', 0.5, 'n', 0], ['e', 0.5, 'n', 0], ['e', 0, 'n', 0]])
    const requests = Object.values(drawing.edges).filter((edge) => !betweenLayers(drawing).includes(edge))
    expect(requests.map((edge) => [edge.source.offset ?? 0, edge.target.offset ?? 0])).toEqual([[0, 0], [0, 0]])
  })

  it('crosses no two lines on the plan: 0 pairs, and each request line runs straight along its row', () => {
    const drawing = doc()
    expect(crossings(drawing)).toEqual([])
    for (const edge of Object.values(drawing.edges).filter((one) => !betweenLayers(drawing).includes(one))) expect(plannedRoute(drawing, edge), said(drawing, edge)).toHaveLength(2)
  })

  it('brings every line down east of the name of each zone that it enters: straight into its machine, no nearer the west wall of the region or of an availability zone than the one number of the drawing', () => {
    const drawing = doc()
    const entered = betweenLayers(drawing).flatMap((edge) => {
      const { x, straight } = comesDown(drawing, edge)
      expect(straight, said(drawing, edge)).toBe(true)
      return within(drawing, drawing.nodes[edge.target.nodeId]).map((zone) => x - footprintBounds(named(drawing, zone)).minX)
    })
    expect(entered).toHaveLength(6)
    expect(Math.min(...entered)).toBeGreaterThanOrEqual(EAST_OF_NAME)
  })

  it('says what one flat sheet hides: a machine of the booking site stands in 2 of the 2 availability zones and a machine of its bookings in 1 of 2', () => {
    const drawing = doc()
    const zonesOf = (part: string): string[] => ZONES.filter((zone) => machinesOf(drawing, part).some((machine) => holds(named(drawing, zone), machine)))
    expect(zonesOf('Booking site')).toEqual(ZONES)
    expect(zonesOf('Bookings')).toEqual([ZONES[1]])
  })

  it('says which zone can fail: with either availability zone taken out a line from the booking site still ends on a server, 2 of 2, and a line from the bookings on a database with the first alone, 1 of 2', () => {
    const drawing = doc()
    expect(mayFail(drawing, 'Booking site', 'service')).toEqual(ZONES)
    expect(mayFail(drawing, 'Bookings', 'database')).toEqual([ZONES[0]])
  })

  it('is one bike share with the flat card: each of the five names that both drawings say is worn by a shape of the same concept in both', () => {
    const concepts = (drawing: ArchDocument): Map<string, string | undefined> => new Map(shapes(drawing).map((node) => [node.label, node.concept]))
    const [here, flat] = [concepts(doc()), concepts(oneServerToTwoRegions(CLASSIC_THEME))]
    const both = [...here.keys()].filter((label) => flat.has(label))
    expect(both).toEqual(['Riders', REGION, 'West server 1', 'West server 2', 'West database'])
    expect(both.map((label) => here.get(label))).toEqual(['user', 'cloud-region', 'service', 'service', 'database'])
    expect(both.map((label) => here.get(label))).toEqual(both.map((label) => flat.get(label)))
  })

  it('takes every zone from the pack Cloud and every other shape from the Library, none from the pack of a vendor', () => {
    const drawing = doc()
    expect(shapes(drawing).map((node) => `${node.label}: ${node.concept} of ${packOfConcept(node.concept)}`)).toEqual([
      'Riders: user of People',
      'Booking site: service of Architecture',
      'Bookings: database of Architecture',
      'Region: West: cloud-region of Cloud',
      'Availability zone: West A: cloud-availability-zone of Cloud',
      'Availability zone: West B: cloud-availability-zone of Cloud',
      'West server 1: service of Architecture',
      'West server 2: service of Architecture',
      'West database: database of Architecture',
    ])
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

describe.each(THEMES)('a booking site in layers, in the %s theme', (theme) => {
  it('leaves the check of a drawing and the standards of the examples nothing to say: 0 findings and 0 sentences', () => {
    const drawing = doc(theme)
    expect(checkDocument(drawing).map((finding) => finding.message)).toEqual([])
    expect(drawingProblems(drawing)).toEqual([])
  })

  it('keeps the region and the two availability zones of the same size, whatever the theme draws', () => {
    const outline = (drawing: ArchDocument) => zones(drawing).map((zone) => [zone.label, zone.size])
    expect(outline(doc(theme))).toEqual(outline(doc(CLASSIC_THEME)))
  })
})
