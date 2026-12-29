import { show } from '../api/fields'
import { EXTENSION_LIMITS, faultsIn, fitsRemembered, parseExtension } from './format'
import { idSaid } from './id'
import type { Extension, ParsedExtension } from './format'
import { kindOf, workAtHand } from './kinds'
import type { Known, TakenOut } from './known'

/**
 * A shelf of extensions: ONE set of rules, whatever keeps what is on it.
 *
 * A shelf holds the extensions of one workspace: it stamps what it keeps, keeps a new one as OFFERED until a
 * person adds it, keeps the earlier states of each to be put back, and tells what happened. `Shelf` is those
 * rules; a `ShelfKeeper` is where the states lie.
 *
 * "Put back" WALKS BACK, a state each time, as far as the kind keeps states (`KindRow.keeps`). What a put back
 * replaces is kept AHEAD, and "newer" brings that back, a state each time; a new change empties what is ahead,
 * as any undo does. So each id has two piles beside its present state: `behind` and `ahead`. They are the
 * states of ONE extension: what is ADDED where nothing stood begins anew, with nothing of an earlier extension
 * of that id to go back to. An OFFER there leaves them: it takes nothing from what a person can put back.
 *
 * The server's shelf keeps files in the workspace's folder `extensions/` (server/folderKeeper.ts); a tab with no
 * workspace behind it keeps a `MemoryShelf` for the life of the page. Both are this class, so the two answer
 * alike.
 *
 * `by` is who asks: `agent` for the app's own agent and for an agent on the MCP server, else `person`. That a
 * new extension waits for a person's button is a RULE FOR THOSE AGENTS, NOT A FENCE: who asks is a label the
 * caller writes, so a program that can send a request to this machine's server, run a command or write the
 * workspace's folder can add what a person can, as it can change a drawing's file today.
 *
 * Pure: no React, no DOM.
 */

type NewsWhat = 'offered' | 'changed' | 'accepted' | 'on' | 'off' | 'removed' | 'back' | 'newer'

/** What happened to which extension, by whom: what a shelf tells. */
export interface News {
  id: string
  kind: string
  what: NewsWhat
  by: Asker
}

/** The news of the workspace's shelf as a stream carries it to every tab: `from` is the label of the request that made the change, by which a tab tells its own echo. */
export type StreamNews = News & { from: string }

/** The two piles of other states an id has: what it held before each change, and what each put back replaced. */
export type Pile = 'behind' | 'ahead'

/** The pile a state goes to when one is taken from `pile` in its place. */
const ACROSS: Record<Pile, Pile> = { behind: 'ahead', ahead: 'behind' }

/** What a step that takes a state from this pile is, as the news says it. */
const STEP: Record<Pile, NewsWhat> = { behind: 'back', ahead: 'newer' }

export type Asker = 'agent' | 'person'

/**
 * What a look at a pile for its newest state found, by the names that the keeper has for the states of an id: that
 * state, and in `names` all that was read to find it: its own name, and those above it that are no state. What could
 * not be read just now is not among them.
 */
export interface NewestRead {
  state: Extension | undefined
  names: readonly string[]
}

/** Why a keeper did not do what it was told: `says` is one sentence. `overtaken` where what the id has is no longer what the step read, or has a second file by now: something else changed it since. */
export interface InTheWay {
  says: string
  overtaken?: true
}

export type ShelfAnswer =
  | { ok: true; id: string; what: NewsWhat; extension: Extension; notes: string[] }
  /** `status` is what a route answers with; `error` one sentence; `problems` the faults of what was sent. */
  | { ok: false; status: number; error: string; problems?: string[] }

/**
 * Where a shelf keeps what it holds. Every method is done when it returns, so a shelf's own steps never
 * interleave. A keeper knows no rule: it lists, reads, writes and removes what it is told.
 */
