import { traceWordWritten } from '../../model/traceWords'
import { DEMO_STACK, MADE_UP } from '../words'

/**
 * A WORKED EXAMPLE AS A RECORDED STREAM (docs/live-aws.md, "The demo with no account"): an AgentCore agent
 * that is called by a client, calls an API on API Gateway, then an AgentCore gateway and a tool behind it.
 * MADE UP: no real AWS account wrote it. Which of its names AWS documents and which are not confirmed is
 * `fields.ts`'s to say, name by name.
 *
 * Two requests are the recorded file (`docs/live-aws/recorded-request.json`, held equal to this by a test). The
 * first goes well: the API answers in 0.4 s (called through an endpoint tied to it: the host has the `-vpce-`
 * form), the gateway calls two tools, `orders` and `refunds`. The second fails at the `orders` tool, and the
 * runtime's own span of that request fails with the tool's words: so the piece of work says that it failed, and
 * not only one call inside it. (NOT CONFIRMED: that a runtime's span fails when its agent gives up.)
 *
 * What AWS does not trace is not here either: NO SPAN OF A CLIENT (a WebSocket's messages are not traced: the
 * call is the runtime's one span), and no span of the API itself (tracing is off on its stage: it is seen only
 * from the caller).
 */

const ACCOUNT = '111122223333'
const REGION = 'eu-west-1'
const AGENT = 'support_agent'
const RUNTIME_ID = `${AGENT}-AbC123xYz0`
const RUNTIME_ARN = `arn:aws:bedrock-agentcore:${REGION}:${ACCOUNT}:runtime/${RUNTIME_ID}`
const API_ID = 'a1b2c3d4e5'
const API_HOST = `${API_ID}.execute-api.${REGION}.amazonaws.com`
const API_HOST_TIED = `${API_ID}-vpce-0a1b2c3d4e5f67890.execute-api.${REGION}.amazonaws.com`
const GATEWAY_ID = 'tools-gw-x1y2z3a4b5'
const GATEWAY_HOST = `${GATEWAY_ID}.gateway.bedrock-agentcore.${REGION}.amazonaws.com`
const STACK = DEMO_STACK

/** 26 November 2026, 18:00 UTC, in seconds: when the first request begins. */
const BEGAN = 1_795_716_000

const SERVER = 2
const CLIENT = 3

type Said = Readonly<Record<string, string | number | boolean>>

/** One span before it is written in a form: who wrote it, and what it says. */
interface Made {
  resource: Said
  traceId: string
  spanId: string
  parentSpanId: string
  name: string
  kind: number
  startTimeUnixNano: string
  endTimeUnixNano: string
  attributes: Said
  status?: { code: number; message: string }
}

/** The name by which a resource says that no system wrote it. */
const SAYS_MADE_UP = traceWordWritten('madeUp')

/** The three that write spans. */
const WRITERS = {
  // AgentCore Runtime's own span of an invocation.
  runtime: { 'cloud.resource_id': RUNTIME_ARN, [SAYS_MADE_UP]: true },
  // The agent's code, under OpenTelemetry.
  agent: { 'service.name': AGENT, [SAYS_MADE_UP]: true },
  // The gateway's own spans: its tracing is on.
  gateway: { [SAYS_MADE_UP]: true },
} as const satisfies Record<string, Said>

const hex = (value: number, digits: number): string => value.toString(16).padStart(digits, '0')
const nanos = (seconds: number): string => String(BigInt(Math.round(seconds * 1000)) * 1_000_000n)

/** The maker of one request's spans: ids that follow from the request's number, times from when it began. */
function request(number: number, began: number) {
  const traceId = `6f1e2d3c4b5a69788796a5b4c3d2${hex(number, 4)}`
  let made = 0
  return (writer: keyof typeof WRITERS, parent: Made | null, name: string, kind: number, from: number, to: number, attributes: Said, failure?: string): Made => ({
    resource: WRITERS[writer],
    traceId,
    spanId: `${hex(number, 4)}${hex(++made, 12)}`,
    parentSpanId: parent?.spanId ?? '',
    name,
    kind,
    startTimeUnixNano: nanos(began + from),
    endTimeUnixNano: nanos(began + to),
    attributes,
    ...(failure === undefined ? {} : { status: { code: 2, message: failure } }),
  })
}

const invoked: Said = { 'aws.xray.origin': 'AWS::BedrockAgentCore::Runtime' }
const callsApi = (host: string, order: number): Said => ({
  'aws.local.service': AGENT,
  'aws.remote.service': host,
  'server.address': host,
  'url.full': `https://${host}/prod/orders/${order}?expand=lines`,
  'http.response.status_code': 200,
})
const callsGateway: Said = { 'aws.local.service': AGENT, 'aws.remote.service': GATEWAY_HOST, 'http.response.status_code': 200 }
const callsTool = (tool: string): Said => ({ 'aws.xray.origin': 'AWS::BedrockAgentCore::Gateway', 'gateway.id': GATEWAY_ID, 'url.path': 'tools/call', 'gen_ai.tool.name': tool })

