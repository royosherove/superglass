import type { ArchDocument } from '../model/types'
import { idSaid } from './id'

/**
 * The kinds of extension this app reads: one registry, filled by each kind's own seat.
 *
 * A kind is a small ROW and, behind it, its WORK. The row is what every list is made of (File, Extensions, the
 * agent's list, the sentence that says what can be asked for): the app never offers a kind that is not
 * registered. The work is what reads a member's content. In the tab it is loaded late, with its first use and
 * never with the app's start (a view's check brings its whole vocabulary); the server and the command line
 * register a kind with its work, or wait for `workOf` once when they start.
 *
 * What the app ships stands in the same list as what a person added: `builtIn()` names the members of the build
 * (Build, Story, Simulate, Observe, Bottleneck; the sets of pictures). How those are held to their contract is
 * the kind's seat's to say, in the test kit (`./testkit.ts`).
 *
 * Pure: no React, no DOM. Module state, one copy in each process.
 */

export interface KindRow {
  /** `view`, `icons`: what an extension's `kind` says. */
  id: string
  /** As the app says one of them, and several: "View", "Views"; "Icon set", "Icon sets". */
  name: string
  plural: string
  /** The newest contract of this kind that this app reads. It reads every one it ever published. */
  contract: number
  /** One sentence: what a member of this kind is. */
  about: string
  /** The sentence a person would say for one: "make me a view that ...". */
  ask: string
  /** How many earlier states of one member are kept to be put back. */
  keeps: number
  /** True where a pack can bring one: the table of the ways then says it on the row of the pack, with no row of its own. */
  inPack?: true
  /** The members the app ships, in the order the app shows them. */
  builtIn(): readonly { id: string; name: string }[]
  /** The files the kind's seat ships, offered by name in File, Extensions. */
  examples?(): Promise<readonly { name: string; extension: unknown }[]>
  /** The kind's contract in full, as the text an agent reads before it writes a member: loaded when asked for. */
  contractText?(): Promise<string>
}

export interface KindWork<C = unknown> {
  /**
   * Reads a member's content: own properties only, one known field at a time, into fresh objects. Every fault is
   * a sentence pushed onto `problems` that names the field and says what is allowed; an unknown field is a fault.
   * Answers null when there is a fault.
   */
  check(content: unknown, problems: string[]): C | null
  /** One sentence of what a member adds, for the card that asks. */
  says(content: C): string
  /** What it would show for this diagram, as lines of text, for an agent's try. */
  shows?(content: C, doc: ArchDocument, opts?: { scenario?: string }): string[]
  /**
   * What is to be kept of a member FOR GOOD when its content changes from `before` to `next` (by a put or by "Put
   * back"): plain data, 20,000 characters of JSON at the most. `was` is what this function answered at the change
   * before, undefined at the first. The shelf keeps the answer with the member (`Extension.remembered`), through
   * every "Put back" and when its earlier states roll over, and hands it to nobody else. An icon set answers the
   * papers it had.
   */
  remembers?(was: unknown, before: C, next: C): unknown
  /** For a put that says "merge": what `sent` laid over `kept` comes to (an icon set gains pictures). It passes the door again. */
  merges?(kept: C, sent: C): unknown
}

type AnyWork = KindWork<never>

interface Entry {
  row: KindRow
  /** The work when it is at hand, else what loads it. */
  work: AnyWork | null
  load: (() => Promise<AnyWork>) | null
  loading: Promise<AnyWork> | null
}

const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()

function changed(): void {
  for (const listener of [...listeners]) listener()
}

/**
 * Registers a kind: its row and its work, or what loads its work. Answers the function that takes it back. A
 * kind registered a second time under one id stands in place of the first.
 */
export function registerKind<C>(row: KindRow, work: KindWork<C> | (() => Promise<KindWork<C>>)): () => void {
  const entry: Entry =
    typeof work === 'function'
      ? { row, work: null, load: work as unknown as () => Promise<AnyWork>, loading: null }
      : { row, work: work as unknown as AnyWork, load: null, loading: null }
  entries.set(row.id, entry)
  changed()
  return () => {
    if (entries.get(row.id) !== entry) return
    entries.delete(row.id)
    changed()
  }
}

export function kindOf(id: string): KindRow | undefined {
  return entries.get(id)?.row
}

/** Every registered kind, in the order they were registered. */
export function kinds(): readonly KindRow[] {
  return [...entries.values()].map((entry) => entry.row)
}

/** Tells when a kind is registered or taken back. Answers what stops it. */
export function onKindsChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The refusal of a kind that is not there, in a sentence that lists what is: the kinds this process has
 * registered, or `ids` where another process's list was asked (a tool reads a server's).
 */
export function noSuchKind(id: string, ids: readonly string[] = [...entries.keys()]): string {
  return `There is no kind "${idSaid(id)}". Kinds: ${ids.length > 0 ? ids.join(', ') : 'none'}.`
}

/** The kind's work, loaded now if it was not. Refuses for a kind that is not registered, and where the load fails. */
export function workOf(id: string): Promise<KindWork> {
  const entry = entries.get(id)
  if (!entry) return Promise.reject(new Error(noSuchKind(id)))
  if (entry.work) return Promise.resolve(entry.work as unknown as KindWork)
  entry.loading ??= entry.load!().then(
    (work) => {
      entry.work = work
      return work
    },
    (error: unknown) => {
      // A load that failed is tried again by whoever asks next.
      entry.loading = null
      throw error
    },
  )
  return entry.loading as unknown as Promise<KindWork>
}

/** The kind's work when it is loaded already, else null. The door asks this: it does not wait. */
export function workAtHand(id: string): KindWork | null {
  return (entries.get(id)?.work as unknown as KindWork | undefined) ?? null
}