export interface ShelfKeeper {
  /**
   * Runs one step on an id: all that the step reads, keeps and writes is of the one place that the keeper opens as
   * the step begins. Answers what is in the way, in one sentence handed to `refused`, where that place or what the
   * id has cannot be read: the step is then not run. What changes something here is called in a step alone.
   */
  during(id: string, step: () => ShelfAnswer, refused: (inTheWay: string) => ShelfAnswer): ShelfAnswer
  /** What is on the shelf now, in the order it came; what was laid there and does not pass the door, with its fault. */
  entries(): Known[]
  read(id: string): Extension | undefined
  /** Keeps a state as the present one of its id. Answers what is in the way where it cannot be kept. */
  write(extension: Extension): InTheWay | null
  /** Takes the present state of an id away. Answers what is in the way where it cannot. */
  remove(id: string): InTheWay | null
  /** Whether what the id has is still what the running step wrote. No, where it cannot be read. */
  stillHolds(id: string): boolean
  /** Lays a state on a pile of its id, as its newest, and answers the name that it has there; or what is in the way where it cannot be kept: the pile is then as it was. With `lastOfAll` its id is the last one of `remembered` after it. */
  remember(pile: Pile, state: Extension, lastOfAll?: boolean): { name: string } | InTheWay
  /** Whether a state that lies before the one with this name, on a pile of its id, is the same as `state` to the letter. */
  liesBefore(pile: Pile, state: Extension, name: string): boolean
  /** Leaves the newest `most` states on a pile of an id. */
  trim(pile: Pile, id: string, most: number): void
  /** The newest state on a pile of an id, left where it is. What cannot be read now is passed over. */
  newest(pile: Pile, id: string): NewestRead
  /** Takes the states of an id with these names off its piles, and no other. */
  drop(id: string, names: readonly string[]): void
  /** The ids that have a state on this pile; the one whose pile was laid on last comes last. */
  remembered(pile: Pile): string[]
  /** Empties a pile of an id. */
  forget(pile: Pile, id: string): void
}

// Three refusals that the tools and the command line pass on word for word: exported for the tests that hold
// them there (mcp/extend.test.ts, src/api/extensions.test.ts) as well as here.
export const ONLY_THE_PERSON = 'Only the person adds an extension to their app: the card in the app has the button.'

/** The refusal of one more than a shelf holds, by where the shelf is kept: a workspace's folder, or a page alone. */
export function shelfFull(where: 'workspace' | 'page'): string {
  return `This ${where} holds ${EXTENSION_LIMITS.extensions} extensions, the most there can be. Take one out first.`
}

export function noSuchExtension(id: string, ids: readonly string[]): string {
  return `There is no extension "${idSaid(id)}". Extensions: ${ids.length > 0 ? ids.join(', ') : 'none'}.`
}

/**
 * What is said where the pile a step takes from holds nothing: with the id it is the refusal of that step;
 * without, what the greyed button of the id's own row says.
 */
export function nothingOn(pile: Pile, id?: string): string {
  const whose = id === undefined ? '' : ` for ${show(id)}`
  return pile === 'behind' ? `Nothing to put back${whose}.` : `Nothing newer to bring back${whose}.`
}

function refusal(status: number, error: string, problems?: string[]): ShelfAnswer {
  return problems ? { ok: false, status, error, problems } : { ok: false, status, error }
}

/** The refusal of a step for what is in the way where the states lie, as the keeper says it. */
const refusedInTheWay = (inTheWay: string): ShelfAnswer => refusal(409, inTheWay)

/** The refusal of something that passed the door and has one fault where it would be kept: the sentence says what to send in its place. */
function refusedFor(problem: string): ShelfAnswer {
  return refusal(422, faultsSaid([problem]), [problem])
}

/** The sentence over the faults of something that did not pass the door. */
export function faultsSaid(problems: readonly string[]): string {
  const faults = faultsIn(problems)
  return faults === 1 ? 'This extension was not taken: it has 1 fault.' : `This extension was not taken: it has ${faults} faults.`
}

/** The refusal of a change to an id whose place is taken by something a person laid there and the door does not read. */
function unreadSaid(id: string, fault: string | undefined): string {
  return `"${id}" is kept here as a file that this app does not read: ${fault ?? 'It does not pass the door.'} Mend that file or remove it, then send this again.`
}

/** What a shelf answers for something the door refused: 413 where it was its length, else 422, with every fault. */
export function refusedAtTheDoor(read: Extract<ParsedExtension, { ok: false }>): ShelfAnswer {
  return refusal(read.tooLong ? 413 : 422, faultsSaid(read.problems), read.problems)
}

/**
 * `next` with what its kind asked to be kept for good, now that it takes the place of `before`: the kind's own
 * answer (`KindWork.remembers`) where it gives one that may be kept, else what `before` carried.
 */
