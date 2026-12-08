import { isRecord } from '../../api/fields'
import { fold } from '../binding'
import type { Seen } from '../seen'
import { MALFORMED } from './words'

/**
 * The third form of a live event (docs/live-feed.md): `{ "aws": … }`, one thing an account said, and
 * `{ "awsSource": … }`, where the connection stands. Pure. EVERY STRING IS CUT TO ITS BOUND AND STAYS TEXT: nothing
 * of an event is a path, an address that is fetched or an operation. The sender names no shape: the page maps.
 */

/** The version of the form this page reads. */
export const AWS_EVENT_VERSION = 1

/** Where a connection stands, as far as the page shows it. */
export interface SourceFrame {
  /** `recorded`: no account is behind it. `ended`: any other word than "connected". */
  state: 'connected' | 'recorded' | 'ended'
  /** The account's last four digits: '' where the frame names none. */
  account: string
  region: string
  /** How many sources it reads. */
  sources: number
  /** How many seconds behind the account the stream is. */
  behind: number
}

export type Said = { seen: Seen } | { source: SourceFrame } | { problem: string }

const SOURCES: ReadonlySet<string> = new Set(['span', 'log', 'metric', 'event'])
const KEYS_MOST = 16
const KEY_LENGTH = 400
const NAME_LENGTH = 200
const WHY_LENGTH = 300
const ID_LENGTH = 64

const text = (value: unknown, most: number): string => (typeof value === 'string' ? value.slice(0, most) : '')
const amount = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null)

/** A list of keys, folded and cut; null for what is no list of text. A list that is left out is empty. */
function keys(value: unknown): string[] | null {
  if (value === undefined) return []
  if (!Array.isArray(value) || !value.every((key) => typeof key === 'string')) return null
  return value
    .slice(0, KEYS_MOST)
    .map((key) => fold(key).slice(0, KEY_LENGTH))
    .filter((key) => key !== '')
}

/** True for an event that is this seat's to take: it has the key `aws` or `awsSource`. */
export function isAwsEvent(event: unknown): boolean {
  return isRecord(event) && (Object.hasOwn(event, 'aws') || Object.hasOwn(event, 'awsSource'))
}

function seenOf(said: Record<string, unknown>): Seen | null {
  const at = keys(said.at)
  const calls = keys(said.calls)
  if (typeof said.source !== 'string' || !SOURCES.has(said.source) || at === null || calls === null) return null
  return {
    source: said.source as Seen['source'],
    at,
    calls,
    tool: fold(text(said.tool, NAME_LENGTH)),
    type: text(said.type, NAME_LENGTH),
    name: text(said.name, NAME_LENGTH),
    start: amount(said.start),
    seconds: amount(said.seconds),
    failed: said.failed === true,
    why: text(said.why, WHY_LENGTH),
    trace: fold(text(said.trace, ID_LENGTH)),
    span: fold(text(said.span, ID_LENGTH)),
    parent: fold(text(said.parent, ID_LENGTH)),
  }
}

function sourceOf(said: Record<string, unknown>): SourceFrame | null {
  if (typeof said.state !== 'string') return null
  return {
    state: said.state === 'connected' || said.state === 'recorded' ? said.state : 'ended',
    // Whatever the frame holds, four digits at the most are kept and shown.
    account: text(said.account, ID_LENGTH).replace(/\D/g, '').slice(-4),
    region: text(said.region, ID_LENGTH),
    sources: Array.isArray(said.reads) ? said.reads.length : 0,
    behind: amount(said.behind) ?? 0,
  }
}

/** What an event of this form says, or the one sentence for one that is not in the form. */
export function readAws(event: unknown): Said {
  const frame = isRecord(event) ? (event.aws ?? event.awsSource) : undefined
  if (!isRecord(event) || !isRecord(frame) || frame.v !== AWS_EVENT_VERSION) return { problem: MALFORMED }
  if (Object.hasOwn(event, 'aws')) {
    const seen = seenOf(frame)
    return seen === null ? { problem: MALFORMED } : { seen }
  }
  const source = sourceOf(frame)
  return source === null ? { problem: MALFORMED } : { source }
}
