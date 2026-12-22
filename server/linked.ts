import type { IncomingMessage, ServerResponse } from 'node:http'
import { LINK_ADDRESS_SAYS, readLinkAddress } from '../src/model/linkAddress'
import type { LinkAddress } from '../src/model/linkAddress'
import type { DocumentErrorKind } from '../src/model/validate'
import { NAME } from '../src/name.mjs'
import { noRouteSaid } from './addressWritten'
import { LINKED_FOLDER, MOST_ADDRESSES, MOST_FOLDER_BYTES, asDiagram, dropNext, forgetCopy, keepCopy, keepNext, keptCopy, listCopies, noRoomFor, sha256Of, swapPrevious, takeNext } from './linkedCopies'
import type { CopyFacts, KeptCopy, NotBrought } from './linkedCopies'
import { LIST_COMMAND, copiesSaid } from './linkedList'
import { getOutside, validatorsOf } from './outside'
import type { Asked, Going, OutsideAnswer, Validators } from './outside'
import { fromOwnPage, pressRefusal } from './ownPage'

/**
 * `POST /api/linked`: a linked diagram, downloaded from the web by the server once, kept in the workspace, and
 * checked for changes when the app's page asks: at a person's press, or behind a kept copy that a person opened.
 *
 * The request is `{ "address": "<an https address>", "do": "<word>" }` and no other field, 8 KB at the most. The
 * address is one that `readLinkAddress` keeps, written as it keeps it (src/model/linkAddress.ts). The words:
 * - `fetch`: the copy that is kept of the address, where one is kept: nobody is asked then. Else the one
 *   download, which is kept (./linkedCopies.ts has what is kept, and where).
 * - `open`: the kept copy, and nothing else: no network is asked.
 * - `check`: asks the address whether its file has changed since the copy was downloaded. A file that has
 *   changed is kept beside the copy and is offered, never taken. An address is asked once a minute at the most:
 *   sooner, the answer is what the last check found, and nobody is asked, as long as the copy is still the one
 *   that was checked. The host is told what it said of the copy's version only of a copy that this running
 *   server downloaded itself; of a copy that it found in the folder it is told nothing, and its file is the
 *   same only where it is written as the kept copy is.
 * - `update`: the changed file that a check found becomes the copy, and the copy becomes the previous one.
 * - `previous`: the copy and the previous one change places: one step back, and with the same word forth again.
 *   Neither of the two asks anybody.
 * - `forget`: removes what the workspace keeps of the address: the copy, a changed file that waits, the previous
 *   copy and the small file beside them. It asks nobody, and it touches no file of another address.
 *
 * One request has another form: `{ "do": "list" }`, with no address and no other field, asks which copies the
 * workspace keeps. It is answered from the names of the folder and its small files alone: nobody is asked, no
 * diagram is opened, nothing is written or made, no line is logged and it counts in no limit below.
 *
 * `GET /api/linked` answers that list too, with its lines as `text` (./linkedList.ts), and it answers a
 * program on this computer as well as the page: a program names no page. It reads no body and nothing after a
 * question mark, and a page of another site is refused before the folder is looked at.
 *
 * Who may send a POST: the app's own page, on a server that answers this computer alone (`pressRefusal`). A
 * POST stands for a press that a person made after the page asked them. A request has no field that says yes,
 * so a diagram, the command line, the MCP server and an agent have no way to it: they read the list by a GET,
 * and no request of a program downloads, checks or forgets a copy. A program on this computer that
 * writes a browser's headers itself is taken for the page, so the server also holds itself, whoever asks, to
 * one request to a host at a time, 6 a minute and 60 an hour, a download or a check alike. A name server that
 * never answers holds the next request up for 80 seconds at the most. Two of them hold it up until one of the
 * two lookups has ended: never more than two lookups are under way.
 *
 * The answer of `fetch`, `open`, `update` and `previous` is `200 { address, host, card, document }` for a kept
 * copy, and `201` with the same for a download that was kept just now. The document is what the validator
 * understood of the kept file at this request, written again by the server: never the bytes that came, and
 * never a kept file as it lies there. It is 10 MB at the most as it is written, as the body is as it comes.
 * `card` says of the copy its `name`, its `host`, when it was `fetched`, the `bytes` of the body as it came,
 * `fetchedHere` (true where this running server downloaded this very copy itself, false where it found the
 * copy in the folder), `changed` (a changed file waits beside the copy) and `previous` (the copy from before
 * the last one was taken is kept). The last two are true only of a file that this running server put there
 * itself, by a check or when a file was taken: any other file in those places is as if none lay there.
 *
 * The answer of `forget` is `200 { address, host }` and nothing else.
 *
 * The answer of `list` is `200 { copies, more }`. `copies` has 200 entries at the most, each
 * `{ hash, host, fetched, bytes, fetchedHere }`: the SHA-256 that names the copy's files, the host and the time
 * of the download as the small file says them, what the files of the copy weigh in the folder, and whether
 * this running server downloaded it. It never has an address (none is kept), a diagram's name or a path.
 * `more` is true where the folder holds more than was looked at.
 *
 * The answer of `check` is `200 { address, host, card, found }` and no document: `found` is `same` or `changed`.
 * An answer that is given from the last check, with nobody asked, also says `soon: true`, a refusal too; its
 * `card` is of the copy as it is kept now. A check that failed by the server's own trouble (507, 500, and 404
 * where the copy was away once the host had answered) is not answered again so: the next check asks the host.
 * The `card` of a check that went out is of the copy as it lies once the host has answered.
 *
 * A refusal is `{ error, code }`: a sentence of the server's own and a kind, and never a letter of what a host
 * sent or of what a kept file holds.
 * - 403 `linked-needs-this-computer`, `linked-needs-the-app`: who asked.
 * - 405 for anything but a GET or a POST; 415 `needs-json`, 413 `request-too-large`, 400 `bad-request`: the request itself.
 * - 422 `refused-address` with `rule`: a rule of `readLinkAddress`; `spelling` for an address that is not
 *   written as it is kept; `not-public` for a name that leads to this computer or to a private network.
 * - 404 `no-copy`: any word but `fetch` where no copy is kept; `no-next`: `update` where no changed file
 *   waits; `no-previous`: `previous` where none is kept.
 * - 507 `full`, `cannot-keep`: the folder of the copies has no room for one more file, or cannot be written.
 *   Both are said before anything is asked of a host, where they are known by then. `update` and `previous`
 *   say `cannot-keep` where the files could not change places: every file then lies as it lay before. They say
 *   `not-put-back` where a file could not be moved back either: nothing was removed, and the copy lies in the
 *   folder, whole, though it may be under another name (docs/running.md says which). `forget` says
 *   `not-removed` where a file of the address still lies in the folder after it.
 * - 409 `busy`, 429 `too-many`: the server's own limits. `update`, `previous` and `forget` are `busy` while
 *   that very address is being asked of its host.
 * - 502 `not-reached`; `host-said` with `status`; `sends-on` with `to`; `wrong-type`; `packed`; `too-large`;
 *   `too-many-pieces`; `not-a-diagram` with `kind`, the validator's word for why.
 * - 500 `failed`: something nobody foresaw, and no word of it.
 *
 * One answer carries a value that a host chose: `to` of `sends-on` is the place that the host's `Location`
 * header names, and only where that place is itself an address that could be linked, and another than the one
 * that was asked. The server asks nothing of it: the page shows it as an address the person may choose.
 *
 * Each request that went out to a host is one line of the server's log, with the host and what came of it, or
 * that whoever asked went away, and never the path. A request that is answered from the folder leaves no line,
 * unless reading the folder failed in a way nobody foresaw: then the host and the failure's kind.
 */