function withRemembered(next: Extension, before: Extension): Extension {
  const said = workAtHand(next.kind)?.remembers?.(before.remembered, before.content as never, next.content as never)
  const remembered = said !== undefined && fitsRemembered(said) ? (JSON.parse(JSON.stringify(said)) as unknown) : before.remembered
  const stamped: Extension = { ...next, remembered }
  if (remembered === undefined) delete stamped.remembered
  return stamped
}

/**
 * What is kept after something that passed the door is put on the shelf. A new id is kept as offered unless a
 * person adds it at once (`accept`); an id that is there keeps `accepted` and `on` and is a change.
 */
function afterPut(before: Extension | undefined, read: Extension, by: Asker, opts: { accept: boolean; now: string }): { next: Extension; what: NewsWhat } {
  const accepted = (before?.accepted ?? false) || opts.accept
  const stamped: Extension = { ...read, by, made: before?.made || opts.now, changed: opts.now, accepted, on: before?.on ?? true }
  return { next: before ? withRemembered(stamped, before) : stamped, what: before?.accepted ? 'changed' : accepted ? 'accepted' : 'offered' }
}

/**
 * What is kept after a state from a pile takes the place of the present one. What is added now stays added. What
 * is not on the shelf now, or is only offered there, is added again by a person's step alone: an agent's brings
 * it back as an OFFER, and the card asks, since only the person adds an extension to their app.
 */
function afterStep(kept: Extension, now: Extension | undefined, by: Asker, from: Pile): { next: Extension; what: NewsWhat } {
  const accepted = now?.accepted === true || (kept.accepted && by === 'person')
  const stepped: Extension = { ...kept, accepted }
  return { next: now ? withRemembered(stepped, now) : stepped, what: accepted ? STEP[from] : 'offered' }
}

/** How many earlier states of a member of this kind are kept. */
function keepsOf(kind: string): number {
  return Math.max(1, kindOf(kind)?.keeps ?? 3)
}

/** What an extension says of itself, as it would be sent: no stamp of its keeper. */
function asSent(extension: Extension, content: unknown): unknown {
  const { format, version, id, kind, contract, name, about } = extension
  return { format, version, id, kind, contract, name, about, content }
}

export interface ShelfOptions {
  now?: () => string
  /**
   * What else, where the shelf is kept, goes by the id of this extension already: one sentence that says what to
   * do, or null. Asked before a state that was sent or switched becomes the present one of its id: one that
   * shares its id with something outside the shelf is not kept. A state that comes back off a pile of its id is
   * not asked about: the shelf held the id for it all the while it lay there.
   */
  elsewhere?: (next: Extension) => string | null
}

/** The rules of a shelf, over whatever keeps its states. Every method answers at once. */
export class Shelf {
  private readonly keeper: ShelfKeeper
  private readonly where: 'workspace' | 'page'
  private readonly now: () => string
  private readonly elsewhere: (next: Extension) => string | null
  private readonly listeners = new Set<(news: News) => void>()

  constructor(keeper: ShelfKeeper, where: 'workspace' | 'page', options: ShelfOptions = {}) {
    this.keeper = keeper
    this.where = where
    this.now = options.now ?? (() => new Date().toISOString())
    this.elsewhere = options.elsewhere ?? (() => null)
  }

  /** Everything on the shelf, in the order it came, each with the ways that are open; what does not pass the door is listed with its fault. */
  list(): Known[] {
    const behind = new Set(this.keeper.remembered('behind'))
    const ahead = new Set(this.keeper.remembered('ahead'))
    return this.keeper.entries().map((entry) => (entry.extension ? { ...entry, canPutBack: behind.has(entry.id), canPutNewer: ahead.has(entry.id) } : entry))
  }

  read(id: string): Extension | undefined {
    return this.keeper.read(id)
  }

  /** What was taken out and can be put back: the last state of each, in the order they went. */
  takenOut(): TakenOut[] {
    return this.idsOut().flatMap((id) => {
      const last = this.keeper.newest('behind', id).state
      return last ? [{ id, kind: last.kind, name: last.name, accepted: last.accepted }] : []
    })
  }

  /** The refusal of an id that is not on this shelf, in a sentence that lists what is. */
  noSuch(id: string): string {
    return noSuchExtension(
      id,
      this.keeper.entries().flatMap((entry) => (entry.extension ? [entry.id] : [])),
    )
  }

