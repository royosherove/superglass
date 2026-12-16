import { isHash } from '../files/sha256'
import { LINK_ADDRESS_SAYS, readLinkAddress } from '../model/linkAddress'
import type { LinkAddressRule } from '../model/linkAddress'

/**
 * The page's calls of `POST /api/linked`, the route of the app's server for a diagram that a Diagram shape links
 * to by a web address (server/linked.ts has the route's reference).
 *
 * Each call is one word about one address, and each is sent only at a person's own press (src/ui/linked). `open`
 * asks for the copy that the workspace keeps and reaches no host. `fetch` has the server download the diagram
 * once and keep a copy, after a person said yes to the question that shows the address. `check` has the server
 * ask the host whether the diagram has changed since. `update` makes a changed diagram that a check found the
 * copy, and `previous` puts the copy before it back: neither reaches a host. `forget` has the server remove what
 * it keeps of the address, after a person said so to a question of its own, and reaches no host either. One
 * more call names no address: `list` asks which copies the workspace keeps, for the window that lists them
 * (src/ui/linked/keptCopies.ts). It reaches no host and changes nothing.
 *
 * Every answer is read field by field into one of the kinds below. Of what the server says the page keeps a
 * kind, a status as a number, the place a host sends on to, two facts of a copy's card and the rows of the list,
 * and never a sentence.
 */

const ROUTE = '/api/linked'

/** The words that answer a copy: the one that is kept, the download that makes one, a changed one that waited, the one before it. */
export type LinkedWord = 'open' | 'fetch' | 'update' | 'previous'

/** Why no diagram came: the route's kinds, and `no-server` where no server that knows the route answered. */
export type LinkedWhy =
  | 'needs-this-computer'
  | 'needs-the-app'
  | 'refused-address'
  | 'not-public'
  | 'busy'
  | 'too-many'
  | 'not-reached'
  | 'host-said'
  | 'sends-on'
  | 'wrong-type'
  | 'packed'
  | 'too-many-pieces'
  | 'too-large'
  | 'not-a-diagram'
  | 'newer'
  | 'failed'
  | 'no-server'
  | 'no-copy'
  | 'full'
  | 'cannot-keep'
  | 'no-next'
  | 'no-previous'
  | 'not-put-back'
  | 'not-removed'

/** The kinds that say everything by themselves. */
type PlainWhy = Exclude<LinkedWhy, 'refused-address' | 'host-said' | 'sends-on'>

export type LinkedRefusal = (
  | { why: PlainWhy }
  /** The rule of the address's text that refused it. */
  | { why: 'refused-address'; rule: LinkAddressRule }
  /** The status the host answered. */
  | { why: 'host-said'; status: number }
  /** The place the host names, as the server read it, where it could be linked itself. Whoever shows it reads it again. */
  | { why: 'sends-on'; to?: string }
) & {
  /** The server asked the host less than a minute ago and answers what came of it then, with nobody asked now. Only a check is answered so. */
  soon?: true
}

/** What the page reads of the card that the server writes for a kept copy. */
export interface LinkedCard {
  /** The copy's name as the server read it, 200 characters at the most. For where no document came with the card. */
  name: string
  /** When the copy was downloaded, in milliseconds since 1970. It tells one copy of an address from a later one. */
  fetched: number
  /** Whether the server that answered downloaded this very copy since it started. Where it did not, it found the copy in the workspace's folder. */
  fetchedHere: boolean
  /** Whether a changed diagram that a check found is kept beside the copy, for the person to take. */
  changed: boolean
  /** Whether a second copy is kept beside it, for the person to change to: the copy from before the last update, or the updated one after a step back. */
  previous: boolean
}

/** What a check found: the diagram at the address is the copy still, or it has changed and the changed one waits beside the copy. */
export interface LinkedFinding {
  found: 'same' | 'changed'
  /** The server asked the host less than a minute ago, and answers what it found then. */
  soon: boolean
  card: LinkedCard
}

/** What a check found, or why it found nothing out. */
export type LinkedChecked = LinkedFinding | LinkedRefusal

/**
 * A kept copy as the server understood it, not yet read by the page, with its card; or why none came.
 * `downloaded` says that the server downloaded the diagram for this very request. Where it is false the server
 * answered a copy that it kept already, and asked no host.
 */
export type LinkedAnswer = { document: unknown; card: LinkedCard; downloaded: boolean } | LinkedRefusal

