import type { Extension } from './format'
import { known } from './known'

/**
 * Taking a member in while the app runs, changing it in place and giving it back.
 *
 * Each kind's seat gives a TAKER: `take(extension)` makes the member part of the running app (a view's row and
 * parts, a set's pictures) and answers how to give it back and, where it can, how to change it IN PLACE. An
 * extension is taken in when it is accepted, on, and its kind has a taker. `settle()` brings what is taken in
 * line with the list (`./known.ts`): it is the only thing that calls a taker.
 *
 * A change calls `change(next)` where the taker gave one; where it gave none the member is given back and taken
 * in again in one tick. A view gives one: a view that is given back while it is the open one sends the person to
 * Build, and a person who looks at Costs while the agent adds a column must stay in Costs.
 *
 * A taker that throws leaves that one extension out, with a sentence (`troubleOf`), and the rest stands.
 *
 * Pure: no React, no DOM. A taker that is pure runs in the server's process too.
 */

export interface Taken {
  giveBack(): void
  /** Lays the next state over this one where it stands. Absent: the member is given back and taken in again. */
  change?(next: Extension): void
}

export type Taker = (extension: Extension) => Taken

/**
 * What a kind's seat gives for "Look first": shows an offered extension without adding it, and answers what ends
 * the look. The page asks that when the person answers "Not now" and when the offer changes or goes; asked of a
 * look the kind ended by itself, it does nothing.
 */
export type Preview = (extension: Extension) => (() => void) | Promise<() => void>

/** What a module that is loaded with the first member of its kind exports. */
export interface TakerModule {
  take: Taker
  preview?: Preview
}

interface TakerEntry {
  take: Taker | null
  load: (() => Promise<TakerModule>) | null
  loading: Promise<void> | null
  /** Why the last load failed, until one succeeds. */
  failed: string | null
}

interface TakenEntry {
  kind: string
  extension: Extension
  /** The extension as text when it was taken in or last changed: what "is it another state" is read from. */
  text: string
  taken: Taken
}

const takers = new Map<string, TakerEntry>()
const previews = new Map<string, Preview>()
const taken = new Map<string, TakenEntry>()
/** Extensions whose taker threw: the sentence, and the state it threw on (not tried again until that changes). */
const troubles = new Map<string, { text: string; sentence: string }>()
const listeners = new Set<() => void>()

function tell(): void {
  for (const listener of [...listeners]) listener()
}

function said(error: unknown): string {
  const words = error instanceof Error ? error.message : String(error)
  return `could not be shown: ${words.replace(/\s+/g, ' ').trim().slice(0, 200) || 'its part of the app failed'}`
}

/** Gives the taker of a kind. Answers the function that takes it back (what it took in stays until `settle`). */
export function registerTaker(kind: string, take: Taker): () => void {
  const entry: TakerEntry = { take, load: null, loading: null, failed: null }
  takers.set(kind, entry)
  return () => {
    if (takers.get(kind) === entry) takers.delete(kind)
  }
}

/**
 * A taker whose module is loaded with the first member of its kind that is to be taken in (or looked at), never
 * with the app's start: `lazyTaker('view', () => import('../ui/factory/added'))`. The module exports `take` and,
 * where the kind has a look, `preview`.
 */
export function lazyTaker(kind: string, load: () => Promise<TakerModule>): () => void {
  const entry: TakerEntry = { take: null, load, loading: null, failed: null }
  takers.set(kind, entry)
  return () => {
    if (takers.get(kind) === entry) takers.delete(kind)
  }
}

/** Gives what "Look first" does for a kind. A lazy taker's module may export `preview` instead. */
export function registerPreview(kind: string, preview: Preview): () => void {
  previews.set(kind, preview)
  return () => {
    if (previews.get(kind) === preview) previews.delete(kind)
  }
}

function loaded(kind: string): Promise<void> {
  const entry = takers.get(kind)
  if (!entry || entry.take || !entry.load) return Promise.resolve()
  entry.loading ??= entry.load().then((module) => {
    if (typeof module.take !== 'function') throw new Error(`the part of the app that shows a ${kind} gave no "take"`)
    entry.take = module.take
    entry.failed = null
    if (module.preview && !previews.has(kind)) previews.set(kind, module.preview)
  })
  return entry.loading.catch((error: unknown) => {
    // Tried again by the next `settle`: a part that did not arrive may arrive later.
    entry.loading = null
    entry.failed = said(error)
  })
}