/** The most a request may weigh: an address of 2,000 characters and one word. */
export const MOST_REQUEST = 8 * 1024

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** How many requests to a host the server begins in a stretch of time, whoever asks. */
export const AT_MOST = [
  { within: MINUTE, most: 6, says: 'This server downloads or checks 6 linked diagrams a minute at the most. Try again in a minute.' },
  { within: HOUR, most: 60, says: 'This server downloads or checks 60 linked diagrams an hour at the most. Try again later.' },
] as const

/** What a request may ask for of one address. */
const WORDS = ['fetch', 'open', 'check', 'update', 'previous', 'forget'] as const
type Word = (typeof WORDS)[number]
/** The one word that is sent with no address: which copies the workspace keeps. */
const LIST = 'list'

const NEEDS = {
  'needs-this-computer': 'This server answers other computers too, or this request came from one: a linked diagram is downloaded only on the computer the server runs on, for the app it serves there.',
  'needs-the-app': `A linked diagram is downloaded for the ${NAME.display} app this server serves, and for nothing else: a request must say that it comes from that page.`,
} as const
/** The same two, as a GET is told them: a list is read by a program too, and by no page of another site. */
const LIST_NEEDS = {
  'needs-this-computer': 'This server answers other computers too, or this request came from one: the kept copies of linked diagrams are listed only on the computer the server runs on.',
  'needs-the-app': `The kept copies of linked diagrams are listed for a program on this computer and for the ${NAME.display} app this server serves, and for no other page.`,
} as const
const NEEDS_JSON = 'A request for a linked diagram is sent as JSON, with Content-Type: application/json.'
const REQUEST_TOO_LARGE = 'The request is larger than a request for a linked diagram can be (8 KB).'
const WHAT_TO_SEND = `Send { "address": "https://…", "do": ${WORDS.map((word) => `"${word}"`).join(' or ')} } and nothing else, or { "do": "${LIST}" } alone for the list of the copies that are kept.`
const NOT_AS_KEPT = `The address is not written as ${NAME.display} keeps it. Send it as the app shows it.`
const NO_COPY = 'No copy of this linked diagram is kept in the workspace.'
const NOTHING_THERE = {
  update: { code: 'no-next', says: 'No changed copy of this linked diagram waits to be taken. Check the address for changes first.' },
  previous: { code: 'no-previous', says: 'No earlier copy of this linked diagram is kept.' },
} as const
const NOT_WRITTEN = `The folder “${LINKED_FOLDER}” of the workspace could not be written`
const NO_ROOM = {
  full: `The folder “${LINKED_FOLDER}” of the workspace keeps ${MOST_ADDRESSES} linked diagrams and ${MOST_FOLDER_BYTES / (1024 * 1024)} MB at the most, and it is full. To make room, forget copies that you no longer need: in the app, choose “${LIST_COMMAND}” in the list of commands. Or delete files from that folder.`,
  'cannot-keep': `${NOT_WRITTEN}, so the linked diagram is not kept.`,
} as const
/** What a check says where the folder cannot be written, before the host is asked and after its changed file has come: the copy is kept, as it was. */
const NOT_CHECKED = `${NOT_WRITTEN}, so the address was not checked for changes. Your copy is as it was.`
const CHANGED_NOT_KEPT = `${NOT_WRITTEN}, so the changed file could not be kept. Your copy is as it was.`
/** What is said where the copy and a file beside it could not change places: the copy is kept, as it was. */
const NOT_BROUGHT = {
  update: `${NOT_WRITTEN}, so the changed file was not taken. Your copy is as it was.`,
  previous: `${NOT_WRITTEN}, so the earlier copy was not brought back. Your copy is as it was.`,
} as const
/** What is said where they could not change places and a file could not be moved back either: no file is lost, and one lies under another name than before. */
const NOT_PUT_BACK = `${NOT_WRITTEN}, and not every file could be put back where it was. Nothing was removed: your copy is in that folder, whole, but it may lie under another name. docs/running.md says how to bring it back.`
const BUSY = 'Another linked diagram is being downloaded or checked. Try again when that has ended.'
const STILL_LOOKING_UP = `${NAME.display} is still waiting for the names of two hosts. Try again in a minute.`
const BEING_CHECKED = 'This address is being checked for changes right now. Try again when the check has ended.'
const BEING_ASKED = 'This address is being downloaded or checked right now. Try again when that has ended.'
const NOT_REMOVED = `Not every file of this copy could be removed from the folder “${LINKED_FOLDER}” of the workspace. Remove what is left there by hand.`
const NOT_PUBLIC = 'The name of that host leads to this computer or to a private network, not to the web.'
const NOT_REACHED = 'The host could not be reached, or it did not send the whole diagram within 20 seconds.'
const SENDS_ON = `The diagram is not at this address: the host names another place. ${NAME.display} asked nothing of that place.`
const WRONG_TYPE = 'What is at this address is no diagram file: the host says it is another kind of thing, such as a web page.'
const PACKED = 'The host sent the file packed, though it was asked not to. A linked diagram is read only as it is.'
const TOO_LARGE = 'What is at this address is larger than 10 MB, the most a linked diagram may weigh.'
const WRITTEN_TOO_LARGE = `The diagram at this address is larger than 10 MB as ${NAME.display} writes it, the most a linked diagram may weigh.`
const TOO_MANY_PIECES = `The host sent the file in too many tiny pieces, and ${NAME.display} stopped reading it.`
const NOT_A_DIAGRAM = `What is at this address is not ${NAME.withArticle} diagram.`
const FAILED = 'Something went wrong on the server.'
/** What the log says of a request whose asker left before its answer. */
const WENT_AWAY = 'whoever asked went away'

