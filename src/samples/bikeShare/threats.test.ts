import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME, shapeThemes } from '../../art/registry'
import { conceptById, LINE_COLORS, resolveEdgeFlow } from '../../model/defaults'
import { footprintBounds } from '../../model/geometry'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { registerTestThemes } from '../testThemes'
import { threatsAndFixes } from './threats'

/**
 * The shape themes every example is checked in, as samples.test.ts lists them: the classic shapes, the two
 * awkward themes made up for the tests, and every built-in theme. Registered before a drawing is built.
 */
registerTestThemes()
const THEMES = [CLASSIC_THEME, ...shapeThemes().map((theme) => theme.id).filter((id) => id !== CLASSIC_THEME)]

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
