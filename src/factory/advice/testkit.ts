import { createDocument, createEdge, createLayer, createNode } from '../../model/defaults'
import type { NewEdgeInput } from '../../model/defaults'
import { edgeLookForRole } from '../../model/factory'
import type { ArchDocument, EdgeFactory, ID, LinkRole, NodeItem } from '../../model/types'

/**
 * A small factory with the gaps of walk 1 (docs/design/ai-factory-build.md, section 2), for the tests of the
 * advice and of the Build view and for their checkers. Not for the app's own code.
 */

/** Columns are 240 apart, as in the examples: room for the widest picture and the name under it. */
const PITCH = 240
/** The second row of the delivery line is this far south of the first: the next row in reading order. */
const ROW = 200

/**
 * The document: work goes by hand-offs from Chat message to Coding agent, Pull request, Unit tests, Evals,
 * Deploy pipeline and Production. Made of concept shapes with nothing stored about a run on any shape, so
 * every number is the usual one. The same ids every time.
 *
 * What it lacks, on purpose:
 * - nothing judges the work on the way from Chat message to Production: Unit tests and Evals are checks
 *   worked by code, not reviews;
 * - Unit tests and Evals can end as failed, and failed work has no way on;
 * - Product starts requests and is joined to Chat message by a relation only;
 * - Coding agent writes RAG DB (a call that carries `memory`) and nothing reads it;
 * - Monitoring and Feature flag are joined to nothing.
 *
 * Two layers. "Agents", above: Coding agent and RAG DB (`coder`, `rag`). "Delivery", on the ground: Chat
 * message, Pull request and Production on a northern row (`chat`, `pr`, `prod`); Product, Unit tests, Evals,
 * Deploy pipeline, Feature flag and Monitoring on a row 200 to the south of it (`product`, `unit`, `evals`,
 * `deploy`, `flag`, `monitoring`). So in reading order Production comes before Unit tests and Evals, as the
 * walk lists what to fix, and Chat message before Product, so that is where one piece of work starts.
 * Connectors: `product-chat` (the relation), `chat-coder`, `coder-pr`, `pr-unit`, `unit-evals`, `evals-deploy`,
 * `deploy-prod` (the hand-offs), `coder-rag` (the call).
 */
export function gapsDoc(): ArchDocument {
  const doc = createDocument('A factory with gaps')
  doc.id = 'gaps'
  const delivery = createLayer('Delivery', 0, 'delivery')
  const agents = createLayer('Agents', 1, 'agents')
  // Bottom to top: the agents stand above the delivery line.
  doc.layers = [delivery, agents]
  doc.groundLayerId = delivery.id
  const theme = doc.settings.shapeTheme

  const shape = (id: ID, concept: string, layerId: ID, column: number, z: number, label?: string): void => {
    doc.nodes[id] = createNode({ id, concept, layerId, theme, x: (column - 3) * PITCH, z, ...(label === undefined ? {} : { label }) })
  }
  // Each layer is a band from north to south, so nothing covers anything else when the 2D view lays them over each other.
  // As in the example "AI software factory": an agent that spins up for one task, named for what it does.
  shape('coder', 'ephemeral-agent', agents.id, 1, -PITCH, 'Coding agent')
  shape('rag', 'rag-db', agents.id, 2, -PITCH)
  shape('chat', 'chat-message', delivery.id, 0, 0)
  shape('pr', 'pull-request', delivery.id, 2, 0)
  shape('prod', 'production', delivery.id, 6, 0)
  // Product stands after Chat message in the engine's order of reading, so one piece of work starts at Chat message.
  shape('product', 'product-person', delivery.id, -1, ROW)
  shape('unit', 'unit-tests', delivery.id, 3, ROW)
  shape('evals', 'evals', delivery.id, 4, ROW)
  shape('deploy', 'cd-pipeline', delivery.id, 5, ROW)
  shape('flag', 'feature-flag', delivery.id, 6, ROW)
  shape('monitoring', 'monitoring', delivery.id, 7, ROW)

  // No connector touches the south side of a shape, where its name may hang, and each is drawn as what it is
  // in a run, the way the connect tool draws it.
  const connect = (source: ID, target: ID, role: LinkRole, more: Partial<NewEdgeInput> & { factory?: Partial<EdgeFactory> } = {}): void => {
    const { factory, ...ends } = more
    const id = `${source}-${target}`
    const edge = createEdge({
      id,
      source,
      target,
      sourceSide: 'e',
      targetSide: 'w',
      style: edgeLookForRole(role),
      ...(role === 'link' ? { flow: { enabled: false } } : {}),
      ...ends,
    })
    edge.factory = { role, ...factory }
    doc.edges[id] = edge
  }
  connect('product', 'chat', 'link')
  // Up from Chat message and into the agent from the west.
  connect('chat', 'coder', 'flow', { sourceSide: 'n' })
  connect('coder', 'rag', 'call', { factory: { carries: 'memory' } })
  // Below the call on the same side, then down the street between two columns to the delivery line.
  connect('coder', 'pr', 'flow', { sourceOffset: 0.6 })
  connect('pr', 'unit', 'flow')
  connect('unit', 'evals', 'flow')
  connect('evals', 'deploy', 'flow')
  connect('deploy', 'prod', 'flow')
  return doc
}