/** When each request to a host of the last hour was begun. */
let began: number[] = []

/** True while a request to a host is under way: this route has one at a time. */
let busy = false

/** The address whose host is being asked right now, until its answer has come; null where none is. */
let asking: string | null = null

/**
 * How many lookups may be under way at once, those that outlasted their request among them. Node looks names
 * up on four threads, unless it is told another number, and the workspace's files share them: this route
 * takes two of them at the most.
 */
const MOST_LOOKING_UP = 2

/** How many requests have a lookup that has not ended. */
let lookingUp = 0

/** What a request is answered. */
interface Told {
  status: number
  body: Record<string, unknown>
}

/** What a request that went out to a host is answered, and what the log says of it. */
interface Answer extends Told {
  said: string
}

/**
 * What the last check of each address was answered, when it went out, and which copy it was a check of: an
 * address is asked once a minute at the most while the copy that lies there is the one that was checked.
 */
const lastChecks = new Map<string, Told & { at: number; of: string }>()

/** Which copy a check is of: the body that the copy was made of and the copy as it lies in the folder, each by its SHA-256. */
const whichCopy = ({ facts, writtenSha256 }: KeptCopy): string => `${facts.sha256} ${writtenSha256}`

/** The answers of a check that tell of this server's own trouble and not of the host: they are not remembered, since the next check may fare better. */
const OWN_TROUBLE: readonly number[] = [404, 500, 507]

