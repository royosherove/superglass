import { readFactory, simulate } from '../../engine'
import type { FactoryGraph, SimulateOptions } from '../../engine'
import type { ArchDocument, FactoryRun } from '../../../model/types'
import { factoryDoc, HOUR, scenario } from '../../engine/testkit'
import type { ConnectorSpec, ShapeSpec } from '../../engine/testkit'
import { TEAM_FACT } from '../team'

/** Small factories with teams and a run of each, for the tests of what a run says of the hand-offs between teams. */
export interface Ran {
  doc: ArchDocument
  graph: FactoryGraph
  run: FactoryRun
}

const of = (team: string) => ({ facts: { [TEAM_FACT]: team } })
const flow = (id: string, from: string, to: string, more: Partial<ConnectorSpec> = {}): ConnectorSpec => ({ id, from, to, ...more })

/** A source of Platform that sends a piece of work every ten minutes for as long as the run lasts. */
const source: ShapeSpec = { id: 'src', label: 'Source', role: 'source', by: 'system', every: 600, varies: 0, ...of('Platform') }

type Inner = Parameters<typeof factoryDoc>[2]

/**
 * The run of a drawing that lasts `lasts` seconds: two pieces of work at the start (the scenario's own and the
 * source's first), then one every ten minutes; each shape always open.
 */
function ran(shapes: readonly ShapeSpec[], connectors: readonly ConnectorSpec[], lasts: number, more: { inner?: Inner; opts?: SimulateOptions } = {}): Ran {
  const doc = factoryDoc(shapes, connectors, more.inner)
  const graph = readFactory(doc)
  return { doc, graph, run: simulate(graph, scenario({ load: 'stream', clock: { lasts } }), more.opts) }
}

/** The same run on the drawing as it stands after a shape was given another team: the graph is read anew. */
export function withTeam(ran: Ran, shape: string, team: string): Ran {
  const doc = structuredClone(ran.doc)
  const node = doc.nodes[shape]
  node.factory = { ...node.factory, facts: { ...node.factory?.facts, [TEAM_FACT]: team } }
  return { doc, graph: readFactory(doc), run: ran.run }
}

/** A LINE OF SEVEN TEAMS, a shape each after the source: six pairs of teams hand over. It lasts 61 minutes. */
export function lineOfSevenTeams(): Ran {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  return ran(
    [source, ...ids.map((id) => ({ id, label: id.toUpperCase(), takes: 60, varies: 0, ...of(`Team ${id}`) }))],
    ids.map((id, at) => flow(`to-${id}`, at === 0 ? 'src' : ids[at - 1], id)),
    3660,
  )
}

/**
 * A LINE OF FOUR SHAPES OF TWO TEAMS, an inbox with no team before a person. Platform: Source, Agent (5 min).
 * Security: Reviewer (one person, 30 min a piece) and the Inbox before them, by whom it keeps work for. Work
 * comes every 10 min and a review takes 30: the line in the inbox grows. It lasts 61 minutes unless it is told how long.
 */
export function lineOfTwoTeams(lasts = 3660): Ran {
  return ran(
    [
      source,
      { id: 'agent', label: 'Agent', takes: 300, varies: 0, ...of('Platform') },
      { id: 'inbox', label: 'Inbox', role: 'wait' },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: HOUR / 2, varies: 0, ...of('Security') },
    ],
    [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'inbox'), flow('e3', 'inbox', 'reviewer')],
    lasts,
  )
}

/** A SPLIT WHOSE COPIES CROSS: Fan (Platform) sends a copy to Scan (Security) and a copy to Ship (Operations). */
export function splitThatCrosses(): Ran {
  return ran(
    [
      source,
      { id: 'fan', label: 'Fan', takes: 60, varies: 0, sends: 'all', ...of('Platform') },
      { id: 'scan', label: 'Scan', workers: 1, takes: 900, varies: 0, ...of('Security') },
      { id: 'ship', label: 'Ship', takes: 60, varies: 0, ...of('Operations') },
    ],
    [flow('e1', 'src', 'fan'), flow('e2', 'fan', 'scan'), flow('e3', 'fan', 'ship')],
    660,
  )
}

