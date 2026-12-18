import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { LINE_COLORS, PALETTE } from '../../model/defaults'
import { footprintBounds, pointInFootprint } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import { sheetKept } from '../../model/layerSheet'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { flowShape, plannedRoute } from '../quality'
import { themesUnderTest } from '../testThemes'
import { threatsByTrust } from './threatsByTrust'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => threatsByTrust(theme)

/** The three levels from the top sheet down: the layer's name, its trust boundary and the shapes that stand in it. */
const LEVELS = [
  { layer: 'Outside', boundary: 'Trust boundary: outside', shapes: ['Dock', 'Payment provider', 'Rider', "Rider's app"] },
  { layer: 'Bike share cloud', boundary: 'Trust boundary: the bike share cloud', shapes: ['Gateway', 'Only my rides', 'Payments', 'Rentals'] },
  { layer: 'Data tier', boundary: 'Trust boundary: the data tier', shapes: ['Audit log', 'Rentals database'] },
]

/** The flows between two layers: where each starts, where it ends and how many storeys it falls (a climb is under 0). */
const CROSSINGS = [
  ["Rider's app", 'Gateway', 1],
  ['Payments', 'Payment provider', -1],
  ['Rentals', 'Rentals database', 1],
  ['Rentals', 'Audit log', 1],
  ['Dock', 'Rentals database', 2],
]

const zonesOf = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.kind === 'zone')
const layerNamed = (drawing: ArchDocument, id: string): string => drawing.layers.find((layer) => layer.id === id)!.name
/** The storey of a layer, counted from the top sheet down. */
const storeyOf = (drawing: ArchDocument, layerId: string): number => LEVELS.findIndex((level) => level.layer === layerNamed(drawing, layerId))
/** The trust boundary a shape stands in: the zone of its own layer that holds its centre. */
const boundaryOf = (drawing: ArchDocument, shape: NodeItem): string | undefined =>
  zonesOf(drawing).find((zone) => zone.layerId === shape.layerId && pointInFootprint(zone, shape.position))?.label
/** A flow as the two names it joins and the storeys it falls. */
function crossing(drawing: ArchDocument, edge: EdgeItem): [string, string, number] {
  const [from, to] = [drawing.nodes[edge.source.nodeId], drawing.nodes[edge.target.nodeId]]
  return [from.label, to.label, storeyOf(drawing, to.layerId) - storeyOf(drawing, from.layerId)]
}
/** Every way along the flows from the shape of that name to a shape that no flow leaves, as the names it passes. */
function waysFrom(drawing: ArchDocument, from: string): string[][] {
  const next = Object.values(drawing.edges).filter((edge) => drawing.nodes[edge.source.nodeId].label === from).map((edge) => drawing.nodes[edge.target.nodeId].label)
  return next.length === 0 ? [[from]] : next.flatMap((to) => waysFrom(drawing, to).map((way) => [from, ...way]))
}
const crossings = (drawing: ArchDocument): Array<[string, string, number]> =>
  Object.values(drawing.edges).map((edge) => crossing(drawing, edge)).filter(([, , falls]) => falls !== 0)

