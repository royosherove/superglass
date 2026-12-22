import { partOfAddress } from '../api/addressPart'
import { AGENT_LABEL } from '../api/agentLabel.mjs'
import { headersSaying } from '../api/wire.mjs'
import { isRecord, parseExtension } from './format'
import type { Extension, ParsedExtension } from './format'
import type { Known, TakenOut } from './known'
import { noSuchExtension, refusedAtTheDoor } from './shelf'
import type { Asker, News, ShelfAnswer, StreamNews } from './shelf'
import { SHELF_ADDRESS } from './workspace'

/**
 * The workspace's shelf as a tab holds it: every change is asked of the server's routes (server/extensions.ts),
 * which keep the rules, and what the server lists is read into a list of the tab's own. The same methods as a
 * shelf in memory, each answering a promise.
 *
 * What the server hands over goes through the tab's own door before it is listed (`read`): a tab never takes in
 * what its own build cannot read. A reading is at most two requests: the list, and the list once more with the
 * states it must read.
 *
 * The news of a change this tab asked for as a person is told here, once it is listed; the stream's echo of it is
 * told by its label and passed over. A change asked for as an agent (a script that plays one) is heard as any
 * agent's is: from the diagram's stream.
 */

/** One row of the server's list, as far as the tab reads it. */
interface Row {
  id: string
  /** Moves with what the server keeps under the id: the tab holds a state for as long as its row says the same mark. */
  mark: string
  canPutBack: boolean
  canPutNewer: boolean
  fault?: string
}

const NO_ANSWER = "The server that keeps this workspace's extensions did not answer. Nothing was changed."

function rowsOf(listing: unknown): Row[] {
  const rows = isRecord(listing) && Array.isArray(listing.extensions) ? listing.extensions : []
  return rows.flatMap((row: unknown): Row[] => {
    if (!isRecord(row) || typeof row.id !== 'string') return []
    const fault = typeof row.fault === 'string' ? { fault: row.fault } : {}
    return [{ id: row.id, mark: String(row.mark ?? ''), canPutBack: row.canPutBack === true, canPutNewer: row.canPutNewer === true, ...fault }]
  })
}

function takenOutOf(listing: unknown): TakenOut[] {
  const rows = isRecord(listing) && Array.isArray(listing.takenOut) ? listing.takenOut : []
  return rows.flatMap((row: unknown): TakenOut[] =>
    isRecord(row) && typeof row.id === 'string' && typeof row.kind === 'string' && typeof row.name === 'string' ? [{ id: row.id, kind: row.kind, name: row.name, accepted: row.accepted === true }] : [],
  )
}

/** The state of one id as kept, where a list was asked to carry it (`?whole=`). */
function wholeOf(listing: unknown, id: string): unknown {
  return isRecord(listing) && isRecord(listing.whole) && Object.hasOwn(listing.whole, id) ? listing.whole[id] : undefined
}

export class WorkspaceShelf {
  private readonly label: string
  private readonly read: (kept: unknown) => Promise<ParsedExtension>
  private entries: Known[] = []
  /** The mark each state the tab holds was read under, by id. */
  private marks = new Map<string, string>()
  private out: TakenOut[] = []
  private readonly listeners = new Set<(news?: News) => void>()
  /** One reading of the list after another: what is listed never goes back to an older answer. */
  private reading: Promise<unknown> = Promise.resolve()

  /** `label` names this tab in its requests; `read` is the tab's door for a kept extension, the kind's work loaded first. */
  constructor(label: string, read: (kept: unknown) => Promise<ParsedExtension>) {
    this.label = label
    this.read = read
  }

  list(): Known[] {
    return this.entries
  }

  takenOut(): TakenOut[] {
    return this.out
  }

