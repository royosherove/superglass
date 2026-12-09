import { traceWordsRead } from '../../model/traceWords'
import type { TraceLimits } from './limits'
import { cutMark, cutTo, foldName, hashText, isObject, keepName, oneLine, own } from './names'
import type { Left, ReadSpan, SpanWhat } from './types'

/**
 * OpenTelemetry's traces as JSON (OTLP): `resourceSpans[].scopeSpans[].spans[]`, one object or one a line
 * (docs/traces.md). Read leniently in six ways: a time or a count as a decimal string or a number; a status as a
 * number or a word; a root with an empty parent or none; ids in any case, as opaque text; attributes as a list
 * of key and value or as a plain object; `scopeSpans` or `instrumentationLibrarySpans`. Every key that is not
 * known is ignored.
 *
 * Names are data: an attribute is found by walking the list and comparing keys, never by turning the list into
 * an object, and whatever is keyed by something the file wrote is a `Map`. What was SAID in a run (prompts,
 * answers, a tool's arguments and results) is never read: those keys are not among the ones looked for.
 */

/** The attributes that are read by a name of their own, and nothing else but the app's own names (below). A place in this list is a place in the slots of one span. */
const WANTED = [
  'gen_ai.operation.name',
  'gen_ai.agent.name',
  'gen_ai.tool.name',
  'gen_ai.request.model',
  'gen_ai.response.model',
  'gen_ai.provider.name',
  'gen_ai.system',
  'gen_ai.usage.input_tokens',
  'gen_ai.usage.prompt_tokens',
  'gen_ai.usage.output_tokens',
  'gen_ai.usage.completion_tokens',
  'gen_ai.usage.total_tokens',
  'gen_ai.usage.cost',
  'rpc.system',
  'rpc.service',
] as const
type Wanted = (typeof WANTED)[number]

/** The app's own names on a span. Each is read under every spelling of it, today's first. */
type OwnName = 'cost' | 'shape' | 'why' | 'added'
const OWN_READ: Readonly<Record<OwnName, readonly string[]>> = { cost: traceWordsRead('cost'), shape: traceWordsRead('shape'), why: traceWordsRead('why'), added: traceWordsRead('added') }

/** The slot of every attribute that is read of a span: the typed names, and behind them each spelling of the app's own. */
const SLOT: ReadonlyMap<string, number> = new Map([...WANTED, ...Object.values(OWN_READ).flat()].map((key, at) => [key, at]))
const slotOf = (key: Wanted): number => SLOT.get(key) as number
const slotsOf = (keys: readonly string[]): number[] => keys.map((key) => SLOT.get(key) as number)
const OWN_SLOTS: Readonly<Record<OwnName, readonly number[]>> = { cost: slotsOf(OWN_READ.cost), shape: slotsOf(OWN_READ.shape), why: slotsOf(OWN_READ.why), added: slotsOf(OWN_READ.added) }

/** What is read of a resource: its service's name, and behind it each spelling of the name by which a file says that no system wrote it. */
const RESOURCE_WANTED: ReadonlyMap<string, number> = new Map(['service.name', ...traceWordsRead('madeUp')].map((key, at) => [key, at]))
const MADE_UP_SLOTS: readonly number[] = traceWordsRead('madeUp').map((key) => RESOURCE_WANTED.get(key) as number)
const EXCEPTION_WANTED: ReadonlyMap<string, number> = new Map([['exception.message', 0]])

/** The operations a span's name may begin with when it has no `gen_ai.operation.name`. */
const MODEL_OPERATIONS = new Set(['chat', 'text_completion', 'generate_content', 'embeddings'])
const AGENT_OPERATIONS = new Set(['invoke_agent', 'create_agent'])
const TOOL_OPERATIONS = new Set(['execute_tool'])

/**
 * The AWS service that serves models, as `rpc.service` may say it, folded and with its spaces taken out (as a
 * service's word is looked up in place.ts): "Bedrock Runtime", "BedrockRuntime", "Bedrock". The two names
 * X-Ray's reader takes (xray.ts). Which SDK writes which is not confirmed by a real file.
 */
const BEDROCK = new Set(['bedrockruntime', 'bedrock'])

/** The most one span may say of tokens or of dollars: what one visit may hold in a document. More is no count. */
const MOST = 1_000_000_000