describe("a bike share's trust levels, on storeys", () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe("A bike share's trust levels, on storeys")
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('has three layers, the least trusted on top: Outside over the bike share cloud over the data tier, each sheet outline only', () => {
    const drawing = doc()
    const fromTheTop = [...drawing.layers].sort((a, b) => layerElevation(drawing, b.id) - layerElevation(drawing, a.id))
    expect(fromTheTop.map((layer) => layer.name)).toEqual(LEVELS.map((level) => level.layer))
    expect(drawing.layers.map((layer) => sheetKept(layer))).toEqual([{ outlineOnly: true }, { outlineOnly: true }, { outlineOnly: true }])
  })

  it('stands the shapes of each level in one trust boundary on their own layer: ten shapes and three boundaries', () => {
    const drawing = doc()
    const stands = LEVELS.map(({ layer, boundary }) => ({
      layer,
      boundary,
      shapes: Object.values(drawing.nodes).filter((node) => node.kind !== 'zone' && layerNamed(drawing, node.layerId) === layer && boundaryOf(drawing, node) === boundary).map((node) => node.label).sort(),
    }))
    expect(stands).toEqual(LEVELS)
    expect([zonesOf(drawing).length, Object.keys(drawing.nodes).length]).toEqual([3, 13])
  })

  it('lays the three boundaries in a row on the plan, west to east from the least trusted, none over another and all from one north rim to one south rim', () => {
    const drawing = doc()
    const [outside, cloud, data] = LEVELS.map(({ boundary }) => footprintBounds(zonesOf(drawing).find((zone) => zone.label === boundary)!))
    expect([outside.maxX < cloud.minX, cloud.maxX < data.minX]).toEqual([true, true])
    expect([cloud.minZ, cloud.maxZ, data.minZ, data.maxZ]).toEqual([outside.minZ, outside.maxZ, outside.minZ, outside.maxZ])
  })

  it('joins two layers by five of its nine flows: four fall or climb one storey, and each has its two ends in different boundaries', () => {
    const drawing = doc()
    expect(Object.keys(drawing.edges)).toHaveLength(9)
    expect(crossings(drawing)).toEqual(CROSSINGS)
    for (const edge of Object.values(drawing.edges)) {
      const [from, to] = [drawing.nodes[edge.source.nodeId], drawing.nodes[edge.target.nodeId]]
      expect(boundaryOf(drawing, from) !== boundaryOf(drawing, to), `${from.label} to ${to.label}`).toBe(from.layerId !== to.layerId)
    }
  })

  it('joins the top layer and the bottom one by exactly one flow, from the dock to the rentals database, and draws that flow alone in red', () => {
    const drawing = doc()
    expect(crossings(drawing).filter(([, , falls]) => Math.abs(falls) === 2)).toEqual([['Dock', 'Rentals database', 2]])
    const red = LINE_COLORS.find((color) => color.id === 'red')!.color
    expect(Object.values(drawing.edges).filter((edge) => edge.style.color === red).map((edge) => crossing(drawing, edge))).toEqual([['Dock', 'Rentals database', 2]])
  })

  it('stands one shape that checks, an access policy in green, on the way of the requests behind the gateway: every way from the rider into the data tier passes it once, and the way from the dock passes none', () => {
    const drawing = doc()
    const checks = Object.values(drawing.nodes).filter((node) => node.concept === 'access-policy').map((node) => [node.label, node.style.fill])
    expect(checks).toEqual([['Only my rides', PALETTE.find((color) => color.id === 'green')!.color]])
    const intoTheData = (from: string) => waysFrom(drawing, from).filter((way) => LEVELS[2].shapes.includes(way[way.length - 1]))
    expect(intoTheData('Rider').map((way) => way.join(' > '))).toEqual([
      "Rider > Rider's app > Gateway > Only my rides > Rentals > Rentals database",
      "Rider > Rider's app > Gateway > Only my rides > Rentals > Audit log",
    ])
    expect(intoTheData('Dock')).toEqual([['Dock', 'Rentals database']])
  })

  it('keeps two saved views that look from the south at the middle sheet: “From the side” low over the horizon, “From above” steep', () => {
    const drawing = doc()
    expect(drawing.views.map((view) => view.name)).toEqual(['From the side', 'From above'])
    const middle = layerElevation(drawing, drawing.layers.find((layer) => layer.name === 'Bike share cloud')!.id)
    const [side, above] = drawing.views.map(({ pose }) => {
      expect([pose.projection, pose.position[0] - pose.target[0], pose.target[1]]).toEqual(['perspective', 0, middle])
      expect(pose.position[2]).toBeGreaterThan(pose.target[2])
      return (pose.position[1] - pose.target[1]) / (pose.position[2] - pose.target[2])
    })
    expect([side < 0.25, above > 1]).toEqual([true, true])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)("a bike share's trust levels, on storeys, in the %s theme", (theme) => {
  it('leaves the check of a drawing nothing to say: no line between two layers runs through a shape on the plan, no shape of one layer stands over a shape of another, nothing overlaps and no boundary is empty', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('lets the red flow fall clear of the gateway and of the access policy from the side: half way along its line, where a line between two layers falls, it is 50 units or more from either', () => {
    const drawing = doc(theme)
    const red = Object.values(drawing.edges).find((edge) => drawing.nodes[edge.source.nodeId].label === 'Dock')!
    const route = plannedRoute(drawing, red)!
    const falls = (route[0].x + route[route.length - 1].x) / 2
    const [gateway, policy] = ['Gateway', 'Only my rides'].map((label) => footprintBounds(Object.values(drawing.nodes).find((node) => node.label === label)!))
    expect([route.length, falls - gateway.maxX >= 50, policy.minX - falls >= 50]).toEqual([2, true, true])
  })

  it('has a data flow that starts at the rider and at the dock and ends at the payment provider, the audit log and the rentals database', () => {
    const flow = flowShape(doc(theme))
    expect([flow.sources.map((node) => node.label).sort(), flow.sinks.map((node) => node.label).sort()]).toEqual([['Dock', 'Rider'], ['Audit log', 'Payment provider', 'Rentals database']])
    expect(flow.reachable.size).toBe(10)
  })
})
