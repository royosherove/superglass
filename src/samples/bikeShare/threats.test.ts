import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { conceptById, LINE_COLORS, PALETTE, resolveEdgeFlow } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { CORNER_INSET, cornerLabelWidth } from '../../scene/nodes/labelLayout'
import { fontVariant, layoutText } from '../../scene/nodes/textFit'
import { flowShape, plannedRoute } from '../quality'
import { themesUnderTest } from '../testThemes'
import { threatsAndFixes, threatsInLayers } from './threats'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => threatsAndFixes(theme)
/** A shape by its name, read as one line. */
const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label.replace('\n', ' ') === label) as NodeItem

const STREET = 'Trust boundary: the street docks'
const SERVICES = "Trust boundary: the bike share's services"
const OUTSIDE = ['Rider', "Rider's app"]

/** Each thing inside a trust boundary, the threat found on it and what answers the threat. */
const FINDINGS = [
  { thing: 'Dock', boundary: STREET, threat: 'Fake dock says a bike is back', fix: 'A key for each dock' },
  { thing: 'Gateway', boundary: SERVICES, threat: "Anyone sees anyone's rides", fix: 'Only my rides' },
  { thing: 'Rentals', boundary: SERVICES, threat: 'Stolen code works again', fix: 'A code works once' },
  { thing: 'Rentals database', boundary: SERVICES, threat: 'Payment cards kept for ever', fix: 'Old cards deleted nightly' },
]

/** The names of the shapes that are there as of a phase, by the phase's name. */
function shapesAsOf(phaseName: string): string[] {
  const drawing = doc()
  const phase = phasesOf(drawing).find((one) => one.name === phaseName)
  return thereIn(drawing, phase?.id ?? '', null).shapes.map((id) => drawing.nodes[id].label.replace('\n', ' '))
}

/** True where the shape stands whole inside the zone. */
function holds(zone: NodeItem, shape: NodeItem): boolean {
  const [outer, inner] = [footprintBounds(zone), footprintBounds(shape)]
  return inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minZ >= outer.minZ && inner.maxZ <= outer.maxZ
}

