import { describe, expect, it } from 'vitest'
import { checkDocument } from '../../api/check'
import { CLASSIC_THEME } from '../../art/registry'
import { conceptById, conceptLook, LINE_COLORS, PALETTE, resolveEdgeFlow, SHIPPED_PACKS } from '../../model/defaults'
import { notMeantToRun } from '../../model/notMeantToRun'
import { phasesOf, thereIn } from '../../model/phases'
import type { ArchDocument, NodeItem } from '../../model/types'
import { flowShape } from '../quality'
import { themesUnderTest } from '../testThemes'
import { releaseInSteps } from './release'

const THEMES = themesUnderTest()

const doc = (theme: string = CLASSIC_THEME): ArchDocument => releaseInSteps(theme)
const named = (drawing: ArchDocument, label: string): NodeItem => Object.values(drawing.nodes).find((node) => node.label === label) as NodeItem
const SERVERS = [1, 2, 3, 4]

/** The servers of each version that are there as of a phase, by the phase's name. */
function serversAsOf(phaseName: string): { old: number; fresh: number } {
  const drawing = doc()
  const phase = phasesOf(drawing).find((one) => one.name === phaseName)
  const there = thereIn(drawing, phase?.id ?? '', null).shapes.map((id) => drawing.nodes[id].label)
  return { old: there.filter((label) => label.startsWith('Old server')).length, fresh: there.filter((label) => label.startsWith('New server')).length }
}

describe('a release, rolled out in steps', () => {
  it('is named for what it shows and marked as a picture: it has no scenario and is no factory to run', () => {
    const drawing = doc()
    expect(drawing.name).toBe('A release, rolled out in steps')
    expect(notMeantToRun(drawing)).toBe(true)
    expect(drawing.factory?.scenarios).toEqual([])
  })

  it('draws twelve shapes on one layer: riders, a load balancer, four old servers, four new ones, a database and a monitor', () => {
    const drawing = doc()
    expect(drawing.layers.map((layer) => layer.name)).toEqual(['Rentals'])
    expect(Object.values(drawing.nodes).map((node) => node.label).sort()).toEqual(
      ['Riders', 'Load balancer', 'Monitor', 'Rentals database', ...SERVERS.map((n) => `Old server ${n}`), ...SERVERS.map((n) => `New server ${n}`)].sort(),
    )
    expect(Object.keys(drawing.edges)).toHaveLength(18)
  })

  it('has four phases, each with a short name and one sentence about it', () => {
    const phases = phasesOf(doc())
    expect(phases.map((phase) => phase.name)).toEqual(['Before', 'Canary', 'Midway', 'After'])
    for (const phase of phases) expect(phase.about, phase.name).toMatch(/^[A-Z][^.]+\.$/)
  })

  it('brings in one server of the new version first, then half of them, then all, and four servers answer in every phase', () => {
    expect(serversAsOf('Before')).toEqual({ old: 4, fresh: 0 })
    expect(serversAsOf('Canary')).toEqual({ old: 3, fresh: 1 })
    expect(serversAsOf('Midway')).toEqual({ old: 2, fresh: 2 })
    expect(serversAsOf('After')).toEqual({ old: 0, fresh: 4 })
  })

  it('stands each new server straight below the old one, and brings it in with the phase the old one is gone from', () => {
    const drawing = doc()
    for (const n of SERVERS) {
      const [old, fresh] = [named(drawing, `Old server ${n}`), named(drawing, `New server ${n}`)]
      expect(fresh.position.x, `server ${n}`).toBe(old.position.x)
      expect(fresh.position.z, `server ${n}`).toBeGreaterThan(old.position.z)
      expect(fresh.phase, `server ${n}`).toBe(old.until)
      expect(fresh.until, `server ${n}`).toBeUndefined()
      expect(old.phase, `server ${n}`).toBeUndefined()
    }
  })

  it('lets every connector come and go with the shapes it joins: ten are there in each phase, and none says a phase of its own', () => {
    const drawing = doc()
    for (const edge of Object.values(drawing.edges)) expect([edge.phase, edge.until], edge.id).toEqual([undefined, undefined])
    for (const phase of phasesOf(drawing)) {
      const there = thereIn(drawing, phase.id, null)
      expect(there.connectors, phase.name).toHaveLength(10)
      expect(there.gone, phase.name).toEqual([])
    }
  })

  it('draws a request solid and what the monitor reads dotted, with nothing travelling along it', () => {
    const drawing = doc()
    const { e_balancer_to_monitor: read, ...requests } = drawing.edges
    expect(read.style.dash).toBe('dotted')
    expect(resolveEdgeFlow(read).enabled).toBe(false)
    for (const edge of Object.values(requests)) {
      expect(edge.style.dash, edge.id).toBe('solid')
      expect(resolveEdgeFlow(edge).enabled, edge.id).toBe(true)
    }
  })

  it('is the same drawing every time it is built, apart from the document id', () => {
    expect({ ...doc(), id: '' }).toEqual({ ...doc(), id: '' })
  })
})

