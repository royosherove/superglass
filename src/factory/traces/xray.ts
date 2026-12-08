import type { TraceLimits } from './limits'
import { cutMark, cutTo, foldName, isObject, keepName, oneLine, own } from './names'
import { idOf, settle } from './otlp'
import type { OtlpRead, Pending } from './otlp'
import type { Left } from './types'

/**
 * AWS X-Ray's `BatchGetTraces` (docs/traces.md): `Traces[].Segments[].Document`, a segment as JSON TEXT inside
 * the JSON, or as an object (what the console's raw data shows). It is where CloudWatch's traces are read from.
 *
 * A segment and each of its subsegments, to any depth, is a span: a step by its `name`. A subsegment that is a
 * call of an AWS service (`namespace: 'aws'`) named "Bedrock Runtime" or "Bedrock" is a model served by
 * `aws.bedrock`. Times are seconds since 1970 as numbers, rounded to whole microseconds before anything is
 * worked out with them. `fault`, `error` and `throttle` are a failure, with the words of the first exception of
 * its `cause` (a `cause` that is a text names a cause elsewhere: no words). `in_progress` is still open.
 *
 * What such a file will not show: no tokens, no cost, and no names of agents, tools or models. `annotations`,
 * `metadata`, `http`, `sql` and the `gen_ai` attributes an exporter may have put there are never read: what was
 * said in a run could be among them.
 *
 * Nothing here recurses over what a file controls: subsegments are walked with a stack.
 */

/** The names of the AWS service that serves models, folded. */
const BEDROCK = new Set(['bedrock runtime', 'bedrock'])

/** The latest moment that is taken as a time: seconds since 1970 that are still whole microseconds as a number. */
const LATEST = 9_000_000_000

/** A time in seconds since 1970 as nanoseconds: whole microseconds first (1795269720.4 less 1795269720 is not 0.4 otherwise). Null: a time that cannot be used. */
function nanosOfSeconds(value: unknown): bigint | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > LATEST) return null
  return BigInt(Math.round(value * 1e6)) * 1000n
}

/** A segment's document: an object as it is, a text as the JSON it holds. Undefined: neither. */
function documentOf(value: unknown): Record<string, unknown> | undefined {
  if (isObject(value)) return value
  if (typeof value !== 'string') return undefined
  try {
    const parsed: unknown = JSON.parse(value)
    return isObject(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** One segment or subsegment that waits to be read: the span over it, its trace and the segment it is of. */
interface Waiting {
  part: Record<string, unknown>
  parentId: string
  trace: string
  service: string
  serviceFold: string
  top: boolean
}

/** Reads the spans of X-Ray's trace documents. Never throws on what a file holds; nothing is left out in silence. */
export function readXray(docs: readonly unknown[], limits: TraceLimits): OtlpRead {
  const pending: Pending[] = []
  let found = 0
  let looked = 0
  let badTime = 0
  let unread = 0

  for (const doc of docs) {
    const traces = own(doc, 'Traces')
    if (!Array.isArray(traces)) continue
    for (const trace of traces) {
      const segments = own(trace, 'Segments')
      if (!Array.isArray(segments)) continue
      const traceId = idOf(own(trace, 'Id'))
      for (const segment of segments) {
        const whole = documentOf(own(segment, 'Document'))
        if (!whole) {
          unread++
          continue
        }
        const serviceRaw = typeof whole.name === 'string' ? whole.name : ''
        // The segment, then its subsegments in their order: a stack, the last pushed read first.
        const stack: Waiting[] = [
          { part: whole, parentId: idOf(own(whole, 'parent_id')), trace: idOf(own(whole, 'trace_id')) || traceId, service: keepName(serviceRaw, limits.name), serviceFold: foldName(oneLine(serviceRaw)), top: true },
        ]
        while (stack.length > 0) {
          const { part, parentId, trace: ofTrace, service, serviceFold, top } = stack.pop() as Waiting
          const id = idOf(own(part, 'id'))
          const below = own(part, 'subsegments')
          if (Array.isArray(below)) {
            for (let i = below.length - 1; i >= 0; i--) {
              const inner: unknown = below[i]
              if (isObject(inner)) stack.push({ part: inner, parentId: id, trace: ofTrace, service, serviceFold, top: false })
            }
          }
          found++
          // The first spans in the file's order are read; the rest are counted.
          if (looked >= limits.spans) continue
          looked++

          const startNs = nanosOfSeconds(own(part, 'start_time'))
          const endRaw = own(part, 'end_time')
          const open = own(part, 'in_progress') === true || endRaw === undefined || endRaw === null
          const endNs = open ? null : nanosOfSeconds(endRaw)
          if (startNs === null || (!open && endNs === null)) {
            badTime++
            continue
          }

          const nameRaw = typeof part.name === 'string' ? part.name : ''
          const fold = foldName(oneLine(nameRaw))
          const namespace = top ? undefined : own(part, 'namespace')
          const calls = namespace === 'aws'
          // A call out of the program (of an AWS service, or of any other) is not "of" the service that made it:
          // it is never placed on its caller's shape by that service's name.
          const out = namespace === 'aws' || namespace === 'remote'
          const model = calls && BEDROCK.has(fold)
          // The AWS service a span is of: the service a subsegment calls, by its name; a segment by its origin.
          const origin = own(part, 'origin')
          const aws = calls ? keepName(nameRaw, limits.name) : top && typeof origin === 'string' ? keepName(origin, limits.name) : ''

          const failed = own(part, 'fault') === true || own(part, 'error') === true || own(part, 'throttle') === true
          let words = ''
          if (failed) {
            // A cause that is a text names a cause elsewhere: no words.
            const exceptions = own(own(part, 'cause'), 'exceptions')
            const message = Array.isArray(exceptions) ? own(exceptions[0], 'message') : undefined
            words = cutTo(oneLine(typeof message === 'string' ? message : ''), limits.words)
          }

          const cut = cutMark(nameRaw, limits.name)
          const name = keepName(nameRaw, limits.name) || '(no name)'
          pending.push({
            span: {
              trace: ofTrace,
              id,
              parent: -1,
              orphan: false,
              what: model ? 'model' : 'step',
              name,
              ...(cut === '' ? {} : { cut }),
              fold,
              said: name,
              service: out ? '' : service,
              serviceFold: out ? '' : serviceFold,
              aws,
              provider: model ? 'aws.bedrock' : '',
              shape: '',
              start: 0,
              end: null,
              failed,
              words,
              in: null,
              out: null,
              total: null,
              cost: null,
            },
            parentId,
            startNs,
            endNs,
          })
        }
      }
    }
  }

  const read = settle(pending, { found, looked, madeUp: false, badTime, tooMany: 0 }, limits)
  const left: Left[] = unread > 0 ? [{ what: 'segment', count: unread }, ...read.left] : read.left
  return { ...read, left }
}
