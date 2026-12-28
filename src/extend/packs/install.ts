/**
 * The page's side of an install of packs from a folder on GitHub (server/packInstall/planRoute.ts): one request
 * that asks what an install would do, and one that installs the packs a person ticked of that answer.
 *
 * The browser says who asks, and the route trusts nothing else: no header is written here but the type of the
 * body. Every word of an answer is a stranger's or the server's. Each field is read for what it must be, a text
 * is cut to a length, and of a pack only texts, counts, what an install would do, its samples and the views and
 * rules that it brings are taken. The file of a sample's shape is read by the reader of a copied shape and its
 * text is not kept; the text of a sample's picture is handed on beside the plan, for the reader of a pack's
 * picture. Of a view or a rule the kind is kept as the answer says it: the page that shows one asks its own
 * registry for the word, and this file holds none.
 */
import { readCopiedShape } from '../../packs/copied'
import { EXTENSION_LIMITS } from '../format'
import { isExtensionId } from '../id'
import { isRaw, sentences, texts } from './client'
import type { Raw } from './client'
import { COPIED_SHAPE_LISTS } from './lists'
import { PACK_LIMITS, PACK_ROWS_MOST, wordsShown } from './manifest'
import type { PackSetFiles } from './manifest'
import { packsAreMarked } from './marked'
import { SAMPLE_LIMITS, SAMPLE_PICTURES_MOST, SET_SHOWN_LIMITS } from './sampleFiles'
import type { Sample, SamplePicture, SetShown } from './sampleFiles'
import { boundedTo, setSaid } from './sentence'

const INSTALL_ADDRESS = '/api/pack-install'

/** What an install would do with a pack, in the route's four words. */
const DOES = ['install', 'replace', 'same', 'left-out'] as const
type Does = (typeof DOES)[number]

/** A view or a rule that a pack brings, as much as the list shows of it under the row of its pack. */
export interface PlannedMember {
  /** Its id, as the door of extensions makes one. */
  id: string
  /** The id of its kind, as the answer said it. */
  kind: string
  /** Its name: one line of what draws. */
  name: string
  /** What the server says of it: one line of what draws. */
  says: string
}

/** A pack of the plan, as much as the list shows of it. */
export interface PlannedPack {
  /** Its folder's name as the answer said it: sent back letter for letter where the pack is ticked. */
  id: string
  name: string
  icons: number
  shapes: number
  /** What its icon set holds, in the server's sentences: what became of the words of its pictures first. Not there where it brings no set that an install writes. */
  iconSet?: string
  /** What of it an install would leave, in the server's sentences. */
  left: string[]
  does: Does
  /** The id of the pack that it would replace; null where it replaces none. */
  replaces: string | null
  /** Why it is left out, in the server's sentence; null where it is not. */
  why: string | null
  /** Its samples in the order of the answer: only of a pack that an install would write. */
  samples: Sample[]
  /** The views and rules that it brings, in the order of the answer: only of a pack that an install would write, and of one that is installed already while some can be added. */
  members: PlannedMember[]
  /** The ids of those that the install can also add, in the order of `members`. Not there where it can add none. */
  adds?: string[]
}

/** What an install of the packs of one folder would do. */
export interface Plan {
  /** The repository, as the server writes it. */
  from: string
  folder: string
  /** What the server says beside the packs. */
  said: string[]
  packs: PlannedPack[]
  /** Names this answer in the request that installs. */
  word: string
}

/** A plan as it comes: with the texts of the pictures of its samples and of the icon sets of its packs, which wait to be read and are no part of the plan that is kept. */
export interface PlanCame extends Plan {
  pictures: SamplePicture[]
  sets: SetShown[]
}

/** A pack that an install names, with what the plan said an install does with it. */
export interface Tick {
  id: string
  /** Of a pack that is installed already: `same`, only with `extensions`. */
  does: 'install' | 'replace' | 'same'
  /** Its views and rules that are new to the workspace are added too. */
  extensions?: true
}

/** What became of a view or a rule of a pack that asked for them. */
export interface MemberCame extends PlannedMember {
  /** The id of its pack. */
  pack: string
  /** False for one that was not added, and for one of which it is not known. */
  added: boolean
}