  /** Tells after each reading of the list: with the news where a change is known, with none where it was only read again. */
  on(listener: (news?: News) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Takes a list the server answered. `again` names an id whose state is asked for anew whatever its row says.
   * The states it must read are asked for in ONE answer with their list (`?whole=`), so that the two are of one
   * moment: an extension that went meanwhile is simply not there, and no request for it fails.
   */
  take(listing: unknown, again?: string, news?: News): Promise<void> {
    const step = this.reading.then(async () => {
      const wanted = rowsOf(listing).flatMap((row) => (row.fault === undefined && !this.held(row, row.id === again) ? [row.id] : []))
      const whole = wanted.length === 0 ? listing : await this.listingWith(wanted)
      // The server did not answer the second question: what is listed stays.
      if (whole === null) return
      const next: Known[] = []
      const marks = new Map<string, string>()
      for (const row of rowsOf(whole)) {
        const entry = await this.entryOf(row, wholeOf(whole, row.id), row.id === again)
        if (!entry) continue
        next.push(entry)
        if (entry.extension) marks.set(row.id, row.mark)
      }
      this.entries = next
      this.marks = marks
      this.out = takenOutOf(whole)
      for (const listener of [...this.listeners]) listener(news)
    })
    this.reading = step.catch(() => undefined)
    return step
  }

  /** Reads the server's list again. Answers false where the server did not answer: what is listed stays. */
  async refresh(again?: string, news?: News): Promise<boolean> {
    const answer = await this.ask('GET', SHELF_ADDRESS, undefined, 'person')
    if (answer?.status !== 200) return false
    await this.take(answer.body, again, news)
    return true
  }

  /** News from a diagram's stream: the list is read again and the news passed on, but for this tab's own echo. */
  async heard(news: StreamNews): Promise<void> {
    if (news.from === this.label) return
    const { id, kind, what, by } = news
    await this.refresh(id, { id, kind, what, by })
  }

  async put(input: unknown, by: Asker, opts: { accept?: boolean } = {}): Promise<ShelfAnswer> {
    // The tab's own door first: what it refuses needs no request, and what is sent is what the check made of it.
    const sent = parseExtension(input)
    if (!sent.ok) return refusedAtTheDoor(sent)
    const answer = await this.changeOf('PUT', sent.extension.id, opts.accept ? '?accept=1' : '', sent.extension, by)
    return answer.ok ? { ...answer, notes: sent.notes } : answer
  }

  setState(id: string, change: { on?: boolean; accepted?: boolean }, by: Asker): Promise<ShelfAnswer> {
    return this.changeOf('POST', id, '/state', change, by)
  }

  remove(id: string, by: Asker): Promise<ShelfAnswer> {
    return this.changeOf('DELETE', id, '', undefined, by)
  }

  putBack(id: string, by: Asker = 'person'): Promise<ShelfAnswer> {
    return this.changeOf('POST', id, '/undo', undefined, by)
  }

  putNewer(id: string, by: Asker = 'person'): Promise<ShelfAnswer> {
    return this.changeOf('POST', id, '/redo', undefined, by)
  }

  /**
   * One change asked of the route of one extension. An id that can be no part of an address names no
   * extension: it is answered as the server answers one that is not there, and nothing is asked.
   */
  private async changeOf(method: string, id: string, rest: string, body: unknown, by: Asker): Promise<ShelfAnswer> {
    const part = partOfAddress(id)
    if (part === undefined) return { ok: false, status: 404, error: noSuchExtension(id, this.entries.map((entry) => entry.id)) }
    return this.change(method, `${SHELF_ADDRESS}/${part}${rest}`, body, by)
  }

  /** The list with the states of `ids` as they are kept, in one answer; null where the server does not answer. */
  private async listingWith(ids: readonly string[]): Promise<unknown> {
    const answer = await this.ask('GET', `${SHELF_ADDRESS}?whole=${ids.map(encodeURIComponent).join(',')}`, undefined, 'person')
    return answer?.status === 200 ? answer.body : null
  }

  /**
   * The state this tab holds for a row, while the row's mark says that the server keeps the same; else null. The
   * mark moves with everything that is kept (a switch, a change inside the content, a file changed by hand).
   */
  private held(row: Row, again: boolean): Extension | null {
    const held = this.entries.find((entry) => entry.id === row.id)?.extension
    return held && !again && this.marks.get(row.id) === row.mark ? held : null
  }

  /**
   * What the tab lists for one row: its fault, the state it holds, or the state as kept (`kept`) through the tab's
   * own door. Null for a row whose state did not come with it: it was put between the two answers, and its own
   * news brings it.
   */
  private async entryOf(row: Row, kept: unknown, again: boolean): Promise<Known | null> {
    if (row.fault !== undefined) return { id: row.id, extension: null, fault: row.fault }
    const held = this.held(row, again)
    const ways = { canPutBack: row.canPutBack, canPutNewer: row.canPutNewer }
    if (held) return { id: row.id, extension: held, ...ways }
    if (kept === undefined) return null
    const read = await this.read(kept)
    return read.ok ? { id: row.id, extension: read.extension, ...ways } : { id: row.id, extension: null, fault: read.problems[0] }
  }

  /** One change asked of the server. When it is kept the list is read again, and a person's own change is told. */
  private async change(method: string, address: string, body: unknown, by: Asker): Promise<ShelfAnswer> {
    const answer = await this.ask(method, address, body, by)
    if (!answer) return { ok: false, status: 503, error: NO_ANSWER }
    const said = isRecord(answer.body) ? answer.body : {}
    if (answer.status !== 200 || said.ok !== true) {
      const error = typeof said.error === 'string' ? said.error : `The server answered ${answer.status}.`
      const problems = Array.isArray(said.problems) ? said.problems.filter((problem): problem is string => typeof problem === 'string') : []
      return problems.length > 0 ? { ok: false, status: answer.status, error, problems } : { ok: false, status: answer.status, error }
    }
    const kept = said as Extract<ShelfAnswer, { ok: true }>
    await this.refresh(kept.id, by === 'person' ? { id: kept.id, kind: kept.extension.kind, what: kept.what, by } : undefined)
    // What is listed went through this tab's door; what went from the shelf is as the server says it was.
    const listed: Extension | null | undefined = this.entries.find((entry) => entry.id === kept.id)?.extension
    return { ...kept, extension: listed ?? kept.extension, notes: [] }
  }

  private async ask(method: string, address: string, body: unknown, by: Asker): Promise<{ status: number; body: unknown } | null> {
    try {
      const response = await fetch(address, {
        method,
        cache: 'no-store',
        headers: { ...headersSaying({ client: by === 'agent' ? AGENT_LABEL : this.label }), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      return { status: response.status, body: (await response.json()) as unknown }
    } catch {
      return null
    }
  }
}