/** The route's kinds that the page says as they are, each by its `code`. */
const BY_CODE: Record<string, PlainWhy> = {
  'linked-needs-this-computer': 'needs-this-computer',
  'linked-needs-the-app': 'needs-the-app',
  busy: 'busy',
  'too-many': 'too-many',
  'not-reached': 'not-reached',
  'wrong-type': 'wrong-type',
  packed: 'packed',
  'too-many-pieces': 'too-many-pieces',
  'too-large': 'too-large',
  'no-copy': 'no-copy',
  full: 'full',
  'cannot-keep': 'cannot-keep',
  'no-next': 'no-next',
  'no-previous': 'no-previous',
  'not-put-back': 'not-put-back',
  'not-removed': 'not-removed',
}

const isRule = (rule: unknown): rule is LinkAddressRule => typeof rule === 'string' && Object.hasOwn(LINK_ADDRESS_SAYS, rule)

const isStatus = (status: unknown): status is number => typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599

/** Why an address was refused: by a rule of its text, or because its host's name leads to no public place. */
function refusedAddress(rule: unknown): LinkedRefusal {
  if (rule === 'not-public') return { why: 'not-public' }
  // A spelling the server does not keep is the page's own fault, as any answer it has no word for.
  return isRule(rule) ? { why: 'refused-address', rule } : { why: 'failed' }
}

function refusalOf(body: Record<string, unknown>): LinkedRefusal {
  const { code } = body
  if (code === 'refused-address') return refusedAddress(body.rule)
  if (code === 'host-said') return isStatus(body.status) ? { why: 'host-said', status: body.status } : { why: 'failed' }
  if (code === 'sends-on') return typeof body.to === 'string' ? { why: 'sends-on', to: body.to } : { why: 'sends-on' }
  if (code === 'not-a-diagram') return { why: body.kind === 'newer' ? 'newer' : 'not-a-diagram' }
  return { why: (typeof code === 'string' && Object.hasOwn(BY_CODE, code) && BY_CODE[code]) || 'failed' }
}

/** The one form in which the server writes a time on a card (`WRITTEN_TIME` of server/linkedCopies.ts). The page reads no other text as a time. */
const CARD_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/** How many characters of a copy's name the page takes from a card: a diagram's name is no longer. */
const NAME_AT_MOST = 200

/** A time as the server writes one, in milliseconds since 1970; not a number where it is written in any other way. */
const timeOf = (fetched: unknown): number => (typeof fetched === 'string' && CARD_TIME.test(fetched) ? Date.parse(fetched) : Number.NaN)

/** The card of a kept copy, where it says when the copy was downloaded in a way the page can read. */
function cardOf(card: unknown): LinkedCard | null {
  if (typeof card !== 'object' || card === null) return null
  const { name, fetched, fetchedHere, changed, previous } = card as Record<string, unknown>
  const at = timeOf(fetched)
  if (!Number.isFinite(at)) return null
  return { name: typeof name === 'string' ? name.slice(0, NAME_AT_MOST) : '', fetched: at, fetchedHere: fetchedHere === true, changed: changed === true, previous: previous === true }
}

/** A kept copy with its card. An answer that says yes and brings less is the server's own fault. */
function copyOf(fields: Record<string, unknown> | null, downloaded: boolean): LinkedAnswer {
  const card = fields && 'document' in fields ? cardOf(fields.card) : null
  return fields && card ? { document: fields.document, card, downloaded } : { why: 'failed' }
}

/** What a check found, with the copy's card. An answer that says yes and brings less is the server's own fault. */
function findingOf(fields: Record<string, unknown> | null): LinkedChecked {
  const card = cardOf(fields?.card)
  const found = fields?.found
  return card && (found === 'same' || found === 'changed') ? { found, soon: fields?.soon === true, card } : { why: 'failed' }
}

/** What a yes of the route brings, read field by field. `downloaded`: the route says that it downloaded the diagram just now. */
type ReadsYes<Yes> = (fields: Record<string, unknown> | null, downloaded: boolean) => Yes | LinkedRefusal

