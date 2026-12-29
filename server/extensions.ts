import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { AGENT_LABEL } from '../src/api/agentLabel.mjs'
import { listingOf, tryExtension } from '../src/api/extensions'
import { isRecord, showLines } from '../src/api/fields'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { takeIconSetsHere } from '../src/extend/icons/here'
import { iconsKind } from '../src/extend/icons/kind'
import { isExtensionId, parseExtension } from '../src/extend/format'
import type { Extension } from '../src/extend/format'
import { kinds, workOf } from '../src/extend/kinds'
import { lookBeforeKnown, setKnown } from '../src/extend/known'
import type { Known, TakenOut } from '../src/extend/known'
import { SET_ID_TAKEN } from '../src/extend/packs/leftSays'
import { faultsSaid, ONLY_THE_PERSON, Shelf } from '../src/extend/shelf'
import type { Asker, ShelfAnswer, ShelfOptions, StreamNews } from '../src/extend/shelf'
import { settle } from '../src/extend/taking'
import type { ArchDocument } from '../src/model/types'
import { noRouteSaid } from './addressWritten'
import { FolderKeeper } from './folderKeeper'
import { packWithSet } from './packs'
import { EXTENSIONS_FOLDER } from './shelfFiles'

/**
 * The workspace's shelf of extensions: `<workspace>/extensions/<id>.superglass-ext.json`, one extension a file, and
 * the routes under `/api/extensions` (docs/api.md).
 *
 * - The RULES are `Shelf` of src/extend/shelf.ts, the class a tab with no workspace runs in memory: what is kept
 *   as offered, who may add, what a put back brings. WHERE the states lie is ./folderKeeper.ts, a keeper on a folder.
 * - A file's name is made from the checked id and from nothing a request chose (`agent.json` in the workspace
 *   starts programs). It is written through a temporary file and a rename, so a reader never sees half of one.
 * - Before a file changes or goes, what it held is kept under `extensions/.history/<id>/`, newest last, in a file
 *   that was not there; where it cannot be kept, nothing is changed and the answer says so. There are as many
 *   states as the kind says (10 of a view, 3 of an icon set), so that the folder a person copies stays small.
 *   What a put back replaced lies beside them (`….ahead.json`), as many again, until a new change. Of what was
 *   taken out, the last ten ids keep their states.
 * - The folder is looked at again at every question, and a file is read again when its time or size changed:
 *   one laid there by hand is seen at the next question, by the shelf and by this process's own list (which
 *   looks before it is read, once in a turn of the process). One that does not pass the door is listed with
 *   its fault and taken in nowhere; one whose name is not its id is passed over.
 * - A file is found under every ending that is read (src/model/fileEnds.ts) and is written and removed under the
 *   name that it has; a new one gets the ending that is written. An id that has more than one file is listed
 *   once, with a fault that names its files, and none of them is read or written: the earlier states are kept
 *   by id.
 * - Every step is done when it returns (the files are read and written in place), so two requests never
 *   interleave a read and a write of one extension.
 * - Two icon sets never share an id: no state of an icon set is kept under the id that the icon set of a pack
 *   of this workspace goes by while that set stands (`packSetInTheWay`; ./packs.ts leaves the set of a pack
 *   where the shelf was first).
 */

/** What an icon set would share its id with in this workspace: the icon set of a pack that stands, said in one sentence; null for any other extension. */
function packSetInTheWay(workspaceDir: string, { id, kind }: Extension): string | null {
  const pack = kind === iconsKind.id ? packWithSet(workspaceDir, id) : null
  return pack === null ? null : SET_ID_TAKEN(id, pack)
}

/**
 * The shelf of one workspace. The door is asked at every put and does not wait for a kind's work: open the shelf
 * with `openExtensionShelf`, which has every kind's work at hand first.
 */
export class ExtensionShelf extends Shelf {
  private readonly folder: FolderKeeper

  constructor(workspaceDir: string, options: Pick<ShelfOptions, 'now'> = {}) {
    const dir = path.resolve(workspaceDir)
    const folder = new FolderKeeper(path.join(dir, EXTENSIONS_FOLDER))
    super(folder, 'workspace', { ...options, elsewhere: (next) => packSetInTheWay(dir, next) })
    this.folder = folder
  }

  /**
   * A mark that moves with everything the file of an id holds. The list carries it, and a tab that holds the
   * state reads it anew when the mark differs: a file changed by hand, every stamp as it was, is shown too.
   */
  markOf(id: string): string | undefined {
    return this.folder.markOf(id)
  }
}

/** What a shelf holds at one look: its list, and what was taken out of it. */
interface Held {
  list: Known[]
  out: TakenOut[]
}

