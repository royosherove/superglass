import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { BUILT_IN_SCENARIOS } from '../../model/factory'
import { parseDocument, serializeDocument } from '../../model/validate'
import { captionCrossings, obstructedConnectors, overlappingShapes } from '../../samples/quality'
import type { PlanRoute } from '../../samples/quality'
import { readFactory, simulate } from '../engine'
import { endsOf, readingOrder, startsOf } from './read'
import { gapsDoc, lineToFinishDoc, shapeNamed } from './testkit'

const NAMES = ['Chat message', 'Coding agent', 'Pull request', 'Unit tests', 'Evals', 'Deploy pipeline', 'Production', 'Product', 'RAG DB', 'Monitoring', 'Feature flag']

describe('gapsDoc', () => {
  it('is the same document every time, with the eleven shapes of the walk', () => {
    const doc = gapsDoc()
    expect(gapsDoc()).toEqual(doc)
    expect(Object.values(doc.nodes).map((node) => node.label).sort()).toEqual([...NAMES].sort())
    for (const name of NAMES) expect(shapeNamed(doc, name).label).toBe(name)
  })

  it('is made of concept shapes with nothing stored about a run', () => {
    const doc = gapsDoc()
    for (const node of Object.values(doc.nodes)) {
      expect(node.concept, node.label).toBeTruthy()
      expect(node.factory, node.label).toBeUndefined()
    }
  })

  it('has two layers, Agents above Delivery, with the agent and its store on the upper one', () => {
    const doc = gapsDoc()
    expect(doc.layers.map((layer) => layer.name)).toEqual(['Delivery', 'Agents'])
    expect(doc.groundLayerId).toBe('delivery')
    const on = (layer: string): string[] =>
      Object.values(doc.nodes)
        .filter((node) => node.layerId === layer)
        .map((node) => node.label)
        .sort()
    expect(on('agents')).toEqual(['Coding agent', 'RAG DB'])
    expect(on('delivery')).toHaveLength(9)
  })

  it('stands on the grid, 240 apart, with nothing on top of anything else in either view', () => {
    const doc = gapsDoc()
    const grid = doc.settings.gridSize
    for (const node of Object.values(doc.nodes)) {
      expect(Math.abs(node.position.x % grid), node.label).toBe(0)
      expect(Math.abs(node.position.z % grid), node.label).toBe(0)
      expect(Math.abs(node.position.x % 240), node.label).toBe(0)
    }
    // The samples' own check of a tidy drawing: footprints and names, whatever layer a shape is on.
    expect(overlappingShapes(doc, { clearance: 8 })).toEqual([])
    const row = (name: string): number => shapeNamed(doc, name).position.z
    expect([row('Chat message'), row('Pull request'), row('Production')]).toEqual([0, 0, 0])
    expect([row('Unit tests'), row('Evals'), row('Deploy pipeline')]).toEqual([200, 200, 200])
  })

  it('is tidy by the measure the examples are held to: no connector is drawn through a shape or a name', () => {
    const doc = gapsDoc()
    // Where the router really draws each connector, seen from above.
    const drawn: PlanRoute = (d, edge) => getRoutes(d).get(edge.id)?.samples
    expect(Object.values(doc.edges).every((edge) => (drawn(doc, edge)?.length ?? 0) >= 2)).toBe(true)
    expect(obstructedConnectors(doc, drawn)).toEqual([])
    expect(captionCrossings(doc, drawn)).toEqual([])
    // Drawn as what they are: the relation dotted with no arrowhead, the call thinner than a hand-off.
    expect(doc.edges['product-chat'].style).toMatchObject({ dash: 'dotted', arrowEnd: 'none' })
    expect(doc.edges['product-chat'].flow?.enabled).toBe(false)
    expect(doc.edges['coder-rag'].style.width).toBeLessThan(doc.edges['chat-coder'].style.width)
    expect(doc.edges['chat-coder'].style).toMatchObject({ dash: 'solid', arrowEnd: 'arrow' })
  })

  it('is read by the engine as the line of the walk: six hand-offs, a call that writes, a relation', () => {
    const g = readFactory(gapsDoc())
    const said = [...g.links.values()].map((link) => `${g.stations.get(link.from)?.label} > ${g.stations.get(link.to)?.label}: ${link.role}${link.carries ? ` ${link.carries}` : ''}`)
    expect(said.sort()).toEqual(
      [
        'Product > Chat message: link',
        'Chat message > Coding agent: flow',
        'Coding agent > RAG DB: call memory',
        'Coding agent > Pull request: flow',
        'Pull request > Unit tests: flow',
        'Unit tests > Evals: flow',
        'Evals > Deploy pipeline: flow',
        'Deploy pipeline > Production: flow',
      ].sort(),
    )
    expect([...g.stations.values()].filter((station) => station.role !== 'none')).toHaveLength(11)
    expect(startsOf(g).map((station) => station.label)).toEqual(['Chat message'])
    expect(endsOf(g).map((station) => station.label)).toEqual(['Production'])
  })

  it('has the two bad ends, the two shapes nothing reaches, and nothing that will not run', () => {
    const g = readFactory(gapsDoc())
    expect(g.problems.filter((problem) => problem.level === 'error')).toEqual([])
    const at = (code: string): string[] => g.problems.filter((problem) => problem.code === code).map((problem) => ('node' in problem.at ? problem.at.node : '?'))
    expect(at('badEndsHere')).toEqual(['unit', 'evals'])
    // The engine has nothing else to say but that no work gets to the shapes that are joined to nothing (and,
    // once a start that hands nothing on is no entry any more, to Product).
    expect(at('unreached').filter((id) => id !== 'product')).toEqual(['flag', 'monitoring'])
    // … and that Product, which hands nothing on, starts nothing.
    expect(g.problems.filter((problem) => problem.code !== 'badEndsHere' && problem.code !== 'unreached' && problem.code !== 'sourceGoesNowhere')).toEqual([])
  })

  it('lists Production before Unit tests and Evals in reading order', () => {
    const doc = gapsDoc()
    const g = readFactory(doc)
    const order = readingOrder(doc, [...g.stations.values()]).map((station) => station.label)
    expect(order).toEqual(['Coding agent', 'RAG DB', 'Chat message', 'Pull request', 'Production', 'Product', 'Unit tests', 'Evals', 'Deploy pipeline', 'Feature flag', 'Monitoring'])
  })

  it('plays: one piece of work goes from Chat message to Production', () => {
    const g = readFactory(gapsDoc())
    expect(g.entries[0]).toBe('chat')
    // The lead of the built-in scenario: one piece of work, where the scenario itself is a day's stream.
    const run = simulate(g, BUILT_IN_SCENARIOS[0], { part: 'lead' })
    const visited = run.spans.filter((span) => span.kind === 'work').map((span) => g.stations.get(span.at)?.label)
    expect(visited).toEqual(['Chat message', 'Coding agent', 'RAG DB', 'Pull request', 'Unit tests', 'Evals', 'Deploy pipeline', 'Production'])
  })

  it('comes back from a file as it was written, with nothing repaired', () => {
    const doc = gapsDoc()
    const parsed = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(parsed.warnings).toEqual([])
    expect(parsed.doc.nodes).toEqual(doc.nodes)
    expect(parsed.doc.edges).toEqual(doc.edges)
    expect(parsed.doc.layers).toEqual(doc.layers)
  })
})