  /** Tells after each change. Answers what stops it. */
  on(listener: (news: News) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Adds or changes. Needs the kind's work at hand (the door is asked here). `accept` is a person's own "add at
   * once": a file chosen in the app, an example, the command line's `--accept`; an agent is refused it. `merge`
   * lays what was sent over what is kept, where the kind can (`KindWork.merges`); a kind that cannot is put whole.
   */
  put(input: unknown, by: Asker, opts: { accept?: boolean; merge?: boolean } = {}): ShelfAnswer {
    if (opts.accept && by === 'agent') return refusal(403, ONLY_THE_PERSON)
    const sent = parseExtension(input)
    if (!sent.ok) return refusedAtTheDoor(sent)
    return this.keeper.during(sent.extension.id, () => this.putNow(sent, by, opts), refusedInTheWay)
  }

  private putNow(sent: Extract<ParsedExtension, { ok: true }>, by: Asker, opts: { accept?: boolean; merge?: boolean }): ShelfAnswer {
    const id = sent.extension.id
    const entries = this.keeper.entries()
    const unread = this.unread(id, entries)
    if (unread) return unread
    const before = this.keeper.read(id)
    if (before && before.kind !== sent.extension.kind) {
      const was = kindOf(before.kind)?.name.toLowerCase() ?? before.kind
      return refusedFor(`"${id}" is a ${was} on this shelf, and an extension keeps its kind. Take it out first, or give this one another id.`)
    }
    if (!before && this.isFull(entries)) return refusal(409, shelfFull(this.where))
    const read = opts.merge && before ? this.merged(before, sent.extension) : sent
    if (!read.ok) return refusedAtTheDoor(read)
    const { next, what } = afterPut(before, read.extension, by, { accept: opts.accept === true, now: this.now() })
    const piles = (): void => {
      // An offer leaves what was taken out where it is: only what a person adds takes its place for good.
      if (!before && next.accepted) this.keeper.forget('behind', id)
      this.keeper.forget('ahead', id)
    }
    return this.keep(next, what, by, before, piles, sent.notes)
  }

  /** Switches it on or off; and, for a person, adds what was offered. */
  setState(id: string, change: { on?: boolean; accepted?: boolean }, by: Asker): ShelfAnswer {
    return this.keeper.during(id, () => this.setStateNow(id, change, by), refusedInTheWay)
  }

  private setStateNow(id: string, change: { on?: boolean; accepted?: boolean }, by: Asker): ShelfAnswer {
    const before = this.keeper.read(id)
    if (!before) return refusal(404, this.noSuch(id))
    if (change.accepted !== undefined && by === 'agent') return refusal(403, ONLY_THE_PERSON)
    if (change.accepted === false) return refusal(422, 'An extension that was added is taken out, not un-added: "accepted" can only be set to true.')
    const on = change.on ?? before.on
    const accepted = before.accepted || change.accepted === true
    const what: NewsWhat = accepted !== before.accepted ? 'accepted' : on ? 'on' : 'off'
    if (on === before.on && accepted === before.accepted) return { ok: true, id, what, extension: before, notes: [] }
    // A switch is a change to put back; adding what was offered is not a state to go back to, and leaves the piles.
    const next = { ...before, on, accepted }
    return on === before.on ? this.keep(next, what, by) : this.keep(next, what, by, before, () => this.keeper.forget('ahead', id))
  }

  /** Takes it out. It can be put back. */
  remove(id: string, by: Asker): ShelfAnswer {
    return this.keeper.during(id, () => this.removeNow(id, by), refusedInTheWay)
  }

  private removeNow(id: string, by: Asker): ShelfAnswer {
    const before = this.keeper.read(id)
    if (!before) return refusal(404, this.noSuch(id))
    // Last of all: of what is taken out the oldest goes for good, and that is never this one.
    const inTheWay = this.keeping('behind', before, () => this.keeper.remove(id), true)
    if (inTheWay) return refusedInTheWay(inTheWay.says)
    this.keeper.forget('ahead', id)
    this.forgetTheOldestOut()
    this.tell({ id, kind: before.kind, what: 'removed', by })
    return { ok: true, id, what: 'removed', extension: before, notes: [] }
  }

  /**
   * Puts back what was there before the last change, switch or removal: added as it was for a person, offered
   * for an agent (`afterStep`). A second "put back" goes one state further back, as far as states are kept. What
   * each replaces is kept ahead, for `putNewer`.
   */
  putBack(id: string, by: Asker = 'person'): ShelfAnswer {
    return this.keeper.during(id, () => this.step(id, by, 'behind'), refusedInTheWay)
  }

  /** The way forward again: brings back what the last "put back" replaced, a state each time, until a new change. */
  putNewer(id: string, by: Asker = 'person'): ShelfAnswer {
    return this.keeper.during(id, () => this.step(id, by, 'ahead'), refusedInTheWay)
  }

  /** The newest state on the pile `from` takes the place of the present one, which goes to the pile across. */
  private step(id: string, by: Asker, from: Pile): ShelfAnswer {
    const nothing = refusal(409, nothingOn(from, id))
    if (!this.keeper.remembered(from).includes(id)) return nothing
    const entries = this.keeper.entries()
    const unread = this.unread(id, entries)
    if (unread) return unread
    const now = this.keeper.read(id)
    if (!now && this.isFull(entries)) return refusal(409, shelfFull(this.where))
    const { state: kept, names } = this.keeper.newest(from, id)
    if (!kept) {
      // What was read on the pile and is no state goes, so that the way is not shown as open.
      this.keeper.drop(id, names)
      return nothing
    }
    const { next, what } = afterStep(kept, now, by, from)
    // By name: a state that could not be read at this look was not shown, and stays. So does the one that came back,
    // where something else has written over it already: the pile then has the only copy of it.
    const takenOff = (): void => {
      if (this.keeper.stillHolds(id)) this.keeper.drop(id, names)
    }
    // The id was this shelf's while the state lay on its pile: nothing outside the shelf is asked.
    return this.settle(next, what, by, { pile: ACROSS[from], state: now }, takenOff)
  }

  /**
   * The refusal that a put of this extension meets where its id is taken outside the shelf
   * (`ShelfOptions.elsewhere`), or null. Keeps nothing: a try asks it too, and so says of the id what the put says.
   */
  refusedElsewhere(sent: Extension): ShelfAnswer | null {
    const shared = this.elsewhere(sent)
    return shared ? refusedFor(shared) : null
  }

  /** Keeps `next` as `settle` does, unless its id is taken outside the shelf (`refusedElsewhere`). */
  private keep(next: Extension, what: NewsWhat, by: Asker, before?: Extension, piles: () => void = () => {}, notes: string[] = []): ShelfAnswer {
    return this.refusedElsewhere(next) ?? this.settle(next, what, by, { pile: 'behind', state: before }, piles, notes)
  }

  /**
   * Writes `next` as the present state of its id and tells of it. What stood before it is kept on its pile first.
   * `piles` lays the id's piles as they are after it: once the state is kept, before anybody is told, so that
   * whoever hears reads which ways are open.
   */
  private settle(next: Extension, what: NewsWhat, by: Asker, before: { pile: Pile; state: Extension | undefined }, piles: () => void, notes: string[] = []): ShelfAnswer {
    const inTheWay = this.keeping(before.pile, before.state, () => this.keeper.write(next))
    if (inTheWay) return refusedInTheWay(inTheWay.says)
    piles()
    this.tell({ id: next.id, kind: next.kind, what, by })
    return { ok: true, id: next.id, what, extension: next, notes }
  }

  /**
   * Keeps what stood on a pile of its id, then does the step that takes its place: where it cannot be kept the
   * step is not done, and where the step cannot be done the very copy that was laid for it goes again. Where that is so
   * because something else has written over what stood, the copy may be the only one of it: it goes only where an older
   * state of the pile is the same. Of two steps refused at once the older copy then always stays. The pile holds as
   * many states as the kind keeps, and the oldest goes only once the step is done. Answers what is in the way.
   */
  private keeping(pile: Pile, stood: Extension | undefined, step: () => InTheWay | null, lastOfAll = false): InTheWay | null {
    if (!stood) return step()
    const laid = this.keeper.remember(pile, stood, lastOfAll)
    if ('says' in laid) return laid
    const inTheWay = step()
    if (!inTheWay) this.keeper.trim(pile, stood.id, keepsOf(stood.kind))
    else if (!inTheWay.overtaken || this.keeper.liesBefore(pile, stood, laid.name)) this.keeper.drop(stood.id, [laid.name])
    return inTheWay
  }

  /** What the kind makes of `sent` laid over `before`, through the door again; `sent` as it is where the kind merges nothing. */
  private merged(before: Extension, sent: Extension): ParsedExtension {
    const merges = workAtHand(sent.kind)?.merges
    if (!merges) return { ok: true, extension: sent, notes: [] }
    return parseExtension(asSent(sent, merges(before.content as never, sent.content as never)))
  }

  /** The refusal for an id whose place holds something the door does not read: what a person laid by hand is never written over. */
  private unread(id: string, entries: readonly Known[]): ShelfAnswer | null {
    const entry = entries.find((one) => one.id === id && !one.extension)
    return entry ? refusal(409, unreadSaid(id, entry.fault)) : null
  }

  private isFull(entries: readonly Known[]): boolean {
    return entries.filter((entry) => entry.extension).length >= EXTENSION_LIMITS.extensions
  }

  /** The ids that are not on the shelf and have a state to put back: what was taken out, in the order they went. */
  private idsOut(): string[] {
    const there = new Set(this.keeper.entries().map((entry) => entry.id))
    return this.keeper.remembered('behind').filter((id) => !there.has(id))
  }

  /** What is taken out is kept to be put back for so many ids and no more: of the ones before them nothing stays. */
  private forgetTheOldestOut(): void {
    const out = this.idsOut()
    for (const id of out.slice(0, Math.max(0, out.length - EXTENSION_LIMITS.takenOut))) this.keeper.forget('behind', id)
  }

  private tell(news: News): void {
    for (const listener of [...this.listeners]) listener(news)
  }
}

/** A state on a pile in memory, with the name that it was given there. */
interface Kept {
  name: string
  state: Extension
}

/** A keeper in memory: the states in the order they came, each pile of an id oldest first. */
class MemoryKeeper implements ShelfKeeper {
  private readonly present = new Map<string, Extension>()
  /** Each pile by id; an id is moved to the end when its pile is laid on, so the ids stand in that order. */
  private readonly piles: Record<Pile, Map<string, Kept[]>> = { behind: new Map(), ahead: new Map() }
  /** How many states were laid on a pile: the name of each is its number. */
  private laid = 0