/** A BATCH: Pack (Platform) gathers three pieces into one, which crosses to Audit (Security). */
export function batchThatCrosses(): Ran {
  return ran(
    [source, { id: 'pack', label: 'Pack', gathers: 3, takes: 60, varies: 0, ...of('Platform') }, { id: 'audit', label: 'Audit', takes: 120, varies: 0, ...of('Security') }],
    [flow('e1', 'src', 'pack'), flow('e2', 'pack', 'audit')],
    1260,
  )
}

/** A LAP: Review (Security) rejects every piece, which goes back to Agent (Platform) and comes again: two laps at the most. */
export function lapThatComesBack(): Ran {
  return ran(
    [
      source,
      { id: 'agent', label: 'Agent', takes: 300, varies: 0, ...of('Platform') },
      { id: 'review', label: 'Review', takes: 600, varies: 0, laps: 2, outcomes: { rejected: 1 }, ...of('Security') },
    ],
    [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'review'), flow('e3', 'review', 'agent', { on: 'rejected' })],
    3000,
  )
}

/** A CALL ACROSS TEAMS: Agent (Platform) asks Gate (Security) once a visit and waits two minutes for the answer; then hands on to Done (Platform). */
export function callAcrossTeams(detail: 'full' | 'light'): Ran {
  return ran(
    [
      source,
      { id: 'agent', label: 'Agent', takes: 300, varies: 0, ...of('Platform') },
      { id: 'gate', label: 'Gate', takes: 120, varies: 0, ...of('Security') },
      { id: 'done', label: 'Done', takes: 60, varies: 0, ...of('Platform') },
    ],
    [flow('e1', 'src', 'agent'), { id: 'c1', from: 'agent', to: 'gate', role: 'call', carries: 'tool-call' }, flow('e2', 'agent', 'done')],
    660,
    { opts: { detail } },
  )
}

/**
 * A DOORWAY: Holder (Security) has a diagram inside, Check (one at a time, 20 min) then Sign. With `third` Check
 * is of Legal, a team of its own inside a shape of another; else both shapes inside say none and are of their
 * holder's team.
 */
export function doorway(third: boolean): Ran {
  return ran(
    [source, { id: 'holder', label: 'Holder', inside: 'in', ...of('Security') }, { id: 'out', label: 'Out', takes: 60, varies: 0, ...of('Platform') }],
    [flow('e1', 'src', 'holder'), flow('e2', 'holder', 'out')],
    660,
    {
      inner: {
        in: {
          shapes: [
            { id: 'check', label: 'Check', workers: 1, takes: 1200, varies: 0, ...(third ? of('Legal') : {}) },
            { id: 'sign', label: 'Sign', takes: 300, varies: 0 },
          ],
          connectors: [flow('i1', 'check', 'sign')],
        },
      },
    },
  )
}

/**
 * TWO WAYS INTO ONE SHAPE: Reviewer (Security, one person, 30 min a piece) takes work from Agent (Platform) and
 * from Desk, a source of its own team. What waited at Reviewer is more than what waited there for Platform.
 */
export function twoWaysIn(): Ran {
  return ran(
    [
      source,
      { id: 'agent', label: 'Agent', takes: 300, varies: 0, ...of('Platform') },
      { id: 'desk', label: 'Desk', role: 'source', by: 'system', every: 600, varies: 0, ...of('Security') },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: HOUR / 2, varies: 0, ...of('Security') },
    ],
    [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'reviewer'), flow('e3', 'desk', 'reviewer')],
    3660,
  )
}

/**
 * TWO TEAMS HAND OVER AT ONE SHAPE: Reviewer (Security, one person, 30 min a piece) takes work from Agent
 * (Platform) and from Desk, a source of Operations.
 */
export function twoTeamsHandOver(): Ran {
  const { doc } = twoWaysIn()
  doc.nodes.desk.factory = { ...doc.nodes.desk.factory, facts: { [TEAM_FACT]: 'Operations' } }
  const graph = readFactory(doc)
  return { doc, graph, run: simulate(graph, scenario({ load: 'stream', clock: { lasts: 3660 } })) }
}

/** The line of two teams with no team on any shape. */
export function noTeamAnywhere(): Ran {
  return ran(
    [
      { ...source, facts: {} },
      { id: 'agent', label: 'Agent', takes: 300, varies: 0 },
      { id: 'reviewer', label: 'Reviewer', by: 'person', workers: 1, takes: HOUR / 2, varies: 0 },
    ],
    [flow('e1', 'src', 'agent'), flow('e2', 'agent', 'reviewer')],
    1260,
  )
}