async function answerOf<Yes>(response: Response, read: ReadsYes<Yes>): Promise<Yes | LinkedRefusal> {
  const body: unknown = await response.json().catch(() => null)
  const fields = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null
  // The route answers 201 where it downloaded and kept the diagram just now, and 200 for a copy it kept before.
  if (response.ok) return read(fields, response.status === 201)
  if (typeof fields?.code === 'string') return fields.soon === true ? { ...refusalOf(fields), soon: true } : refusalOf(fields)
  // Whatever answers 404 or 405 with no kind of the route's knows no such route: a server from before it, or plain files.
  return { why: response.status === 404 || response.status === 405 ? 'no-server' : 'failed' }
}

/**
 * Says one word to the server: about the diagram at `address`, which is written as `readLinkAddress` keeps it,
 * or `list`, which names no address. The one place that sends to the route. Never rejects. Null where the asker
 * ended the request through `signal`: the server then ends what it asked of a host too.
 */
async function say<Yes>(sent: { address: string; do: LinkedWord | 'check' | 'forget' } | { do: 'list' }, signal: AbortSignal, read: ReadsYes<Yes>): Promise<Yes | LinkedRefusal | null> {
  try {
    const response = await fetch(ROUTE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sent),
      signal,
    })
    return await answerOf(response, read)
  } catch {
    return signal.aborted ? null : { why: 'no-server' }
  }
}

/** Asks the server for a copy of the diagram at `address`, by the word that says which. */
export function askLinked(word: LinkedWord, address: string, signal: AbortSignal): Promise<LinkedAnswer | null> {
  return say({ address, do: word }, signal, copyOf)
}

/**
 * Has the server ask the host whether the diagram at `address` has changed since its copy was kept. The server
 * asks a host about one address once a minute at the most, and answers what it found last inside that minute.
 */
export function askLinkedCheck(address: string, signal: AbortSignal): Promise<LinkedChecked | null> {
  return say({ address, do: 'check' }, signal, findingOf)
}

/** The server keeps nothing of the address any more; or why it still may. */
export type LinkedForgotten = { forgotten: true } | LinkedRefusal

/** Has the server remove what it keeps of the diagram at `address`. Of its yes the page reads nothing but that it is one. */
export function askLinkedForget(address: string, signal: AbortSignal): Promise<LinkedForgotten | null> {
  return say({ address, do: 'forget' }, signal, () => ({ forgotten: true }))
}

/** One copy that the workspace keeps, as the server lists it: it names no address, since none is kept. */
export interface ListedCopy {
  /** The SHA-256 of the copy's address, which names its files in the folder. */
  hash: string
  /** The host that the folder names for it. Somebody else's word until an address that this browser knows bears it out. */
  host: string
  /** When the folder says it was downloaded, in milliseconds since 1970. */
  fetched: number
  /** What its files weigh in the folder, in bytes. */
  bytes: number
  /** Whether the server that answered downloaded it since it started. */
  fetchedHere: boolean
}

/** The copies that the workspace keeps, and whether its folder holds more than the server looked at. */
export interface LinkedList {
  copies: ListedCopy[]
  more: boolean
}

/** How many copies the page takes from a list, whatever came: the server answers no more. */
const MOST_LISTED = 200

/** One row of a list, where every field of it reads as the server writes one; the page reads a host again as an address's own. */
function listedOf(row: unknown): ListedCopy | null {
  if (typeof row !== 'object' || row === null) return null
  const { hash, host, fetched, bytes, fetchedHere } = row as Record<string, unknown>
  const named = typeof host === 'string' ? readLinkAddress(`https://${host}/`) : null
  const at = timeOf(fetched)
  if (!isHash(hash) || named === null || 'refused' in named || named.host !== host || !Number.isFinite(at)) return null
  if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 0) return null
  return { hash, host: named.host, fetched: at, bytes, fetchedHere: fetchedHere === true }
}

/** A list, row by row: a row with a field that is not as the server writes it is no row. */
function listOf(fields: Record<string, unknown> | null): LinkedList | LinkedRefusal {
  if (!Array.isArray(fields?.copies)) return { why: 'failed' }
  const copies = fields.copies.slice(0, MOST_LISTED).flatMap((row: unknown) => listedOf(row) ?? [])
  return { copies, more: fields.more === true || fields.copies.length > MOST_LISTED }
}

/** Asks the server which copies of linked diagrams the workspace keeps. The server asks no host and changes nothing for it. */
export function askLinkedList(signal: AbortSignal): Promise<LinkedList | LinkedRefusal | null> {
  return say({ do: 'list' }, signal, listOf)
}