describe("threats to a rider's app, and the fixes", () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe("Threats to a rider's app, and the fixes")
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws sixteen shapes on one layer: two trust boundaries, a rider and their app, four things inside the boundaries, and a warning and a fix for each of the four', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Bike share'])
    expect(Object.values(drawing.nodes).map((node) => node.label.replace('\n', ' ')).sort()).toEqual(
      [STREET, SERVICES, ...OUTSIDE, ...FINDINGS.flatMap(({ thing, threat, fix }) => [thing, threat, fix])].sort(),
    )
    expect(Object.keys(drawing.edges)).toHaveLength(13)
  })

  it('has two phases, “Found” and “Fixed”, each with one sentence about it', () => {
    const phases = phasesOf(doc())
    expect(phases.map((phase) => phase.name)).toEqual(['Found', 'Fixed'])
    for (const phase of phases) expect(phase.about, phase.name).toMatch(/^[A-Z][^.]+\.$/)
  })

  it('draws two trust boundaries: the street holds the dock, the services hold the gateway, the rentals service and its database, and the rider and the app are inside neither', () => {
    const drawing = doc()
    const zones = Object.values(drawing.nodes).filter((node) => node.kind === 'zone')
    expect(zones.map((zone) => zone.label)).toEqual([STREET, SERVICES])
    for (const { thing, boundary, threat, fix } of FINDINGS) {
      for (const label of [thing, threat, fix]) {
        expect(zones.filter((zone) => holds(zone, named(drawing, label))).map((zone) => zone.label), label).toEqual([boundary])
      }
    }
    for (const label of OUTSIDE) expect(zones.filter((zone) => holds(zone, named(drawing, label))), label).toEqual([])
  })

  it('shows the four threats in “Found” and what answers them in “Fixed”, and everything else in both', () => {
    const always = [STREET, SERVICES, ...OUTSIDE, ...FINDINGS.map(({ thing }) => thing)]
    expect(shapesAsOf('Found').sort()).toEqual([...always, ...FINDINGS.map(({ threat }) => threat)].sort())
    expect(shapesAsOf('Fixed').sort()).toEqual([...always, ...FINDINGS.map(({ fix }) => fix)].sort())
  })

  it('stands each threat north-west of the thing it strikes and its fix north-east of it, on one row: with both phases at once the two read as a pair over the thing', () => {
    const drawing = doc()
    for (const { thing, threat, fix } of FINDINGS) {
      const [at, warning, answer] = [named(drawing, thing), named(drawing, threat), named(drawing, fix)]
      expect(at.position.x - warning.position.x, thing).toBe(answer.position.x - at.position.x)
      expect(warning.position.x, thing).toBeLessThan(at.position.x)
      expect(answer.position.z, thing).toBe(warning.position.z)
      expect(warning.position.z, thing).toBeLessThan(at.position.z)
      expect([warning.phase, warning.until, answer.phase, answer.until], thing).toEqual([undefined, 'p_fixed', 'p_fixed', undefined])
    }
  })

  it('shows a threat by the app’s own means: the Library’s Alarm, red, named by the threat; a boundary and a fix are shapes of the Library too, each fix in the palette’s green; a threat’s or a fix’s name is one or two lines of fifteen letters at the most', () => {
    const drawing = doc()
    for (const { threat, fix } of FINDINGS) {
      const warning = named(drawing, threat)
      expect([warning.concept, warning.style.fill], threat).toEqual(['alarm', '#ff6b63'])
      expect(named(drawing, fix).style.fill, fix).toBe('#2fc55e')
      const answer = named(drawing, fix)
      for (const mark of [warning, answer]) expect(Math.max(...mark.label.split('\n').map((line) => line.length)), mark.label).toBeLessThanOrEqual(15)
      expect(conceptById(answer.concept ?? ''), fix).toBeDefined()
    }
    for (const label of [STREET, SERVICES]) expect(named(drawing, label).concept, label).toBe('boundary')
  })

  it('lets every connector come and go with the shapes it joins: nine are there in each phase, and none says a phase of its own', () => {
    const drawing = doc()
    for (const edge of Object.values(drawing.edges)) expect([edge.phase, edge.until], edge.id).toEqual([undefined, undefined])
    for (const phase of phasesOf(drawing)) {
      const there = thereIn(drawing, phase.id, null)
      expect(there.connectors, phase.name).toHaveLength(9)
      expect(there.gone, phase.name).toEqual([])
    }
  })

  it('draws a request solid; what a warning or a fix points with is dotted, with nothing travelling along it, and a threat points in red', () => {
    const drawing = doc()
    const red = LINE_COLORS.find((swatch) => swatch.id === 'red')?.color
    const pointing = FINDINGS.flatMap(({ threat, fix }) => [named(drawing, threat).id, named(drawing, fix).id])
    const threats = FINDINGS.map(({ threat }) => named(drawing, threat).id)
    for (const edge of Object.values(drawing.edges)) {
      const points = pointing.includes(edge.source.nodeId)
      expect([edge.style.dash, resolveEdgeFlow(edge).enabled], edge.id).toEqual(points ? ['dotted', false] : ['solid', true])
      expect(edge.style.color === red, edge.id).toBe(threats.includes(edge.source.nodeId))
    }
    expect(Object.values(drawing.edges).filter((edge) => !pointing.includes(edge.source.nodeId))).toHaveLength(5)
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)("threats to a rider's app, and the fixes, in the %s theme, with both phases at once", (theme) => {
  it('leaves the check of a drawing nothing to say: no two connectors read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('has a data flow that starts at the rider and at the dock, ends in the database and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map((node) => node.label)).toEqual(['Rider', 'Dock'])
    expect(flow.sinks.map((node) => node.label)).toEqual(['Rentals database'])
    const sink = flow.sinks[0].id
    for (const reached of flow.reachable) {
      if (reached !== sink) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // The rider, the app and the four things take part; a warning and a fix only point.
    expect(flow.reachable.size).toBe(OUTSIDE.length + FINDINGS.length)
  })
})

const twin = (theme: string = CLASSIC_THEME): ArchDocument => threatsInLayers(theme)
const one = (label: string): string => label.replace('\n', ' ')
/** The ids of the warnings and the fixes. */
const marksOf = (drawing: ArchDocument): string[] => FINDINGS.flatMap(({ threat, fix }) => [named(drawing, threat).id, named(drawing, fix).id])

