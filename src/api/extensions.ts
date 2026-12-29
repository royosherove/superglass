import { isExtensionId, kindNamed, parseExtension } from '../extend/format'
import type { Extension, ExtensionBy } from '../extend/format'
import { kindOf, kinds, noSuchKind, workOf } from '../extend/kinds'
import type { KindRow } from '../extend/kinds'
import type { Known, TakenOut } from '../extend/known'
import { faultsSaid, noSuchExtension } from '../extend/shelf'
import type { ShelfAnswer } from '../extend/shelf'
import { byItselfHead, ways } from '../extend/ways'
import type { WayRow } from '../extend/ways'
import type { ArchDocument } from '../model/types'
import { NAME } from '../name.mjs'
import { partOfAddress } from './addressPart'
import { showBare, showLines } from './fields'
import { quotedOrById } from './flatName'
import { quotedName } from './traces'

/**
 * Extensions for a script and an agent: the calls over a server's routes (`/api/extensions`), and EVERY SENTENCE
 * an answer says, for the MCP server's four tools and for `superglass extension` alike.
 *
 * An extension is data that the app reads (a view that is described), kept by the server in the workspace's
 * folder. What an agent sends is kept as OFFERED: a person adds it with the button on its card in the app, and
 * nothing here can press that button for them.
 *
 * A refusal is the shelf's or the door's own sentence, passed on word for word (`src/extend/shelf.ts`,
 * `src/extend/format.ts`); what is said of a call that worked is said here and nowhere else.
 *
 * Pure: no React, no DOM, no Node. The requests are made by whoever calls (`ExtensionRequest`).
 */

/** The four tools of the MCP server, in the order they are registered. */
export const EXTENSION_TOOLS = ['get_extensions', 'try_extension', 'set_extension', 'remove_extension'] as const

/** One request to a server's routes, as the command line's and the MCP server's client make it. */
export type ExtensionRequest = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, body?: unknown) => Promise<{ status: number; body: unknown }>

export type Refused = Extract<ShelfAnswer, { ok: false }>
type Kept = Extract<ShelfAnswer, { ok: true }>

/** What the door and the kind make of an extension that is tried: nothing is kept. */
export type Tried = { ok: true; id: string; says: string; shows?: string[]; notes: string[] } | Refused

export interface KindInfo {
  id: string
  name: string
  plural: string
  contract: number
  about: string
  ask: string
}

export interface BuiltInMember {
  kind: string
  id: string
  name: string
}

export interface ExtensionRow {
  id: string
  /** Null for a file that did not pass the door. */
  kind: string | null
  name: string
  about: string
  by: ExtensionBy | null
  made: string
  changed: string
  accepted: boolean
  on: boolean
  /** For a file that did not pass the door: its first fault. */
  fault?: string
}

/** Everything a workspace has of extensions: the kinds it reads, what the app ships, what is on the shelf, what was taken out of it. */
export interface ExtensionListing {
  kinds: readonly KindInfo[]
  builtIn: readonly BuiltInMember[]
  extensions: readonly ExtensionRow[]
  /** What was taken out and can still be put back, the one that went last at the end. */
  takenOut: readonly TakenOut[]
}

/** A shelf of extensions as a caller sees it, wherever it is kept. */
export interface ExtensionsPort {
  list(): Promise<ExtensionListing | Refused>
  read(id: string): Promise<Extension | Refused>
  put(extension: unknown, options?: { accept?: boolean; merge?: boolean }): Promise<ShelfAnswer>
  /** Asks the door and the kind, and keeps nothing. `diagram`: what it would show on that diagram's run. */
  tryOut(extension: unknown, diagram?: string): Promise<Tried>
  setOn(id: string, on: boolean): Promise<ShelfAnswer>
  remove(id: string): Promise<ShelfAnswer>
  putBack(id: string): Promise<ShelfAnswer>
}

