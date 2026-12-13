import path from 'node:path'
import { readPackAddresses, sourceSaid } from '../../src/extend/packs/source'
import { NAME } from '../../src/name.mjs'
import { AT_MOST, MOST_REQUEST, bodyOf, saysJson } from '../linked'
import type { LinkedRequest } from '../linked'
import { pressRefusal } from '../ownPage'
import { JSON_AND_NOTHING_ELSE, PACKS_FOLDER } from '../packs'
import { lookAtAddress, namesFolders, noFolderSaid } from './lookAddress'
import type { FoldersNamed } from './lookAddress'
import { planInstall } from './write'

/**
 * `POST /api/pack-install`: what an install of the packs of one folder on GitHub would do in this workspace,
 * answered to the app's own page. It is the look and the plan of `superglass pack install` and nothing after
 * them: nothing is written anywhere, and nothing of the zip, the look or the plan is kept once the answer left.
 *
 * The request is `{ "address": "<owner/repo/folder>" }` and no other field, 8 KB at the most. The address is
 * read by the reader of the command (`readPackAddresses`), and what is asked, answered and logged is made of
 * what that reader answered, never of the text that was sent.
 *
 * Who is answered: the app's own page, on a server that answers this computer alone (`pressRefusal`). A program
 * that writes a browser's headers is taken for the page, so the route holds itself to limits of its own, whoever
 * asks: one look at a time, and as many looks a minute and an hour as the server downloads linked diagrams
 * (`AT_MOST` of ../linked.ts), counted apart from those.
 *
 * It answers `200 { from, folder, commit, into, said, notLookedAt, packs }`: the repository as the command
 * prints it, the folder that the address names, the commit that the zip says, the full path of the workspace's
 * folder of packs, what the look says beside the packs, how many folders it did not look at, and for each pack
 * its card with what an install would do with it (`does`). Every refusal is `{ error, code }`:
 * - 403 `pack-install-needs-this-computer`, `pack-install-needs-the-app`: asked before anything is read.
 * - 415 `needs-json`, 413 `request-too-large`, 400 `bad-request`: the request itself.
 * - 422 `refused-address` with `rule`, in the reader's own sentence; `no-folder` for a repository alone.
 * - 409 `no-plan`: the workspace's folder of packs cannot take an install, said before GitHub is asked where
 *   it is known by then; `busy`. 429 `too-many`.
 * - 502 with the word and the sentence of the look (./lookAddress.ts): what the way out answered in place of a
 *   zip, why the zip was not read, or what it does not hold.
 * - 500 `failed`: something nobody foresaw, and no word of it.
 *
 * Each look that went out is one line of the server's log: the host and what came of it, or that whoever asked
 * went away; never the address, the name of a pack or a word of a card.
 */

const ROUTE = '/api/pack-install'

const NEEDS = {
  'needs-this-computer': 'This server answers other computers too, or this request came from one: a pack on GitHub is looked at only on the computer the server runs on, for the app it serves there.',
  'needs-the-app': `A pack on GitHub is looked at for the ${NAME.display} app this server serves, and for nothing else: a request must say that it comes from that page.`,
} as const
const NEEDS_JSON = 'A request for a pack on GitHub is sent as JSON, with Content-Type: application/json.'
const REQUEST_TOO_LARGE = `The request is larger than a request for a pack on GitHub can be (${MOST_REQUEST / 1024} KB).`
const WHAT_TO_SEND = 'Send { "address": "owner/repo/folder" } and nothing else.'
const BUSY = 'Another pack on GitHub is being looked at. Try again when that has ended.'
/** What is said at each of the two limits, in the order of `AT_MOST`. */
const TOO_MANY = [
  (most: number): string => `This server looks at ${most} packs on GitHub a minute at the most. Try again in a minute.`,
  (most: number): string => `This server looks at ${most} packs on GitHub an hour at the most. Try again later.`,
] as const
const FAILED = 'Something went wrong on the server.'
/** What the log says of a look whose asker left before its answer. */
const WENT_AWAY = 'whoever asked went away'

/** When each look of the last hour went out. */
let began: number[] = []

/** True while a look is under way: this route has one at a time in the whole server. */
let busy = false

/** What a request is answered. */
interface Told {
  status: number
  body: Record<string, unknown>
}

/** What a look that went out is answered, and what the log says of it. */
interface Answer extends Told {
  said: string
}

const told = (status: number, code: string, error: string, more: Record<string, unknown> = {}): Told => ({ status, body: { error, code, ...more } })

const noPlan = (why: string): Told => told(409, 'no-plan', why)

/** What the log says of a failure nobody foresaw: its kind alone, never its words. */
const unforeseen = (error: unknown): string => `failed unexpectedly (${error instanceof Error ? error.name : 'no error'})`

