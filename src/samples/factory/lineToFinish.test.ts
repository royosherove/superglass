import { produce } from 'immer'
import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../../art/registry'
import { adviseFactory } from '../../factory/advice'
import type { Finding } from '../../factory/advice'
import { readFactory, readRun, simulate } from '../../factory/engine'
import type { CaseSummary, FactoryProblem } from '../../factory/engine'
import { createEdge } from '../../model/defaults'
import { BUILT_IN_SCENARIOS, edgeLookForRole, scenariosOf } from '../../model/factory'
import type { ArchDocument } from '../../model/types'
import { loadSample } from '../index'
import { lineToFinish } from './lineToFinish'

/**
 * "A line to finish" (docs/design/ai-factory-spec.md, 7.4, H): what is on the sheet, under the keys the walk
 * and the other tests name, the three gaps it is made with, what the advice and the engine say of them, and
 * what becomes of the line when the four fixes of the specification are made. How a fix is worded and where it
 * draws is tested where the advice is: here the fixes are made by hand, as a person would draw them.
 */

function load(): ArchDocument {
  const doc = loadSample('line-to-finish', CLASSIC_THEME)
  if (!doc) throw new Error('The example "line-to-finish" did not load')
  return doc
}

/** What the Build view lists for a drawing: the advice, on the engine's reading of it. */
function advice(doc: ArchDocument): Finding[] {
  return adviseFactory(doc, readFactory(doc))
}

/** What the engine itself finds, as "code at shape": the advice gives each its words. */
function found(doc: ArchDocument): string[] {
  return readFactory(doc)
    .problems.map((problem: FactoryProblem) => `${problem.code} at ${'node' in problem.at ? problem.at.node : 'elsewhere'}`)
    .sort()
}

/** The lead of the built-in scenario, played alone: the one piece of work P walks through the drawing. */
function lead(doc: ArchDocument): CaseSummary[] {
  const graph = readFactory(doc)
  return [...readRun(simulate(graph, BUILT_IN_SCENARIOS[0], { part: 'lead' }), graph).cases()]
}

/** A change to the drawing, made by hand as a fix of the Build view would make it. */
type Change = (draft: ArchDocument) => void

/** The example with changes made to it the way the app makes any change: a new version, the old one untouched. */
function changed(...changes: Change[]): ArchDocument {
  return produce(load(), (draft) => {
    for (const change of changes) change(draft)
  })
}

/** A hand-off, as the connect tool draws one; `on` is the outcome it is taken for. */
function handOff(from: string, to: string, on?: string): Change {
  return (draft) => {
    const id = `e_${from}_to_${to}${on === undefined ? '' : `_${on}`}`
    const edge = createEdge({ id, source: `n_${from}`, target: `n_${to}`, style: edgeLookForRole('flow') })
    edge.factory = { role: 'flow', ...(on === undefined ? {} : { on }) }
    draft.edges[id] = edge
  }
}

/** The four fixes of 7.4, H, in the order the walk makes them, each as the first fix of its row words it. */
const FIXES: ReadonlyArray<readonly [label: string, change: Change]> = [
  [
    'Give up after 3 laps at Coding agent',
    (draft) => {
      draft.nodes.n_agent.factory = { laps: 3 }
    },
  ],
  ['Send failed work back to Coding agent', handOff('ci', 'agent', 'failed')],
  ['Hand work to Staging from Main branch', handOff('main', 'staging')],
  ['Send it to a person: Reviewer', handOff('agent', 'reviewer', 'gaveUp')],
]

/** The three sentences of 7.4, H, in the order the list has them, each with the code it is said for. */
const THREE: ReadonlyArray<readonly [code: string, say: string]> = [
  ['loopWithoutLimit', 'Work can go round Coding agent, Pull request, CI pipeline and Reviewer for ever.'],
  ['badEndsHere', 'CI pipeline can end as failed, and failed work has no way on: it would end there, failed.'],
  ['unreached', 'No work can get to Staging and Production.'],
]