/** The shelf whose list this process holds (the one that was laid last), with what it held at its last look. */
let laid: { shelf: ExtensionShelf; held: Held } | null = null
/** Whether a folder was looked at in this turn of the process: one look a turn, however many read the list in it. */
let lookedThisTurn = false

/** What the shelf holds now. This is the turn's look at its folder. */
function lookAt(shelf: ExtensionShelf): Held {
  if (!lookedThisTurn) {
    lookedThisTurn = true
    setImmediate(() => {
      lookedThisTurn = false
    })
  }
  return { list: shelf.list(), out: shelf.takenOut() }
}

/** Whether two looks found the same: a file that did not change is read once, so its state is the same object. */
function sameHeld(a: Held, b: Held): boolean {
  return (
    a.list.length === b.list.length &&
    a.out.length === b.out.length &&
    a.list.every((entry, i) => entry.id === b.list[i].id && entry.extension === b.list[i].extension && entry.fault === b.list[i].fault && entry.canPutBack === b.list[i].canPutBack && entry.canPutNewer === b.list[i].canPutNewer) &&
    a.out.every((one, i) => one.id === b.out[i].id && one.kind === b.out[i].kind && one.name === b.out[i].name && one.accepted === b.out[i].accepted)
  )
}

/**
 * Lays what a shelf holds as this process's own list (`known` of src/extend/known.ts) and settles what is taken
 * in here: a taker that is pure runs in the server too, so that what the server answers of views and of icon
 * sets is what a tab shows.
 */
function layHeld(shelf: ExtensionShelf, held: Held): Held {
  laid = { shelf, held }
  setKnown(held.list, held.out)
  void settle()
  return held
}

function lay(shelf: ExtensionShelf): Held {
  return layHeld(shelf, lookAt(shelf))
}

/**
 * Before this process's list is read (`lookBeforeKnown`): the folder is looked at again, and the list laid anew
 * where it holds something else than at the last look, so that the server answers of a file that was laid,
 * changed or removed by hand what its shelf would. A look is a listing of the folder and a stat of each file,
 * so it is made once in a turn of the process.
 */
function lookAgain(): void {
  if (!laid || lookedThisTurn) return
  const held = lookAt(laid.shelf)
  if (!sameHeld(held, laid.held)) layHeld(laid.shelf, held)
}

/**
 * The shelf of a workspace, ready to be asked: the kinds this build reads are registered, the work of each is at
 * hand, and this process's own list follows the shelf from now on. For the server, and for the command line on a
 * folder with no server.
 */
export async function openExtensionShelf(workspaceDir: string): Promise<ExtensionShelf> {
  registerBuiltInKinds()
  // What this process answers of icon sets (the catalogue, a drawing put in a set) is what a tab shows: the taker is pure.
  takeIconSetsHere()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
  const shelf = new ExtensionShelf(workspaceDir)
  lay(shelf)
  shelf.on(() => lay(shelf))
  lookBeforeKnown(lookAgain)
  return shelf
}

export interface ExtensionRoutes {
  shelf: ExtensionShelf
  /** The diagram a try names, with the scenario its tab has in hand; refuses for one that is not there. */
  diagram: (id: string) => Promise<{ document: ArchDocument; scenario?: string }>
  /** Sends the news of a change to every open stream. */
  tell: (news: StreamNews) => void
  maxBody: number
  send: (res: ServerResponse, status: number, body: unknown) => void
  readJson: (req: IncomingMessage, limit: number) => Promise<unknown>
  /** Refuses the request; never returns. */
  fail: (status: number, message: string, details?: Record<string, unknown>) => never
}

/** Who asks, by the label of a request (`X-Superglass-Client`): `mcp` is an agent, anything else a person. */
export const askerOf = (label: string): Asker => (label === AGENT_LABEL ? 'agent' : 'person')

/** Why the shelf takes no accept of whoever asks under this label, in its own sentence; null where it takes one. */
export const acceptRefusal = (label: string): string | null => (askerOf(label) === 'agent' ? ONLY_THE_PERSON : null)

/** One step on the shelf that a request with this label asks: the news of it goes to every open stream with the label. */
export function toldOf({ shelf, tell }: Pick<ExtensionRoutes, 'shelf' | 'tell'>, label: string, step: () => ShelfAnswer): ShelfAnswer {
  const stop = shelf.on((news) => tell({ ...news, from: label }))
  try {
    return step()
  } finally {
    stop()
  }
}

/** What `POST …/state` may say: a switch, and from a person's own page that what was offered is added. */
function stateAsked(body: unknown): { on?: boolean; accepted?: boolean } | null {
  if (!isRecord(body)) return null
  const { on, accepted } = body
  const said = [on, accepted].filter((value) => value !== undefined)
  if (said.length === 0 || said.some((value) => typeof value !== 'boolean')) return null
  return { ...(typeof on === 'boolean' ? { on } : {}), ...(typeof accepted === 'boolean' ? { accepted } : {}) }
}

