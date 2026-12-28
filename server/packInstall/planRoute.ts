import path from 'node:path'
import { describe } from '../../src/extend/format'
import { byHandWithout } from '../../src/extend/packs/addsSaid'
import { readPackAddresses, sourceSaid } from '../../src/extend/packs/source'
import type { PackDownload } from '../../src/extend/packs/source'
import { NAME } from '../../src/name.mjs'
import { noRouteSaid } from '../addressWritten'
import { acceptRefusal, askerOf, toldOf } from '../extensions'
import type { ExtensionRoutes } from '../extensions'
import { AT_MOST, CUT_SHORT, ENDED_EARLY, MOST_REQUEST, bodyOf, saysJson } from '../linked'
import type { LinkedRequest } from '../linked'
import { pressRefusal } from '../ownPage'
import { JSON_AND_NOTHING_ELSE, PACKS_FOLDER } from '../packs'
import { extensionsAreLinked } from './heldForPlan'
import { SHOWN_FOR_MS, forget, install, installSent, keepShown, offeredTo, offersOf, shownFor, stillAsShown } from './installShown'
import type { Offered, Shown } from './installShown'
import { inWorkspace, LOOK_LIMITS } from './look'
import type { Looked, MemoryPack } from './look'
import { addressOf, lookingAtAddress, namedIn } from './lookAddress'
import { addMembersShown, membersOfPlan, toAdd } from './membersWithInstall'
import type { MembersOfPlan } from './membersWithInstall'
import { packOfTheApp } from './ownPack'
import { sampleFilesOf } from './sampleFiles'
import { setShownOf } from './setShown'
import { isWritten, planInstall } from './write'
import type { Planned } from './write'