/**
 * "A line to finish" (docs/design/ai-factory-spec.md, 7.4, H), as the table has it: a ticket line with three
 * things left to fix, for the tests of the advice and of the Build view until the example itself is drawn to
 * the end, and beside it afterwards. Concept shapes on one layer, west to east; every connector's role is
 * stored, `on` on the three that wait for an outcome and `times: 8` on the call to the gateway; nothing is
 * stored about a run on any shape. The same ids every time, the ones the example uses.
 *
 * The line, in one row: New ticket, Coding agent, Pull request, CI pipeline, Reviewer, Main branch, Staging,
 * Production (`n_new_ticket`, `n_agent`, `n_pull_request`, `n_ci`, `n_reviewer`, `n_main`, `n_staging`,
 * `n_production`). A row to the south, what the agent uses: Cloud computers, LLM gateway, AWS Bedrock
 * (`n_computers`, `n_llm_gateway`, `n_bedrock`). Connectors are `e_<from>_to_<to>`.
 *
 * What it lacks, on purpose: nothing takes what CI pipeline fails; nothing limits the laps between Coding
 * agent and Reviewer; nothing leads to Staging.
 */
export function lineToFinishDoc(): ArchDocument {
  const doc = createDocument('A line to finish')
  doc.id = 'line-to-finish'
  const line = createLayer('The line', 0, 'line')
  doc.layers = [line]
  doc.groundLayerId = line.id
  const theme = doc.settings.shapeTheme

  const shape = (key: string, concept: string, column: number, row: number, label?: string): void => {
    const id = `n_${key}`
    doc.nodes[id] = createNode({ id, concept, layerId: line.id, theme, x: (column - 3.5) * PITCH, z: row * PITCH, ...(label === undefined ? {} : { label }) })
  }
  shape('new_ticket', 'new-ticket', 0, 0)
  shape('agent', 'ephemeral-agent', 1, 0, 'Coding agent')
  shape('pull_request', 'pull-request', 2, 0)
  shape('ci', 'ci-pipeline', 3, 0)
  shape('reviewer', 'reviewer', 4, 0)
  shape('main', 'source-control', 5, 0, 'Main branch')
  shape('staging', 'staging', 6, 0)
  shape('production', 'production', 7, 0)
  shape('computers', 'computer', 1, 1, 'Cloud computers')
  shape('llm_gateway', 'llm-gateway', 2, 1)
  shape('bedrock', 'bedrock', 3, 1)

  const connect = (from: string, to: string, role: LinkRole, more: Partial<NewEdgeInput> & { factory?: Partial<EdgeFactory> } = {}): void => {
    const { factory, ...ends } = more
    const id = `e_${from}_to_${to}`
    const edge = createEdge({
      id,
      source: `n_${from}`,
      target: `n_${to}`,
      sourceSide: 'e',
      targetSide: 'w',
      style: edgeLookForRole(role),
      // Nothing travels along a use in Basic: no packet goes to a computer.
      ...(role === 'uses' || role === 'link' ? { flow: { enabled: false } } : {}),
      ...(factory?.on ? { label: factory.on } : {}),
      ...ends,
    })
    edge.factory = { role, ...factory }
    doc.edges[id] = edge
  }
  connect('new_ticket', 'agent', 'flow')
  connect('agent', 'pull_request', 'flow')
  connect('agent', 'llm_gateway', 'call', { sourceSide: 's', targetSide: 'n', factory: { times: 8 } })
  connect('agent', 'computers', 'uses', { sourceSide: 's', targetSide: 'n', sourceOffset: -0.6 })
  connect('pull_request', 'ci', 'flow')
  // Only what passes goes on: nothing takes what failed.
  connect('ci', 'reviewer', 'flow', { factory: { on: 'passed' } })
  connect('reviewer', 'main', 'flow', { factory: { on: 'approved' } })
  // The way back, north of the line. Nothing limits the laps.
  connect('reviewer', 'agent', 'flow', { sourceSide: 'n', targetSide: 'n', factory: { on: 'changed' } })
  // Nothing leads to Staging.
  connect('staging', 'production', 'flow')
  connect('llm_gateway', 'bedrock', 'call')
  return doc
}

/** The shape of the open diagram with that name, said on one line. Throws when there is none. */
export function shapeNamed(doc: ArchDocument, label: string): NodeItem {
  const wanted = label.replace(/\s+/g, ' ').trim()
  for (const node of Object.values(doc.nodes)) {
    if (node.label.replace(/\s+/g, ' ').trim() === wanted) return node
  }
  throw new Error(`No shape of the open diagram is named "${wanted}".`)
}
