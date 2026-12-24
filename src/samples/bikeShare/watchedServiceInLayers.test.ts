import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { resolveEdgeFlow } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { phasesOf } from '../../model/phases'
import { saysNoWork } from '../../model/saysNoWork'
import type { ArchDocument, EdgeItem } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { packOfConcept } from '../../ui/rail/packGroups'
import { SAMPLES } from '../index'
import { overlappingShapes, plannedRoute } from '../quality'
import { drawingProblems } from '../standards'
import { themesUnderTest } from '../testThemes'
import { betweenLayers, crossings, landsOn, layerOf, named, said, shapes, zones } from './bikeShareTestkit'
import { releaseInSteps } from './release'
import { watchedServiceInLayers } from './watchedServiceInLayers'

const THEMES = themesUnderTest()
const ID = 'watched-service-in-layers'
const NAME = 'A watched service in layers'

const doc = (theme: string = CLASSIC_THEME): ArchDocument => watchedServiceInLayers(theme)

const ABOVE = 'Who is paged'
const BELOW = 'What answers a rider'
const PARTS = ['Riders', 'Load balancer', 'Rentals server', 'Rentals database']
const CHECKS = ['Uptime check', 'Monitor']
const ENGINEER = 'On call'
const REQUESTS = ['Riders > Load balancer: ', 'Load balancer > Rentals server: ', 'Rentals server > Rentals database: ']
const PAGES = ['Uptime check > On call: ', 'Monitor > On call: ']
const READS = ['Uptime check > Load balancer: ', 'Monitor > Load balancer: ', 'Monitor > Rentals server: ']

const lines = (drawing: ArchDocument): EdgeItem[] => Object.values(drawing.edges)
/** The lines that join two shapes of one layer. */
const onOneLayer = (drawing: ArchDocument): EdgeItem[] => lines(drawing).filter((edge) => !betweenLayers(drawing).includes(edge))

/** The checks whose dotted lines land on a part. */
const readBy = (drawing: ArchDocument, part: string): string[] => CHECKS.filter((check) => landsOn(drawing, check).some((shape) => shape.label === part))

/** A copy of the drawing in which a check is out of use: the check and every line that leaves it are gone. */
function without(drawing: ArchDocument, check: string): ArchDocument {
  const gone = named(drawing, check).id
  const nodes = Object.fromEntries(Object.entries(drawing.nodes).filter(([id]) => id !== gone))
  const edges = Object.fromEntries(Object.entries(drawing.edges).filter(([, edge]) => edge.source.nodeId !== gone && edge.target.nodeId !== gone))
  return { ...drawing, nodes, edges }
}

/** The checks that may be out of use while a dotted line still lands on the part. */
const mayBeOut = (drawing: ArchDocument, part: string): string[] => CHECKS.filter((check) => readBy(without(drawing, check), part).length > 0)

