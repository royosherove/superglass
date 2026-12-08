/**
 * The large made-up samples, made by a function so that no large file is kept in the tree (docs/traces.md).
 * Everything here is MADE UP: no system wrote it. The small samples are files beside this one, in `fixtures/`,
 * which the tests read as text.
 */

/** The moment every sample begins: 2026-11-21T14:02:00.000Z, a Saturday, in nanoseconds since 1970. */
export const SAMPLE_ZERO = 1795269720000000000n
export const SAMPLE_STARTED = '2026-11-21T14:02:00.000Z'

/** One span of a made-up file: its name, when (milliseconds from the sample's 0; `to` absent: it never ended), the span over it (a place in the list), and what it says. */
export interface MadeSpan {
  name: string
  from: number
  to?: number
  parent?: number
  says?: Record<string, string | number>
  status?: { code?: number | string; message?: string }
}

const hex = (value: number, width: number): string => value.toString(16).padStart(width, '0')
export const spanIdOf = (at: number): string => hex(at + 1, 16)
const nanos = (ms: number): string => String(SAMPLE_ZERO + BigInt(Math.round(ms * 1000)) * 1000n)
const valueOf = (said: string | number): Record<string, unknown> => (typeof said === 'number' ? { intValue: String(said) } : { stringValue: said })

export const agentSays = (name: string): Record<string, string | number> => ({ 'gen_ai.operation.name': 'invoke_agent', 'gen_ai.agent.name': name })
export const toolSays = (name: string): Record<string, string | number> => ({ 'gen_ai.operation.name': 'execute_tool', 'gen_ai.tool.name': name })
export const modelSays = (name: string, input?: number, output?: number): Record<string, string | number> => ({
  'gen_ai.operation.name': 'chat',
  'gen_ai.request.model': name,
  'gen_ai.provider.name': 'aws.bedrock',
  ...(input === undefined ? {} : { 'gen_ai.usage.input_tokens': input }),
  ...(output === undefined ? {} : { 'gen_ai.usage.output_tokens': output }),
})

/** The spans as OTLP's objects, of one trace. */
export function spansOf(spans: readonly MadeSpan[], trace = hex(0xa3c3d, 32)): Array<Record<string, unknown>> {
  return spans.map((span, at) => ({
    traceId: trace,
    spanId: spanIdOf(at),
    parentSpanId: span.parent === undefined ? '' : spanIdOf(span.parent),
    name: span.name,
    kind: 1,
    startTimeUnixNano: nanos(span.from),
    ...(span.to === undefined ? {} : { endTimeUnixNano: nanos(span.to) }),
    attributes: Object.entries(span.says ?? {}).map(([key, said]) => ({ key, value: valueOf(said) })),
    status: span.status ?? {},
  }))
}

/** A whole OTLP file of one service: one object, on one line unless `pretty`. */
export function otlpOf(spans: readonly MadeSpan[], opts?: { service?: string; trace?: string; pretty?: boolean }): string {
  const whole = {
    resourceSpans: [
      {
        resource: { attributes: [{ key: 'service.name', value: valueOf(opts?.service ?? 'support-agent') }] },
        scopeSpans: [{ scope: { name: 'example.agent.tracer' }, spans: spansOf(spans, opts?.trace) }],
      },
    ],
  }
  return opts?.pretty ? JSON.stringify(whole, null, 2) : JSON.stringify(whole)
}

/** `broken-one-long-line`: 400 spans on one line with no line end: 1 agent, 200 model calls, 199 tool calls; 4.0 s; 20,000 tokens in, 2,000 out. */
export function oneLongLine(): string {
  const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 4000, says: agentSays('Support agent') }]
  for (let i = 0; i < 399; i++) {
    const from = 10 + i * 10
    spans.push(
      i % 2 === 0
        ? { name: 'chat example-model-1', from, to: from + 8, parent: 0, says: modelSays('example-model-1', 100, 10) }
        : { name: 'execute_tool search_orders', from, to: from + 8, parent: 0, says: toolSays('search_orders') },
    )
  }
  return otlpOf(spans)
}

/**
 * `broken-deep`: `count` spans, each inside the one before (2 ms a span: 400 of them take 0.8 s). The spans under
 * the agent are calls of two tools in turn, so that on a drawing with both each is a call of the one over it.
 * `nested`: the root's first attribute nests so many lists (2,000 in the sample).
 */
export function deepTrace(count: number, nested = 0): string {
  const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: 2 * count, says: agentSays('Support agent') }]
  for (let k = 1; k < count; k++) {
    const tool = k % 2 === 1 ? 'search_orders' : 'send_reply'
    spans.push({ name: `execute_tool ${tool}`, from: k, to: 2 * count - k, parent: k - 1, says: toolSays(tool) })
  }
  const text = otlpOf(spans)
  if (nested === 0) return text
  // The nested value is written as text: no function here recurses so deep either.
  const value = `${'{"arrayValue":{"values":['.repeat(nested)}{"stringValue":"deep"}${']}}'.repeat(nested)}`
  return text.replace('"attributes":[', `"attributes":[{"key":"deep","value":${value}},`)
}

/** A file of `count` spans: an agent and the model calls under it, one after another, 100 tokens in and 10 out each. */
export function manySpans(count: number): string {
  const spans: MadeSpan[] = [{ name: 'invoke_agent Support agent', from: 0, to: count * 10, says: agentSays('Support agent') }]
  for (let i = 1; i < count; i++) spans.push({ name: 'chat example-model-1', from: i * 10, to: i * 10 + 8, parent: 0, says: modelSays('example-model-1', 100, 10) })
  return otlpOf(spans)
}

/**
 * A text of about `characters`: one object a line, as a collector writes, each line a trace of an agent and
 * three model calls. For the one check at the true size, by hand.
 */
export function sizedText(characters: number): string {
  const lines: string[] = []
  let length = 0
  for (let i = 0; length < characters; i++) {
    const from = i * 1000
    const line = otlpOf(
      [
        { name: 'invoke_agent Support agent', from, to: from + 900, says: agentSays('Support agent') },
        { name: 'chat example-model-1', from: from + 10, to: from + 300, parent: 0, says: modelSays('example-model-1', 100, 10) },
        { name: 'execute_tool search_orders', from: from + 310, to: from + 600, parent: 0, says: toolSays('search_orders') },
        { name: 'chat example-model-1', from: from + 610, to: from + 890, parent: 0, says: modelSays('example-model-1', 100, 10) },
      ],
      { trace: hex(i + 1, 32) },
    )
    lines.push(line)
    length += line.length + 1
  }
  return `${lines.join('\n')}\n`
}