/** Why one more request to a host is one too many now, or null. */
function overTheRate(now: number): string | null {
  began = began.filter((at) => now - at < HOUR)
  return AT_MOST.find(({ within, most }) => began.filter((at) => now - at < within).length >= most)?.says ?? null
}

/** What the log says of a request whose body was cut short, after the name of its route. */
export const ENDED_EARLY = 'a request ended before its body had come'

/**
 * True where a request says that its body is JSON. The app's page says so. A form on a page of another site
 * cannot: a browser asks the server first before it sends that type from elsewhere, and that asking is refused.
 */
export const saysJson = (req: IncomingMessage): boolean => (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/json'

/** What `bodyOf` answers for a request that ended before its body had come: there is nobody left to answer. */
export const CUT_SHORT = Symbol('a body cut short')

/** The request's body as text; null where it is larger than such a request can be; `CUT_SHORT` where the sender ended before it had come. */
export async function bodyOf(req: IncomingMessage): Promise<string | null | typeof CUT_SHORT> {
  if (Number(req.headers['content-length'] ?? 0) > MOST_REQUEST) {
    // Read away: the sender would else write into a closed socket and never read the answer.
    req.resume()
    return null
  }
  const chunks: Buffer[] = []
  let size = 0
  try {
    for await (const chunk of req) {
      size += (chunk as Buffer).length
      if (size > MOST_REQUEST) return null
      chunks.push(chunk as Buffer)
    }
  } catch {
    // Reading a request fails only where its sender ended early.
    return CUT_SHORT
  }
  return Buffer.concat(chunks).toString('utf8')
}

/** What a request asks for: a word about an address, or the list; null where the body is anything but one of the two forms that are named above. */
function whatIsAsked(body: string): { address: string; word: Word } | typeof LIST | null {
  let sent: unknown
  try {
    sent = JSON.parse(body)
  } catch {
    return null
  }
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return null
  const { address, do: said, ...more } = sent as Record<string, unknown>
  if (Object.keys(more).length > 0) return null
  if (said === LIST) return address === undefined ? LIST : null
  const word = WORDS.find((known) => known === said)
  return typeof address === 'string' && word !== undefined ? { address, word } : null
}

const told = (status: number, code: string, error: string, more: Record<string, unknown> = {}): Told => ({ status, body: { error, code, ...more } })

const refusal = (status: number, code: string, error: string, said: string, more: Record<string, unknown> = {}): Answer => ({ ...told(status, code, error, more), said })

/** What the log says of a failure nobody foresaw: its kind alone, never its words. */
const kindOf = (error: unknown): string => (error instanceof Error ? error.name : 'no error')

/** What is answered of a kept copy: all of it but how its file lies in the folder. */
type Answered = Omit<KeptCopy, 'writtenSha256'>

/** What the page is told of a kept copy. */
const cardOf = (target: LinkAddress, copy: Answered): Record<string, unknown> => ({
  name: copy.name,
  host: target.host,
  fetched: copy.facts.fetched,
  bytes: copy.facts.bytes,
  fetchedHere: copy.fetchedHere,
  changed: copy.changed,
  previous: copy.previous,
})

/** A kept copy as it is answered: its card, and its document as the validator understood the kept file. */
const copyTold = (status: 200 | 201, target: LinkAddress, copy: Answered): Told => ({
  status,
  body: { address: target.address, host: target.host, card: cardOf(target, copy), document: JSON.parse(copy.written) as unknown },
})

/** What a check found, as it is answered: the copy's card, and no document. */
const foundTold = (target: LinkAddress, copy: KeptCopy, found: 'same' | 'changed'): Told => ({
  status: 200,
  body: { address: target.address, host: target.host, card: cardOf(target, copy), found },
})

/**
 * What the last check of an address was answered, where it went out less than a minute ago and the copy is
 * still the one that was checked; the card is of the copy as it is kept now.
 */
function foundLast(target: LinkAddress, kept: KeptCopy, now: number): Told | null {
  for (const [address, { at }] of lastChecks) if (now - at >= MINUTE) lastChecks.delete(address)
  const last = lastChecks.get(target.address)
  if (last === undefined || last.of !== whichCopy(kept)) return null
  return { status: last.status, body: { ...last.body, ...(last.status === 200 ? { card: cardOf(target, kept) } : {}), soon: true } }
}

/** `update` and `previous`: a file beside the copy comes into its place. Nobody is asked. */
function changedPlaces(dir: string, target: LinkAddress, word: 'update' | 'previous'): Told {
  // A check of this address decides by the copy as it was when the check began.
  if (asking === target.address) return told(409, 'busy', BEING_CHECKED)
  const copy = word === 'update' ? takeNext(dir, target) : swapPrevious(dir, target)
  // What the last check found was found of the files as they lay until now.
  if (typeof copy !== 'string' || copy === 'not-put-back') lastChecks.delete(target.address)
  if (typeof copy !== 'string') return copyTold(200, target, copy)
  const why: Record<NotBrought, Told> = {
    'no-copy': told(404, 'no-copy', NO_COPY),
    'nothing-there': told(404, NOTHING_THERE[word].code, NOTHING_THERE[word].says),
    'cannot-keep': told(507, 'cannot-keep', NOT_BROUGHT[word]),
    'not-put-back': told(507, 'not-put-back', NOT_PUT_BACK),
  }
  return why[copy]
}

/** `forget`: what the folder keeps of the address goes, with what the last check found of it. Nobody is asked. */
function forgotten(dir: string, target: LinkAddress): Told {
  // A request to this address's host decides by the files as they lay when it began.
  if (asking === target.address) return told(409, 'busy', BEING_ASKED)
  const left = forgetCopy(dir, target)
  lastChecks.delete(target.address)
  if (left === 'forgotten') return { status: 200, body: { address: target.address, host: target.host } }
  return left === 'no-copy' ? told(404, 'no-copy', NO_COPY) : told(507, 'not-removed', NOT_REMOVED)
}

/** A request that goes out to the address's host: a check of the copy that is kept, or the one download where none is. */
interface GoesOut {
  check: KeptCopy | null
}

/**
 * What a request is answered from the folder of the copies alone, with nothing asked of any network; or that
 * the address's host is to be asked.
 */
function fromTheFolder(dir: string, target: LinkAddress, word: Word): Told | GoesOut {
  if (word === 'update' || word === 'previous') return changedPlaces(dir, target, word)
  if (word === 'forget') return forgotten(dir, target)
  const kept = keptCopy(dir, target)
  if (word === 'check') {
    if (kept === null) return told(404, 'no-copy', NO_COPY)
    const last = foundLast(target, kept, Date.now())
    if (last) return last
  } else {
    if (kept) return copyTold(200, target, kept)
    if (word === 'open') return told(404, 'no-copy', NO_COPY)
  }
  const noRoom = noRoomFor(dir, target)
  if (noRoom === null) return { check: kept }
  return told(507, noRoom, word === 'check' && noRoom === 'cannot-keep' ? NOT_CHECKED : NO_ROOM[noRoom])
}

type Body = Extract<OutsideAnswer, { came: 'body' }>

/**
 * A body as a diagram: what the validator understood of it, written again by the server, with what is kept of
 * the body itself. A body that is no diagram is refused by the validator's word for why, never by its message,
 * which quotes the text.
 */
function diagramOf(body: Body): (Pick<KeptCopy, 'name' | 'written'> & { facts: CopyFacts }) | Answer {
  const came = `200, ${body.bytes.length} bytes`
  const notADiagram = (kind: DocumentErrorKind): Answer => refusal(502, 'not-a-diagram', NOT_A_DIAGRAM, `${came}, not a diagram (${kind})`, { kind })
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(body.bytes)
  } catch {
    return notADiagram('not-json')
  }
  const diagram = asDiagram(text)
  if ('not' in diagram) return diagram.not === 'written-too-large' ? refusal(502, 'too-large', WRITTEN_TOO_LARGE, `${came}, a diagram that is written larger than 10 MB`) : notADiagram(diagram.not)
  return { ...diagram, facts: { fetched: new Date().toISOString(), bytes: body.bytes.length, sha256: sha256Of(body.bytes), ...validatorsOf(body) } }
}