/** Every shape and every line of a drawing, one sentence each: what it is, where it stands and how it looks. */
function said(drawing: ArchDocument): string[] {
  return [
    ...Object.values(drawing.nodes).map((node) => `${node.id}: ${node.concept} "${node.label.replace('\n', ' / ')}" at ${node.position.x}, ${node.position.z}, ${node.size.width} by ${node.size.depth}, ${node.style.fill}, from ${node.phase ?? 'the start'} until ${node.until ?? 'the end'}`),
    ...Object.values(drawing.edges).map((edge) => `${edge.id}: ${edge.source.side} to ${edge.target.side} by ${(edge.waypoints ?? []).map((bend) => `${bend.x}, ${bend.z}`).join('; ') || 'no bend'}, ${edge.style.dash}, ${edge.style.color}`),
  ]
}

/** The flat drawing as it was before it had a twin, but for the colours of its two boundaries: both drawings took those later. */
const FLAT_AS_IT_WAS = [
  'n_street: boundary "Trust boundary: the street docks" at -1020, 0, 520 by 480, #ff9a3d, from the start until the end',
  "n_services: boundary \"Trust boundary: the bike share's services\" at 560, 0, 1440 by 480, #45b6ff, from the start until the end",
  'n_rider: user "Rider" at -620, -120, 56 by 56, #ff9a3d, from the start until the end',
  "n_app: client \"Rider's app\" at -340, -120, 160 by 80, #45b6ff, from the start until the end",
  'n_dock: computer "Dock" at -1020, 80, 150 by 90, #9aa6c0, from the start until the end',
  'n_dock_threat: alarm "Fake dock says / a bike is back" at -1140, -120, 130 by 80, #ff6b63, from the start until p_fixed',
  'n_dock_fix: credential-vault "A key for / each dock" at -900, -120, 110 by 110, #2fc55e, from p_fixed until the end',
  'n_gateway: gateway "Gateway" at 100, 80, 150 by 100, #1fc8b8, from the start until the end',
  "n_gateway_threat: alarm \"Anyone sees / anyone's rides\" at -20, -120, 130 by 80, #ff6b63, from the start until p_fixed",
  'n_gateway_fix: access-policy "Only my rides" at 220, -120, 150 by 100, #2fc55e, from p_fixed until the end',
  'n_rentals: service "Rentals" at 560, 80, 160 by 80, #3d6dff, from the start until the end',
  'n_rentals_threat: alarm "Stolen code / works again" at 440, -120, 130 by 80, #ff6b63, from the start until p_fixed',
  'n_rentals_fix: guardrail "A code / works once" at 680, -120, 150 by 100, #2fc55e, from p_fixed until the end',
  'n_database: database "Rentals database" at 1020, 80, 120 by 120, #3d6dff, from the start until the end',
  'n_database_threat: alarm "Payment cards / kept for ever" at 900, -120, 130 by 80, #ff6b63, from the start until p_fixed',
  'n_database_fix: schedule "Old cards / deleted nightly" at 1140, -120, 130 by 80, #2fc55e, from p_fixed until the end',
  'e_dock_threat_to_dock: e to n by -1020, -120, dotted, #e5383b',
  'e_dock_fix_to_dock: w to n by -1020, -120, dotted, auto',
  'e_gateway_threat_to_gateway: e to n by 100, -120, dotted, #e5383b',
  'e_gateway_fix_to_gateway: w to n by 100, -120, dotted, auto',
  'e_rentals_threat_to_rentals: e to n by 560, -120, dotted, #e5383b',
  'e_rentals_fix_to_rentals: w to n by 560, -120, dotted, auto',
  'e_database_threat_to_database: e to n by 1020, -120, dotted, #e5383b',
  'e_database_fix_to_database: w to n by 1020, -120, dotted, auto',
  'e_rider_to_app: e to w by no bend, solid, auto',
  'e_app_to_gateway: e to w by -200, -120; -200, 80, solid, auto',
  'e_dock_to_gateway: e to w by no bend, solid, auto',
  'e_gateway_to_rentals: e to w by no bend, solid, auto',
  'e_rentals_to_database: e to w by no bend, solid, auto',
]

