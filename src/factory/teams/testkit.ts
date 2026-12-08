import type { ArchDocument } from '../../model/types'
import { readFactory } from '../engine'
import type { FactoryGraph, Station } from '../engine'
import { factoryDoc } from '../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../engine/testkit'
import { TEAM_FACT } from './team'

/** A drawing and its graph, for the tests of teams. */
export interface Drawn {
  doc: ArchDocument
  graph: FactoryGraph
}

const of = (team: string) => ({ facts: { [TEAM_FACT]: team } })

/**
 * THREE TEAMS ON ONE DRAWING, read left to right. Platform: Intake, Agent (written "platform "), Holder, and
 * Step 1 inside Holder, which says none. Security: Reviewer, the Inbox before Reviewer (it says none), Audit
 * (its own, though it stands in Operations' zone) and Step 2 inside Holder. Operations: the zone Ops says it,
 * so Deploy and Monitor in it are of it. Lonely takes part and has no team; Note takes no part.
 *
 * Between teams: Agent > Inbox and Step 1 > Step 2 (Platform to Security, hand-offs), Agent > Audit (a call),
 * Reviewer > Deploy (Security to Operations), Deploy > Holder, which goes in at Step 2 (Operations to
 * Security). Monitor uses Agent: a use, never counted. Monitor > Lonely ends at no team: no crossing.
 */
export function threeTeams(): Drawn {
  const shapes: ShapeSpec[] = [
    { id: 'intake', label: 'Intake', x: 0, ...of('Platform') },
    { id: 'agent', label: 'Agent', x: 200, ...of('platform ') },
    { id: 'inbox', label: 'Inbox', x: 400, role: 'wait' },
    { id: 'reviewer', label: 'Reviewer', x: 600, by: 'person', ...of('Security') },
    { id: 'ops', label: 'Ops', kind: 'zone', x: 1000, width: 400, depth: 300, ...of('Operations') },
    { id: 'deploy', label: 'Deploy', x: 900 },
    { id: 'monitor', label: 'Monitor', x: 1000 },
    { id: 'audit', label: 'Audit', x: 1100, ...of('Security') },
    { id: 'holder', label: 'Holder', x: 1500, inside: 'inner', ...of('Platform') },
    { id: 'lonely', label: 'Lonely', x: 1700 },
    { id: 'note', label: 'Note', x: 1900, role: 'none' },
  ]
  const connectors: ConnectorSpec[] = [
    { id: 'c1', from: 'intake', to: 'agent' },
    { id: 'c2', from: 'agent', to: 'inbox' },
    { id: 'c3', from: 'inbox', to: 'reviewer' },
    { id: 'c4', from: 'reviewer', to: 'deploy' },
    { id: 'c5', from: 'deploy', to: 'monitor' },
    { id: 'c6', from: 'agent', to: 'audit', role: 'call' },
    { id: 'c7', from: 'monitor', to: 'agent', role: 'uses' },
    { id: 'c8', from: 'deploy', to: 'holder' },
    { id: 'c9', from: 'monitor', to: 'lonely' },
  ]
  const doc = factoryDoc(shapes, connectors, {
    inner: {
      shapes: [
        { id: 'step1', label: 'Step 1', x: 0 },
        { id: 'step2', label: 'Step 2', x: 200, ...of('Security') },
      ],
      connectors: [{ id: 'i1', from: 'step1', to: 'step2' }],
    },
  })
  doc.edges.c8.target.inside = 'step2'
  return { doc, graph: readFactory(doc) }
}

/** The same drawing with no team on any shape or zone. */
export function noTeams(): Drawn {
  const { doc } = threeTeams()
  for (const content of [doc, ...Object.values(doc.diagrams ?? {})]) for (const node of Object.values(content.nodes)) if (node.factory) node.factory.facts = {}
  return { doc, graph: readFactory(doc) }
}

/** The station of a shape of the fixture, by its id in the graph ("holder/step1" for a shape inside). */
export function at(graph: FactoryGraph, id: string): Station {
  const station = graph.stations.get(id)
  if (!station) throw new Error(`no shape ${id}`)
  return station
}