const couldNotBeKept = (body: Body, says: string): Answer => refusal(507, 'cannot-keep', says, `200, ${body.bytes.length} bytes, a diagram that could not be kept`)

/** What came of a request, where no body came. */
function refusalOf(came: Exclude<OutsideAnswer, Body>): Answer {
  switch (came.came) {
    case 'not-public':
      return refusal(422, 'refused-address', NOT_PUBLIC, 'no public address, nothing asked', { rule: 'not-public' })
    case 'not-reached':
      return refusal(502, 'not-reached', NOT_REACHED, 'not reached')
    case 'host-said':
      return refusal(502, 'host-said', `The host answered ${came.status} and sent no diagram.`, String(came.status), { status: came.status })
    case 'sends-on':
      return refusal(502, 'sends-on', SENDS_ON, 'sends on to another place', came.to === undefined ? {} : { to: came.to })
    case 'wrong-type':
      return refusal(502, 'wrong-type', WRONG_TYPE, 'another kind of thing than a diagram')
    case 'packed':
      return refusal(502, 'packed', PACKED, 'a packed body')
    case 'too-large':
      return refusal(502, 'too-large', TOO_LARGE, 'larger than 10 MB')
    case 'too-many-pieces':
      return refusal(502, 'too-many-pieces', TOO_MANY_PIECES, 'more pieces than a file comes in')
  }
}