describe("threats to a rider's app, in layers", () => {
  it('leaves the flat drawing what it was, to the shape and to the line: one layer, no saved view, every shape at its place with its size, its words and its phases, every line with its sides, its bends and its look', () => {
    const flat = doc()
    expect(said(flat)).toEqual(FLAT_AS_IT_WAS)
    expect([flat.layers.map((layer) => layer.name), flat.views]).toEqual([['Bike share'], []])
  })

  it('is the flat drawing but for where eight shapes stand: the same shapes and lines by their ids, the same phases and settings; the bike share’s eight are equal but for the depth of the two boundaries and the line break in their names; a warning or a fix is equal but for its layer and its row, and its line but for the bend that goes with it', () => {
    const [flat, layered] = [doc(), twin()]
    const marks = marksOf(layered)
    expect([layered.name, notMeantToRun(layered)]).toEqual(["Threats to a rider's app, in layers", true])
    expect([Object.keys(layered.nodes), Object.keys(layered.edges)]).toEqual([Object.keys(flat.nodes), Object.keys(flat.edges)])
    expect([layered.phases, layered.settings, layered.factory]).toEqual([flat.phases, flat.settings, flat.factory])
    for (const [id, node] of Object.entries(layered.nodes)) {
      const was = flat.nodes[id]
      if (node.kind === 'zone') expect({ ...node, label: one(node.label), position: was.position, size: was.size }, id).toEqual(was)
      else if (marks.includes(id)) expect({ ...node, layerId: was.layerId, position: { ...node.position, z: was.position.z } }, id).toEqual(was)
      else expect(node, id).toEqual(was)
    }
    for (const [id, edge] of Object.entries(layered.edges)) {
      const was = flat.edges[id]
      if (!marks.includes(edge.source.nodeId)) expect(edge, id).toEqual(was)
      else {
        expect({ ...edge, waypoints: was.waypoints }, id).toEqual(was)
        expect(edge.waypoints, id).toEqual([{ x: layered.nodes[edge.target.nodeId].position.x, z: layered.nodes[edge.source.nodeId].position.z }])
      }
    }
  })

  it('has two layers, each named for the one question it answers: the bike share at the bottom, with the two boundaries, the rider, the app and the four things; over it the threats and the fixes', () => {
    const drawing = twin()
    const on = (layer: string): string[] => {
      const id = drawing.layers.find((one) => one.name === layer)?.id
      return Object.values(drawing.nodes).filter((node) => node.layerId === id).map((node) => one(node.label)).sort()
    }
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Bike share', 'Threats and fixes'])
    expect(drawing.groundLayerId).toBe(drawing.layers[0].id)
    expect(on('Bike share')).toEqual([STREET, SERVICES, ...OUTSIDE, ...FINDINGS.map(({ thing }) => thing)].sort())
    expect(on('Threats and fixes')).toEqual(FINDINGS.flatMap(({ threat, fix }) => [threat, fix]).sort())
  })

  it('stands the warnings and the fixes on one row north of the two boundaries, since a boundary holds only shapes of its own layer: the street holds the dock alone, the services the gateway, the rentals service and its database, and the rider and the app are inside neither', () => {
    const drawing = twin()
    const zones = Object.values(drawing.nodes).filter((node) => node.kind === 'zone')
    const inside = (label: string): string[] => zones.filter((zone) => holds(zone, named(drawing, label))).map((zone) => one(zone.label))
    for (const { thing, boundary, threat, fix } of FINDINGS) {
      expect([inside(thing), inside(threat), inside(fix)], thing).toEqual([[boundary], [], []])
      expect(named(drawing, fix).position.z, fix).toBe(named(drawing, threat).position.z)
      for (const zone of zones) expect(named(drawing, threat).position.z, threat).toBeLessThan(footprintBounds(zone).minZ)
    }
    expect(new Set(marksOf(drawing).map((id) => drawing.nodes[id].position.z)).size).toBe(1)
    for (const label of OUTSIDE) expect(inside(label), label).toEqual([])
  })

  it('writes a boundary’s name on two lines: on one, the name of the services would reach the line that comes down to the gateway, and no line runs through a boundary’s name', () => {
    const drawing = twin()
    for (const zone of Object.values(drawing.nodes).filter((node) => node.kind === 'zone')) {
      const { fontSize, bold, italic, font } = zone.style
      const block = layoutText(zone.label, fontSize, cornerLabelWidth(zone.size, fontSize), fontVariant(bold, italic), font)
      const corner = footprintBounds(zone)
      const name = { minX: corner.minX + CORNER_INSET, maxX: corner.minX + CORNER_INSET + block.width, minZ: corner.minZ + CORNER_INSET, maxZ: corner.minZ + CORNER_INSET + block.height }
      for (const edge of Object.values(drawing.edges)) {
        const route = plannedRoute(drawing, edge) ?? []
        const through = route.slice(1).some((to, at) => {
          const from = route[at]
          return Math.max(from.x, to.x) >= name.minX && Math.min(from.x, to.x) <= name.maxX && Math.max(from.z, to.z) >= name.minZ && Math.min(from.z, to.z) <= name.maxZ
        })
        expect(through, `${edge.id} through “${one(zone.label)}”`).toBe(false)
      }
      expect(block.lines, zone.label).toBe(2)
    }
  })

  it('joins the two layers by eight lines, four in each phase: each comes down from a warning or a fix, dotted, with nothing travelling along it; the five requests stay on the bike share', () => {
    const drawing = twin()
    const between = Object.values(drawing.edges).filter((edge) => drawing.nodes[edge.source.nodeId].layerId !== drawing.nodes[edge.target.nodeId].layerId)
    expect(between.map((edge) => edge.source.nodeId).sort()).toEqual(marksOf(drawing).sort())
    for (const edge of between) expect([edge.style.dash, resolveEdgeFlow(edge).enabled], edge.id).toEqual(['dotted', false])
    for (const phase of phasesOf(drawing)) {
      const there = thereIn(drawing, phase.id, null).connectors
      expect(between.filter((edge) => there.includes(edge.id)), phase.name).toHaveLength(4)
      expect(there, phase.name).toHaveLength(9)
    }
  })

  it('draws the two trust boundaries in two colours of the palette, so that they read as two places: neither is the red of a warning or the green of a fix, and the flat drawing and the one in layers take the same two, in every theme', () => {
    const swatches = PALETTE.map((swatch) => swatch.color)
    for (const theme of THEMES) {
      const flat = doc(theme)
      const [street, services] = [STREET, SERVICES].map((name) => named(flat, name).style.fill)
      expect(street, theme).not.toBe(services)
      const marks = marksOf(flat).map((id) => flat.nodes[id].style.fill)
      for (const colour of [street, services]) {
        expect(swatches, theme).toContain(colour)
        expect(marks, theme).not.toContain(colour)
      }
      expect([STREET, SERVICES].map((name) => named(twin(theme), name).style.fill), theme).toEqual([street, services])
    }
  })

  it('keeps one saved view, “Overview”, where the flat drawing has none: it looks straight from the south, since the drawing is wide and low and any turn would lay it across the stage', () => {
    const views = twin().views
    expect(views.map((view) => view.name)).toEqual(['Overview'])
    const { position, target, projection } = views[0].pose
    expect([projection, position[0] - target[0]]).toEqual(['perspective', 0])
    expect(position[2]).toBeGreaterThan(target[2])
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...twin(), id: '' }).toEqual({ ...twin(), id: '' })
  })
})

describe.each(THEMES)("threats to a rider's app, in layers, in the %s theme, with both phases at once", (theme) => {
  it('leaves the check of a drawing nothing to say: no shape of one layer stands over a shape of the other, no two connectors read as one, and no label is hidden', () => {
    expect(checkDocument(twin(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('has the flat drawing’s data flow: it starts at the rider and at the dock, ends in the database, and no warning and no fix takes part', () => {
    const flow = flowShape(twin(theme))
    expect([flow.sources.map((node) => node.label), flow.sinks.map((node) => node.label)]).toEqual([['Rider', 'Dock'], ['Rentals database']])
    expect(flow.reachable.size).toBe(OUTSIDE.length + FINDINGS.length)
  })
})
