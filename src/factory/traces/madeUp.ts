import { traceWordWritten } from '../../model/traceWords'

/**
 * The one trace that ships (docs/traces.md): MADE UP, so that the door can be tried without a file of one's own.
 * No system wrote it. It says so of itself (`superglass.made_up` on every resource), its model is no real model, its
 * ids are numbers in a row, its times and counts are invented.
 *
 * It is one run of the example "Ticket to merged pull request" as agents would write it in OpenTelemetry's JSON (OTLP):
 * "Coding agent" and "Reviewer agent" land by their names; the gateway's spans land on "LLM gateway" by their
 * service's name and the model calls on "Bedrock" by who serves them (two guesses, shown once); the tool
 * `run_tests` has no shape and asks; tokens are in it and cost is not. Between the two agents the code host and
 * the CI system each write one span, named as their shapes are ("Pull request", "CI pipeline"): the run goes the
 * way the example draws it, along its connectors, so that the first run a person sees asks about one name and
 * says nothing against a drawing that has no fault.
 */

/** What one span of the table is: who wrote it, its name, the span over it (a place in the table, -1 for none), when, and what it says. */
interface Row {
  service: string
  name: string
  parent: number
  from: number
  to: number
  says: Record<string, string | number>
}

const MODEL = 'made-up-model-1'
const chat = (input: number, output: number): Row['says'] => ({
  'gen_ai.operation.name': 'chat',
  'gen_ai.request.model': MODEL,
  'gen_ai.provider.name': 'aws.bedrock',
  'gen_ai.usage.input_tokens': input,
  'gen_ai.usage.output_tokens': output,
})
const tool = (name: string): Row['says'] => ({ 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': name })
const agent = (name: string, more: Row['says'] = {}): Row['says'] => ({ 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.name': name, ...more })
const post: Row['says'] = { 'http.request.method': 'POST', 'http.route': '/v1/messages' }

/** The run, in seconds from its start. */
const TABLE: readonly Row[] = [
  { service: 'coding-agent', name: 'invoke_agent Coding agent', parent: -1, from: 0, to: 96, says: agent('Coding agent') },
  { service: 'llm-gateway', name: 'POST /v1/messages', parent: 0, from: 0.4, to: 8.2, says: post },
  { service: 'llm-gateway', name: `chat ${MODEL}`, parent: 1, from: 0.5, to: 8.1, says: chat(2400, 310) },
  { service: 'coding-agent', name: 'execute_tool run_tests', parent: 0, from: 8.6, to: 41, says: tool('run_tests') },
  { service: 'llm-gateway', name: 'POST /v1/messages', parent: 0, from: 41.5, to: 55, says: post },
  { service: 'llm-gateway', name: `chat ${MODEL}`, parent: 4, from: 41.6, to: 54.9, says: chat(3900, 620) },
  { service: 'coding-agent', name: 'execute_tool run_tests', parent: 0, from: 55.4, to: 83, says: tool('run_tests') },
  { service: 'llm-gateway', name: 'POST /v1/messages', parent: 0, from: 83.5, to: 95.5, says: post },
  { service: 'llm-gateway', name: `chat ${MODEL}`, parent: 7, from: 83.6, to: 95.4, says: chat(4600, 280) },
  // The pull request and its checks, between the two agents: each lands by its name.
  { service: 'code-host', name: 'Pull request', parent: -1, from: 96.5, to: 98, says: {} },
  { service: 'ci', name: 'CI pipeline', parent: -1, from: 98.5, to: 236, says: {} },
  // The reviewer agent says its own count of tokens: no span under it carries any.
  { service: 'reviewer-agent', name: 'invoke_agent Reviewer agent', parent: -1, from: 240, to: 262, says: agent('Reviewer agent', { 'gen_ai.usage.input_tokens': 5200, 'gen_ai.usage.output_tokens': 410 }) },
]

/** The moment the run is dated: Saturday 21 November 2026, 14:02 UTC, as every made-up sample of this folder is. */
const STARTED = Date.UTC(2026, 10, 21, 14, 2, 0)
const TRACE_ID = '0000000000000000000000000a3c3d01'

const spanId = (at: number): string => (at + 1).toString(16).padStart(16, '0')
const nanos = (seconds: number): string => String(BigInt(STARTED) * 1_000_000n + BigInt(Math.round(seconds * 1000)) * 1_000_000n)
const value = (said: string | number | boolean): Record<string, unknown> =>
  typeof said === 'number' ? { intValue: String(said) } : typeof said === 'boolean' ? { boolValue: said } : { stringValue: said }

/** The made-up trace: the name of its file and its text. */
export function madeUpTrace(): { name: string; text: string } {
  const services: string[] = []
  for (const row of TABLE) if (!services.includes(row.service)) services.push(row.service)
  const resourceSpans = services.map((service) => ({
    resource: {
      attributes: [
        { key: 'service.name', value: value(service) },
        { key: traceWordWritten('madeUp'), value: value(true) },
      ],
    },
    scopeSpans: [
      {
        scope: { name: traceWordWritten('scope') },
        spans: TABLE.flatMap((row, at) =>
          row.service !== service
            ? []
            : [
                {
                  traceId: TRACE_ID,
                  spanId: spanId(at),
                  parentSpanId: row.parent === -1 ? '' : spanId(row.parent),
                  name: row.name,
                  kind: row.name.startsWith('POST') ? 2 : row.name.startsWith('chat') ? 3 : 1,
                  startTimeUnixNano: nanos(row.from),
                  endTimeUnixNano: nanos(row.to),
                  attributes: Object.entries(row.says).map(([key, said]) => ({ key, value: value(said) })),
                  status: {},
                },
              ],
        ),
      },
    ],
  }))
  return { name: 'made-up-run.otlp.json', text: JSON.stringify({ resourceSpans }, null, 1) }
}