/** The one download of an address that has no copy: the body is kept as its copy. */
function downloaded(dir: string, target: LinkAddress, came: OutsideAnswer): Answer {
  if (came.came !== 'body') return refusalOf(came)
  const diagram = diagramOf(came)
  if ('status' in diagram) return diagram
  if (!keepCopy(dir, target, diagram.written, diagram.facts)) return couldNotBeKept(came, NO_ROOM['cannot-keep'])
  return { ...copyTold(201, target, { ...diagram, fetchedHere: true, changed: false, previous: false }), said: `200, ${came.bytes.length} bytes, a diagram` }
}

/**
 * What a check tells the host of the copy's version: what the host itself said of it, where this running server
 * downloaded the copy. Of a copy that it found in the folder it tells nothing: what the small file there says
 * of a version may be somebody else's words.
 */
const versionOf = (copy: KeptCopy): Validators => (copy.fetchedHere ? validatorsOf(copy.facts) : {})

/**
 * What a check of the kept copy found. The host's file is the same where the host says so of the body that the
 * request named, or where the body that came has the SHA-256 of the body that this server made the copy of.
 * For a copy that was found in the folder the small file's word of that body is not taken: the host's file is
 * the same only where it is written as the copy is. Another body goes through the validator and is kept
 * beside the copy, where it waits until it is taken. The card that is answered is of the copy as it lies once
 * the host has answered: a hand may have changed the folder meanwhile, or taken the copy away.
 */
