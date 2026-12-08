import { describe, expect, it } from 'vitest'
import { runKind } from '../../factory/build/usual'
import { checkScenario, readFactory } from '../../factory/engine/graph'
import { setupLine } from '../../factory/words/setup'
import { totalsOf } from '../../factory/engine/measures'
import { simulate } from '../../factory/engine/simulate'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { defaultLinkRole, factoryOf } from '../../model/factory'
import type { ArchDocument, NodeItem, Scenario } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { shapeRows } from '../factory/build/panel/shapeRows'
import type { ShapeReading } from '../factory/build/panel/shapeRows'

/** A drawing with one shape of each concept, none connected, as Build's panel reads the first of them. */
function reading(...concepts: string[]): { doc: ArchDocument; nodes: NodeItem[]; of: (index: number) => ShapeReading } {
  const doc = createDocument('AWS')
  const nodes = concepts.map((concept, i) => createNode({ concept, layerId: doc.groundLayerId, id: `n${i}`, x: i * 240 }))
  for (const node of nodes) doc.nodes[node.id] = node
  const graph = readFactory(doc)
  const of = (index: number): ShapeReading => {
    const node = nodes[index]
    const station = graph.stations.get(node.id)
    if (!station) throw new Error(`no station for ${node.concept}`)
    return { doc, graph, parts: [{ node, station, kind: runKind(station, graph) }] }
  }
  return { doc, nodes, of }
}

const usualFor = (concept: string): Array<string | undefined> => {
  const { of } = reading(concept)
  const { lead, more } = shapeRows(of(0))
  return [...new Set([...lead, ...more].map((row) => row.usualFor))]
}

describe('an AWS shape in Build’s panel', () => {
  it('is called by its own name after “The usual for”: no article, no lower case', () => {
    expect(usualFor('aws-nova-pro')).toEqual(['AWS Nova Pro'])
    expect(usualFor('aws-lambda')).toEqual(['AWS Lambda'])
    expect(usualFor('aws-bedrock-agentcore-runtime')).toEqual(['AWS Bedrock AgentCore Runtime'])
    expect(usualFor('bedrock')).toEqual(['AWS Bedrock'])
    // A concept of the catalogue that is not AWS's reads as it did.
    expect(usualFor('reviewer')).toEqual(['a reviewer'])
    expect(usualFor('llm-gateway')).toEqual(['an LLM gateway'])
  })

  it('reads a machine as a machine before a connector uses it, and a model, a waiting place and code as what they are like', () => {
    // Nothing is connected, so the first shape that does work stands in as the drawing's start: a service, which is
    // none of the pairs.
    const { doc, nodes } = reading('webhook', 'service', 'aws-ec2', 'computer', 'aws-nova-pro', 'llm-inference', 'aws-simple-queue-service', 'queue', 'aws-lambda', 'function')
    const graph = readFactory(doc)
    const kind = (index: number) => {
      const station = graph.stations.get(nodes[index].id)
      if (!station) throw new Error(`no station for ${nodes[index].concept}`)
      return runKind(station, graph)
    }
    expect(kind(2)).toBe('used')
    for (const pair of [2, 4, 6, 8]) expect(kind(pair), nodes[pair].concept).toBe(kind(pair + 1))
    // The line under a shape on the stage says the same of AWS EC2 as of a computer.
    const line = (index: number) => {
      const station = graph.stations.get(nodes[index].id)
      return station ? setupLine(station) : null
    }
    expect(line(2)).toEqual(line(3))
    expect(line(2)?.text).toBe('10, $0.50 an hour')
    for (const pair of [4, 6, 8]) expect(line(pair), nodes[pair].concept).toEqual(line(pair + 1))
  })
})

/**
 * The example "A ticket becomes a merged pull request" with the call that went to Bedrock ending at a new model
 * shape, and a waiting place on the line between the Coding agent and the Pull request.
 */
function changedExample(model: string, waitingPlace: string): ArchDocument {
  const doc = ticketToPullRequest()
  const call = doc.edges.e_llm_gateway_to_bedrock
  const bedrock = doc.nodes[call.target.nodeId]
  doc.nodes.model = createNode({ concept: model, layerId: bedrock.layerId, id: 'model', x: bedrock.position.x + 200, z: bedrock.position.z + 200 })
  call.target = { ...call.target, nodeId: 'model' }
  const line = doc.edges.e_agent_to_pull_request
  const from = doc.nodes[line.source.nodeId]
  const onward = line.target.nodeId
  doc.nodes.held = createNode({ concept: waitingPlace, layerId: from.layerId, id: 'held', x: from.position.x + 100, z: from.position.z + 150 })
  line.target = { ...line.target, nodeId: 'held' }
  doc.edges.onward = createEdge({ id: 'onward', source: 'held', target: onward })
  return doc
}