describe('a watched service in layers', () => {
  it('has a card of the kind Operations, the second of two on its tab: its name ends in layers, its one sentence says two layers, and it opens in 3D on its saved view of the whole', () => {
    expect(SAMPLES.find((sample) => sample.id === ID)).toMatchObject({
      name: NAME,
      description: 'A rentals service on two layers: dotted lines lead down from two checks to the load balancer and the server, none to the database.',
      category: 'operations',
      opens: { mode: '3d', view: 'Overview' },
    })
    expect(SAMPLES.filter((sample) => sample.category === 'operations').map((sample) => sample.id)).toEqual(['release-in-steps', ID])
    expect(doc().name).toBe(NAME)
  })

  it('leaves every example of before where it stood in the list: the new one stands once, between the release rolled out in steps and the threats with their fixes', () => {
    const ids = SAMPLES.map((sample) => sample.id)
    const at = ids.indexOf(ID)
    expect([ids[at - 1], ids[at + 1], ids.filter((id) => id === ID).length]).toEqual(['release-in-steps', 'threats-and-fixes', 1])
  })

  it('has two layers, each named for the one question it answers, with no phases, no scenario and no diagram inside a shape', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual([BELOW, ABOVE])
    for (const layer of drawing.layers) expect(layer.name.split(' ').length, layer.name).toBeLessThanOrEqual(5)
    expect([phasesOf(drawing), Object.keys(drawing.diagrams ?? {}), drawing.factory]).toEqual([[], [], undefined])
  })

  it('says nothing of how work runs: 0 shapes and 0 lines bear a property of a run', () => {
    const drawing = doc()
    expect(saysNoWork(drawing)).toBe(true)
    expect([...shapes(drawing), ...lines(drawing)].filter((item) => item.factory !== undefined)).toEqual([])
  })

  it('draws below the riders, the load balancer, the rentals server and the rentals database; above, two checks and the engineer on call: seven shapes in all, and 0 zones', () => {
    const drawing = doc()
    const on = (layer: string): string[] => shapes(drawing).filter((node) => layerOf(drawing, node) === layer).map((node) => node.label)
    expect(on(BELOW)).toEqual(PARTS)
    expect(on(ABOVE)).toEqual([...CHECKS, ENGINEER])
    expect(shapes(drawing)).toHaveLength(7)
    expect(zones(drawing)).toEqual([])
  })

  it('stands nothing over anything on the plan: 0 pairs of shapes of two layers overlap when the layers are laid flat, and the upper row stands north of the lower row', () => {
    const drawing = doc()
    expect(overlappingShapes(drawing)).toEqual([])
    const lowerRow = Math.min(...PARTS.map((part) => footprintBounds(named(drawing, part)).minZ))
    for (const label of [...CHECKS, ENGINEER]) expect(footprintBounds(named(drawing, label)).maxZ, label).toBeLessThan(lowerRow)
  })

  it('draws three request lines below and one line from each check to the engineer above: each solid, with no word, with packets travelling along it, between two shapes of one layer', () => {
    const drawing = doc()
    const flat = onOneLayer(drawing)
    const on = (layer: string): string[] => flat.filter((edge) => layerOf(drawing, drawing.nodes[edge.source.nodeId]) === layer).map((edge) => said(drawing, edge))
    expect(on(BELOW)).toEqual(REQUESTS)
    expect(on(ABOVE)).toEqual(PAGES)
    for (const edge of flat) expect([edge.style.dash, resolveEdgeFlow(edge).enabled], said(drawing, edge)).toEqual(['solid', true])
  })

  it('joins the two layers by three lines of one family, each from a check above to a part below: dotted, with no word and nothing travelling', () => {
    const drawing = doc()
    const down = betweenLayers(drawing)
    expect(down.map((edge) => said(drawing, edge))).toEqual(READS)
    for (const edge of down) {
      expect([edge.style.dash, edge.style.color, resolveEdgeFlow(edge).enabled], said(drawing, edge)).toEqual(['dotted', 'auto', false])
      expect([layerOf(drawing, drawing.nodes[edge.source.nodeId]), layerOf(drawing, drawing.nodes[edge.target.nodeId])], said(drawing, edge)).toEqual([ABOVE, BELOW])
    }
  })

  it('keeps every line off the south side of a shape, where its name stands: each dotted line leaves its check by the east or the west side and arrives by the north side, the two onto the load balancer each on a lane of that side', () => {
    const drawing = doc()
    const ends = lines(drawing).flatMap((edge) => [edge.source, edge.target])
    expect(ends.map((end) => end.side)).not.toContain('s')
    expect(betweenLayers(drawing).map((edge) => [edge.source.side, edge.source.offset ?? 0, edge.target.side, edge.target.offset ?? 0])).toEqual([['e', 0, 'n', -0.5], ['w', 0, 'n', 0.5], ['e', 0.5, 'n', 0]])
  })

  it('lets the dotted line alone say an offset beside a solid line: on the 1 side that both leave, the solid line keeps the middle and the dotted line the south half, and 0 solid lines say an offset', () => {
    const drawing = doc()
    expect(onOneLayer(drawing).map((edge) => [edge.source.offset ?? 0, edge.target.offset ?? 0]).filter(([from, to]) => from !== 0 || to !== 0)).toEqual([])
    const sideOf = (edge: EdgeItem): string => `${drawing.nodes[edge.source.nodeId].label}, ${edge.source.side}`
    const shared = betweenLayers(drawing).filter((dotted) => onOneLayer(drawing).some((solid) => sideOf(solid) === sideOf(dotted)))
    expect(shared.map((edge) => [sideOf(edge), edge.source.offset])).toEqual([['Monitor, e', 0.5]])
  })

  it('crosses no two lines on the plan: 0 pairs, and each request line runs straight along its row', () => {
    const drawing = doc()
    expect(crossings(drawing)).toEqual([])
    const requests = onOneLayer(drawing).filter((edge) => REQUESTS.includes(said(drawing, edge)))
    expect(requests).toHaveLength(3)
    for (const edge of requests) expect(plannedRoute(drawing, edge), said(drawing, edge)).toHaveLength(2)
  })

  it('says what one flat sheet hides: 2 of the 2 checks read the load balancer, 1 of 2 the rentals server, 0 of 2 the rentals database and 0 the riders', () => {
    const drawing = doc()
    expect(Object.fromEntries(PARTS.map((part) => [part, readBy(drawing, part)]))).toEqual({
      Riders: [],
      'Load balancer': CHECKS,
      'Rentals server': ['Monitor'],
      'Rentals database': [],
    })
  })

  it('says whom the checks page: each check has one line to the engineer, and the engineer has no other line', () => {
    const drawing = doc()
    const engineer = named(drawing, ENGINEER).id
    const touching = lines(drawing).filter((edge) => edge.source.nodeId === engineer || edge.target.nodeId === engineer)
    expect(touching.map((edge) => said(drawing, edge))).toEqual(PAGES)
  })

  it('says which check can be out of use: with either one taken out a dotted line still lands on the load balancer, 2 of 2, on the rentals server with the uptime check alone, 1 of 2, and on the rentals database with neither, 0 of 2', () => {
    const drawing = doc()
    expect(mayBeOut(drawing, 'Load balancer')).toEqual(CHECKS)
    expect(mayBeOut(drawing, 'Rentals server')).toEqual(['Uptime check'])
    expect(mayBeOut(drawing, 'Rentals database')).toEqual([])
  })

  it('is one bike share with the flat card: each of the four names that both drawings say is worn by a shape of the same concept in both', () => {
    const concepts = (drawing: ArchDocument): Map<string, string | undefined> => new Map(shapes(drawing).map((node) => [node.label, node.concept]))
    const [here, flat] = [concepts(doc()), concepts(releaseInSteps(CLASSIC_THEME))]
    const both = [...here.keys()].filter((label) => flat.has(label))
    expect(both).toEqual(['Riders', 'Load balancer', 'Rentals database', 'Monitor'])
    expect(both.map((label) => here.get(label))).toEqual(['user', 'net-load-balancer', 'database', 'monitoring'])
    expect(both.map((label) => here.get(label))).toEqual(both.map((label) => flat.get(label)))
  })

  it('takes the load balancer from the pack Network and every other shape from the Library, none from the pack of a vendor', () => {
    const drawing = doc()
    expect(shapes(drawing).map((node) => `${node.label}: ${node.concept} of ${packOfConcept(node.concept)}`)).toEqual([
      'Riders: user of People',
      'Load balancer: net-load-balancer of Network',
      'Rentals server: service of Architecture',
      'Rentals database: database of Architecture',
      'Uptime check: monitoring of CI/CD',
      'Monitor: monitoring of CI/CD',
      'On call: on-call of People',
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

describe.each(THEMES)('a watched service in layers, in the %s theme', (theme) => {
  it('leaves the check of a drawing and the standards of the examples nothing to say: 0 findings and 0 sentences', () => {
    const drawing = doc(theme)
    expect(checkDocument(drawing).map((finding) => finding.message)).toEqual([])
    expect(drawingProblems(drawing)).toEqual([])
  })
})