/** Where an extension that says no usable id of its own is sent, so that the door can say every fault of it at once. */
const UNNAMED = 'x-unnamed'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The id an extension says of itself, when it is one an extension may have. */
function idOf(extension: unknown): string | null {
  const id = isRecord(extension) ? extension.id : undefined
  return isExtensionId(id) ? id : null
}

function refusalOf(answer: { status: number; body: unknown }): Refused {
  const body = isRecord(answer.body) ? answer.body : {}
  const error = typeof body.error === 'string' ? body.error : `The server answered ${answer.status}.`
  const problems = Array.isArray(body.problems) ? body.problems.filter((problem): problem is string => typeof problem === 'string') : []
  return problems.length > 0 ? { ok: false, status: answer.status, error, problems } : { ok: false, status: answer.status, error }
}

/** The shelf of a server, over its routes. */
export function routesPort(request: ExtensionRequest): ExtensionsPort {
  const asked = async <T>(method: Parameters<ExtensionRequest>[0], path: string, body?: unknown): Promise<T | Refused> => {
    const answer = await request(method, path, body)
    return answer.status >= 200 && answer.status < 300 ? (answer.body as T) : refusalOf(answer)
  }
  const query = (options: Record<string, string | undefined>): string => {
    const said = Object.entries(options).flatMap(([key, value]) => (value === undefined ? [] : [`${key}=${encodeURIComponent(value)}`]))
    return said.length > 0 ? `?${said.join('&')}` : ''
  }
  const list = (): Promise<ExtensionListing | Refused> => asked<ExtensionListing>('GET', '/api/extensions')
  /**
   * A call of the route of one extension. An id that can be no part of an address names no extension: it is
   * answered as the server answers one that is not there, with the shelf's list, and that route is not asked.
   */
  const of = async <T>(method: Parameters<ExtensionRequest>[0], id: string, rest = '', body?: unknown): Promise<T | Refused> => {
    const part = partOfAddress(id)
    if (part !== undefined) return asked<T>(method, `/api/extensions/${part}${rest}`, body)
    const listing = await list()
    return 'ok' in listing ? listing : { ok: false, status: 404, error: noSuchExtension(id, listing.extensions.map((kept) => kept.id)) }
  }
  return {
    list,
    read: (id) => of<Extension>('GET', id),
    put: (extension, options = {}) => of<Kept>('PUT', idOf(extension) ?? UNNAMED, query({ accept: options.accept ? '1' : undefined, merge: options.merge ? '1' : undefined }), extension),
    tryOut: (extension, diagram) => of<Extract<Tried, { ok: true }>>('PUT', idOf(extension) ?? UNNAMED, query({ try: '1', diagram }), extension),
    setOn: (id, on) => of<Kept>('POST', id, '/state', { on }),
    remove: (id) => of<Kept>('DELETE', id),
    putBack: (id) => of<Kept>('POST', id, '/undo'),
  }
}

/** What `GET /api/extensions` answers, made of this process's kinds, a shelf's list and what was taken out of it. */
export function listingOf(known: readonly Known[], takenOut: readonly TakenOut[]): ExtensionListing {
  const rows = kinds()
  return {
    kinds: rows.map(({ id, name, plural, contract, about, ask }) => ({ id, name, plural, contract, about, ask })),
    builtIn: rows.flatMap((row) => row.builtIn().map((member) => ({ kind: row.id, id: member.id, name: member.name }))),
    extensions: known.map(({ id, extension: e, fault }) => ({
      id,
      kind: e?.kind ?? null,
      name: e?.name ?? id,
      about: e?.about ?? '',
      by: e?.by ?? null,
      made: e?.made ?? '',
      changed: e?.changed ?? '',
      accepted: e?.accepted ?? false,
      on: e?.on ?? false,
      // A fault quotes the file: a mark of it that is not seen is written out, here for the list and for its line.
      ...(fault ? { fault: showLines(fault) } : {}),
    })),
    takenOut,
  }
}

