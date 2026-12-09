import { markKey } from '../model/formatMarks'
import { traceWordsRead, traceWordWritten } from '../model/traceWords'
import type { ArchDocument } from '../model/types'
import { own, recordOfFlat, recordOfOtlp, ATTRIBUTES, SPAN_FIELDS, STATUS_FIELDS } from './fields'
import type { AttributeKey, SpanRecord } from './fields'
import { boundMap, route } from './route'
import type { BoundMap } from './route'
import { seenOfSpan } from './seen'
import type { Names } from './seen'
import { CLIENTS_CALL, CLIENT_NOT_TRACED, partOf } from './words'

/**
 * A RECORDED STREAM, STAMPED BY THE BINDINGS before the trace reader reads it (docs/live-aws.md, "The rule"). The
 * stream is OpenTelemetry's JSON as that reader already reads it. Every span is routed by the one rule, and each
 * routed one gets the trace's own word for its shape, `superglass.shape`: the reader's third rule places it, AFTER a
 * person's own choice and AFTER a name the drawing keeps in "Trace names". A span that is a CALL stands on the
 * shape it calls, so the caller's wait is the time on that connector. NO SPAN IS RENAMED.
 *
 * ONE reader of spans (the trace reader's), ONE rule of bindings (this folder's).
 */

/** The trace reader's own word for a span's shape: a station's id. */
const SHAPE = traceWordWritten('shape')
/** Why a span stands where it does, where that needs saying: a sentence of words.ts. */
const WHY = traceWordWritten('why')
/** On the one span that is ever added: the client's call. */
const ADDED = traceWordWritten('added')
/** The word of a span that several shapes claim alike: it stands on none. */
export const NO_SHAPE = traceWordWritten('noShape')

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/** The values of a text: one for the whole, or one a line. Null for a text that is neither. */
function valuesOf(text: string): { values: unknown[]; lines: boolean } | null {
  try {
    return { values: [JSON.parse(text)], lines: false }
  } catch {
    const values: unknown[] = []
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      try {
        values.push(JSON.parse(line))
      } catch {
        return null
      }
    }
    return values.length > 0 ? { values, lines: true } : null
  }
}

/**
 * What a connection resolved, as a file carries it under the key of that mark beside `resourceSpans`, where the
 * trace reader looks at nothing: from a key to more keys of the same thing.
 */
function namesOf(file: unknown): Names {
  const names = new Map<string, string[]>()
  const key = markKey('resolved', file)
  const written = key === undefined ? undefined : own(own(file, key), 'names')
  if (!isObject(written)) return names
  for (const key of Object.keys(written)) names.set(key.toLowerCase(), listOf(written[key]).filter((name) => typeof name === 'string'))
  return names
}

const hasAttribute = (span: Json, key: string): boolean => listOf(span.attributes).some((entry) => own(entry, 'key') === key) || own(span.attributes, key) !== undefined

/** Writes attributes on a span, in the form its own are in. */
function write(span: Json, said: Readonly<Record<string, string | boolean>>): void {
  if (isObject(span.attributes)) Object.assign(span.attributes, said)
  else span.attributes = [...listOf(span.attributes), ...Object.entries(said).map(([key, value]) => ({ key, value: typeof value === 'string' ? { stringValue: value } : { boolValue: value } }))]
}

/** An id made from another by one fixed rule: every hexadecimal digit turned into the one that makes fifteen with it. */
const besideId = (id: string): string => id.replace(/[0-9a-f]/gi, (digit) => (15 - parseInt(digit, 16)).toString(16))

/** What a stamp gave: the text, and each sentence it wrote with how often. */
interface Stamped {
  text: string
  words: Map<string, number>
}

function stamp(text: string, doc: ArchDocument): Stamped {
  const unchanged: Stamped = { text, words: new Map() }
  // A text that holds no span of this form, and a drawing with nothing bound: as it came, with nothing parsed.
  if (!text.includes('resourceSpans')) return unchanged
  const map = boundMap(doc)
  if (map.stations.size === 0) return unchanged
  const read = valuesOf(text)
  if (read === null) return unchanged

  const words = new Map<string, number>()
  let stamped = 0
  const mark = (span: Json, shape: string, why?: string): void => {
    write(span, why === undefined ? { [SHAPE]: shape } : { [SHAPE]: shape, [WHY]: why })
    if (why !== undefined) words.set(why, (words.get(why) ?? 0) + 1)
    stamped++
  }
  for (const file of read.values) {
    const names = namesOf(file)
    const groups = listOf(own(file, 'resourceSpans')).flatMap((resource) => listOf(own(resource, 'scopeSpans')).map((scope) => ({ resource: own(resource, 'resource'), spans: own(scope, 'spans') })))
    const ids = new Set(groups.flatMap(({ spans }) => listOf(spans).map((span) => `${String(own(span, 'traceId'))}/${String(own(span, 'spanId'))}`)))
    for (const { resource, spans } of groups) {
      if (!Array.isArray(spans)) continue
      const added: Json[] = []
      for (const span of spans) {
        // A span that says its own shape keeps the file's word.
        if (!isObject(span) || traceWordsRead('shape').some((key) => hasAttribute(span, key))) continue
        const routed = route(seenOfSpan(recordOfOtlp(span, resource), names), map)
        if (routed.to === 'shape') mark(span, stationOf(map, routed.shape), routed.how === 'part' ? partOf(map.labels.get(routed.shape) ?? '') : undefined)
        else if (routed.to === 'off' && routed.why !== undefined) mark(span, NO_SHAPE, routed.why)
        else if (routed.to === 'hop') {
          // A call stands on the shape it calls. The client's call is the one span that is added: above the first.
          mark(span, stationOf(map, routed.target))
          const above = clientsCall(span, ids)
          if (routed.how !== 'client' || above === null) continue
          span.parentSpanId = above.spanId
          mark(above, stationOf(map, routed.from), CLIENT_NOT_TRACED)
          added.push(above)
        }
      }
      spans.push(...added)
    }
  }
  if (stamped === 0) return unchanged
  return { text: read.lines ? read.values.map((value) => JSON.stringify(value)).join('\n') : JSON.stringify(read.values[0]), words }
}

