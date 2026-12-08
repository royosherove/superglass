import { fold } from '../binding'
import { recordOfOtlp } from '../fields'
import { recordedRequest } from '../fixture'
import { seenOfSpan } from '../seen'
import type { Seen } from '../seen'
import { AWS_EVENT_VERSION } from './said'

/** When a span ended: AWS writes it down then. */
const ended = (seen: Seen): number => (seen.start ?? 0) + (seen.seconds ?? 0)

/** A recording of the binding's fixture: its spans, and what a connection resolved. */
type Recording = Pick<typeof recordedRequest, 'resourceSpans' | 'arch3d'>

/**
 * The spans of a recording as what a connection would have seen, IN THE ORDER AWS WRITES THEM DOWN, which is the
 * order they ended: inside out, a tool's call before the call to the agent. The names a connection resolved are
 * in each, so a replay waits for nothing. Pure.
 */
function seenOf({ resourceSpans, arch3d }: Recording): Seen[] {
  // The keys of a thing are compared folded; the file writes its names as the stack does.
  const resolved = new Map(Object.entries(arch3d.names).map(([key, more]) => [fold(key), more]))
  const seen = resourceSpans.flatMap(({ resource, scopeSpans }) => scopeSpans.flatMap(({ spans }) => spans.map((span) => seenOfSpan(recordOfOtlp(span, resource), resolved))))
  return seen.sort((a, b) => ended(a) - ended(b))
}

/** The same as the events a connection would post. */
export const spanEvents = (recording: Recording): unknown[] => seenOf(recording).map((said) => ({ aws: { v: AWS_EVENT_VERSION, ...said } }))

/** What the recorded request calls, for whoever asks whether a drawing stands for any of it. */
export const recordedSeen = (): Seen[] => seenOf(recordedRequest)

/**
 * THE RECORDED REQUEST AS EVENTS (docs/live-aws.md, "The demo with no account"): first a frame that says no
 * account is behind it, then the spans of the binding's fixture.
 */
export function recordedEvents(): unknown[] {
  const { account, region } = recordedRequest.arch3d
  return [{ awsSource: { v: AWS_EVENT_VERSION, state: 'recorded', account: `…${account}`, region, reads: ['traces'] } }, ...spanEvents(recordedRequest)]
}
