/**
 * The page's side of an install of packs from a folder on GitHub (server/packInstall/planRoute.ts): one request
 * that asks what an install would do, and one that installs the packs a person ticked of that answer.
 *
 * The browser says who asks, and the route trusts nothing else: no header is written here but the type of the
 * body. Every word of an answer is a stranger's or the server's. Each field is read for what it must be, a text
 * is cut to a length, and of a pack only texts, counts and what an install would do are taken.
 */
import { isRaw, sentences, texts } from './client'
import type { Raw } from './client'
import { PACK_ROWS_MOST } from './manifest'
import { packsAreMarked } from './marked'
import { boundedTo } from './sentence'

const INSTALL_ADDRESS = '/api/pack-install'

/** What an install would do with a pack, in the route's four words. */
const DOES = ['install', 'replace', 'same', 'left-out'] as const
type Does = (typeof DOES)[number]

/** A pack of the plan, as much as the list shows of it. */
export interface PlannedPack {
  /** Its folder's name as the answer said it: sent back letter for letter where the pack is ticked. */
  id: string
  name: string
  icons: number
  shapes: number
  /** What of it an install would leave, in the server's sentences. */
  left: string[]
  does: Does
  /** The id of the pack that it would replace; null where it replaces none. */
  replaces: string | null
  /** Why it is left out, in the server's sentence; null where it is not. */
  why: string | null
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

/** A pack that an install names, with what the plan said an install does with it. */
export interface Tick {
  id: string
  does: 'install' | 'replace'
}

/** What an install did, each pack by its id. `stopped` is the route's sentence where the install stopped at a pack; null where every pack was installed. */
export interface Installed {
  installed: string[]
  replaced: string[]
  notInstalled: { id: string; why: string }[]
  stopped: string | null
}

/** A refusal in the route's word and its sentence; both null where what came is no answer of the route, or nothing came. */
export interface Refused {
  refused: true
  code: string | null
  says: string | null
}

/** How many characters of one sentence of the route the page takes. */
const SAYS_MOST = 400

const said = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? boundedTo(value, SAYS_MOST) : null)
const count = (value: unknown): number => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0)
const isDoes = (value: unknown): value is Does => DOES.some((word) => word === value)
const idOf = (value: unknown): string | null => (isRaw(value) && typeof value.id === 'string' && value.id !== '' ? value.id : null)

function readPlanned(value: unknown): PlannedPack | null {
  const id = idOf(value)
  if (id === null || !isRaw(value) || !isDoes(value.does)) return null
  const { does } = value
  return {
    id,
    name: typeof value.name === 'string' ? value.name : '',
    icons: count(value.icons),
    shapes: count(value.shapes),
    left: sentences(value.left),
    does,
    replaces: does === 'replace' && typeof value.replaces === 'string' ? value.replaces : null,
    why: does === 'left-out' ? said(value.why) : null,
  }
}

/** The plan of an answer; null where the answer names no word or lists no packs. A pack is a row once: a second one under the same id is passed over. */
function readPlan(answer: Raw): Plan | null {
  if (typeof answer.word !== 'string' || answer.word === '' || !Array.isArray(answer.packs)) return null
  const packs: PlannedPack[] = []
  for (const one of answer.packs.slice(0, PACK_ROWS_MOST)) {
    const pack = readPlanned(one)
    if (pack && !packs.some(({ id }) => id === pack.id)) packs.push(pack)
  }
  return { from: said(answer.from) ?? '', folder: said(answer.folder) ?? '', said: sentences(answer.said), packs, word: answer.word }
}

const idsOf = (value: unknown): string[] => (Array.isArray(value) ? value.slice(0, PACK_ROWS_MOST).flatMap((one) => idOf(one) ?? []) : [])

function readInstalled(answer: Raw, error: string | null): Installed {
  const stopped = (one: unknown): Installed['notInstalled'] => {
    const id = idOf(one)
    return id !== null && isRaw(one) ? [{ id, why: said(one.why) ?? '' }] : []
  }
  const notInstalled = Array.isArray(answer.notInstalled) ? answer.notInstalled.slice(0, PACK_ROWS_MOST).flatMap(stopped) : []
  return { installed: texts(answer.installed).slice(0, PACK_ROWS_MOST), replaced: idsOf(answer.replaced), notInstalled, stopped: error }
}

const NOT_ANSWERED: Refused = { refused: true, code: null, says: null }

/** The refusal that an answer holds: the route's, where it has both its word and its sentence. */
function refusalOf(fields: Raw | null): Refused {
  const says = said(fields?.error)
  return typeof fields?.code === 'string' && says !== null ? { refused: true, code: fields.code, says } : NOT_ANSWERED
}

/** Whether a refusal is about the text that was typed: the server's reader of addresses did not take it. */
export const refusesTheAddress = ({ code }: Refused): boolean => code === 'refused-address' || code === 'no-folder'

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
export async function askPlan(address: string, signal: AbortSignal): Promise<Plan | Refused | null> {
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
  if (came?.fields && came.status === 200) return readInstalled(came.fields, null)
  if (came?.fields?.code === 'not-written') return readInstalled(came.fields, said(came.fields.error) ?? '')
  return refusalOf(came?.fields ?? null)
}
