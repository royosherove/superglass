import { describe, expect, it } from 'vitest'
import { applyOps, checkDocument } from '../../api'
import { CLASSIC_THEME } from '../../art/registry'
import { readFactory, simulate } from '../../factory/engine'
import { applyLook, LOOKS } from '../../look/palette'
import { RESTYLE, RESTYLE_AT } from '../../look/testing/restyle'
import { hasLoad, scenariosOf } from '../../model/factory'
import { liveDiagrams } from '../../model/insideEnds'
import type { ArchDocument, FactoryRun, Scenario } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { loadSample, SAMPLES } from '../index'

/*
 * A restyle changes how a drawing looks and nothing of what it does. Held on every example of the examples
 * browser: one rule with "everywhere" reaches every connector and every zone of every diagram, a switch of the
 * shape theme brings no finding of the check that was not there, and every run is the same after the restyle.
 * The dark and the neon look of a whole drawing are held to the same: no run and no finding of the check changes.
 */

/**
 * Every run of a document: the lead of each scenario, and its load where it has one, by the name of the scenario.
 * The `id` of a run is made anew for a document that was read again: it is no figure of the run and is left out.
 */
function runsOf(doc: ArchDocument): Record<string, FactoryRun> {
  const graph = readFactory(doc)
  const runs: Record<string, FactoryRun> = {}
  const run = (scenario: Scenario, part: 'lead' | 'load'): FactoryRun => ({ ...simulate(graph, scenario, { part }), id: '' })
  for (const scenario of scenariosOf(doc)) {
    runs[`${scenario.name}, the lead`] = run(scenario, 'lead')
    if (hasLoad(scenario)) runs[`${scenario.name}, the load`] = run(scenario, 'load')
  }
  return runs
}

const diagramsOf = (doc: ArchDocument) => liveDiagrams(doc).map((one) => one.content)
const found = (doc: ArchDocument): string[] => checkDocument(doc).map((finding) => JSON.stringify(finding)).sort()

describe.each(SAMPLES.filter((one) => !one.unlisted).map((one) => one.id))('a restyle of the example "%s"', (id) => {
  const before = loadSample(id, CLASSIC_THEME) as ArchDocument
  const runsBefore = runsOf(before)
  const foundBefore = found(before)
  const { doc: after, results } = applyOps(before, RESTYLE)

  it('reaches every connector of every diagram by one rule', () => {
    const edges = diagramsOf(after).flatMap((content) => Object.values(content.edges))
    expect(results[RESTYLE_AT.connectors].matched ?? 0).toBe(edges.length)
    for (const edge of edges) expect(edge.style, edge.id).toMatchObject({ color: '#5eead4', width: 3, dash: 'dashed', opacity: 0.8 })
  })

  it('reaches every zone of every diagram by one rule', () => {
    const zones = diagramsOf(after).flatMap((content) => Object.values(content.nodes).filter((node) => node.kind === 'zone'))
    expect(results[RESTYLE_AT.zones].matched ?? 0).toBe(zones.length)
    for (const zone of zones) expect(zone.style, zone.id).toMatchObject({ fill: '#22d3ee', stroke: '#5eead4', opacity: 0.3 })
  })

  it('reaches a zone inside a shape as it does the zones of the first diagram', () => {
    const inner = Object.keys(before.diagrams ?? {})[0]
    if (inner === undefined) return
    const zoned = applyOps(before, [{ op: 'addShape', kind: 'zone', label: 'A zone inside', diagram: inner }])
    const restyled = applyOps(zoned.doc, RESTYLE).doc.diagrams?.[inner].nodes[zoned.results[0].id as string]
    expect(restyled?.style).toMatchObject({ fill: '#22d3ee', stroke: '#5eead4', opacity: 0.3 })
  })

  it('brings no finding of the check that was not there when the shape theme is switched', () => {
    const { doc: switched } = applyOps(before, [RESTYLE[RESTYLE_AT.settings]])
    const known = new Set(foundBefore)
    expect(found(switched).filter((finding) => !known.has(finding))).toEqual([])
  })

  it('leaves every run of every scenario as it was, the lead and the load', () => {
    expect(runsOf(after)).toEqual(runsBefore)
  })

  it('is the same drawing after a save and a load, with the same runs', () => {
    const again = parseDocument(serializeDocument(after)).doc
    expect(again).toEqual(parseDocument(serializeDocument(again)).doc)
    expect(runsOf(again)).toEqual(runsBefore)
  })

  it.each(LOOKS)('has the same runs and the same findings of the check in the look "%s", and turned back from it', (look) => {
    const there = applyLook(before, look)
    expect(runsOf(there.doc)).toEqual(runsBefore)
    expect(found(there.doc)).toEqual(foundBefore)
    const back = applyLook(there.doc, 'none', there.kept).doc
    expect(runsOf(back)).toEqual(runsBefore)
    expect(found(back)).toEqual(foundBefore)
  })

  it('has the same runs and the same findings of the check when it is turned dark on top of the restyle', () => {
    const dark = applyLook(after, 'dark').doc
    expect(runsOf(dark)).toEqual(runsBefore)
    expect(found(dark)).toEqual(found(after))
  })
})