const stationOf = (map: BoundMap, shape: string): string => map.stations.get(shape) ?? shape

/**
 * THE ONE SPAN THAT IS EVER ADDED: the client's call, above a request's first span. The same trace, the same two
 * times and the same end (a request that failed answered its caller so, and the piece of work says it), an id
 * made from the first span's, and a name that says it was read and not written. Null where the id cannot be made
 * or is another span's.
 */
function clientsCall(first: Json, ids: ReadonlySet<string>): (Json & { spanId: string }) | null {
  const firstId = typeof first.spanId === 'string' ? first.spanId : ''
  const spanId = besideId(firstId)
  if (spanId === firstId || ids.has(`${String(first.traceId)}/${spanId}`)) return null
  return { traceId: first.traceId, spanId, parentSpanId: '', name: CLIENTS_CALL, kind: first.kind, startTimeUnixNano: first.startTimeUnixNano, endTimeUnixNano: first.endTimeUnixNano, ...statusOf(first), attributes: [{ key: ADDED, value: { boolValue: true } }] }
}

/** A span's status as the two things that are read of it: nothing else it holds is copied. None where it says none. */
function statusOf(span: Json): Json {
  const status = span.status
  if (!isObject(status)) return {}
  return { status: { [STATUS_FIELDS.code[0]]: own(status, STATUS_FIELDS.code[0]), [STATUS_FIELDS.message[0]]: own(status, STATUS_FIELDS.message[0]) } }
}

/**
 * The text of a recorded stream with every span that a binding routes stamped with its shape. A text with no
 * bound span, a text that is not OpenTelemetry's JSON, and any text on a drawing with nothing bound, is answered
 * byte for byte as it came.
 */
export function stampedOtlp(text: string, doc: ArchDocument): string {
  return stamp(text, doc).text
}

/** The sentences a stamp gave, each with how often: a part of a whole, the client's call, a clash. Sorted. */
export function stampWords(text: string, doc: ArchDocument): Array<{ say: string; count: number }> {
  return [...stamp(text, doc).words].map(([say, count]) => ({ say, count })).sort((a, b) => (a.say < b.say ? -1 : 1))
}

/** A span of OpenTelemetry's JSON that says what a record holds, and nothing a record does not. */
function otlpSpan(record: SpanRecord): Json {
  const attributes = (Object.keys(ATTRIBUTES) as AttributeKey[]).filter((key) => key !== 'service' && record.attributes[key] !== '')
  return {
    [SPAN_FIELDS.trace[0]]: record.trace,
    [SPAN_FIELDS.span[0]]: record.span,
    [SPAN_FIELDS.parent[0]]: record.parent,
    [SPAN_FIELDS.name[0]]: record.name,
    [SPAN_FIELDS.kind[0]]: record.kind,
    [SPAN_FIELDS.start[0]]: record.start,
    [SPAN_FIELDS.end[0]]: record.end,
    attributes: attributes.map((key) => ({ key: ATTRIBUTES[key][0], value: { stringValue: record.attributes[key] } })),
    ...(record.status === '' ? {} : { status: { [STATUS_FIELDS.code[0]]: /^[0-9]+$/.test(record.status) ? Number(record.status) : record.status, [STATUS_FIELDS.message[0]]: record.message } }),
  }
}

/**
 * The flat lines of CloudWatch's `aws/spans` (one span a line) as OpenTelemetry's JSON, which the trace reader
 * reads. ONLY THE NAMES OF `fields.ts` COME OVER: what else a line holds is not copied. A line that is no JSON
 * is left out.
 */
export function otlpOfFlat(lines: string): string {
  const resourceSpans: unknown[] = []
  for (const line of lines.split('\n')) {
    let record: SpanRecord
    try {
      record = recordOfFlat(JSON.parse(line))
    } catch {
      continue
    }
    const service = record.attributes.service
    resourceSpans.push({ resource: { attributes: service === '' ? [] : [{ key: ATTRIBUTES.service[0], value: { stringValue: service } }] }, scopeSpans: [{ spans: [otlpSpan(record)] }] })
  }
  return JSON.stringify({ resourceSpans })
}