function checked(dir: string, target: LinkAddress, kept: KeptCopy, came: OutsideAnswer): Answer {
  const noCopy = (said: string): Answer => refusal(404, 'no-copy', NO_COPY, said)
  const found = (what: 'same' | 'changed', said: string): Answer => {
    const now = keptCopy(dir, target)
    return now ? { ...foundTold(target, now, what), said } : noCopy(said)
  }
  const same = (said: string): Answer => {
    dropNext(dir, target)
    return found('same', said)
  }
  // A host's 304 is taken for "no change" only of a body that the request named.
  const named = Object.keys(versionOf(kept)).length > 0
  if (came.came === 'host-said' && came.status === 304 && named) return same('304, no change')
  if (came.came !== 'body') return refusalOf(came)
  const noChange = `200, ${came.bytes.length} bytes, no change`
  if (kept.fetchedHere && sha256Of(came.bytes) === kept.facts.sha256) return same(noChange)
  const diagram = diagramOf(came)
  if ('status' in diagram) return diagram
  if (!kept.fetchedHere && diagram.written === kept.written) return same(noChange)
  if (keepNext(dir, target, diagram.written, diagram.facts)) return found('changed', `200, ${came.bytes.length} bytes, changed`)
  // "Your copy is as it was" is said only of a copy that still opens: a hand may have taken it, or its small file, away meanwhile.
  const notKept = couldNotBeKept(came, CHANGED_NOT_KEPT)
  return keptCopy(dir, target) ? notKept : noCopy(notKept.said)
}

/**
 * One request to a host, from the lookup to its answer. It never throws: what fails with no kind of its own is
 * answered as that, with no word of the failure, and the log names its kind alone. The server stays busy until
 * nothing of the request is under way any more, or until a lookup that outlasts its answer has been waited for
 * long enough (`Going.free`).
 */
async function asked(what: Asked, gone: AbortSignal, answerTo: (came: OutsideAnswer) => Answer): Promise<Answer> {
  let ends: Pick<Going, 'over' | 'free'> = { over: Promise.resolve(), free: Promise.resolve() }
  busy = true
  asking = what.address
  lookingUp += 1
  try {
    const going = getOutside(what, gone)
    ends = going
    return answerTo(await going.answer)
  } catch (error) {
    return refusal(500, 'failed', FAILED, `failed unexpectedly (${kindOf(error)})`)
  } finally {
    asking = null
    void ends.free.then(() => {
      busy = false
    })
    void ends.over.then(() => {
      lookingUp -= 1
    })
  }
}