/**
 * What stands behind "try": the door, then the kind's sentence for the card and, on a diagram, what it would
 * show there. Keeps nothing. The server's route and the command line on a folder both answer with it.
 */
export async function tryExtension(input: unknown, on?: { document: ArchDocument; scenario?: string }): Promise<Tried> {
  const kind = kindNamed(input)
  // The door asks the kind's work without waiting for it: have it at hand first.
  if (kind !== null && kindOf(kind)) await workOf(kind)
  const read = parseExtension(input)
  if (!read.ok) return { ok: false, status: 422, error: faultsSaid(read.problems), problems: read.problems }
  const { id, content } = read.extension
  const work = await workOf(read.extension.kind)
  const shows = on && work.shows ? work.shows(content, on.document, on.scenario === undefined ? {} : { scenario: on.scenario }) : undefined
  return { ok: true, id, says: work.says(content), ...(shows ? { shows } : {}), notes: read.notes }
}

/** How a contract's text heads the example it prints. */
const EXAMPLE_HEAD = '### An example: '

/** How a contract prints its example: its name over the file as it would be sent. */
function exampleSaid(example: { name: string; extension: unknown }): string {
  return `${EXAMPLE_HEAD}${example.name}\n\n\`\`\`json\n${JSON.stringify(example.extension, null, 2)}\n\`\`\``
}

/**
 * A kind's text with the kind's first shipped example under it, where the text prints no example of its own: an
 * agent must not read a contract with no example. The view's text
 * does not end with "Costs" yet (that line is the view's own to add).
 */
async function endingWithExample(text: string, row: KindRow): Promise<string> {
  if (text.includes(EXAMPLE_HEAD)) return text
  const example = (await row.examples?.())?.[0]
  return example === undefined ? text : `${text.trimEnd()}\n\n${exampleSaid(example)}`
}

/**
 * The contract of a kind in full, and nothing after it: what `get_extensions { kind }` and `superglass extension
 * contract <kind>` answer, and what docs/extensions.md holds between the marks `<!-- contract:<kind>:start -->`
 * and `<!-- contract:<kind>:end -->` (a test holds the page to it). It is the kind's OWN text, which the kind's
 * row loads when it is asked for (`contractText` of src/extend/kinds.ts) and which ends with the one example the
 * kind chooses for an agent. Null for a kind this process does not read, and for one
 * whose row gives no text: the list and the answer then say so (`EXTENSION_WORDS.contractNotWritten`), and never
 * that the kind is not one.
 */
export async function contractOf(kind: string): Promise<string | null> {
  const row = kindOf(kind)
  if (row?.contractText === undefined) return null
  return (await endingWithExample(await row.contractText(), row)).trimEnd()
}

/** The word for a kind in a sentence ("view"); "extension" for a kind this process does not read. */
export function kindWord(kind: unknown): string {
  return (typeof kind === 'string' ? kindOf(kind)?.name.toLowerCase() : undefined) ?? 'extension'
}

/** What a tool or the command line says of one call: its sentences, and the same as data; for a refusal, the status a route answers it with. */
export type Said = { ok: true; text: string; json: unknown } | { ok: false; status: number; text: string; json: unknown }

/**
 * Who reads the answer: an agent through a tool, or whoever sits at a terminal. Only the way to a thing differs:
 * to the person's button, to a kind's contract, to a try.
 */
export type Voice = 'tool' | 'terminal'

const THE_BUTTON: Readonly<Record<Voice, string>> = {
  tool: 'The person sees a card in the app and adds it with a button; until then it shows nowhere.',
  terminal: 'Add it with the button on its card in the app, or again with --accept.',
}

const THE_CONTRACT: Readonly<Record<Voice, (kind: string) => string>> = {
  tool: (kind) => `get_extensions with "kind": "${kind}"`,
  terminal: (kind) => `${NAME.command} extension contract ${kind}`,
}

const THE_TRY: Readonly<Record<Voice, string>> = {
  tool: 'try_extension',
  terminal: `${NAME.command} extension try`,
}

