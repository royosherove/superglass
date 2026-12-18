import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { explanationOf } from '../../model/explanation'
import { footprintBounds } from '../../model/geometry'
import { groupsOf } from '../../model/group'
import { notMeantToRun } from '../../model/notMeantToRun'
import type { ArchDocument, NodeItem } from '../../model/types'
import { boundariesOf } from '../../threats/boundaries'
import { checkThreatModel } from '../../threats/check'
import { readingOf } from '../../threats/crossings'
import { threatCheckLines } from '../../threats/text'
import { captionCrossings, obstructedConnectors, plannedRoute } from '../quality'
import { themesUnderTest } from '../testThemes'
import { dataFlows } from './dataFlows'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => dataFlows(theme)

const MARKS = ['threat-asset', 'threat-control', 'threat-actor']
const isMark = (node: NodeItem): boolean => MARKS.includes(node.concept ?? '')

const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label)!
const ofKind = (drawing: ArchDocument, concept: string): string[] => Object.values(drawing.nodes).filter((node) => node.concept === concept).map((node) => node.label)
const legends = (drawing: ArchDocument): NodeItem[] => Object.values(drawing.nodes).filter((node) => node.concept === 'threat-legend')
/** Whether a shape lies wholly within a frame. */
const within = (inner: NodeItem, outer: NodeItem): boolean => {
  const [a, b] = [footprintBounds(inner), footprintBounds(outer)]
  return a.minX >= b.minX && a.maxX <= b.maxX && a.minZ >= b.minZ && a.maxZ <= b.maxZ
}
/** The marks on the drawing, each with the one shape of its group that is no mark; a chip of a legend is in no group and is not among them. */
function marked(drawing: ArchDocument): Array<{ mark: NodeItem; shape: NodeItem }> {
  return groupsOf(drawing).flatMap((ids) => {
    const group = ids.map((id) => drawing.nodes[id])
    const shapes = group.filter((node) => !isMark(node))
    expect(shapes.map((node) => node.label), 'a group of marks holds one shape that is no mark').toHaveLength(1)
    return group.filter(isMark).map((mark) => ({ mark, shape: shapes[0] }))
  })
}