/** The longest sentence that is kept of why the trace puts a span on its shape (`superglass.why`). */
const SHAPE_WHY = 120

/**
 * The values of the wanted keys of a list of attributes, into `slots`: the list is walked once and its keys are
 * compared, the first value of a key that is there twice counts. A plain object (unconfirmed: what AWS may hand
 * out) is asked for each wanted key of its own. Answers whether the list was longer than is looked at.
 */
function collect(attributes: unknown, wanted: ReadonlyMap<string, number>, slots: unknown[], most: number): boolean {
  slots.fill(undefined)
  if (Array.isArray(attributes)) {
    const count = Math.min(attributes.length, most)
    for (let i = 0; i < count; i++) {
      const entry: unknown = attributes[i]
      const key = own(entry, 'key')
      if (typeof key !== 'string') continue
      const slot = wanted.get(key)
      if (slot !== undefined && slots[slot] === undefined) slots[slot] = own(entry, 'value')
    }
    return attributes.length > most
  }
  if (isObject(attributes)) for (const [key, slot] of wanted) slots[slot] = own(attributes, key)
  return false
}

/** The value of the first of the slots that holds one: where a name is there under several spellings, today's counts. */
function firstHeld(slots: readonly unknown[], among: readonly number[]): unknown {
  for (const slot of among) if (slots[slot] !== undefined) return slots[slot]
  return undefined
}

/** A value as text: text itself, or an `AnyValue` that holds text. */
function textOf(value: unknown): string | null {
  if (typeof value === 'string') return value
  const inner = own(value, 'stringValue')
  return typeof inner === 'string' ? inner : null
}

/** What an `AnyValue` holds when it holds a number, else the value itself. */
function plain(value: unknown): unknown {
  if (!isObject(value)) return value
  return own(value, 'intValue') ?? own(value, 'doubleValue') ?? own(value, 'stringValue')
}

/** A count: a decimal string or a number, whole and not negative. */
function countOf(value: unknown): number | null {
  const raw = plain(value)
  if (typeof raw === 'number') return Number.isInteger(raw) && raw >= 0 && raw <= MOST ? raw : null
  if (typeof raw === 'string' && /^[0-9]{1,10}$/.test(raw)) {
    const count = Number(raw)
    return count <= MOST ? count : null
  }
  return null
}

/** Dollars: a number, or a number written as text, not negative. */
function moneyOf(value: unknown): number | null {
  const raw = plain(value)
  const money = typeof raw === 'number' ? raw : typeof raw === 'string' && /^[0-9]{1,10}(?:\.[0-9]{1,12})?$/.test(raw) ? Number(raw) : NaN
  return Number.isFinite(money) && money >= 0 && money <= MOST ? money : null
}

function flagOf(value: unknown): boolean {
  const raw = isObject(value) ? (own(value, 'boolValue') ?? own(value, 'stringValue')) : value
  return raw === true || raw === 'true'
}

/** The longest id that is kept as it is written (OpenTelemetry's are 32 and 16 characters, X-Ray's 35). */
const ID = 128

/**
 * An id: opaque text, compared in lower case. One that is longer than any system writes stands as this folder's
 * hash of it, so that no id makes a record or a report long: it still joins a span to its parent and to its trace.
 */
export function idOf(value: unknown): string {
  const id = typeof value === 'string' ? value.toLowerCase() : typeof value === 'number' ? String(value) : ''
  return id.length <= ID ? id : `long-${hashText(id)}`
}

/**
 * A time in nanoseconds since 1970: a string of 1 to 20 digits, or a JSON number that is whole, finite and not
 * negative, taken as it parsed. Never `Number(text)`, and never `BigInt` of a text that was not tested first
 * (`BigInt("")` is 0, `BigInt(" 12 ")` is 12, `BigInt("0x10")` is 16). Null: a time that cannot be used.
 */
export function nanosOf(value: unknown): bigint | null {
  if (typeof value === 'string') return value.length <= 20 && /^[0-9]{1,20}$/.test(value) ? BigInt(value) : null
  // A number past twenty digits is no time either: as a string it would not be read.
  if (typeof value === 'number') return Number.isInteger(value) && value >= 0 && value < 1e20 ? BigInt(value) : null
  return null
}

/** A span whose times were read and that still waits for the file's 0. */
export interface Pending {
  span: ReadSpan
  parentId: string
  startNs: bigint
  /** Null: no end, or an end of 0. */
  endNs: bigint | null
}