/**
 * Everything under `/api/extensions`, after the checks every API request goes through. `parts` is the address
 * after `extensions`; `label` is who asks (`askerOf`).
 */
export function extensionRoutes(routes: ExtensionRoutes): (req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams, label: string) => Promise<void> {
  const { shelf, send, fail } = routes

  // An answer may quote a file or what was sent: its notes, its sentence and its faults go through `showLines`, as a tool says them.
  const answered = (res: ServerResponse, answer: ShelfAnswer | Extract<Awaited<ReturnType<typeof tryExtension>>, { ok: true }>): void => {
    if (answer.ok) send(res, 200, { ...answer, notes: answer.notes.map(showLines) })
    else send(res, answer.status, { error: showLines(answer.error), ...(answer.problems ? { problems: answer.problems.map(showLines) } : {}) })
  }

  return async (req, res, parts, query, label) => {
    const method = req.method ?? 'GET'
    const by = askerOf(label)
    const [id, action] = parts
    const allow = (...methods: string[]): void => {
      if (!methods.includes(method)) fail(405, `${method} is not supported here. Use ${methods.join(' or ')}.`, { allow: methods })
    }
    const told = (step: () => ShelfAnswer): ShelfAnswer => toldOf(routes, label, step)

    if (id === undefined) {
      allow('GET')
      const { list, out } = lay(shelf)
      const listing = listingOf(list, out)
      // Beside what a script reads of each: which ways are open, and the mark under which a tab holds its state.
      const extensions = listing.extensions.map((row, index) => {
        const { extension, canPutBack, canPutNewer } = list[index]
        return { ...row, canPutBack: canPutBack === true, canPutNewer: canPutNewer === true, ...(extension ? { mark: shelf.markOf(row.id) } : {}) }
      })
      // `?whole=x-a,x-b`: those extensions as kept, in the same answer as their list. A tab reads what is new to
      // it this way: the list and the states are of one moment, and an id that went meanwhile is not asked for.
      const asked = new Set((query.get('whole') ?? '').split(',').filter(Boolean))
      const whole = Object.fromEntries(list.flatMap((entry) => (entry.extension && asked.has(entry.id) ? [[entry.id, entry.extension]] : [])))
      return send(res, 200, { ...listing, extensions, ...(asked.size > 0 ? { whole } : {}) })
    }

    if (action === undefined) {
      allow('GET', 'PUT', 'DELETE')
      if (method === 'GET') {
        const kept = shelf.read(id)
        return kept ? send(res, 200, kept) : fail(404, shelf.noSuch(id))
      }
      if (method === 'DELETE') return answered(res, told(() => shelf.remove(id, by)))
      const body = await routes.readJson(req, routes.maxBody)
      if (query.get('try') === '1') {
        const of = query.get('diagram')
        const tried = await tryExtension(body, of === null ? undefined : await routes.diagram(of))
        // What passes the door is asked what a put of it is asked: an id that is taken outside the shelf is refused in the put's own sentence.
        const sent = tried.ok ? parseExtension(body) : undefined
        return answered(res, (sent?.ok ? shelf.refusedElsewhere(sent.extension) : null) ?? tried)
      }
      // An extension is kept under its own id: one that says another id than the address is not taken, so that
      // nothing is written where the caller did not look. One with no usable id is the door's to refuse, whole.
      const says = isRecord(body) ? body.id : undefined
      if (isExtensionId(says) && says !== id) {
        const problem = `The address names "${isExtensionId(id) ? id : 'another id'}" and the extension says "${says}": send it to its own id.`
        return answered(res, { ok: false, status: 422, error: faultsSaid([problem]), problems: [problem] })
      }
      return answered(res, told(() => shelf.put(body, by, { accept: query.get('accept') === '1', merge: query.get('merge') === '1' })))
    }

    if (action === 'state' && parts.length === 2) {
      allow('POST')
      const change = stateAsked(await routes.readJson(req, routes.maxBody))
      if (!change) return fail(400, 'Send { "on": true } or { "on": false } to switch an extension. The app itself sends { "accepted": true } when its person adds one.')
      return answered(res, told(() => shelf.setState(id, change, by)))
    }

    // A state back, and forward again: what a put back replaced is kept ahead until a new change.
    if ((action === 'undo' || action === 'redo') && parts.length === 2) {
      allow('POST')
      return answered(res, told(() => (action === 'undo' ? shelf.putBack(id, by) : shelf.putNewer(id, by))))
    }

    return fail(404, noRouteSaid(method, `/api/extensions/${parts.join('/')}`))
  }
}