/**
 * `POST /api/pack-install`, for the app's own page: what an install of the packs of one folder on GitHub, or
 * of a whole repository there, would do in this workspace, and then the install of what that answer showed.
 *
 * THE FIRST REQUEST is `{ "address": "<owner/repo/folder>" }`, or `"<owner/repo>"` for the whole repository,
 * and no other field. It is the look and the plan
 * of `superglass pack install` and nothing after them: nothing is written. One thing it plans its own way: a
 * pack under an id that a pack of the app has is left out (`withoutOwn`). The address is read by the reader
 * of the command (`readPackAddresses`), and what is asked, answered and logged is made of what that reader
 * answered, never of the text that was sent. It answers `200 { from, folder, commit, into, said, notLookedAt,
 * packs, word }`: the repository as the command prints it, the folder that the address names (the empty text
 * where it names the repository alone), the commit that
 * the zip says, the full path of the workspace's folder of packs, what the look says beside the packs, how
 * many folders it did not look at, for each pack its card with what an install would do with it (`does`) and,
 * where an install would write it, the files of its samples as text (`sampleFiles`, ./sampleFiles.ts), a few
 * files of its icon set as the check of a set wrote them out (`iconSetFiles`, ./setShown.ts) and the views and
 * rules that it brings as the command names them (`extensions`, ./membersWithInstall.ts; on a pack that is
 * installed already too, while one of them can be added) with the ids of those
 * that the second request can add (`extensionsToAdd`), and a random word under which the server keeps what this
 * answer showed (./installShown.ts).
 *
 * THE SECOND REQUEST is `{ "word": "<the word of an answer>", "write": [{ "id", "does" }] }` and no other
 * field: packs of that answer, each with the `does` that it showed, install or replace. One that showed
 * `extensionsToAdd` may also say `"extensions": true`, and nothing else in its place; one that showed `same` is
 * named only with that, and none of its files is written. The request names no address and
 * no commit. The server asks for the zip of the commit that the answer showed, plans again, and writes the
 * packs named with the writer of the command, only where the new plan says of each what the answer said. It
 * answers `200 { from, folder, commit, into, installed, replaced, notInstalled, originNotKept }`, the four
 * lists as `superglass pack install --json` names them. Where a pack said `extensions`, its views and rules are
 * added once the packs are written, for the packs that stand, on the shelf of this server, as what was shown of
 * each: the answer then has `added` and `notAdded` too, as the command names them.
 *
 * Who is answered: the app's own page, on a server that answers this computer alone (`pressRefusal`). A program
 * that writes a browser's headers is taken for the page, so the route holds itself to limits of its own, whoever
 * asks: one look at a time, an install among them and held until its last pack is written, and as many looks a
 * minute and an hour as the server downloads linked diagrams (`AT_MOST` of ../linked.ts), counted apart from
 * those and an install counted as a look. A look that leaves a lookup of a name behind holds the route until
 * that lookup ends or has been waited for long enough.
 *
 * Every refusal is `{ error, code }`, in this order, and each writes nothing:
 * - 403 `pack-install-needs-this-computer`, `pack-install-needs-the-app`: asked before anything is read.
 * - 415 `needs-json`, 413 `request-too-large`, 400 `bad-request`: the request itself. A request that ends
 *   before its body has come is answered nothing, and the log gets one line.
 * - 403 `pack-install-needs-the-person`: views and rules are asked for under the label of an agent, of whom the
 *   shelf takes no accept (`acceptRefusal`). The word stays good.
 * - 422 `refused-address` with `rule`, in the reader's own sentence.
 * - 409 `not-shown`: no answer is kept for the word. 409 `not-as-shown`: a pack named is not one that the
 *   answer said an install would write, or not with that `does`.
 * - 409 `no-plan`: the workspace's folder of packs cannot take an install, said before GitHub is asked where
 *   it is known by then; `busy`. 429 `too-many`.
 * - 502 with the word and the sentence of the look (./lookAddress.ts): what the way out answered in place of a
 *   zip, why the zip was not read, what it does not hold, or that it is of another commit than the one shown.
 * - 409 `not-as-shown`: what an install would do with a pack named has changed since it was shown.
 * - 409 `not-written` with the four lists: the writer stopped at a pack, in its own sentence. What was
 *   written before it stays, and the packs after it are not tried. `added` and `notAdded` as above.
 * - 500 `failed`: something nobody foresaw, and no word of it.
 *
 * Once the first pack is being written an install runs to its end, the adding of views and rules with it, whether or not its asker is still there.
 * Each look that went out is one line of the server's log: the host and what came of it (for an install, how
 * many packs were written of how many, and how many views and rules were added of how many), or that whoever asked went away; never the address, a word, the name
 * of a pack or a word of a card.
 */

const ROUTE = '/api/pack-install'

const NEEDS = {
  'needs-this-computer': 'This server answers other computers too, or this request came from one: a pack on GitHub is looked at only on the computer the server runs on, for the app it serves there.',
  'needs-the-app': `A pack on GitHub is looked at for the ${NAME.display} app this server serves, and for nothing else: a request must say that it comes from that page.`,
} as const
const NEEDS_JSON = 'A request for a pack on GitHub is sent as JSON, with Content-Type: application/json.'
const REQUEST_TOO_LARGE = `The request is larger than a request for a pack on GitHub can be (${MOST_REQUEST / 1024} KB).`
const WHAT_TO_SEND = `Send { "address": "owner/repo/folder" } and nothing else to see what an install would do. To install, send { "word", "write": [{ "id", "does" }] } and nothing else: the word of that answer and 1 to ${LOOK_LIMITS.packs} of its packs, each once, with "does" as the answer said it, install or replace. A pack of the answer that has "extensionsToAdd" may also say "extensions": true: those views and rules are then added too. One that is installed already, "same", is named only with that.`
const NOT_SHOWN = `This server holds no answer for that word: it was used, is older than ${SHOWN_FOR_MS / 60_000} minutes, or was never given. Nothing was installed. Look at the address again.`
const NOT_AS_SHOWN = 'What an install would do here has changed since it was shown, so nothing was installed. Look at the address again.'
const OWN_PACK = (own: string): string => `${NAME.display} comes with a pack ${describe(own)} of its own, so this one is left out here. The command ${NAME.command} pack install installs it beside that one.`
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