describe('a run with AWS shapes in it', () => {
  it('goes as it goes with the concepts they are like, to every figure, and the load ends as it did', () => {
    const plain = ticketToPullRequest()
    const aws = changedExample('aws-nova-pro', 'aws-simple-queue-service')
    const own = changedExample('llm-inference', 'queue')
    // The call to AWS Nova Pro is a call, and AWS SQS stands on the line.
    expect(defaultLinkRole(aws, aws.edges.e_llm_gateway_to_bedrock)).toBe('call')
    expect(defaultLinkRole(aws, aws.edges.e_agent_to_pull_request)).toBe('flow')
    expect(defaultLinkRole(aws, aws.edges.onward)).toBe('flow')
    const scenarios = factoryOf(plain).scenarios
    expect(scenarios.length).toBeGreaterThan(0)
    for (const scenario of scenarios) {
      const runOf = (doc: ArchDocument) => {
        const graph = readFactory(doc)
        const run = simulate(graph, scenario)
        return { run, totals: totalsOf(run, graph) }
      }
      const withAws = runOf(aws)
      expect(withAws.totals, scenario.name).toEqual(runOf(own).totals)
      // The model was called: work was done at AWS Nova Pro.
      expect(withAws.run.spans.some((span) => span.at === 'model' && span.kind === 'work'), scenario.name).toBe(true)
      if (scenario.load === 'stream') {
        // The same work is started and the same work ends as before the two shapes were drawn.
        const before = runOf(plain).totals
        expect([withAws.totals.started, withAws.totals.done, withAws.totals.failed, withAws.totals.open], scenario.name).toEqual([before.started, before.done, before.failed, before.open])
      }
    }
  })

  /**
   * A told scenario names its connectors (ai-factory-core.md 3.4: "The steps are forced choices along the diagram's
   * own connectors"). A waiting place drawn onto one of them leaves the story behind until the story is told
   * through it: T5, "A step that starts anywhere else the work has not reached is skipped and reported", and T6,
   * "Where the steps end, the journey ends."
   */
  it('stops the told lead at AWS SQS until the story is told through it, and then ends with the figures it had', () => {
    const plain = ticketToPullRequest()
    const lead = (doc: ArchDocument, scenario: Scenario) => {
      const graph = readFactory(doc)
      const run = simulate(graph, scenario, { part: 'lead' })
      const { leadTime, cost, tokens, done, failed, open } = totalsOf(run, graph)
      return {
        figures: [leadTime?.typical, cost, tokens, done, failed, open],
        // Work that a waiting place hands straight on leaves no span there: the count of what arrived says it came by.
        atTheWaitingPlace: run.stations.held?.arrived ?? 0,
        cannotHappen: checkScenario(graph, scenario).filter((problem) => problem.code === 'stepCannotHappen').length,
      }
    }
    for (const scenario of factoryOf(plain).scenarios.filter((one) => one.steps.length > 0)) {
      const before = lead(plain, scenario)
      expect(before.cannotHappen, scenario.name).toBe(0)
      /** The story with one step more after every step that travels the line: along the connector that leaves the waiting place. */
      const through: Scenario = {
        ...scenario,
        steps: scenario.steps.flatMap((step) => (step.hops.some((hop) => hop.edge === 'e_agent_to_pull_request') ? [step, { id: `${step.id}_on`, hops: [{ edge: 'onward' }], say: '' }] : [step])),
      }
      expect(through.steps.length, scenario.name).toBeGreaterThan(scenario.steps.length)
      const answers = ['aws-simple-queue-service', 'queue'].map((waitingPlace) => {
        const doc = changedExample('aws-nova-pro', waitingPlace)
        return { left: lead(doc, scenario), told: lead(doc, through) }
      })
      // AWS SQS is the catalogue's Queue here too, to every figure.
      expect(answers[0], scenario.name).toEqual(answers[1])
      const [{ left, told }] = answers
      // Left behind: the steps after the line start where the work never gets to, and are said.
      expect(left.cannotHappen, scenario.name).toBeGreaterThan(0)
      expect(left.figures[0], scenario.name).toBeLessThan(before.figures[0] ?? 0)
      // Told through it: the work stands at AWS SQS, goes on, and the run ends as it did.
      expect(told.cannotHappen, scenario.name).toBe(0)
      expect(told.atTheWaitingPlace, scenario.name).toBeGreaterThan(0)
      expect(told.figures, scenario.name).toEqual(before.figures)
    }
  })
})
