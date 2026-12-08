import { fold } from './binding'
import type { SpanRecord } from './fields'
import { arnKeys, hostKeys } from './keys'

/** One thing an account said, with nothing of what was said IN it. */
export interface Seen {
  source: 'span' | 'log' | 'metric' | 'event'
  /** Every key it gives for WHERE it happened, most exact first (`keys.ts`). */
  at: readonly string[]
  /** For a call: every key for WHAT IT CALLED. Empty: not a call. */
  calls: readonly string[]
  /** A tool of a gateway, folded: '' where it is no gateway's call of a tool. */
  tool: string
  /** The CloudFormation type it names (of what it called, for a call): '' where none. */
  type: string
  /** Its own name, 200 characters at the most. */
  name: string
  /** When it began, in seconds of the epoch: null where it does not say. */
  start: number | null
  /** How long it took: null while it is open. */
  seconds: number | null
  failed: boolean
  /** The failure's own words, 300 characters at the most. */
  why: string
  trace: string
  span: string
  /** The span over it: '' for the first span of a request. */
  parent: string
}

/** What a connection resolved: from a key to more keys of the same thing (a stack's logical id, a tag). */
export type Names = ReadonlyMap<string, readonly string[]>

const NAME_LENGTH = 200
const WHY_LENGTH = 300

/** What `aws.remote.service` says where the caller could not tell what it called. */
const UNKNOWN_REMOTE = 'unknownremoteservice'

/** Nanoseconds since 1970 as seconds: null for a text that is no such time. */
function secondsOf(nanos: string): number | null {
  return /^[0-9]{1,20}$/.test(nanos) && nanos !== '0' ? Number(BigInt(nanos) / 1000n) / 1e6 : null
}

/** The host of a URL and nothing else of it: no path, no query, no name before an `@`. */
function hostOf(url: string): string {
  const host = /^[a-z][a-z0-9+.-]*:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url.trim())
  return host ? host[1] : ''
}

/** The keys of a thing named by an ARN or by an id. */
const thingKeys = (named: string): string[] => (named === '' ? [] : fold(named).startsWith('arn:') ? arnKeys(named) : [`id:${fold(named)}`])

/** The keys of what `aws.remote.service` names: a host, or a service's word. */
function remoteKeys(remote: string): string[] {
  const name = fold(remote)
  if (name === '' || name === UNKNOWN_REMOTE) return []
  return name.includes('.') ? hostKeys(name) : [`service:${name}`]
}

const serviceKeys = (name: string): string[] => (fold(name) === '' ? [] : [`service:${fold(name)}`])

/** Keys once each, in their order, each followed by what a connection resolved it to. */
function withNames(keys: readonly string[], names: Names): string[] {
  const all = new Set<string>()
  for (const key of keys) {
    all.add(key)
    for (const more of names.get(key) ?? []) all.add(fold(more))
  }
  return [...all]
}

const CLIENT_KINDS: ReadonlySet<string> = new Set(['3', 'client', 'span_kind_client'])
const FAILED: ReadonlySet<string> = new Set(['2', 'error', 'status_code_error'])

/** ONE span as ONE thing seen: where it happened, what it called, when, how long, whether it failed. */
export function seenOfSpan(record: SpanRecord, names: Names = new Map()): Seen {
  const said = record.attributes
  const calls = CLIENT_KINDS.has(fold(record.kind))
  const status = Number(said.httpStatus)
  const refused = Number.isInteger(status) && status >= 400
  const start = secondsOf(record.start)
  const end = secondsOf(record.end)
  return {
    source: 'span',
    at: withNames([...thingKeys(said.resource), ...thingKeys(said.gateway), ...serviceKeys(said.service), ...serviceKeys(said.local)], names),
    calls: calls ? withNames([...thingKeys(said.remoteId), ...remoteKeys(said.remote), ...hostKeys(said.address), ...hostKeys(hostOf(said.url))], names) : [],
    tool: fold(said.path) === 'tools/call' ? fold(said.genTool || said.tool) : '',
    type: calls ? said.remoteType : said.origin,
    name: record.name.slice(0, NAME_LENGTH),
    start,
    seconds: start !== null && end !== null && end >= start ? Math.round((end - start) * 1e6) / 1e6 : null,
    failed: FAILED.has(fold(record.status)) || refused,
    why: (record.message || (refused ? `HTTP ${status}` : '')).slice(0, WHY_LENGTH),
    trace: fold(record.trace),
    span: fold(record.span),
    parent: fold(record.parent),
  }
}