/** What was counted while the spans of a file were gathered, whatever kind of file it is. */
export interface Gathered {
  /** How many spans the file holds, and how many of them were looked at (the first, up to the limit). */
  found: number
  looked: number
  madeUp: boolean
  /** Spans with a time that cannot be used, and spans with more attributes than are looked at. */
  badTime: number
  tooMany: number
}

export interface OtlpRead {
  spans: ReadSpan[]
  found: number
  traces: number
  /** The instant of 0, as ISO text in UTC. '' where no span was read. */
  startedAt: string
  madeUp: boolean
  left: Left[]
}

const NS_A_DAY = 86_400_000_000_000n

/** Seconds from the file's 0: the difference in whole microseconds, as seconds. */
const secondsFrom = (zero: bigint, at: bigint): number => Number((at - zero) / 1000n) / 1e6

/** Reads the spans of OTLP values. Never throws on what a file holds; nothing is left out in silence. */
export function readOtlp(docs: readonly unknown[], limits: TraceLimits): OtlpRead {
  const pending: Pending[] = []
  const slots: unknown[] = new Array(SLOT.size)
  const resourceSlots: unknown[] = new Array(RESOURCE_WANTED.size)
  const eventSlots: unknown[] = new Array(EXCEPTION_WANTED.size)
  let found = 0
  let looked = 0
  let madeUp = false
  let badTime = 0
  let tooMany = 0

  for (const doc of docs) {
    const resources = own(doc, 'resourceSpans')
    if (!Array.isArray(resources)) continue
    for (const resource of resources) {
      collect(own(own(resource, 'resource'), 'attributes'), RESOURCE_WANTED, resourceSlots, limits.attributes)
      const serviceRaw = textOf(resourceSlots[0]) ?? ''
      const service = keepName(serviceRaw, limits.name)
      const serviceFold = foldName(oneLine(serviceRaw))
      if (flagOf(firstHeld(resourceSlots, MADE_UP_SLOTS))) madeUp = true
      const scopes = own(resource, 'scopeSpans') ?? own(resource, 'instrumentationLibrarySpans')
      if (!Array.isArray(scopes)) continue
      for (const scope of scopes) {
        const spans = own(scope, 'spans')
        if (!Array.isArray(spans)) continue
        for (const raw of spans) {
          if (!isObject(raw)) continue
          found++
          // The first spans in the file's order are read; the rest are counted.
          if (looked >= limits.spans) continue
          looked++

          const startNs = nanosOf(own(raw, 'startTimeUnixNano'))
          const endRaw = own(raw, 'endTimeUnixNano')
          const hasEnd = endRaw !== undefined && endRaw !== null && endRaw !== ''
          const endRead = hasEnd ? nanosOf(endRaw) : null
          if (startNs === null || (hasEnd && endRead === null)) {
            badTime++
            continue
          }
          // No end, or an end of 0: still open.
          const endNs = endRead === null || endRead === 0n ? null : endRead

          if (collect(own(raw, 'attributes'), SLOT, slots, limits.attributes)) tooMany++
          const text = (key: Wanted): string | null => textOf(slots[slotOf(key)])
          const count = (key: Wanted): number | null => countOf(slots[slotOf(key)])
          const says = (name: OwnName): unknown => firstHeld(slots, OWN_SLOTS[name])

          const nameRaw = textOf(own(raw, 'name')) ?? ''
          const ownName = oneLine(nameRaw)
          const firstWord = ownName.split(' ', 1)[0]
          const known = MODEL_OPERATIONS.has(firstWord) || AGENT_OPERATIONS.has(firstWord) || TOOL_OPERATIONS.has(firstWord)
          const operation = text('gen_ai.operation.name')?.trim() || (known ? firstWord : '')
          const agent = text('gen_ai.agent.name')
          const tool = text('gen_ai.tool.name')
          const model = text('gen_ai.request.model') ?? text('gen_ai.response.model')
          // The AWS service a span calls, in the SDK's own word; and whether it is the one that serves models.
          const awsRaw = text('rpc.system')?.trim().toLowerCase() === 'aws-api' ? (text('rpc.service') ?? '') : ''
          const aws = keepName(awsRaw, limits.name)
          const bedrock = aws !== '' && BEDROCK.has(foldName(oneLine(awsRaw)).replace(/ /g, ''))

          // What a span is, and the name its row goes by: the operation says which name; with none, a tool's
          // name before a model's before an agent's (an agent's name is the one most often passed down). A call
          // of Bedrock's runtime that names no model is a model all the same, by the service's word, as X-Ray's
          // subsegment of that name is: the call an agent on AWS makes most lights one shape in both formats.
          let what: SpanWhat = 'step'
          let goesBy = nameRaw
          const named = (value: string | null): value is string => value !== null && oneLine(value) !== ''
          const is = (kind: SpanWhat, name: string): void => {
            what = kind
            goesBy = name
          }
          if (AGENT_OPERATIONS.has(operation) && named(agent)) is('agent', agent)
          else if (TOOL_OPERATIONS.has(operation) && named(tool)) is('tool', tool)
          else if (MODEL_OPERATIONS.has(operation) && named(model)) is('model', model)
          else if (operation === '' && named(tool)) is('tool', tool)
          else if (operation === '' && named(model)) is('model', model)
          else if (bedrock) is('model', awsRaw)
          else if (operation === '' && named(agent)) is('agent', agent)

          const tokensIn = count('gen_ai.usage.input_tokens') ?? count('gen_ai.usage.prompt_tokens')
          const tokensOut = count('gen_ai.usage.output_tokens') ?? count('gen_ai.usage.completion_tokens')
          const cost = moneyOf(slots[slotOf('gen_ai.usage.cost')]) ?? moneyOf(says('cost'))
          // Who serves it: the file's own word; where it says none, a call of Bedrock's runtime is served by Bedrock.
          const provider = (text('gen_ai.provider.name') ?? text('gen_ai.system') ?? '').trim().toLowerCase() || (bedrock ? 'aws.bedrock' : '')
          const shape = keepName(textOf(says('shape')) ?? '', limits.name)
          const why = cutTo(oneLine(textOf(says('why')) ?? ''), SHAPE_WHY)
          const added = flagOf(says('added'))
          // The attributes are done with: the slots are used again for the next span.
          const total = tokensIn === null && tokensOut === null ? count('gen_ai.usage.total_tokens') : null

          const status = own(raw, 'status')
          const code = own(status, 'code')
          const failed = code === 2 || (typeof code === 'string' && /^(?:STATUS_CODE_)?ERROR$/i.test(code.trim()))
          let words = ''
          if (failed) {
            words = oneLine(textOf(own(status, 'message')) ?? '')
            const events = own(raw, 'events')
            if (words === '' && Array.isArray(events)) {
              for (let i = 0; i < events.length && i < limits.attributes && words === ''; i++) {
                if (own(events[i], 'name') !== 'exception') continue
                collect(own(events[i], 'attributes'), EXCEPTION_WANTED, eventSlots, limits.attributes)
                words = oneLine(textOf(eventSlots[0]) ?? '')
              }
            }
            words = cutTo(words, limits.words)
          }

          const cut = cutMark(goesBy, limits.name)
          pending.push({
            span: {
              trace: idOf(own(raw, 'traceId')),
              id: idOf(own(raw, 'spanId')),
              parent: -1,
              orphan: false,
              what,
              name: keepName(goesBy, limits.name) || '(no name)',
              ...(cut === '' ? {} : { cut }),
              fold: foldName(oneLine(goesBy)),
              said: keepName(nameRaw, limits.name) || '(no name)',
              // A call of an AWS service is not "of" the service that made it, as X-Ray's calls carry none: it is
              // never placed on its caller's shape by that service's name, and rule 6 lights the AWS shape.
              service: aws === '' ? service : '',
              serviceFold: aws === '' ? serviceFold : '',
              aws,
              provider,
              shape,
              ...(why === '' ? {} : { why }),
              ...(added ? { added: true as const } : {}),
              start: 0,
              end: null,
              failed,
              words,
              in: tokensIn,
              out: tokensOut,
              total,
              cost,
            },
            parentId: idOf(own(raw, 'parentSpanId')),
            startNs,
            endNs,
          })
        }
      }
    }
  }
  return settle(pending, { found, looked, madeUp, badTime, tooMany }, limits)
}