/** Whether an install writes a pack of which the plan says this. */
export const isWritten = (does: Does): does is 'install' | 'replace' => does === 'install' || does === 'replace'

/** What an install did, each pack by its id. `stopped` is the route's sentence where the install stopped at a pack; null where every pack was installed. */
export interface Installed {
  installed: string[]
  replaced: string[]
  notInstalled: { id: string; why: string }[]
  stopped: string | null
  /** What became of the views and rules of the packs that asked for them, those that were added first. */
  members: MemberCame[]
}

/** A refusal in the route's word and its sentence; both null where what came is no answer of the route, or nothing came. */
export interface Refused {
  refused: true
  code: string | null
  says: string | null
}

/** How many characters of one sentence of the route the page takes. */
export const SAYS_MOST = 400

/** How many characters of the sentence of one view or rule of a pack the page takes: the longest that the card of a pack makes of one is within it. */
export const MEMBER_SAYS_MOST = 500

/** The id of a kind as an answer may say it: lower-case letters, digits and hyphens, 32 at the most. */
const KIND_ID = /^[a-z0-9-]{1,32}$/

const said = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? boundedTo(value, SAYS_MOST) : null)
const count = (value: unknown): number => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0)
const isDoes = (value: unknown): value is Does => DOES.some((word) => word === value)
const idOf = (value: unknown): string | null => (isRaw(value) && typeof value.id === 'string' && value.id !== '' ? value.id : null)

/** The text of a file of a sample where the answer hands one of `most` signs at the most. The bounds are bytes of the file, and a text never has more signs than its file has bytes. */
const fileText = (value: unknown, most: number): string | null => (typeof value === 'string' && value.length <= most ? value : null)

/**
 * The samples that an answer hands for a pack: its first `PACK_LIMITS.samples` entries, a second one under one
 * id passed over. The file of a shape is read here and its text let go; the text of a picture is laid into
 * `pictures` under its sample.
 */
function readSamples(value: unknown, pictures: SamplePicture[]): Sample[] {
  const samples: Sample[] = []
  const ids = new Set<string>()
  for (const one of Array.isArray(value) ? value.slice(0, PACK_LIMITS.samples) : []) {
    const id = idOf(one)
    if (id === null || !isRaw(one) || ids.has(id)) continue
    ids.add(id)
    const file = fileText(one.shape, PACK_LIMITS.shapeBytes)
    const read = file === null ? null : readCopiedShape(id, file, COPIED_SHAPE_LISTS)
    const shape = read?.ok ? read.shape : null
    const sample: Sample = { name: shape?.name || id, kind: shape?.kind ?? null, fill: shape?.style?.fill ?? null }
    samples.push(sample)
    const text = fileText(one.picture, SAMPLE_LIMITS.pictureBytes)
    if (text !== null) pictures.push({ of: sample, text })
  }
  return samples
}

/**
 * What an answer hands of the icon set of a pack: its grammar and a few of its pictures, each a text within its
 * bound (`SET_SHOWN_LIMITS`). Null where any part of it is something else: a set is drawn whole or not at all.
 */
function setFilesOf(value: unknown): PackSetFiles | null {
  if (!isRaw(value) || !Array.isArray(value.pictures) || value.pictures.length > SET_SHOWN_LIMITS.pictures) return null
  const grammar = value.grammar === null ? null : fileText(value.grammar, SET_SHOWN_LIMITS.grammarBytes)
  const pictures = value.pictures.flatMap((one: unknown) => {
    const name = isRaw(one) ? fileText(one.name, PACK_LIMITS.fileName) : null
    const svg = isRaw(one) ? fileText(one.svg, SET_SHOWN_LIMITS.pictureBytes) : null
    return name && svg !== null ? [{ name, svg }] : []
  })
  return (grammar === null && value.grammar !== null) || pictures.length < value.pictures.length ? null : { grammar, pictures }
}

/** What an entry of an answer holds under a key of its own: nothing under a key that only its prototype has. */
const own = (entry: Raw, key: string): unknown => (Object.hasOwn(entry, key) ? entry[key] : undefined)