const THE_WAY_BACK: Readonly<Record<Voice, string>> = {
  tool: 'the person can put each back in File, Extensions',
  terminal: `"${NAME.command} extension undo <id>" puts one back, and so does File, Extensions in the app`,
}

/** What a sentence reads of an extension: its name, and where it stands (added or still offered, on or off). */
type Stands = Pick<Extension, 'name' | 'accepted' | 'on'>

export const EXTENSION_WORDS = {
  /**
   * What an agent is told at every start, of the app's own agent and of one on the MCP server alike: one
   * sentence, which names no kind (get_extensions lists what is registered). `who` is how those instructions
   * call whoever asks.
   */
  standing: (who: 'person' | 'user'): string =>
    `${who === 'person' ? 'A person' : 'The user'} may ask you to add to the app itself: get_extensions says what can be added and gives each kind's contract; write the extension to it, try it with try_extension until it passes and shows what was asked, offer it with set_extension, and tell the ${who} that the card in the app has the button that adds it; where the contract cannot say what was asked, make the nearest thing it can and say what is missing.`,
  /** Of a kind that is registered while this build has no words for its contract: what still answers. */
  contractNotWritten: (kind: string, voice: Voice): string =>
    `The contract of the kind "${kind}" is not written out in this build yet: ${THE_TRY[voice]} says every fault of an extension of that kind, each in a sentence.`,
  passes: 'It passes.',
  offered: (name: string, voice: Voice): string => `Kept as offered: ${name}. ${THE_BUTTON[voice]}`,
  changedOffer: (name: string): string => `Changed the offer ${name}. It still waits for the person's button on its card, which shows again.`,
  /** Of one that is added. Switched off it shows nowhere, whatever was changed. */
  changed: ({ name, on }: Stands): string =>
    on ? `Changed ${name}. The person sees it at once and can put it back.` : `Changed ${name}. It is switched off, so it shows nowhere until it is switched on; the person can put it back.`,
  added: (name: string): string => `Added ${name}. It shows in the app now; File, Extensions switches it off or takes it out.`,
  /** Of an offer that was switched off before it was added. */
  addedOff: (name: string): string => `Added ${name}. It is switched off, so it shows nowhere until it is switched on.`,
  /** An offer shows nowhere, on or off, until the person's button. */
  switched: ({ name, accepted, on }: Stands): string =>
    accepted ? `Switched ${on ? 'on' : 'off'} ${name}.` : `Switched ${on ? 'on' : 'off'} the offer ${name}. It still waits for the person's button on its card and shows nowhere until then.`,
  tookOut: (name: string): string => `Took out ${name}. The person can put it back in File, Extensions.`,
  putBack: (name: string): string => `Put back ${name} as it was before the last change.`,
  putBackAsOffer: (name: string, voice: Voice): string => `Put back ${name} as an offer. ${THE_BUTTON[voice]}`,
  builtInStays: (name: string): string => `${name} is built in and cannot be taken out.`,
  builtInIsOn: (name: string): string => `${name} is built in and cannot be switched off or changed.`,
  builtInHasNoFile: (name: string): string => `${name} is built in: it is part of the app and has no description to read.`,
  oneOfTwo: 'Give "extension" to add or change one, or "id" with "on" to switch one on or off; not both and not neither.',
  nameADiagram: 'Name a diagram to read what it would show on that diagram\'s run.',
} as const

/** A refusal as a tool and the command say it. Its sentence may quote a file as its faults do: both go through `showLines`. */
function refused(refusal: Refused): Said {
  const error = showLines(refusal.error)
  const problems = (refusal.problems ?? []).map(showLines)
  return { ok: false, status: refusal.status, text: [error, ...problems.map((problem) => `- ${problem}`)].join('\n'), json: { error, ...(problems.length > 0 ? { problems } : {}) } }
}

function refusedWith(error: string): Said {
  return refused({ ok: false, status: 422, error })
}