describe('lineToFinishDoc', () => {
  const LINE = ['New ticket', 'Coding agent', 'Pull request', 'CI pipeline', 'Reviewer', 'Main branch', 'Staging', 'Production']
  const UNDER = ['Cloud computers', 'LLM gateway', 'AWS Bedrock']

  it('is the same document every time: the eleven shapes of 7.4 H on one layer, west to east', () => {
    const doc = lineToFinishDoc()
    expect(lineToFinishDoc()).toEqual(doc)
    expect(doc.layers).toHaveLength(1)
    expect(Object.values(doc.nodes).map((node) => node.label).sort()).toEqual([...LINE, ...UNDER].sort())
    const x = LINE.map((name) => shapeNamed(doc, name).position.x)
    for (let i = 1; i < x.length; i++) expect(x[i], LINE[i]).toBeGreaterThan(x[i - 1])
    expect(new Set(LINE.map((name) => shapeNamed(doc, name).position.z)).size).toBe(1)
    for (const name of UNDER) expect(shapeNamed(doc, name).position.z, name).toBeGreaterThan(shapeNamed(doc, 'Coding agent').position.z)
  })

  it('is made of concept shapes with nothing stored about a run on any of them', () => {
    const doc = lineToFinishDoc()
    for (const node of Object.values(doc.nodes)) {
      expect(node.concept, node.label).toBeTruthy()
      expect(node.factory, node.label).toBeUndefined()
    }
    expect(Object.fromEntries(Object.values(doc.nodes).map((node) => [node.id, node.concept]))).toEqual({
      n_new_ticket: 'new-ticket',
      n_agent: 'ephemeral-agent',
      n_pull_request: 'pull-request',
      n_ci: 'ci-pipeline',
      n_reviewer: 'reviewer',
      n_main: 'source-control',
      n_staging: 'staging',
      n_production: 'production',
      n_computers: 'computer',
      n_llm_gateway: 'llm-gateway',
      n_bedrock: 'bedrock',
    })
  })

  it('stores the role of every connector, the outcome on the three that wait for one, and eight calls to the gateway', () => {
    const doc = lineToFinishDoc()
    expect(Object.fromEntries(Object.values(doc.edges).map((edge) => [edge.id, edge.factory]))).toEqual({
      e_new_ticket_to_agent: { role: 'flow' },
      e_agent_to_pull_request: { role: 'flow' },
      e_agent_to_llm_gateway: { role: 'call', times: 8 },
      e_agent_to_computers: { role: 'uses' },
      e_pull_request_to_ci: { role: 'flow' },
      e_ci_to_reviewer: { role: 'flow', on: 'passed' },
      e_reviewer_to_main: { role: 'flow', on: 'approved' },
      e_reviewer_to_agent: { role: 'flow', on: 'changed' },
      e_staging_to_production: { role: 'flow' },
      e_llm_gateway_to_bedrock: { role: 'call' },
    })
    // A use carries nothing in Basic.
    expect(doc.edges.e_agent_to_computers.flow?.enabled).toBe(false)
  })

  it('reads as 7.4 H: work starts at New ticket and reaches Main branch, never Staging', () => {
    const doc = lineToFinishDoc()
    const g = readFactory(doc)
    expect(startsOf(g).map((s) => s.label)).toEqual(['New ticket'])
    expect(endsOf(g).map((s) => s.label)).toEqual(['Main branch'])
    expect(g.problems.filter((problem) => problem.level === 'error')).toEqual([])
  })

  it('comes back from a file as it was written, with nothing repaired', () => {
    const doc = lineToFinishDoc()
    const parsed = parseDocument(JSON.parse(serializeDocument(doc)))
    expect(parsed.warnings).toEqual([])
    expect(parsed.doc.nodes).toEqual(doc.nodes)
    expect(parsed.doc.edges).toEqual(doc.edges)
    expect(parsed.doc.layers).toEqual(doc.layers)
  })
})

describe('shapeNamed', () => {
  it('finds a shape by its name on one line, and says so when there is none', () => {
    const doc = gapsDoc()
    doc.nodes.pr.label = 'Pull\nrequest  #12'
    expect(shapeNamed(doc, 'Pull request #12').id).toBe('pr')
    expect(shapeNamed(doc, ' Chat   message ').id).toBe('chat')
    expect(() => shapeNamed(doc, 'Nobody')).toThrow('No shape of the open diagram is named "Nobody".')
  })
})