/** A text of an answer as one line of what draws, `most` characters at the most, a longer one cut; null where it is no text, or nothing of it shows. */
const lineOf = (value: unknown, most: number): string | null => (typeof value === 'string' ? wordsShown(value, most, boundedTo) || null : null)

/** A view or a rule of an answer; null where one of its four fields is not what it must be. */
function readMember(value: unknown): PlannedMember | null {
  if (!isRaw(value)) return null
  const id = own(value, 'id')
  const kind = own(value, 'kind')
  const named = own(value, 'name')
  // Where nothing of a name shows, the id stands as the name: none is without a line, so none is added unseen.
  const name = lineOf(named, EXTENSION_LIMITS.name) ?? (typeof named === 'string' && isExtensionId(id) ? id : null)
  const says = lineOf(own(value, 'says'), MEMBER_SAYS_MOST)
  return isExtensionId(id) && typeof kind === 'string' && KIND_ID.test(kind) && name !== null && says !== null ? { id, kind, name, says } : null
}

/**
 * The views and rules that an answer names for a pack: of its first `PACK_LIMITS.extensionFiles` entries those
 * that read as one, a second one under one id passed over. No entry after those is looked at.
 */
function readMembers(value: unknown): PlannedMember[] {
  const members: PlannedMember[] = []
  for (const one of Array.isArray(value) ? value.slice(0, PACK_LIMITS.extensionFiles) : []) {
    const member = readMember(one)
    if (member && !members.some(({ id }) => id === member.id)) members.push(member)
  }
  return members
}

/**
 * Which of these views and rules an answer says that the install can also add: none where it names one that is not
 * among them, since a yes adds every one that the answer names and a person says it to what the list shows.
 */
function readAdds(value: unknown, members: readonly PlannedMember[]): string[] {
  const named = new Set<unknown>(Array.isArray(value) ? value.slice(0, PACK_LIMITS.extensionFiles) : [])
  const shown = members.flatMap(({ id }) => (named.has(id) ? [id] : []))
  return shown.length === named.size ? shown : []
}

function readPlanned(value: unknown, pictures: SamplePicture[]): PlannedPack | null {
  const id = idOf(value)
  if (id === null || !isRaw(value) || !isDoes(value.does)) return null
  const { does } = value
  const holds = said(value.iconSet)
  const iconSet = holds === null ? null : setSaid(holds, said(value.iconSetWords) ?? undefined)
  const brought = does === 'left-out' ? [] : readMembers(value.extensions)
  const adds = readAdds(value.extensionsToAdd, brought)
  const members = isWritten(does) || adds.length > 0 ? brought : []
  return {
    id,
    name: typeof value.name === 'string' ? value.name : '',
    icons: count(value.icons),
    shapes: count(value.shapes),
    ...(iconSet !== null && { iconSet }),
    left: sentences(value.left),
    does,
    replaces: does === 'replace' && typeof value.replaces === 'string' ? value.replaces : null,
    why: does === 'left-out' ? said(value.why) : null,
    samples: isWritten(does) ? readSamples(value.sampleFiles, pictures) : [],
    members,
    ...(adds.length > 0 && { adds }),
  }
}

/**
 * The plan of an answer; null where the answer names no word or lists no packs. A pack is a row once: a second
 * one under the same id is passed over, with its samples. Of the pictures of the samples the first
 * `SAMPLE_PICTURES_MOST` are handed on; the sample of a later one is kept without it. What the answer hands of
 * the icon set of a pack is handed on where an install would write the pack with its set.
 */
function readPlan(answer: Raw): PlanCame | null {
  if (typeof answer.word !== 'string' || answer.word === '' || !Array.isArray(answer.packs)) return null
  const packs: PlannedPack[] = []
  const pictures: SamplePicture[] = []
  const sets: SetShown[] = []
  for (const one of answer.packs.slice(0, PACK_ROWS_MOST)) {
    const ofPack: SamplePicture[] = []
    const pack = readPlanned(one, ofPack)
    if (!pack || packs.some(({ id }) => id === pack.id)) continue
    packs.push(pack)
    pictures.push(...ofPack.slice(0, SAMPLE_PICTURES_MOST - pictures.length))
    const files = isWritten(pack.does) && pack.iconSet !== undefined && isRaw(one) ? setFilesOf(one.iconSetFiles) : null
    if (files) sets.push({ of: pack.id, files })
  }
  return { from: said(answer.from) ?? '', folder: said(answer.folder) ?? '', said: sentences(answer.said), packs, word: answer.word, pictures, sets }
}

