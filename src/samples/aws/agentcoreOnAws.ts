import { DEMO_STACK, STANDS_FOR_FACT } from '../../aws'
import type { ArchDocument } from '../../model/types'
import { linkSpec, orbitPose, startDiagram } from '../builder'
import { call, columns, handOff } from '../factory/kit'
import { background, layerTint } from '../palette'

/**
 * An AgentCore agent with a gateway, on AWS (docs/live-aws.md): the drawing of one request as AWS records it. A
 * client calls an agent on AgentCore Runtime; the agent calls an API on API Gateway, then an AgentCore gateway,
 * which calls a tool behind it.
 *
 * Three layers, three bands from north to south:
 *
 *   Who calls              the client
 *   The agent              the agent runtime
 *   What the agent calls   the orders API, the tools gateway, the orders tool
 *
 * EVERY SHAPE SAYS WHAT IT STANDS FOR in an account, in the fact "Stands for", in the forms that hold no account
 * and no region: a stack's logical id, a tool's name, the caller. So a recorded request of that stack
 * (`docs/live-aws/recorded-request.json`) is placed by the bindings alone, with no table of names.
 *
 * The gateway has a second tool, `refunds`, that is left out on purpose: what has no shape of its own is shown
 * on its whole, the gateway.
 */

/**
 * Five columns: the client alone stands on the first, so that the corner under it is empty (the legend of the
 * lenses stands over the stage's south-west corner).
 */
const [C0, C1, C2, C3, C4] = columns(5)
const Z = { callers: -240, agent: 0, calls: 240 } as const

/** The stack the example's shapes stand for: the one the template of the same name makes. */
const STACK = DEMO_STACK

const standsFor = (binding: string) => ({ facts: { [STANDS_FOR_FACT]: binding } })

export function agentcoreOnAws(theme?: string): ArchDocument {
  const d = startDiagram('AgentCore agent with a gateway (AWS)', { background: background('blueprint'), shapeTheme: theme })

  d.layer('calls', { name: 'What the agent calls', color: layerTint('violet') })
  d.layer('agent', { name: 'The agent', color: layerTint('green'), ground: true })
  d.layer('callers', { name: 'Who calls', color: layerTint('orange') })

  d.shape('callers', 'client', { concept: 'user', label: 'Client', at: [C0, Z.callers], factory: standsFor('client') })
  d.shape('agent', 'runtime', { concept: 'aws-bedrock-agentcore-runtime', label: 'Agent runtime', at: [C2, Z.agent], factory: standsFor(`stack:${STACK}/AgentRuntime`) })
  d.shape('calls', 'api', { concept: 'aws-api-gateway', label: 'Orders API', at: [C1, Z.calls], factory: standsFor(`stack:${STACK}/OrdersApi`) })
  d.shape('calls', 'gateway', { concept: 'aws-bedrock-agentcore-gateway', label: 'Tools gateway', at: [C3, Z.calls], factory: standsFor(`stack:${STACK}/ToolsGateway`) })
  d.shape('calls', 'tool', { concept: 'aws-lambda', label: 'Orders tool', at: [C4, Z.calls], factory: standsFor('tool:orders') })

  d.link('client', 'runtime', linkSpec(handOff, { from: 'e', to: 'n', via: [[C2, Z.callers]] }))
  d.link('runtime', 'api', linkSpec(call, { from: 'w', to: 'n', via: [[C1, Z.agent]] }))
  d.link('runtime', 'gateway', linkSpec(call, { from: 'e', to: 'n', via: [[C3, Z.agent]] }))
  d.link('gateway', 'tool', linkSpec(call, { from: 'e', to: 'w' }))

  d.scenario('request', {
    name: 'One request for an order',
    about: 'A client asks the agent where an order is: the agent reads the order from the API and asks a tool behind the gateway.',
    starts: [{ at: 'client', label: 'Where is order 1042?' }],
    steps: [
      { hop: 'client_to_runtime', title: 'A client calls', say: 'A client calls the agent on AgentCore Runtime.' },
      { hop: 'runtime_to_api', title: 'Read the order', say: 'The agent reads the order from the orders API.' },
      { hop: 'runtime_to_gateway', title: 'Ask for a tool', say: 'The agent asks the tools gateway for a tool.' },
      { hop: 'gateway_to_tool', title: 'The tool answers', say: 'The gateway calls the orders tool and hands its answer back.' },
    ],
  })

  d.view('overview', 'Overview', orbitPose([240, 60, 280], 24, 34, 2300))

  return d.build()
}