describe.each(THEMES)('a release, rolled out in steps, in the %s theme, with all phases at once', (theme) => {
  it('leaves the check of a drawing nothing to say: no two connectors read as one, and no label is hidden', () => {
    expect(checkDocument(doc(theme)).map((finding) => finding.message)).toEqual([])
  })

  it('has a data flow that starts at the riders, ends in the database and strands nothing on the way', () => {
    const drawing = doc(theme)
    const flow = flowShape(drawing)
    expect(flow.sources.map((node) => node.label)).toEqual(['Riders'])
    expect(flow.sinks.map((node) => node.label)).toEqual(['Rentals database'])
    const sink = flow.sinks[0].id
    expect(flow.reachable.has(sink)).toBe(true)
    for (const reached of flow.reachable) {
      if (reached !== sink) expect(flow.outgoing.get(reached)?.length ?? 0, `${reached} passes packets on`).toBeGreaterThan(0)
    }
    // Every server takes part; the monitor only reads.
    expect(flow.reachable.size).toBe(Object.keys(drawing.nodes).length - 1)
  })

  it('draws the load balancer as the shape Load balancer of the pack Network, in the colour that the Library gives it', () => {
    const balancer = named(doc(theme), 'Load balancer')
    const network = SHIPPED_PACKS.find((pack) => pack.id === 'network')
    expect(network?.shapes.find((shape) => shape.id === balancer.concept)?.name).toBe('Load balancer')
    expect(balancer.style.fill).toBe(conceptLook(conceptById(balancer.concept)!, theme).style.fill)
  })

  it("draws the new version green: the four new servers in the palette's green, and the eight connectors that touch them in its line green; the old servers and the ten other connectors say no colour of their own", () => {
    const drawing = doc(theme)
    const green = { fill: PALETTE.find((swatch) => swatch.id === 'green')?.color, line: LINE_COLORS.find((swatch) => swatch.id === 'green')?.color }
    const fresh = SERVERS.map((n) => named(drawing, `New server ${n}`))
    for (const server of fresh) expect(server.style.fill, server.label).toBe(green.fill)
    const ofTheLibrary = conceptLook(conceptById('service')!, theme).style.fill
    for (const n of SERVERS) expect(named(drawing, `Old server ${n}`).style.fill, `Old server ${n}`).toBe(ofTheLibrary)

    const isNew = (id: string) => fresh.some((server) => server.id === id)
    const edges = Object.values(drawing.edges)
    const touching = edges.filter((edge) => isNew(edge.source.nodeId) || isNew(edge.target.nodeId))
    expect(touching).toHaveLength(8)
    for (const edge of edges) expect(edge.style.color, edge.id).toBe(touching.includes(edge) ? green.line : 'auto')
  })
})