/** The first request: 3.1 s in all, the API in 0.4 s, two tools behind the gateway. */
function goesWell(): Made[] {
  const span = request(1, BEGAN)
  const call = span('runtime', null, 'AgentCore.Runtime.Invoke', SERVER, 0, 3.1, invoked)
  const api = span('agent', call, 'GET /orders/{id}', CLIENT, 0.3, 0.7, callsApi(API_HOST_TIED, 1042))
  const mcp = span('agent', call, 'POST /mcp', CLIENT, 0.9, 2.9, callsGateway)
  return [call, api, mcp, span('gateway', mcp, 'tools/call', SERVER, 1, 1.8, callsTool('orders___get_order')), span('gateway', mcp, 'tools/call', SERVER, 1.9, 2.5, callsTool('refunds___list_refunds'))]
}

/** What the tool says when it refuses, and what the request that failed over it says. */
const REFUSED = 'the tool refused order 0'

/** The second request, twenty seconds later: the `orders` tool refuses, and the request fails with it. */
function failsAtTheTool(): Made[] {
  const span = request(2, BEGAN + 20)
  const call = span('runtime', null, 'AgentCore.Runtime.Invoke', SERVER, 0, 1.4, invoked, REFUSED)
  const api = span('agent', call, 'GET /orders/{id}', CLIENT, 0.2, 0.4, callsApi(API_HOST, 0))
  const mcp = span('agent', call, 'POST /mcp', CLIENT, 0.5, 1.3, callsGateway)
  return [call, api, mcp, span('gateway', mcp, 'tools/call', SERVER, 0.6, 1.2, callsTool('orders___get_order'), REFUSED)]
}

type AnyValue = { stringValue: string } | { intValue: number } | { boolValue: boolean }
const valueOf = (value: string | number | boolean): AnyValue => (typeof value === 'string' ? { stringValue: value } : typeof value === 'number' ? { intValue: value } : { boolValue: value })
const listed = (said: Said): Array<{ key: string; value: AnyValue }> => Object.entries(said).map(([key, value]) => ({ key, value: valueOf(value) }))

/** OpenTelemetry's JSON of spans, one entry of `resourceSpans` for each that wrote some, in the order they are met. */
function otlpOf(spans: readonly Made[]) {
  const writers = [...new Set(spans.map((span) => span.resource))]
  return writers.map((resource) => ({
    resource: { attributes: listed(resource) },
    scopeSpans: [{ spans: spans.filter((span) => span.resource === resource).map(({ resource: _writer, attributes, ...span }) => ({ ...span, attributes: listed(attributes) })) }],
  }))
}

/**
 * What a connection resolved, kept where the trace reader looks at nothing: beside `resourceSpans`. The account's
 * last four digits, the region, and from a key of a span to the stack's logical id of the same thing.
 */
const resolved = {
  account: ACCOUNT.slice(-4),
  region: REGION,
  names: {
    [`id:${RUNTIME_ID}`]: [`stack:${STACK}/AgentRuntime`],
    [`service:${AGENT}`]: [`stack:${STACK}/AgentRuntime`],
    [`id:${API_ID}`]: [`stack:${STACK}/OrdersApi`],
    [`id:${GATEWAY_ID}`]: [`stack:${STACK}/ToolsGateway`],
  },
}

const fileOf = (spans: readonly Made[]) => ({ note: `A recorded request of an AgentCore agent with a gateway: ${MADE_UP}.`, resourceSpans: otlpOf(spans), arch3d: resolved })

/** The recorded request: the two requests in one file of OpenTelemetry's JSON. */
export const recordedRequest = fileOf([...goesWell(), ...failsAtTheTool()])

/** The recorded request as the text of its file. */
export const recordedRequestText = `${JSON.stringify(recordedRequest, null, 2)}\n`

/** The first request as the flat lines of CloudWatch's `aws/spans`: one span a line, its attributes plain objects. */
export const firstRequestFlat = goesWell()
  .map(({ resource, ...span }) => JSON.stringify({ ...span, resource: { attributes: resource } }))
  .join('\n')

/**
 * A third request as it arrives while its socket is still open, APART from the recorded file: AWS writes a span
 * down when it ENDS, so the inner spans come first, then more of the same trace, and the request's first span
 * last. Three batches, each a file like the recorded one.
 */
function arrivesInsideOut() {
  const span = request(3, BEGAN + 40)
  const call = span('runtime', null, 'AgentCore.Runtime.Invoke', SERVER, 0, 45, invoked)
  const api = span('agent', call, 'GET /orders/{id}', CLIENT, 0.3, 0.7, callsApi(API_HOST_TIED, 7))
  const mcp = span('agent', call, 'POST /mcp', CLIENT, 12, 13, callsGateway)
  const tool = span('gateway', mcp, 'tools/call', SERVER, 12.1, 12.8, callsTool('orders___get_order'))
  return [[api], [tool, mcp], [call]].map(fileOf)
}
export const socketStillOpen = arrivesInsideOut()