/** What was kept as a tool and the command say it. A note may quote a name that was sent: each goes through `showLines`. */
function said(answer: Kept, sentence: string): Said {
  const { id, what, extension } = answer
  const notes = answer.notes.map(showLines)
  return { ok: true, text: [sentence, ...notes].join('\n'), json: { id, what, extension, notes } }
}

function made(by: ExtensionBy | null): string {
  return by === 'agent' ? 'made by an agent' : by === 'person' ? 'added by a person' : 'of unknown making'
}

/** A kind as a line of the list says it, with "a" or "an" by its first letter ("a view", "an icon set"); its id where the list does not have the kind. */
function kindSaid(kind: string | null, listing: ExtensionListing): string {
  const word = listing.kinds.find((info) => info.id === kind)?.name.toLowerCase() ?? kind
  return `${/^[aeiou]/.test(word ?? '') ? 'an' : 'a'} ${word}`
}

/**
 * One line of the list for what is on the shelf. A name is a stranger's words: in quotes, on one line. A file
 * that is not read goes by the name it lies under, said as `showBare` names a text.
 */
function rowSaid(row: ExtensionRow, listing: ExtensionListing): string {
  if (row.fault) return `- ${showBare(row.id)}: its file is not read. ${row.fault}`
  return `- ${quotedName(row.name)} (${row.id}): ${kindSaid(row.kind, listing)} ${made(row.by)}, ${row.on ? 'on' : 'switched off'}. ${quotedName(row.about)}`
}

/** One line of the list for what was taken out: what it was when it went. */
function goneSaid(gone: TakenOut, listing: ExtensionListing): string {
  return `- ${quotedName(gone.name)} (${gone.id}): ${kindSaid(gone.kind, listing)} that was ${gone.accepted ? 'added' : 'offered and not added'}.`
}

/** Where the list sends its reader for a kind's contract; for a kind whose row gives no text in this build, what still answers. */
function contractWay(kind: KindInfo, voice: Voice): string {
  return kindOf(kind.id)?.contractText ? `Its contract (number ${kind.contract}) in full: ${THE_CONTRACT[voice](kind.id)}.` : EXTENSION_WORDS.contractNotWritten(kind.id, voice)
}

/** A row of the table of ways that the tools do not make. */
type NotByTools = WayRow & { whoMakes: Exclude<WayRow['whoMakes'], 'chat'> }

/** Who makes what no tool makes, as an agent is told that has tools alone. */
const NO_TOOL_MAKES: Readonly<Record<NotByTools['whoMakes'], string>> = {
  ownAgentOrHand: 'No tool makes one: an agent that has a terminal does, or the person by hand.',
}

/** The rows of the table of ways that the tools do not make: today the pack. */
export function notMadeByTools(): readonly NotByTools[] {
  return ways().filter((row): row is NotByTools => row.whoMakes !== 'chat')
}

/** What the tools do make of such a row: each thing that it brings and that is a kind of the list above. */
function madeAloneSaid(row: WayRow): string {
  return (row.madeAlone ?? []).map((part) => ` ${byItselfHead(part)} is the kind ${part.id} above: these tools make it.`).join('')
}

/**
 * The end of the list for an agent: of each such row what it is, who makes it and what of it the tools make
 * after all, then where its steps stand. A page of the skill has two doors today: its file where the skill is
 * installed, and the server's route.
 */
function notMadeByToolsSaid(): string[] {
  return notMadeByTools().flatMap((row) => [
    `${row.name}: ${row.about} ${NO_TOOL_MAKES[row.whoMakes]}${madeAloneSaid(row)}`,
    `Its steps are under "${row.page.heading}" in ${row.page.file} of the ${NAME.display} skill: read the file where the skill is installed, or ask the app's server: GET /api/skill/${row.page.file}.`,
  ])
}

/**
 * Everything there is, as text: the kinds, what is built in, what is added, what is offered, the files of the
 * folder that are not read (under the heading that the page gives them), what was taken out; and, for an agent,
 * what the tools do not make.
 */