/** The address that a request names; null where the body is anything but a JSON object with that one field, a text. */
function addressSent(body: string): string | null {
  let sent: unknown
  try {
    sent = JSON.parse(body)
  } catch {
    return null
  }
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return null
  const { address, ...more } = sent as Record<string, unknown>
  return typeof address === 'string' && Object.keys(more).length === 0 ? address : null
}

/** Why one more look is one too many now, or null. */
function overTheRate(now: number): string | null {
  began = began.filter((at) => AT_MOST.some(({ within }) => now - at < within))
  const reached = AT_MOST.findIndex(({ within, most }) => began.filter((at) => now - at < within).length >= most)
  return reached < 0 ? null : TOO_MANY[reached](AT_MOST[reached].most)
}

/** Why no look goes out now, or null: what can be refused without GitHub is refused before GitHub is asked. */
function notNow(dir: string, now: number): Told | null {
  const stands = planInstall(dir, [])
  if ('refused' in stands) return noPlan(stands.refused)
  if (busy) return told(409, 'busy', BUSY)
  const tooMany = overTheRate(now)
  return tooMany === null ? null : told(429, 'too-many', tooMany)
}

/** One look that goes out, and the plan for what it found. It never throws, and the route is free when it has answered. */
async function planOf(download: FoldersNamed, dir: string, gone: AbortSignal): Promise<Answer> {
  busy = true
  try {
    const looked = await lookAtAddress(download, gone)
    if ('refused' in looked) return { ...told(502, looked.refused, looked.said), said: looked.refused }
    // One address names one folder, so the look of that folder is the only one.
    const { commit, looks: [look] } = looked
    const plan = planInstall(dir, look.packs)
    if ('refused' in plan) return { ...noPlan(plan.refused), said: 'no plan' }
    const packs = look.packs.map((pack, at) => ({ ...pack.card, ...plan[at] }))
    const body = { from: sourceSaid(download), folder: download.folders[0], commit, into: path.join(dir, PACKS_FOLDER), said: look.said, notLookedAt: look.notLookedAt, packs }
    return { status: 200, body, said: `a plan for ${packs.length} ${packs.length === 1 ? 'pack' : 'packs'}` }
  } catch (error) {
    return { ...told(500, 'failed', FAILED), said: unforeseen(error) }
  } finally {
    busy = false
  }
}

export async function packInstallRoute({ req, res, parts, thisComputerOnly, dir, send, fail }: LinkedRequest): Promise<void> {
  // Laid before anything is answered, so that a refusal carries them as an answer does: a card holds a stranger's words.
  for (const [name, value] of Object.entries(JSON_AND_NOTHING_ELSE)) res.setHeader(name, value)
  const tell = ({ status, body }: Told): void => send(res, status, body)
  const notPressed = pressRefusal(req, thisComputerOnly)
  if (notPressed) return tell(told(403, `pack-install-${notPressed}`, NEEDS[notPressed]))
  const method = req.method ?? 'GET'
  if (parts.length > 0) return fail(404, `There is no ${method} ${ROUTE}/${parts.join('/')}. See docs/api.md for the endpoints.`)
  if (method !== 'POST') return fail(405, `${method} is not supported here. Use POST.`, { allow: ['POST'] })
  if (!saysJson(req)) return tell(told(415, 'needs-json', NEEDS_JSON))

  const body = await bodyOf(req)
  if (body === null) return tell(told(413, 'request-too-large', REQUEST_TOO_LARGE))
  const address = addressSent(body)
  if (address === null) return tell(told(400, 'bad-request', WHAT_TO_SEND))
  const download = readPackAddresses([address])
  if ('refused' in download) return tell(told(422, 'refused-address', download.said, { rule: download.refused }))
  if (!namesFolders(download)) return tell(told(422, 'no-folder', noFolderSaid(download)))

  const log = (said: string): void => console.error(`Pack install: ${new URL(download.zipAddress).host}: ${said}.`)
  const now = Date.now()
  let refused: Told | null
  try {
    refused = notNow(dir, now)
  } catch (error) {
    log(unforeseen(error))
    return tell(told(500, 'failed', FAILED))
  }
  if (refused) return tell(refused)
  // An asker whose connection has closed already will not say so again: nothing is begun for nobody.
  if (res.destroyed) return
  began.push(now)
  // An asker that goes away before the answer leaves no request to the host behind it.
  const gone = new AbortController()
  res.once('close', () => gone.abort())
  const answer = await planOf(download, dir, gone.signal)
  log(gone.signal.aborted ? WENT_AWAY : answer.said)
  if (!gone.signal.aborted) tell(answer)
}