describe("a bike share's data flows, with trust boundaries", () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe("A bike share's data flows, with trust boundaries")
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('stands on two layers with two outside parties, five processes of which one is a Multi-process, three data stores, five trust boundaries and twelve flows', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Inside the bike share', 'Outside the bike share'])
    expect(ofKind(drawing, 'threat-external-entity')).toEqual(['Rider', 'Payment provider'])
    expect(ofKind(drawing, 'threat-process')).toEqual(["Rider's app", 'Dock', 'Gateway', 'Payments'])
    expect(ofKind(drawing, 'threat-multi-process')).toEqual(['Rentals'])
    expect(ofKind(drawing, 'threat-data-store')).toEqual(['Dock events', 'Audit log', 'Rentals database'])
    expect(ofKind(drawing, 'threat-trust-boundary')).toEqual(['Internet', "Rider's phone", 'The street', 'Bike share cloud', 'Data tier'])
    expect(Object.keys(drawing.edges)).toHaveLength(12)
  })

  it('is read with its boundaries two deep: the phone and the street in the internet, the data tier in the cloud, and the two outside parties in none', () => {
    const drawing = doc()
    const boundaries = boundariesOf(drawing)
    const around = (label: string): string[] => boundaries.around(named(drawing, label).id).map((id) => drawing.nodes[id].label)
    expect(boundaries.all).toHaveLength(5)
    expect([around('Rider'), around('Payment provider')]).toEqual([[], []])
    expect(around("Rider's app")).toEqual(['Internet', "Rider's phone"])
    expect(around('Dock')).toEqual(['Internet', 'The street'])
    for (const label of ['Gateway', 'Rentals', 'Payments', 'Dock events']) expect(around(label), label).toEqual(['Bike share cloud'])
    for (const label of ['Audit log', 'Rentals database']) expect(around(label), label).toEqual(['Bike share cloud', 'Data tier'])
  })

  it('lays two levels of trust, the less trusted on top: what is outside the bike share and what is inside it, each mark with its shape and the legends on top', () => {
    const drawing = doc()
    const on = (layer: string): string[] => {
      const id = drawing.layers.find(({ name }) => name === layer)?.id
      return Object.values(drawing.nodes).filter((node) => node.layerId === id && node.concept?.startsWith('threat-') && !isMark(node) && node.concept !== 'threat-legend').map((node) => node.label)
    }
    expect(on('Outside the bike share')).toEqual(['Internet', "Rider's phone", 'The street', 'Rider', "Rider's app", 'Dock', 'Payment provider'])
    expect(on('Inside the bike share')).toEqual(['Bike share cloud', 'Data tier', 'Gateway', 'Dock events', 'Rentals', 'Payments', 'Audit log', 'Rentals database'])
    for (const { mark, shape } of marked(drawing)) expect(mark.layerId, `${mark.label} at ${shape.label}`).toBe(shape.layerId)
    const top = drawing.layers[drawing.layers.length - 1].id
    for (const legend of legends(drawing)) expect(legend.layerId).toBe(top)
  })

  it('says the level of every flow: two fall into more trust, two climb out of it, and each of the four crosses the boundary of the cloud', () => {
    const drawing = doc()
    const { flows } = readingOf(drawing)
    const said = (move: string): string[] => flows.filter((flow) => flow.move === move).map((flow) => drawing.edges[flow.connector].label.split('\n')[0])
    expect(said('falls')).toEqual(['ride requests', 'bike taken, bike back'])
    expect(said('climbs')).toEqual(['unlock code', 'card token, result'])
    expect(flows.filter((flow) => flow.move !== 'stays').map((flow) => flow.trust)).toEqual(['more', 'more', 'less', 'less'])
    const cloud = named(drawing, 'Bike share cloud').id
    for (const flow of flows) expect(flow.crosses.some((crossing) => crossing.boundary === cloud), drawing.edges[flow.connector].label).toBe(flow.move !== 'stays')
  })

  it('draws every flow curved with its words, six of them both ways, and eight cross a trust boundary', () => {
    const drawing = doc()
    const flows = Object.values(drawing.edges)
    expect([...new Set(flows.map((edge) => edge.routing))]).toEqual(['curved'])
    const said = flows.map((edge) => `${drawing.nodes[edge.source.nodeId].label} ${edge.style.arrowStart === 'arrow' ? 'and' : 'to'} ${drawing.nodes[edge.target.nodeId].label}: ${edge.label.replace('\n', ' / ')}`)
    expect(said).toEqual([
      "Rider and Rider's app: taps, ride state",
      "Rider's app and Gateway: ride requests / HTTPS",
      'Dock to Gateway: bike taken, bike back / MQTT over TLS',
      'Gateway to Dock: unlock code',
      'Gateway and Rentals: checked requests',
      'Gateway to Dock events: dock events',
      'Dock events to Rentals: events in order',
      'Rentals and Payments: amount, card token',
      'Rentals to Audit log: who did what / TLS',
      'Rentals and Rentals database: rides, riders / SQL over TLS',
      'Payments and Payment provider: card token, result / HTTPS',
      'Payments to Audit log: payments made / TLS',
    ])
    expect(readingOf(drawing).flows.filter((flow) => flow.crosses.length > 0)).toHaveLength(8)
  })

  it('stands each mark in the group of its shape or of its boundary, just north or south of its outline and over it, and no mark on a flow', () => {
    const drawing = doc()
    const stands = marked(drawing)
    expect(stands.map(({ mark, shape }) => `${mark.label} at ${shape.label}`).sort()).toEqual([
      'A01 at Gateway',
      'A01 at Rentals database',
      "A01 at Rider's app",
      'A02 at Payments',
      'A02 at Rentals database',
      'A03 at Audit log',
      'A03 at Rentals database',
      'C01 at Gateway',
      'C02 at Dock',
      'C03 at Payments',
      'C04 at Rentals',
      'TA01 at Rider',
      'TA02 at The street',
      'TA03 at Internet',
      'TA04 at Payment provider',
    ])
    for (const shape of new Set(stands.map((stand) => stand.shape))) {
      const outline = footprintBounds(shape)
      const chips = stands.filter((other) => other.shape === shape).map((other) => footprintBounds(other.mark))
      const south = chips[0].minZ >= outline.maxZ
      // From the side of the shape outwards: the gap before each mark is small, and none lies on the shape or on a mark.
      const gaps = chips
        .map((chip) => (south ? chip : { ...chip, minZ: -chip.maxZ, maxZ: -chip.minZ }))
        .sort((a, b) => a.minZ - b.minZ)
        .map((chip, index, all) => chip.minZ - (index === 0 ? (south ? outline.maxZ : -outline.minZ) : all[index - 1].maxZ))
      for (const gap of gaps) {
        expect(gap, shape.label).toBeGreaterThanOrEqual(10)
        expect(gap, shape.label).toBeLessThanOrEqual(25)
      }
      // Over the shape: between its west and its east side.
      for (const chip of chips) expect(chip.minX >= outline.minX && chip.maxX <= outline.maxX, shape.label).toBe(true)
    }
    // Every mark is a chip of a legend or stands at a shape: none is alone, as one on a flow would be.
    const chips = Object.values(drawing.nodes).filter(isMark)
    expect(chips.length - stands.length).toBe(11)
    expect(chips.filter((chip) => chip.groupId === undefined).every((chip) => legends(drawing).some((legend) => within(chip, legend)))).toBe(true)
  })

  it('shows one explanation on every mark of one id, the chip of the legend among them, and it begins with the words of the legend', () => {
    const drawing = doc()
    const chips = Object.values(drawing.nodes).filter(isMark)
    const ids = [...new Set(chips.map((chip) => chip.label))]
    expect(ids).toEqual(['A01', 'A02', 'A03', 'C01', 'C02', 'C03', 'C04', 'TA01', 'TA02', 'TA03', 'TA04'])
    for (const id of ids) {
      const shown = [...new Set(chips.filter((chip) => chip.label === id).map((chip) => chip.explainedBy))]
      expect(shown, id).toHaveLength(1)
      const explanation = explanationOf(drawing, shown[0])
      const row = chips.find((chip) => chip.label === id && chip.groupId === undefined)!
      const words = Object.values(drawing.nodes).find((node) => node.kind === 'text' && node.position.z === row.position.z && within(node, legends(drawing).find((legend) => within(row, legend))!))!
      expect(JSON.stringify(explanation?.blocks), id).toContain(`${words.label}. `)
    }
    expect(Object.keys(drawing.explanations ?? {})).toHaveLength(ids.length)
  })

  it('lays three legends side by side south of the boundaries, each row a chip and its words, and none is read as a trust boundary', () => {
    const drawing = doc()
    const frames = legends(drawing)
    expect(frames.map((legend) => legend.label)).toEqual(['Assets', 'Security controls', 'Threat actors'])
    const rows = frames.map((legend) => Object.values(drawing.nodes).filter((node) => node !== legend && within(node, legend)))
    expect(rows.map((row) => row.filter(isMark).map((chip) => chip.label))).toEqual([['A01', 'A02', 'A03'], ['C01', 'C02', 'C03', 'C04'], ['TA01', 'TA02', 'TA03', 'TA04']])
    expect(rows.map((row) => row.filter((node) => node.kind === 'text').map((text) => text.label))).toEqual([
      ["Rider's sign-in", 'Card token', 'Where a rider rode'],
      ['Sign-in at the gateway', 'A key for each dock', 'Tokens only, no card numbers', "Only a rider's own rides"],
      ['A rider who cheats', 'Someone at a dock', 'Someone listening', 'Payment provider taken over'],
    ])
    const south = Math.max(...ofKind(drawing, 'threat-trust-boundary').map((label) => footprintBounds(named(drawing, label)).maxZ))
    for (const [index, legend] of frames.entries()) {
      expect(footprintBounds(legend).minZ, legend.label).toBeGreaterThan(south)
      if (index > 0) expect(footprintBounds(legend).minX, legend.label).toBeGreaterThan(footprintBounds(frames[index - 1]).maxX)
    }
    const read = boundariesOf(drawing).all
    expect(frames.some((legend) => read.includes(legend.id))).toBe(false)
  })

  it('opens the Multi-process: its diagram inside holds two processes, a data store and two flows', () => {
    const drawing = doc()
    const rentals = named(drawing, 'Rentals')
    const inside = drawing.diagrams?.[rentals.explodesTo ?? '']
    expect(inside?.name).toBe('Inside Rentals')
    expect(Object.values(inside!.nodes).map((node) => `${node.concept}: ${node.label}`)).toEqual(['threat-process: Rides', 'threat-process: Pricing', 'threat-data-store: Open rides'])
    expect(Object.values(inside!.edges).map((edge) => edge.label)).toEqual(['ride ended, price', 'rides not ended yet'])
    expect(Object.values(drawing.nodes).filter((node) => node.explodesTo !== undefined)).toEqual([rentals])
  })

  it('gives the list of a threat model its eight flows that cross a boundary and leaves it two ideas: the two flows that name no protocol that encrypts', () => {
    expect(threatCheckLines(checkThreatModel(doc()))).toEqual([
      'Read from the drawing: 5 trust boundaries, 53 shapes, 14 flows. 8 flows cross a boundary.',
      'Read as trust boundaries: "Bike share cloud", "Internet", "Data tier", "Rider\'s phone" and "The street".',
      'Levels of trust, from the least trusted down: "Outside the bike share" and "Inside the bike share".',
      'Flows that cross a boundary',
      '- "Rider" to "Rider\'s app" says "taps, ride state": into "Internet" and "Rider\'s phone".',
      '- "Rider\'s app" to "Gateway" says "ride requests HTTPS": out of "Rider\'s phone" and "Internet", into "Bike share cloud". It falls into more trust.',
      '- "Dock" to "Gateway" says "bike taken, bike back MQTT over TLS": out of "The street" and "Internet", into "Bike share cloud". It falls into more trust.',
      '- "Gateway" to "Dock" says "unlock code": out of "Bike share cloud", into "Internet" and "The street". It climbs out.',
      '- "Rentals" to "Audit log" says "who did what TLS": into "Data tier".',
      '- "Rentals" to "Rentals database" says "rides, riders SQL over TLS": into "Data tier".',
      '- "Payments" to "Payment provider" says "card token, result HTTPS": out of "Bike share cloud". It climbs out.',
      '- "Payments" to "Audit log" says "payments made TLS": into "Data tier".',
      'Ideas',
      '- Protection not said: "Rider" to "Rider\'s app" crosses "Internet" and "Rider\'s phone" and says "taps, ride state": that is what is sent, not how it is kept safe.',
      '- Protection not said: "Gateway" to "Dock" crosses "Bike share cloud", "Internet" and "The street" and says "unlock code": that is what is sent, not how it is kept safe.',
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

describe.each(THEMES)("a bike share's data flows, with trust boundaries, in the %s theme", (theme) => {
  it('leaves the check of a drawing nothing to say: nothing overlaps, no line runs through a shape and no words lie on one', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('runs no flow through a shape, through a mark or through a name', () => {
    const drawing = doc(theme)
    expect(Object.values(drawing.edges).every((edge) => plannedRoute(drawing, edge) !== null)).toBe(true)
    expect(obstructedConnectors(drawing)).toEqual([])
    expect(captionCrossings(drawing)).toEqual([])
  })

  it('holds every shape of a boundary, with its marks, wholly inside it', () => {
    const drawing = doc(theme)
    const boundaries = boundariesOf(drawing)
    for (const node of Object.values(drawing.nodes)) {
      for (const id of boundaries.around(node.id)) if (id !== node.id) expect(within(node, drawing.nodes[id]), `${node.label} in ${drawing.nodes[id].label}`).toBe(true)
    }
  })
})