function listingText(listing: ExtensionListing, voice: Voice): string {
  const kindLines = listing.kinds.map((kind) => `- ${kind.id}: ${kind.about} A person would say: "${kind.ask}". ${contractWay(kind, voice)}`)
  const builtIn = listing.kinds.map((kind) => `- ${kind.plural}: ${listing.builtIn.filter((member) => member.kind === kind.id).map((member) => `${member.name} (${member.id})`).join(', ')}`)
  const section = (title: string, lines: readonly string[]): string[] => (lines.length > 0 ? ['', title, ...lines] : [])
  const rows = (of: readonly ExtensionRow[]): string[] => of.map((row) => rowSaid(row, listing))
  const added = listing.extensions.filter((row) => row.accepted)
  const notRead = listing.extensions.filter((row) => row.fault)
  const offered = listing.extensions.filter((row) => !row.accepted && !row.fault)
  const elsewhere = voice === 'tool' ? notMadeByToolsSaid() : []
  return [
    'What can be added to this app, by kind:',
    ...kindLines,
    '',
    'Built in (part of the app; cannot be switched off or taken out):',
    ...builtIn,
    ...section('Added:', rows(added)),
    ...section('Offered (each waits for the person\'s button on its card, and shows nowhere until then):', rows(offered)),
    ...(listing.extensions.length === 0 ? ['', 'Nothing is added and nothing is offered.'] : []),
    ...section('Files that could not be read:', rows(notRead)),
    ...section(`Taken out (${THE_WAY_BACK[voice]}):`, listing.takenOut.map((gone) => goneSaid(gone, listing))),
    ...(elsewhere.length > 0 ? ['', ...elsewhere] : []),
  ].join('\n')
}

/**
 * `get_extensions { kind }`, `superglass extension contract`: a kind's contract in full; or why there is none, in a
 * sentence: the kind is not one of `ids` (the kinds of whoever keeps the shelf), or this build has no words for it.
 */
export async function contractSaid(kind: string, ids: readonly string[], voice: Voice): Promise<Said> {
  if (!ids.includes(kind)) return refusedWith(noSuchKind(kind, ids))
  const text = await contractOf(kind)
  return text === null ? refusedWith(EXTENSION_WORDS.contractNotWritten(kind, voice)) : { ok: true, text, json: { kind, contract: text } }
}

/** `get_extensions`, `superglass extension list | show`: what there is, one kind's contract, or one extension as kept. */
export async function getExtensions(port: ExtensionsPort, ask: { kind?: string; id?: string }, voice: Voice): Promise<Said> {
  const listing = await port.list()
  if ('ok' in listing) return refused(listing)
  if (ask.kind !== undefined) return contractSaid(ask.kind, listing.kinds.map((kind) => kind.id), voice)
  if (ask.id !== undefined) {
    const builtIn = listing.builtIn.find((member) => member.id === ask.id)
    if (builtIn) return { ok: true, text: EXTENSION_WORDS.builtInHasNoFile(builtIn.name), json: { builtIn } }
    const kept = await port.read(ask.id)
    if ('ok' in kept) return refused(kept)
    return { ok: true, text: JSON.stringify(kept, null, 2), json: kept }
  }
  return { ok: true, text: listingText(listing, voice), json: listing }
}

/** `try_extension`, `superglass extension try`: "It passes." and what it would show, or every fault in a sentence. Keeps nothing. */
export async function tryOutExtension(port: ExtensionsPort, extension: unknown, diagram?: string): Promise<Said> {
  const tried = await port.tryOut(extension, diagram)
  if (!tried.ok) return refused(tried)
  const shown = tried.shows ?? (diagram === undefined ? [EXTENSION_WORDS.nameADiagram] : [])
  const notes = tried.notes.map(showLines)
  return { ok: true, text: [EXTENSION_WORDS.passes, ...notes, `The card that asks the person will say: ${tried.says}`, ...shown].join('\n'), json: { ...tried, notes } }
}