/** The fourth, which the first fix brings. */
const FOURTH = 'Coding agent can give up, and what it gave up on has no way on.'

/** Key, concept, and the name on the stage, west to east along the line and then under it. */
const SHAPES: ReadonlyArray<readonly [key: string, concept: string, name: string]> = [
  ['new_ticket', 'new-ticket', 'New ticket'],
  ['agent', 'ephemeral-agent', 'Coding agent'],
  ['pull_request', 'pull-request', 'Pull request'],
  ['ci', 'ci-pipeline', 'CI pipeline'],
  ['reviewer', 'reviewer', 'Reviewer'],
  ['main', 'source-control', 'Main branch'],
  ['staging', 'staging', 'Staging'],
  ['production', 'production', 'Production'],
  ['llm_gateway', 'llm-gateway', 'LLM gateway'],
  ['bedrock', 'bedrock', 'AWS Bedrock'],
  ['computers', 'computer', 'Cloud computers'],
]

/** From, to, and what the connector says of itself in a run. */
const CONNECTORS: ReadonlyArray<readonly [from: string, to: string, set: Record<string, unknown>]> = [
  ['new_ticket', 'agent', {}],
  ['agent', 'pull_request', {}],
  ['agent', 'llm_gateway', { times: 8 }],
  ['agent', 'computers', {}],
  ['pull_request', 'ci', {}],
  ['ci', 'reviewer', { on: 'passed' }],
  ['reviewer', 'main', { on: 'approved' }],
  ['reviewer', 'agent', { on: 'changed' }],
  ['staging', 'production', {}],
  ['llm_gateway', 'bedrock', {}],
]

