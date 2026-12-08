/**
 * THE ONE TABLE OF FIELD NAMES this feature reads of a span (docs/live-aws.md, "The rule"), each marked:
 * DOCUMENTED in the public repository https://github.com/aws/agent-toolkit-for-aws (with the file and line) or
 * NOT CONFIRMED against a real account.
 *
 * NOTHING ELSE IS READ: not `input.value`, `output.value`, any `gen_ai.*.messages`, any header, and of a URL the
 * host alone. What was said in a request is not among the names looked for.
 */

const TOOLKIT = 'skills/core-skills/aws-observability/references/cloudwatch-omni/query'
const DOCUMENTED_SPAN = `DOCUMENTED ${TOOLKIT}/trace-exploration.md:17-26`
const DOCUMENTED_RESOURCES = `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:28-34`
const NOT_CONFIRMED = 'NOT CONFIRMED'

/** What a span says of itself beside its attributes. */
export const SPAN_FIELDS = {
  trace: ['traceId', DOCUMENTED_SPAN],
  span: ['spanId', DOCUMENTED_SPAN],
  parent: ['parentSpanId', DOCUMENTED_SPAN],
  name: ['name', DOCUMENTED_SPAN],
  kind: ['kind', DOCUMENTED_SPAN],
  start: ['startTimeUnixNano', DOCUMENTED_SPAN],
  end: ['endTimeUnixNano', DOCUMENTED_SPAN],
} as const satisfies Record<string, readonly [name: string, marked: string]>

/** The two things read of a span's `status`. */
export const STATUS_FIELDS = {
  code: ['code', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:129`],
  // The failure's own words, as the trace reader takes them (src/factory/traces/otlp.ts): OpenTelemetry's field.
  message: ['message', NOT_CONFIRMED],
} as const satisfies Record<string, readonly [name: string, marked: string]>

/** The attributes that are read, of the span or of its resource. */
export const ATTRIBUTES = {
  service: ['service.name', DOCUMENTED_RESOURCES],
  local: ['aws.local.service', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:154`],
  remote: ['aws.remote.service', DOCUMENTED_RESOURCES],
  remoteType: ['aws.remote.resource.type', DOCUMENTED_RESOURCES],
  remoteId: ['aws.remote.resource.identifier', DOCUMENTED_RESOURCES],
  origin: ['aws.xray.origin', DOCUMENTED_RESOURCES],
  gateway: ['gateway.id', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:153`],
  httpStatus: ['http.response.status_code', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:131`],
  path: ['url.path', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:150`],
  genTool: ['gen_ai.tool.name', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:39-40`],
  tool: ['tool.name', `DOCUMENTED ${TOOLKIT}/agentcore-resources.md:39-40`],
  resource: ['cloud.resource_id', NOT_CONFIRMED],
  address: ['server.address', NOT_CONFIRMED],
  url: ['url.full', NOT_CONFIRMED],
} as const satisfies Record<string, readonly [name: string, marked: string]>

export type AttributeKey = keyof typeof ATTRIBUTES

/** One span as one plain record: text only, '' where the span does not say. */
export interface SpanRecord {
  trace: string
  span: string
  parent: string
  name: string
  kind: string
  start: string
  end: string
  status: string
  message: string
  attributes: Readonly<Record<AttributeKey, string>>
}

/** An own property of an object a file wrote: nothing is read off a prototype. */
export function own(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined
}

/** A value as text: text, a number, or OpenTelemetry's wrapped value of either. */
function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  const wrapped = own(value, 'stringValue') ?? own(value, 'intValue')
  return typeof wrapped === 'string' || typeof wrapped === 'number' ? String(wrapped) : ''
}

/** A record made by asking for each wanted name, and for no other. */
function recordOf(span: unknown, attribute: (name: string) => unknown): SpanRecord {
  const said = (field: readonly [name: string, marked: string]): string => textOf(own(span, field[0]))
  const status = own(span, 'status')
  const attributes = {} as Record<AttributeKey, string>
  for (const key of Object.keys(ATTRIBUTES) as AttributeKey[]) attributes[key] = textOf(attribute(ATTRIBUTES[key][0]))
  return {
    trace: said(SPAN_FIELDS.trace),
    span: said(SPAN_FIELDS.span),
    parent: said(SPAN_FIELDS.parent),
    name: said(SPAN_FIELDS.name),
    kind: said(SPAN_FIELDS.kind),
    start: said(SPAN_FIELDS.start),
    end: said(SPAN_FIELDS.end),
    status: textOf(own(status, STATUS_FIELDS.code[0])),
    message: textOf(own(status, STATUS_FIELDS.message[0])),
    attributes,
  }
}

/** The value of a name in OpenTelemetry's list of attributes: the list is walked and its keys compared. */
function listed(attributes: unknown, name: string): unknown {
  if (!Array.isArray(attributes)) return undefined
  for (const entry of attributes) if (own(entry, 'key') === name) return own(entry, 'value')
  return undefined
}

/** OpenTelemetry's JSON: the attributes of a span and of its resource are lists of a key and a value. */
export function recordOfOtlp(span: unknown, resource: unknown): SpanRecord {
  return recordOf(span, (name) => listed(own(span, 'attributes'), name) ?? listed(own(resource, 'attributes'), name))
}

/**
 * The flat line of CloudWatch's `aws/spans`: the same names, with `attributes` and `resource.attributes` as plain
 * objects. That a raw line of that log group is this JSON is not confirmed.
 */
export function recordOfFlat(line: unknown): SpanRecord {
  return recordOf(line, (name) => own(own(line, 'attributes'), name) ?? own(own(own(line, 'resource'), 'attributes'), name))
}