const idsOf = (value: unknown): string[] => (Array.isArray(value) ? value.slice(0, PACK_ROWS_MOST).flatMap((one) => idOf(one) ?? []) : [])

/** What became of each view and rule in one list of an answer, for the packs that asked for them; no more entries are looked at than those packs can bring. */
function readCame(value: unknown, packs: readonly string[], added: boolean): MemberCame[] {
  const entries: unknown[] = Array.isArray(value) ? value.slice(0, packs.length * PACK_LIMITS.extensionFiles) : []
  return entries.flatMap((one) => {
    const pack = isRaw(one) ? packs.find((id) => id === own(one, 'pack')) : undefined
    const member = readMember(one)
    return pack === undefined || member === null ? [] : [{ ...member, pack, added }]
  })
}

function readInstalled(answer: Raw, error: string | null, write: readonly Tick[]): Installed {
  const stopped = (one: unknown): Installed['notInstalled'] => {
    const id = idOf(one)
    return id !== null && isRaw(one) ? [{ id, why: said(one.why) ?? '' }] : []
  }
  const asked = write.flatMap(({ id, extensions }) => (extensions ? [id] : []))
  const notInstalled = Array.isArray(answer.notInstalled) ? answer.notInstalled.slice(0, PACK_ROWS_MOST).flatMap(stopped) : []
  return { installed: texts(answer.installed).slice(0, PACK_ROWS_MOST), replaced: idsOf(answer.replaced), notInstalled, stopped: error, members: [...readCame(answer.added, asked, true), ...readCame(answer.notAdded, asked, false)] }
}

const NOT_ANSWERED: Refused = { refused: true, code: null, says: null }

/** The refusal that an answer holds: the route's, where it has both its word and its sentence. */
function refusalOf(fields: Raw | null): Refused {
  const says = said(fields?.error)
  return typeof fields?.code === 'string' && says !== null ? { refused: true, code: fields.code, says } : NOT_ANSWERED
}

/** Whether a refusal is about the text that was typed: the server's reader of addresses did not take it. */
export const refusesTheAddress = ({ code }: Refused): boolean => code === 'refused-address'

/** What the route answered a request, as it parsed; null where the asker ended the request through `signal`. Never rejects. */
async function send(body: unknown, signal?: AbortSignal): Promise<{ status: number; fields: Raw | null } | null> {
  try {
    const response = await fetch(INSTALL_ADDRESS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
    const fields: unknown = await response.json().catch(() => null)
    return signal?.aborted ? null : { status: response.status, fields: isRaw(fields) ? fields : null }
  } catch {
    return signal?.aborted ? null : { status: 0, fields: null }
  }
}

/**
 * Asks the server what an install of the packs of the folder at `address` would do. The address is sent as it
 * was handed in: the server's reader of addresses reads it, and the page has none. Null where the asker ended
 * the request through `signal`: the server then ends what it asked of GitHub too. On a page that no server of
 * packs handed out nothing is asked.
 */
export async function askPlan(address: string, signal: AbortSignal): Promise<PlanCame | Refused | null> {
  if (!packsAreMarked()) return NOT_ANSWERED
  const came = await send({ address }, signal)
  if (came === null) return null
  const plan = came.status === 200 && came.fields ? readPlan(came.fields) : null
  return plan ?? refusalOf(came.status === 200 ? null : came.fields)
}

/**
 * Asks the server to install the packs that `write` names of the plan that `word` names. It cannot be called
 * off: the server runs an install to its end once its first pack is being written.
 */
export async function askInstall(word: string, write: readonly Tick[]): Promise<Installed | Refused> {
  if (!packsAreMarked()) return NOT_ANSWERED
  const came = await send({ word, write })
  if (came?.fields && came.status === 200) return readInstalled(came.fields, null, write)
  if (came?.fields?.code === 'not-written') return readInstalled(came.fields, said(came.fields.error) ?? '', write)
  return refusalOf(came?.fields ?? null)
}