/**
 * True while a look is under way: this route has one at a time in the whole server. A lookup of a name cannot
 * be called off, so a look is under way until nothing of its request is, or until a lookup that outlasts its
 * answer has been waited for long enough (`Going.free` of ../outside.ts).
 */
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

/** What a request sends: the address of the first form or the word and the ticks of the second; null where the body is neither. */
function whatIsSent(body: string): { address: string } | ReturnType<typeof installSent> {
  let sent: unknown
  try {
    sent = JSON.parse(body)
  } catch {
    return null
  }
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return null
  const { address, ...more } = sent as Record<string, unknown>
  if (address === undefined) return installSent(more)
  return typeof address === 'string' && Object.keys(more).length === 0 ? { address } : null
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

/** What a look found, and the plan for it. */
interface Found {
  commit: string
  look: Looked<MemoryPack>
  plan: Planned[]
}

/**
 * The plan of the command, but for a pack that it would write under an id that a pack of the app has: the
 * command installs such a pack beside the app's own and says so, and this route leaves it out.
 */
const withoutOwn = (packs: readonly MemoryPack[], plan: readonly Planned[]): Planned[] =>
  plan.map((planned, at) => {
    const own = isWritten(planned) ? packOfTheApp(packs[at].row.id) : undefined
    return own === undefined ? planned : { does: 'left-out', why: OWN_PACK(own) }
  })

/** What a look that went out is answered once it has found something. */
type AnswerOf = (found: Found) => Answer | Promise<Answer>

/**
 * One look that goes out and the plan for what it found, handed on for the answer; null where whoever asked
 * had left when the look ended, so that nothing is written for nobody. It never throws, and the route is free
 * when the look has settled and its answer is made.
 */
async function looked(download: PackDownload, dir: string, gone: AbortSignal, answerOf: AnswerOf): Promise<Answer | null> {
  let free: Promise<void> = Promise.resolve()
  busy = true
  try {
    const looking = lookingAtAddress(download, gone)
    free = looking.free
    const came = await looking.answer
    if (gone.aborted) return null
    if ('refused' in came) return { ...told(502, came.refused, came.said), said: came.refused }
    // One address names one folder, or its repository whole, so there is one look.
    const { commit, looks: [found] } = came
    // Each pack as it lands in this workspace: an icon set whose id the shelf of its extensions holds is left, and the plan says so.
    const look = { ...found, packs: found.packs.map((pack) => inWorkspace(dir, pack)) }
    const plan = planInstall(dir, look.packs)
    if ('refused' in plan) return { ...noPlan(plan.refused), said: 'no plan' }
    return await answerOf({ commit, look, plan: withoutOwn(look.packs, plan) })
  } catch (error) {
    return { ...told(500, 'failed', FAILED), said: unforeseen(error) }
  } finally {
    void free.then(() => {
      busy = false
    })
  }
}

/** The folder that the one address of a request names: the empty text where it names the repository alone. */
const folderOf = (download: PackDownload): string => namedIn(download)[0]

/**
 * The same folder, or the same repository whole, at the commit that a plan showed, read again by the reader of
 * addresses: the zip that an install asks for is the reader's own writing. Where the reader does not read back
 * the repository, the folder and the commit that were written, no word is handed out: the plan fails as
 * something nobody foresaw.
 */
function atCommit(download: PackDownload, commit: string): PackDownload {
  const folder = folderOf(download)
  const pinned = readPackAddresses([addressOf({ ...download, ref: commit }, folder)])
  if ('refused' in pinned) throw new Error('The reader of addresses refused an address of its own writing.')
  const read = [pinned.owner, pinned.repo, ...namedIn(pinned), pinned.refIs, pinned.ref]
  if (read.join(' ') !== [download.owner, download.repo, folder, 'commit', commit].join(' ')) throw new Error('The reader of addresses read another address than was written.')
  return pinned
}

/** What the answer says of the views and rules of a pack. Where the second request can add some of them, the line of what is left that says how each file is added by hand goes; it goes too where the folder of extensions is a link (`linked`), since nothing is added there by hand either. */
function extensionsSaid({ card }: MemoryPack, members: MembersOfPlan['ofPack'][number], linked: boolean): Record<string, unknown> {
  const extensionsToAdd = members ? toAdd(members.shown) : []
  return {
    ...(members && { extensions: members.cards }),
    ...(extensionsToAdd.length > 0 && { extensionsToAdd }),
    ...((linked || extensionsToAdd.length > 0) && { left: byHandWithout(card.left, Infinity) }),
  }
}

/** The answer of the first form: what an install would do, and a word under which what it showed is kept. */
const planFor = (download: PackDownload, dir: string): AnswerOf => async ({ commit, look, plan }) => {
  const from = sourceSaid(download)
  const samples = sampleFilesOf(look.packs, plan)
  const sets = setShownOf(look.packs, plan)
  // They stand beside the card that the look made, never in it: the sum that an install compares does not hold them.
  const { ofPack, read } = await membersOfPlan(dir, look.packs, plan)
  const linked = extensionsAreLinked(dir)
  const packs = look.packs.map((pack, at) => ({ ...pack.card, ...plan[at], ...(samples[at] && { sampleFiles: samples[at] }), ...(sets[at] && { iconSetFiles: sets[at] }), ...extensionsSaid(pack, ofPack[at], linked) }))
  const offered = offersOf(look.packs, plan).map(({ said }) => said)
  const members = new Map(look.packs.flatMap((pack, at) => (ofPack[at] ? [[pack.row.id, ofPack[at].shown] as const] : [])))
  const word = keepShown({ workspace: dir, download: atCommit(download, commit), from, offered, members, read }, Date.now())
  const body = { from, folder: folderOf(download), commit, into: path.join(dir, PACKS_FOLDER), said: look.said, notLookedAt: look.notLookedAt, packs, word }
  return { status: 200, body, said: `a plan for ${packs.length} ${packs.length === 1 ? 'pack' : 'packs'}` }
}

/** Who asks this route, and the shelf that this server holds with the way its news goes to open tabs. */
interface Adds {
  label: string
  extensions: Pick<ExtensionRoutes, 'shelf' | 'tell'>
}

/** What a request that installs wants: the packs as they were shown, and the ids of those whose views and rules are added too. */
interface Wanted {
  packs: readonly Offered[]
  withMembers: ReadonlySet<string>
}

/** The answer of the second form: the packs named are written, where an install would still do with each what was shown, and then the views and rules that were asked for are added. */
const installFor = (shown: Shown, { packs, withMembers }: Wanted, dir: string, { label, extensions }: Adds): AnswerOf => async ({ commit, look, plan }) => {
  const { from, download } = shown
  const offers = stillAsShown(packs, offersOf(look.packs, plan))
  if (offers === null) return { ...told(409, 'not-as-shown', NOT_AS_SHOWN), said: 'nothing written: not-as-shown' }
  const written = offers.filter(({ said }) => said.does !== 'same')
  const { lists, stopped } = await install(dir, written, { from: download, folder: folderOf(download), commit })
  const adding = offers.flatMap(({ pack }) => (withMembers.has(pack.row.id) ? [{ pack, shown: shown.members.get(pack.row.id) ?? [] }] : []))
  const became = adding.length === 0 ? null : await addMembersShown({
    dir,
    port: { put: async (extension, how) => toldOf(extensions, label, () => extensions.shelf.put(extension, askerOf(label), how)) },
    packs: adding,
    standing: [...lists.installed, ...offers.flatMap(({ said }) => (said.does === 'same' ? [said.id] : []))],
    read: shown.read,
  })
  const more = { from, folder: folderOf(download), commit, into: path.join(dir, PACKS_FOLDER), ...lists, ...became }
  const asked = adding.flatMap((one) => toAdd(one.shown)).length
  const wrote = written.length === 0 ? [] : [`wrote ${lists.installed.length} of ${written.length} ${written.length === 1 ? 'pack' : 'packs'}`]
  const said = [...wrote, ...(became === null ? [] : [`added ${became.added.length} of ${asked} views and rules`])].join(', ')
  return stopped === null ? { status: 200, body: more, said } : { ...told(409, 'not-written', stopped, more), said }
}

/** A look to begin: the folder or the repository to ask for, what its answer is made of, and what is done the moment it begins. */
interface Begins {
  download: PackDownload
  answerOf: AnswerOf
  begun: () => void
}

/** The look that a request of the first form begins, or why none. */
function planAsked(address: string, dir: string): Told | Begins {
  const download = readPackAddresses([address])
  if ('refused' in download) return told(422, 'refused-address', download.said, { rule: download.refused })
  return { download, answerOf: planFor(download, dir), begun: () => undefined }
}

/** The look that a request of the second form begins, or why none. Its word is good once: it is forgotten when the look begins. */
function installAsked({ word, ticks }: NonNullable<ReturnType<typeof installSent>>, dir: string, adds: Adds): Told | Begins {
  const withMembers = new Set(ticks.flatMap(({ id, extensions }) => (extensions ? [id] : [])))
  const notThePerson = withMembers.size > 0 ? acceptRefusal(adds.label) : null
  if (notThePerson !== null) return told(403, 'pack-install-needs-the-person', notThePerson)
  const shown = shownFor(word, dir, Date.now())
  if (shown === null) return told(409, 'not-shown', NOT_SHOWN)
  const packs = offeredTo(ticks, shown)
  if (packs === null) return told(409, 'not-as-shown', NOT_AS_SHOWN)
  return { download: shown.download, answerOf: installFor(shown, { packs, withMembers }, dir, adds), begun: () => forget(word) }
}

export async function packInstallRoute({ req, res, parts, thisComputerOnly, dir, send, fail, label, extensions }: LinkedRequest & Adds): Promise<void> {
  // Laid before anything is answered, so that a refusal carries them as an answer does: a card holds a stranger's words.
  for (const [name, value] of Object.entries(JSON_AND_NOTHING_ELSE)) res.setHeader(name, value)
  const tell = ({ status, body }: Told): void => send(res, status, body)
  const notPressed = pressRefusal(req, thisComputerOnly)
  if (notPressed) return tell(told(403, `pack-install-${notPressed}`, NEEDS[notPressed]))
  const method = req.method ?? 'GET'
  if (parts.length > 0) return fail(404, noRouteSaid(method, `${ROUTE}/${parts.join('/')}`))
  if (method !== 'POST') return fail(405, `${method} is not supported here. Use POST.`, { allow: ['POST'] })
  if (!saysJson(req)) return tell(told(415, 'needs-json', NEEDS_JSON))

  const body = await bodyOf(req)
  if (body === CUT_SHORT) return console.error(`Pack install: ${ENDED_EARLY}.`)
  if (body === null) return tell(told(413, 'request-too-large', REQUEST_TOO_LARGE))
  const sent = whatIsSent(body)
  if (sent === null) return tell(told(400, 'bad-request', WHAT_TO_SEND))
  const asked = 'address' in sent ? planAsked(sent.address, dir) : installAsked(sent, dir, { label, extensions })
  if ('status' in asked) return tell(asked)
  const { download, answerOf, begun } = asked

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
  begun()
  // An asker that goes away before the answer leaves no request to the host behind it.
  const gone = new AbortController()
  res.once('close', () => gone.abort())
  const answer = await looked(download, dir, gone.signal, answerOf)
  log(answer?.said ?? WENT_AWAY)
  if (answer !== null && !gone.signal.aborted) tell(answer)
}