  during(_id: string, step: () => ShelfAnswer): ShelfAnswer {
    return step()
  }

  entries(): Known[] {
    return [...this.present.values()].map((extension) => ({ id: extension.id, extension }))
  }

  read(id: string): Extension | undefined {
    return this.present.get(id)
  }

  write(extension: Extension): null {
    this.present.set(extension.id, extension)
    return null
  }

  remove(id: string): null {
    this.present.delete(id)
    return null
  }

  /** Nothing else writes in this memory. */
  stillHolds(): boolean {
    return true
  }

  remember(pile: Pile, state: Extension): { name: string } {
    const name = String((this.laid += 1))
    const states = [...(this.piles[pile].get(state.id) ?? []), { name, state }]
    this.piles[pile].delete(state.id)
    this.piles[pile].set(state.id, states)
    return { name }
  }

  /** Asked only after something else wrote, and nothing else writes in this memory. */
  liesBefore(): boolean {
    return false
  }

  trim(pile: Pile, id: string, most: number): void {
    const states = this.piles[pile].get(id)
    states?.splice(0, Math.max(0, states.length - most))
  }

  newest(pile: Pile, id: string): NewestRead {
    const newest = this.piles[pile].get(id)?.at(-1)
    return { state: newest?.state, names: newest ? [newest.name] : [] }
  }

  drop(id: string, names: readonly string[]): void {
    for (const pile of Object.values(this.piles)) {
      const left = pile.get(id)?.filter(({ name }) => !names.includes(name))
      if (left?.length === 0) pile.delete(id)
      else if (left) pile.set(id, left)
    }
  }

  remembered(pile: Pile): string[] {
    return [...this.piles[pile].keys()]
  }

  forget(pile: Pile, id: string): void {
    this.piles[pile].delete(id)
  }
}

/**
 * A shelf in memory: what a tab keeps for the life of the page where no workspace is behind it, and what the
 * tests of a kind are run on. Where it is full it says "this page", since no workspace is there.
 */
export class MemoryShelf extends Shelf {
  constructor(options: ShelfOptions = {}) {
    super(new MemoryKeeper(), 'page', options)
  }
}