describe('A line to finish', () => {
  const doc = load()

  it('is named like its card, on one layer', () => {
    expect(doc.name).toBe('A line to finish')
    expect(doc.layers).toHaveLength(1)
    expect(Object.values(doc.nodes).every((node) => node.layerId === doc.layers[0].id)).toBe(true)
  })

  it('has the eleven shapes of the specification, each under its key, with its concept and its name', () => {
    expect(Object.keys(doc.nodes).sort()).toEqual(SHAPES.map(([key]) => `n_${key}`).sort())
    for (const [key, concept, name] of SHAPES) {
      expect(doc.nodes[`n_${key}`], key).toMatchObject({ concept, label: name })
    }
  })

  it('runs west to east: the line in one row, and under it what the agent uses', () => {
    const x = (key: string) => doc.nodes[`n_${key}`].position.x
    const z = (key: string) => doc.nodes[`n_${key}`].position.z
    const line = ['new_ticket', 'agent', 'pull_request', 'ci', 'reviewer', 'main', 'staging', 'production']
    for (let i = 1; i < line.length; i++) expect(x(line[i]), line[i]).toBeGreaterThan(x(line[i - 1]))
    expect(new Set(line.map(z)).size).toBe(1)
    for (const key of ['computers', 'llm_gateway', 'bedrock']) expect(z(key), key).toBeGreaterThan(z('agent'))
  })

  it('has the ten connectors of the specification, each under its key', () => {
    expect(Object.keys(doc.edges).sort()).toEqual(CONNECTORS.map(([from, to]) => `e_${from}_to_${to}`).sort())
    for (const [from, to, set] of CONNECTORS) {
      const edge = doc.edges[`e_${from}_to_${to}`]
      expect(edge.source.nodeId, `${from} to ${to}`).toBe(`n_${from}`)
      expect(edge.target.nodeId, `${from} to ${to}`).toBe(`n_${to}`)
      expect(edge.factory ?? {}, `${from} to ${to}`).toMatchObject(set)
    }
  })

  it('is made with three gaps: nothing limits the laps, nothing takes what CI fails, nothing leads to Staging', () => {
    const edges = Object.values(doc.edges)
    // The reviewer sends work back to the agent, and the agent has no number of laps.
    expect(doc.nodes.n_agent.factory?.laps).toBeUndefined()
    // CI hands on what passed, and nothing else leaves it.
    expect(edges.filter((edge) => edge.source.nodeId === 'n_ci').map((edge) => edge.factory?.on)).toEqual(['passed'])
    // Nothing leads to Staging; from there the line would go on to Production.
    expect(edges.filter((edge) => edge.target.nodeId === 'n_staging')).toEqual([])
    expect(edges.filter((edge) => edge.target.nodeId === 'n_production').map((edge) => edge.source.nodeId)).toEqual(['n_staging'])
  })

  it('ships with no scenario of its own: it plays what every drawing plays', () => {
    expect(doc.factory).toBeUndefined()
    expect(scenariosOf(doc)).toBe(BUILT_IN_SCENARIOS)
  })

  it('stores nothing about a run on any shape: every shape works as its concept usually does', () => {
    for (const node of Object.values(doc.nodes)) expect(node.factory, node.id).toBeUndefined()
    // And on a connector only what the specification sets: the outcome three of them wait for, and the eight calls.
    expect(
      Object.values(doc.edges)
        .filter((edge) => edge.factory !== undefined)
        .map((edge) => [edge.id, edge.factory]),
    ).toEqual([
      ['e_ci_to_reviewer', { on: 'passed' }],
      ['e_reviewer_to_main', { on: 'approved' }],
      ['e_reviewer_to_agent', { on: 'changed' }],
      ['e_agent_to_llm_gateway', { times: 8 }],
    ])
  })

  it('has exactly three things worth fixing and nothing that will not run, in the words of the specification', () => {
    const list = advice(doc)
    expect(list.filter((finding) => finding.level === 'error')).toEqual([])
    expect(list.filter((finding) => finding.level === 'warning').map((finding) => [finding.code, finding.say])).toEqual(THREE)
    // Nothing else is said of it, not even an idea: three rows are the whole list.
    expect(list).toHaveLength(3)
    // And the first fix of each row, the one Shift+Z makes, is the specification's.
    expect(list.map((finding) => finding.fixes[0]?.label)).toEqual(FIXES.slice(0, 3).map(([label]) => label))
  })

  it('is read by the engine as a loop with no limit at the agent, a bad end at CI and no way in to Staging and Production', () => {
    expect(found(doc)).toEqual(['badEndsHere at n_ci', 'loopWithoutLimit at n_agent', 'unreached at n_production', 'unreached at n_staging'])
    // The engine's own levels (3.2): each of the four is worth fixing, and none of them stops a run.
    const problems = readFactory(doc).problems
    expect(problems.map((problem) => problem.level)).toEqual(['warning', 'warning', 'warning', 'warning'])
    const engine = (code: string, node: string) => problems.find((problem) => problem.code === code && 'node' in problem.at && problem.at.node === node)
    // The engine names the loop at the agent and goes round it as the work does; what CI fails is one outcome;
    // Staging's problem reaches on to Production, which is why the advice says the two in one row.
    expect(engine('loopWithoutLimit', 'n_agent')?.involves).toEqual({
      nodes: ['n_agent', 'n_pull_request', 'n_ci', 'n_reviewer'],
      edges: ['e_agent_to_pull_request', 'e_pull_request_to_ci', 'e_ci_to_reviewer', 'e_reviewer_to_agent'],
    })
    expect(engine('badEndsHere', 'n_ci')?.outcome).toBe('failed')
    expect(engine('unreached', 'n_staging')?.involves).toEqual({ nodes: ['n_staging', 'n_production'], edges: ['e_staging_to_production'] })
    expect(engine('unreached', 'n_production')?.involves).toEqual({ nodes: ['n_production'], edges: [] })
    const [loop, badEnd, noWayIn] = advice(doc)
    // The loop is the four shapes the reviewer's way back closes, in the order work goes round, from the agent.
    expect(loop.at).toEqual({ node: 'n_agent' })
    expect(loop.involves.nodes).toEqual(['n_agent', 'n_pull_request', 'n_ci', 'n_reviewer'])
    expect(loop.involves.edges).toEqual(['e_agent_to_pull_request', 'e_pull_request_to_ci', 'e_ci_to_reviewer', 'e_reviewer_to_agent'])
    // What CI fails: one outcome, at one shape.
    expect(badEnd).toMatchObject({ at: { node: 'n_ci' }, outcome: 'failed' })
    // Staging and Production are one row, since one hand-off into Staging reaches both.
    expect(noWayIn.at).toEqual({ node: 'n_staging' })
    expect(noWayIn.all).toEqual([{ node: 'n_staging' }, { node: 'n_production' }])
  })

  it('plays as it is drawn: the lead walks one ticket to Main branch, and no further', () => {
    const cases = lead(doc)
    expect(cases).toHaveLength(1)
    expect(cases[0]).toMatchObject({ lead: true, source: 'n_new_ticket', fate: 'done', at: 'n_main', outcome: 'done' })
  })

  it('gets a fourth thing to fix with the first fix: with three laps at the agent, what it gave up on has no way on', () => {
    const fixed = changed(FIXES[0][1])
    const list = advice(fixed)
    // The loop has its limit; the other two are as they were, and the new one is about the agent.
    expect(list.map((finding) => finding.say)).toEqual([FOURTH, THREE[1][1], THREE[2][1]])
    expect(list[0]).toMatchObject({ code: 'badEndsHere', level: 'warning', at: { node: 'n_agent' }, outcome: 'gaveUp' })
    // What gave up cannot be sent back to the agent: its first fix is a person, the nearest one.
    expect(list[0].fixes[0]?.label).toBe(FIXES[3][0])
    expect(found(fixed)).toEqual(['badEndsHere at n_agent', 'badEndsHere at n_ci', 'unreached at n_production', 'unreached at n_staging'])
    // The engine says the same of the agent in its own table: worth fixing, and about what gave up.
    expect(readFactory(fixed).problems.find((problem) => 'node' in problem.at && problem.at.node === 'n_agent')).toMatchObject({
      code: 'badEndsHere',
      level: 'warning',
      outcome: 'gaveUp',
    })
  })

  it('is finished by the four fixes of the specification: nothing is left to fix, and the lead ends at Production, done', () => {
    const fixed = changed(...FIXES.map(([, change]) => change))
    expect(advice(fixed)).toEqual([])
    expect(found(fixed)).toEqual([])
    const cases = lead(fixed)
    expect(cases).toHaveLength(1)
    expect(cases[0]).toMatchObject({ lead: true, source: 'n_new_ticket', fate: 'done', at: 'n_production', outcome: 'done' })
    // The example itself is as it was: a fix is a new version of the drawing.
    expect(advice(doc)).toHaveLength(3)
  })

  it('needs every one of the four: with any one left out something is still worth fixing', () => {
    FIXES.forEach(([label], left) => {
      const partly = changed(...FIXES.filter((_, i) => i !== left).map(([, change]) => change))
      expect(advice(partly).filter((finding) => finding.level === 'warning').length, `without "${label}"`).toBeGreaterThan(0)
    })
  })

  it('is the same drawing on every load, and opens in the theme new diagrams start in when none is asked for', () => {
    const again = lineToFinish(CLASSIC_THEME)
    expect(again).not.toBe(doc)
    expect(again.nodes).toEqual(doc.nodes)
    expect(again.edges).toEqual(doc.edges)
    expect(again.views).toEqual(doc.views)
    const themed = loadSample('line-to-finish')
    expect(themed).not.toBeNull()
    expect(Object.keys((themed as ArchDocument).nodes).sort()).toEqual(Object.keys(doc.nodes).sort())
  })
})