/**
 * The second step every reader of this folder shares: the spans that were gathered get the file's 0, their
 * parents by id within their trace, and everything that is left out or read otherwise than written is counted.
 */
export function settle(pending: readonly Pending[], gathered: Gathered, limits: TraceLimits): OtlpRead {
  const { found, looked, madeUp, badTime, tooMany } = gathered
  let noEnd = 0
  let endFirst = 0
  for (const one of pending) {
    if (one.endNs === null) noEnd++
    else if (one.endNs < one.startNs) endFirst++
  }

  // 0 is the earliest start within the days that hold the most spans, so that one time written in seconds (which
  // reads as a moment of January 1970) does not empty the file: the starts in order, and a window slid over them.
  // Where two stretches of days hold as many spans the LATER one is read: a real trace is of today, and a time
  // that was written wrong is nearly always too early.
  const window = BigInt(limits.days) * NS_A_DAY
  const starts = pending.map((one) => one.startNs).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  let zero = starts[0] ?? 0n
  let most = 0
  for (let first = 0, last = 0; first < starts.length; first++) {
    if (last < first) last = first
    while (last + 1 < starts.length && starts[last + 1] - starts[first] <= window) last++
    if (last - first + 1 >= most) {
      most = last - first + 1
      zero = starts[first]
    }
  }

  const spans: ReadSpan[] = []
  /** By the trace's id, then by the span's: both are text the file wrote. */
  const byId = new Map<string, Map<string, number>>()
  const parentIds: string[] = []
  let far = 0
  let twice = 0
  for (const one of pending) {
    const { span, startNs, endNs } = one
    if (startNs < zero || startNs - zero > window || (endNs !== null && endNs >= startNs && endNs - zero > window)) {
      far++
      // What was counted for a span that is left out after all is taken back.
      if (endNs === null) noEnd--
      else if (endNs < startNs) endFirst--
      continue
    }
    let ofTrace = byId.get(span.trace)
    if (!ofTrace) byId.set(span.trace, (ofTrace = new Map()))
    if (span.id !== '') {
      if (ofTrace.has(span.id)) {
        twice++
        if (endNs === null) noEnd--
        else if (endNs < startNs) endFirst--
        continue
      }
      ofTrace.set(span.id, spans.length)
    }
    span.start = secondsFrom(zero, startNs)
    // An end before its start: no length.
    span.end = endNs === null ? null : endNs < startNs ? span.start : secondsFrom(zero, endNs)
    spans.push(span)
    parentIds.push(one.parentId)
  }

  // Parents: by id within the trace. One that is not in this file is said; the span stands with none.
  let orphans = 0
  for (let i = 0; i < spans.length; i++) {
    const parentId = parentIds[i]
    if (parentId === '') continue
    const parent = byId.get(spans[i].trace)?.get(parentId)
    if (parent === undefined) {
      spans[i].orphan = true
      orphans++
    } else spans[i].parent = parent
  }

  // A ring of parents is cut at the span that began first (ties by the span's id as text), with no recursion:
  // each walk up stamps what it passes, and meeting its own stamp again is a ring.
  let rings = 0
  const stamp = new Int32Array(spans.length)
  for (let i = 0; i < spans.length; i++) {
    if (stamp[i] !== 0) continue
    const walk = i + 1
    let at = i
    while (at !== -1 && stamp[at] === 0) {
      stamp[at] = walk
      at = spans[at].parent
    }
    if (at === -1 || stamp[at] !== walk) continue
    let first = at
    for (let next = spans[at].parent; next !== at; next = spans[next].parent) {
      const a = spans[next]
      const b = spans[first]
      if (a.start < b.start || (a.start === b.start && a.id < b.id)) first = next
    }
    spans[first].parent = -1
    rings++
  }

  const left: Left[] = []
  const say = (what: Left['what'], count: number, more?: Partial<Left>): void => {
    if (count > 0) left.push({ what, count, ...more })
  }
  say('time', badTime)
  say('far', far, { limit: limits.days })
  say('noEnd', noEnd)
  say('endFirst', endFirst)
  say('parent', orphans, { under: 0 })
  say('twice', twice)
  say('ring', rings)
  say('limit', found - looked, { limit: limits.spans })
  say('attributes', tooMany, { limit: limits.attributes })

  return {
    spans,
    found,
    traces: byId.size,
    startedAt: spans.length > 0 ? new Date(Number(zero / 1_000_000n)).toISOString() : '',
    madeUp,
    left,
  }
}