export interface SetExtension {
  /** The whole extension, to add or change one. */
  extension?: unknown
  /** With `on`: the extension to switch. */
  id?: string
  on?: boolean
  merge?: boolean
  /** A person's own "add at once": the command line's --accept. No tool passes it. */
  accept?: boolean
}

/** The name the app ships something under, when the id is a built-in member's. */
async function builtInNamed(port: ExtensionsPort, id: string): Promise<string | Refused | null> {
  const listing = await port.list()
  if ('ok' in listing) return listing
  return listing.builtIn.find((member) => member.id === id)?.name ?? null
}

/** `set_extension`, `superglass extension add | on | off`: adds or changes one (a new one is kept as offered), or switches one. */
export async function setExtension(port: ExtensionsPort, ask: SetExtension, voice: Voice): Promise<Said> {
  if ((ask.extension === undefined) === (ask.id === undefined) || (ask.id !== undefined && ask.on === undefined)) return refusedWith(EXTENSION_WORDS.oneOfTwo)
  if (ask.id !== undefined) {
    const builtIn = await builtInNamed(port, ask.id)
    if (typeof builtIn === 'string') return refusedWith(EXTENSION_WORDS.builtInIsOn(builtIn))
    if (builtIn !== null) return refused(builtIn)
    const switched = await port.setOn(ask.id, ask.on === true)
    return switched.ok ? said(switched, EXTENSION_WORDS.switched({ ...switched.extension, name: quotedOrById(switched.extension) })) : refused(switched)
  }
  // Whether the id was on the shelf before: a new offer and a changed one are both answered "offered".
  const id = idOf(ask.extension)
  const before: unknown = id === null ? null : await port.read(id)
  return putSaid(await port.put(ask.extension, { accept: ask.accept, merge: ask.merge }), isRecord(before) && !('ok' in before), voice)
}

/**
 * What is said of the answer of a put: a refusal as a refusal is said, else the one sentence of what the shelf
 * answered, with the notes of the door under it. `wasThere`: whether the id was on the shelf before the put,
 * which tells a changed offer from a new one. The name stands in quotation marks and is followed by its id where it
 * shows nothing (`named`): what stands behind the marks is the app's word, never a part of the name.
 */
export function putSaid(kept: ShelfAnswer, wasThere: boolean, voice: Voice, named: (extension: Extension) => string = quotedOrById): Said {
  if (!kept.ok) return refused(kept)
  const name = named(kept.extension)
  const sentence =
    kept.what === 'changed'
      ? EXTENSION_WORDS.changed({ ...kept.extension, name })
      : kept.what === 'accepted'
        ? kept.extension.on === false
          ? EXTENSION_WORDS.addedOff(name)
          : EXTENSION_WORDS.added(name)
        : wasThere
          ? EXTENSION_WORDS.changedOffer(name)
          : EXTENSION_WORDS.offered(name, voice)
  return said(kept, sentence)
}

/** `remove_extension`, `superglass extension remove`: takes one out; it can be put back. */
export async function removeExtension(port: ExtensionsPort, id: string): Promise<Said> {
  const builtIn = await builtInNamed(port, id)
  if (typeof builtIn === 'string') return refusedWith(EXTENSION_WORDS.builtInStays(builtIn))
  if (builtIn !== null) return refused(builtIn)
  const removed = await port.remove(id)
  return removed.ok ? said(removed, EXTENSION_WORDS.tookOut(quotedOrById(removed.extension))) : refused(removed)
}

/** `superglass extension undo`: puts back what was there before the last change, switch or removal. */
export async function putBackExtension(port: ExtensionsPort, id: string, voice: Voice): Promise<Said> {
  const back = await port.putBack(id)
  if (!back.ok) return refused(back)
  const name = quotedOrById(back.extension)
  return said(back, back.what === 'offered' ? EXTENSION_WORDS.putBackAsOffer(name, voice) : EXTENSION_WORDS.putBack(name))
}