/** The look of a kind, with its taker's module loaded first where that is what gives it. Null when it has none. */
export async function previewOf(kind: string): Promise<Preview | null> {
  await loaded(kind)
  return previews.get(kind) ?? null
}

/** Whether a kind has a taker: its members can be taken in. */
export function hasTaker(kind: string): boolean {
  return takers.has(kind)
}

/** The ids of what is taken in now, in the order it was taken in. */
export function takenIds(): string[] {
  return [...taken.keys()]
}

export function isTaken(id: string): boolean {
  return taken.has(id)
}

/** Why an extension that should show does not: "could not be shown: ...". */
export function troubleOf(id: string): string | undefined {
  return troubles.get(id)?.sentence
}

/** Tells after `settle` took something in, changed it, gave it back or failed. Answers what stops it. */
export function onTakingChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Whether this state of an extension is one the app takes in: it is accepted, on, and its kind has a taker. */
export function isToBeTaken(extension: Extension): boolean {
  return extension.accepted && extension.on && takers.has(extension.kind)
}

function wanted(): Extension[] {
  const out: Extension[] = []
  for (const entry of known()) {
    if (entry.extension && isToBeTaken(entry.extension)) out.push(entry.extension)
  }
  return out
}

function giveBack(id: string): void {
  const entry = taken.get(id)
  if (!entry) return
  taken.delete(id)
  try {
    entry.taken.giveBack()
  } catch {
    // Given back as far as it went: the list no longer holds it, and that is what the app reads.
  }
}

/** One pass in one tick over the list as it stands. Answers whether anything changed. */
function pass(): boolean {
  let moved = false
  const want = wanted()
  const ids = new Set(want.map((extension) => extension.id))
  for (const id of [...taken.keys()]) {
    if (ids.has(id)) continue
    giveBack(id)
    moved = true
  }
  for (const id of [...troubles.keys()]) {
    if (!ids.has(id)) {
      troubles.delete(id)
      moved = true
    }
  }
  for (const extension of want) {
    const entry = takers.get(extension.kind)
    const now = taken.get(extension.id)
    if (now && now.extension === extension) continue
    const text = JSON.stringify(extension)
    if (now && now.text === text) {
      now.extension = extension
      continue
    }
    if (!entry?.take) {
      // Its part of the app did not arrive.
      if (entry?.failed && troubles.get(extension.id)?.sentence !== entry.failed) {
        troubles.set(extension.id, { text: '', sentence: entry.failed })
        moved = true
      }
      continue
    }
    if (!now && troubles.get(extension.id)?.text === text) continue
    try {
      if (now && now.kind === extension.kind && now.taken.change) {
        now.taken.change(extension)
        now.extension = extension
        now.text = text
      } else {
        if (now) giveBack(extension.id)
        taken.set(extension.id, { kind: extension.kind, extension, text, taken: entry.take(extension) })
      }
      troubles.delete(extension.id)
    } catch (error) {
      giveBack(extension.id)
      troubles.set(extension.id, { text, sentence: said(error) })
    }
    moved = true
  }
  return moved
}

let running: Promise<void> | null = null
let again = false

async function run(): Promise<void> {
  do {
    again = false
    // The parts that are loaded late come first, all of them, so that the pass itself is one tick: a member
    // that is given back and taken in again is never away for a frame.
    const kinds = new Set(wanted().map((extension) => extension.kind))
    await Promise.all([...kinds].map((kind) => loaded(kind)))
    if (pass()) tell()
  } while (again)
}

/**
 * Brings what is taken in line with the list: gives back what is gone, off or no longer accepted, takes in what
 * is new, changes what changed. Settles when all of it is done, the late parts loaded or failed. A call while
 * one runs makes it go round once more, and settles with it.
 */
export function settle(): Promise<void> {
  if (running) {
    again = true
    // The round that runs may be past its last look at `again`: whoever asked meanwhile is served all the same.
    return running.then(() => (again ? settle() : undefined))
  }
  running = run().finally(() => {
    running = null
  })
  return running
}

/** For tests: gives everything back and forgets every taker and every look. */
export function forgetTaking(): void {
  for (const id of [...taken.keys()]) giveBack(id)
  takers.clear()
  previews.clear()
  troubles.clear()
}
