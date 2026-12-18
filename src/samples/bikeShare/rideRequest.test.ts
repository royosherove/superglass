import { describe, expect, it } from 'vitest'
import { checkDocument, labelBox } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { exactRoutes } from '../../geometry/routing'
import { footprintBounds } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import { connectorTextSize } from '../../model/textSize'
import type { ArchDocument, EdgeItem, NodeItem } from '../../model/types'
import { checkThreatModel } from '../../threats/check'
import { readingOf } from '../../threats/crossings'
import { threatCheckLines } from '../../threats/text'
import { captionCrossings, captionRect, obstructedConnectors, plannedRoute } from '../quality'
import { themesUnderTest } from '../testThemes'
import { rideRequest } from './rideRequest'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => rideRequest(theme)

const LINE = 'threat-trust-line'

const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label)!
const ofKind = (drawing: ArchDocument, concept: string): string[] => Object.values(drawing.nodes).filter((node) => node.concept === concept).map((node) => node.label)
const ends = (drawing: ArchDocument, flow: EdgeItem): [NodeItem, NodeItem] => [drawing.nodes[flow.source.nodeId], drawing.nodes[flow.target.nodeId]]
const liesAcross = ({ minX, maxX, minZ, maxZ }: Rect2): boolean => maxX - minX > maxZ - minZ
const meet = (a: Rect2, b: Rect2): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ

/** The boundary lines that a flow crosses: its two ends stand on the two sides of the line, within its length. */
function crossed(drawing: ArchDocument, flow: EdgeItem): string[] {
  const [from, to] = ends(drawing, flow).map((end) => end.position)
  return Object.values(drawing.nodes)
    .filter((node) => node.concept === LINE)
    .filter((line) => {
      const outline = footprintBounds(line)
      const [along, over] = liesAcross(outline) ? (['x', 'z'] as const) : (['z', 'x'] as const)
      const [min, max] = liesAcross(outline) ? [outline.minZ, outline.maxZ] : [outline.minX, outline.maxX]
      const [start, end] = liesAcross(outline) ? [outline.minX, outline.maxX] : [outline.minZ, outline.maxZ]
      const sides = Math.min(from[over], to[over]) < min && Math.max(from[over], to[over]) > max
      return sides && [from[along], to[along]].every((at) => at > start && at < end)
    })
    .map((line) => line.label)
}

/** Where the words of each flow stand: as wide as the check of a drawing measures them, on one line, and as tall as their two lines. */
function wordsOf(drawing: ArchDocument): Array<{ flow: EdgeItem; box: Rect2 }> {
  const routes = exactRoutes(drawing)
  return Object.values(drawing.edges).map((flow) => {
    const at = routes.get(flow.id)?.labelAt
    const box = at && labelBox(flow.label, at, connectorTextSize(flow, drawing.settings))
    if (!box) throw new Error(`The flow ${flow.id} has no place for its words`)
    const line = box.maxZ - box.minZ
    return { flow, box: { ...box, minZ: box.minZ - line / 2, maxZ: box.maxZ + line / 2 } }
  })
}