export interface LinkedRequest {
  req: IncomingMessage
  res: ServerResponse
  /** What the address holds after `/api/linked`, split at its slashes. */
  parts: string[]
  /** True where the server answers this computer alone. */
  thisComputerOnly: boolean
  /** The workspace's folder: the copies are kept in a folder of it. */
  dir: string
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

export async function linkedRoute({ req, res, parts, thisComputerOnly, dir, send, fail }: LinkedRequest): Promise<void> {
  const method = req.method ?? 'GET'
  if (parts.length > 0) return fail(404, noRouteSaid(method, `/api/linked/${parts.join('/')}`))
  const tell = ({ status, body }: Told): void => send(res, status, body)
  const lists = method === 'GET'
  const notPressed = pressRefusal(req, thisComputerOnly)
  // A program names no page, and it may read the list: a GET is refused only where a page of another site sends it.
  const refused = lists && notPressed === 'needs-the-app' && fromOwnPage(req) ? null : notPressed
  if (refused) return tell(told(403, `linked-${refused}`, (lists ? LIST_NEEDS : NEEDS)[refused]))
  if (lists) {
    const listed = listCopies(dir)
    return tell({ status: 200, body: { ...listed, text: copiesSaid(listed) } })
  }
  if (method !== 'POST') return fail(405, `${method} is not supported here. Use GET or POST.`, { allow: ['GET', 'POST'] })
  if (!saysJson(req)) return tell(told(415, 'needs-json', NEEDS_JSON))

  const body = await bodyOf(req)
  if (body === CUT_SHORT) return console.error(`Linked diagram: ${ENDED_EARLY}.`)
  if (body === null) return tell(told(413, 'request-too-large', REQUEST_TOO_LARGE))
  const sent = whatIsAsked(body)
  if (sent === null) return tell(told(400, 'bad-request', WHAT_TO_SEND))
  if (sent === LIST) return tell({ status: 200, body: listCopies(dir) })
  const target = readLinkAddress(sent.address)
  if ('refused' in target) return tell(told(422, 'refused-address', LINK_ADDRESS_SAYS[target.refused], { rule: target.refused }))
  if (target.address !== sent.address) return tell(told(422, 'refused-address', NOT_AS_KEPT, { rule: 'spelling' }))

  let step: Told | GoesOut
  try {
    step = fromTheFolder(dir, target, sent.word)
  } catch (error) {
    // What the validator makes of a kept file is not foreseen in every case: no word of such a failure is answered.
    console.error(`Linked diagram: ${target.host}: the kept copy failed unexpectedly (${kindOf(error)}).`)
    step = told(500, 'failed', FAILED)
  }
  if ('status' in step) return tell(step)

  if (busy) return tell(told(409, 'busy', BUSY))
  if (lookingUp >= MOST_LOOKING_UP) return tell(told(409, 'busy', STILL_LOOKING_UP))
  const now = Date.now()
  const tooMany = overTheRate(now)
  if (tooMany) return tell(told(429, 'too-many', tooMany))
  // An asker whose connection has closed already will not say so again: nothing is begun for nobody.
  if (res.destroyed) return
  began.push(now)
  // An asker that goes away before the answer leaves no request to a host behind it.
  const gone = new AbortController()
  res.once('close', () => gone.abort())
  const { check } = step
  // A check names the body that the copy was made of, in the host's own words for it, and nothing else of the copy.
  const answer = check ? await asked({ ...target, ...versionOf(check) }, gone.signal, (came) => checked(dir, target, check, came)) : await asked(target, gone.signal, (came) => downloaded(dir, target, came))
  // A check whose asker went away was not answered, and one that failed by the server's own trouble may fare better: the next one asks the host.
  if (check && !gone.signal.aborted && !OWN_TROUBLE.includes(answer.status)) lastChecks.set(target.address, { at: now, of: whichCopy(check), status: answer.status, body: answer.body })
  console.error(`Linked diagram: ${target.host}: ${check ? 'check: ' : ''}${gone.signal.aborted ? WENT_AWAY : answer.said}.`)
  if (!gone.signal.aborted) tell(answer)
}