describe('a ride request, hop by hop', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('A ride request, hop by hop')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('stands on two layers with two outside parties, three Multi-processes, one data store, four trust boundary lines and ten flows', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Paying for the ride', 'The ride request'])
    expect(ofKind(drawing, 'threat-external-entity')).toEqual(["Rider's app", 'Payment provider'])
    expect(ofKind(drawing, 'threat-multi-process')).toEqual(['Gateway', 'Rentals', 'Payments'])
    expect(ofKind(drawing, 'threat-data-store')).toEqual(['Rentals data'])
    expect(ofKind(drawing, LINE)).toEqual(['Internet edge', 'Service network', 'Data tier', 'Provider edge'])
    expect(Object.keys(drawing.nodes)).toHaveLength(10)
    expect(Object.keys(drawing.edges)).toHaveLength(10)
  })

  it('lays the row of the request on the upper layer and what paying asks on the lower, each boundary line with the two shapes it parts: only "hold deposit" falls and only its answer climbs', () => {
    const drawing = doc()
    const on = (layer: string): string[] => {
      const id = drawing.layers.find(({ name }) => name === layer)?.id
      return Object.values(drawing.nodes).filter((node) => node.layerId === id).map((node) => node.label)
    }
    expect(on('The ride request')).toEqual(["Rider's app", 'Internet edge', 'Gateway', 'Service network', 'Rentals', 'Data tier', 'Rentals data'])
    expect(on('Paying for the ride')).toEqual(['Payments', 'Provider edge', 'Payment provider'])
    const moved = readingOf(drawing).flows.filter((flow) => flow.move !== 'stays').map((flow) => [drawing.edges[flow.connector].label.split('\n')[1], flow.move, flow.trust])
    expect(moved).toEqual([['hold deposit', 'falls', 'more'], ['held or refused', 'climbs', 'less']])
  })

  it('lays four columns in one row with an upright boundary line between each two, the payments south of the rentals, and under them the fourth line lying across, over the payment provider', () => {
    const drawing = doc()
    const row = ["Rider's app", 'Internet edge', 'Gateway', 'Service network', 'Rentals', 'Data tier', 'Rentals data'].map((label) => named(drawing, label))
    expect([...new Set(row.map((shape) => shape.position.z))]).toHaveLength(1)
    row.slice(1).forEach((shape, index) => expect(footprintBounds(shape).minX, shape.label).toBeGreaterThan(footprintBounds(row[index]).maxX))
    const column = ['Rentals', 'Payments', 'Provider edge', 'Payment provider'].map((label) => named(drawing, label))
    expect([...new Set(column.map((shape) => shape.position.x))]).toHaveLength(1)
    column.slice(1).forEach((shape, index) => expect(footprintBounds(shape).minZ, shape.label).toBeGreaterThan(footprintBounds(column[index]).maxZ))
    const lines = Object.values(drawing.nodes).filter((node) => node.concept === LINE)
    expect(lines.map((line) => `${line.label}: ${liesAcross(footprintBounds(line)) ? 'across' : 'upright'}`)).toEqual(['Internet edge: upright', 'Service network: upright', 'Data tier: upright', 'Provider edge: across'])
  })

  it('draws ten flows in five pairs, each one way with how it travels and what it carries, the answer after its request between the same two shapes', () => {
    const drawing = doc()
    const flows = Object.values(drawing.edges)
    expect(flows.filter((flow) => flow.style.arrowStart !== 'none' || flow.style.arrowEnd === 'none')).toEqual([])
    expect(flows.map((flow) => `${ends(drawing, flow)[0].label} to ${ends(drawing, flow)[1].label}: ${flow.label.replace('\n', ' / ')}`)).toEqual([
      "Rider's app to Gateway: HTTPS request / unlock bike 12, session token",
      "Gateway to Rider's app: HTTPS response / unlock code or refusal",
      'Gateway to Rentals: call / start ride (rider, bike)',
      'Rentals to Gateway: reply / ride, unlock code',
      'Rentals to Rentals data: SQL / insert ride, read rider',
      'Rentals data to Rentals: rows / rider, open rides',
      'Rentals to Payments: call / hold deposit',
      'Payments to Rentals: reply / held or refused',
      'Payments to Payment provider: HTTPS request / card token, amount',
      'Payment provider to Payments: HTTPS response / result',
    ])
  })

  it('takes both flows of a hop across the one boundary line between its two shapes, and the two services, with no line between them, across none', () => {
    const drawing = doc()
    expect(Object.values(drawing.edges).map((flow) => `${ends(drawing, flow)[0].label} to ${ends(drawing, flow)[1].label}: ${crossed(drawing, flow).join(', ')}`)).toEqual([
      "Rider's app to Gateway: Internet edge",
      "Gateway to Rider's app: Internet edge",
      'Gateway to Rentals: Service network',
      'Rentals to Gateway: Service network',
      'Rentals to Rentals data: Data tier',
      'Rentals data to Rentals: Data tier',
      'Rentals to Payments: ',
      'Payments to Rentals: ',
      'Payments to Payment provider: Provider edge',
      'Payment provider to Payments: Provider edge',
    ])
  })

  it('gives the list of a threat model its four boundary lines and the eight flows that cross one: each hop over a line both ways, and the two that do not say how they are kept safe', () => {
    expect(threatCheckLines(checkThreatModel(doc()))).toEqual([
      'Read from the drawing: 4 trust boundaries, 6 shapes, 10 flows. 8 flows cross a boundary.',
      'Read as trust boundaries: "Internet edge", "Service network", "Data tier" and "Provider edge".',
      'Flows that cross a boundary',
      '- "Rider\'s app" to "Gateway" says "HTTPS request unlock bike 12, session token": across "Internet edge".',
      '- "Gateway" to "Rider\'s app" says "HTTPS response unlock code or refusal": across "Internet edge".',
      '- "Gateway" to "Rentals" says "call start ride (rider, bike)": across "Service network".',
      '- "Rentals" to "Gateway" says "reply ride, unlock code": across "Service network".',
      '- "Rentals" to "Rentals data" says "SQL insert ride, read rider": across "Data tier".',
      '- "Rentals data" to "Rentals" says "rows rider, open rides": across "Data tier".',
      '- "Payments" to "Payment provider" says "HTTPS request card token, amount": across "Provider edge".',
      '- "Payment provider" to "Payments" says "HTTPS response result": across "Provider edge".',
      'Ideas',
      '- Protection not said: 2 flows cross "Service network" and say what is sent, not how it is kept safe.',
      '- Protection not said: 2 flows cross "Data tier" and say what is sent, not how it is kept safe.',
      'Read from the drawing. It says nothing about the system as built.',
    ])
  })

  it('keeps a view from the side and above, "Tilted", for the 3D view', () => {
    const drawing = doc()
    expect(drawing.views.map((view) => view.name)).toEqual(['Tilted'])
    const [, height] = drawing.views[0].pose.position
    expect(height).toBeGreaterThan(0)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a ride request, hop by hop, in the %s theme', (theme) => {
  it('leaves the check of a drawing nothing to say: no flow is said to run through a boundary line that it crosses, nothing overlaps and no words lie on a shape', () => {
    expect(checkDocument(doc(theme)).map((finding) => `${finding.kind}: ${finding.message}`)).toEqual([])
  })

  it('runs no flow through a shape that is no boundary line, or through a name', () => {
    const drawing = doc(theme)
    expect(Object.values(drawing.edges).every((edge) => plannedRoute(drawing, edge) !== null)).toBe(true)
    expect(obstructedConnectors(drawing)).toEqual([])
    expect(captionCrossings(drawing)).toEqual([])
  })

  it('draws a request and its answer apart: the two leave and arrive at different places of the same two sides, and the words of every flow stand clear of the words of every other, of every shape, of every boundary line and of every name under one', () => {
    const drawing = doc(theme)
    const flows = Object.values(drawing.edges)
    for (let index = 0; index < flows.length; index += 2) {
      const [request, answer] = [flows[index], flows[index + 1]]
      expect([answer.source.side, answer.target.side], request.id).toEqual([request.target.side, request.source.side])
      expect(request.source.offset, request.id).not.toBe(0)
      expect([answer.target.offset, answer.source.offset], request.id).toEqual([-(request.source.offset ?? 0), -(request.target.offset ?? 0)])
    }
    const words = wordsOf(drawing)
    const taken = Object.values(drawing.nodes).flatMap((node) => [footprintBounds(node), captionRect(node)].flatMap((rect) => (rect ? [{ label: node.label, rect }] : [])))
    for (const { flow, box } of words) {
      expect(words.filter((other) => other.flow !== flow && meet(box, other.box)).map((other) => other.flow.id), flow.id).toEqual([])
      expect(taken.filter(({ rect }) => meet(box, rect)).map(({ label }) => label), flow.id).toEqual([])
    }
  })
})
