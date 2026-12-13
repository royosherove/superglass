import { browserKey, readItem, writeItem } from '../store/browserMemory'

/**
 * What this browser remembers of the tutorials: ONE key, read with care. What is found there and is not this
 * shape is not read: the app starts, and the list shows nothing finished.
 *
 * `left[id]` is the task a tutorial was last at (1 is the first), written at every task of that tutorial and
 * taken out when it is finished, so each tutorial is taken up again where IT was left. `last` is the one in hand
 * last. `offered` says the offer of a first run was shown.
 */

export const TUTORIALS_KEY = browserKey('tutorials')

export interface Progress {
  v: 1
  offered: boolean
  /** The tutorials that were finished, in the order they were. */
  done: string[]
  /** The task each unfinished tutorial was left at: 1 is the first. */
  left: Record<string, number>
  last: string | null
}

export function noProgress(): Progress {
  return { v: 1, offered: false, done: [], left: {}, last: null }
}

const isId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 40

/** What a kept text says, part by part: a part that is not what this build writes is left out, the rest is read. Pure. */
export function parseProgress(text: string | null | undefined): Progress {
  const none = noProgress()
  if (!text) return none
  let kept: unknown
  try {
    kept = JSON.parse(text)
  } catch {
    return none
  }
  if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return none
  const { v, offered, done, left, last } = kept as Record<string, unknown>
  if (v !== 1) return none
  const out = noProgress()
  out.offered = offered === true
  if (Array.isArray(done)) out.done = [...new Set(done.filter(isId))]
  if (typeof left === 'object' && left !== null && !Array.isArray(left)) {
    for (const [id, task] of Object.entries(left)) {
      if (isId(id) && typeof task === 'number' && Number.isInteger(task) && task >= 1 && task <= 999 && !out.done.includes(id)) out.left[id] = task
    }
  }
  out.last = isId(last) ? last : null
  return out
}

/** In a browser that keeps nothing every tutorial starts at its first task. */
export function readProgress(): Progress {
  return parseProgress(readItem(TUTORIALS_KEY))
}

function write(next: Progress): void {
  writeItem(TUTORIALS_KEY, JSON.stringify(next))
}

/** The tutorial is at this task (1 is the first), and is the one in hand. A finished tutorial taken again is left open again. */
export function noteTask(id: string, task: number): void {
  const now = readProgress()
  write({ ...now, done: now.done.filter((one) => one !== id), left: { ...now.left, [id]: Math.max(1, Math.round(task)) }, last: id })
}

/** The tutorial was finished: it is on the list of finished ones, and is left at no task. */
export function noteDone(id: string): void {
  const now = readProgress()
  const left = { ...now.left }
  delete left[id]
  write({ ...now, done: now.done.includes(id) ? now.done : [...now.done, id], left, last: id })
}

/** The offer of a first run was shown. */
export function noteOffered(): void {
  const now = readProgress()
  if (!now.offered) write({ ...now, offered: true })
}

/** Which offer a page shows: to a newcomer on the first-run example, or to a person on a drawing of their own. */
export type OfferKind = 'firstRun' | 'own'

/** What the offer of a first run is decided from, once for each page load. */
export interface OfferFacts {
  /** The address says `?tutorial=offer`: the offer whatever was remembered, also in a scripted browser. */
  asked: boolean
  /** The interface is AI factory. */
  factory: boolean
  /** How the page started: on the first-run example, on the person's own drawing, or otherwise (an example from a link, a practice session). */
  start: 'firstRun' | 'own' | 'other'
  /** Whether the welcome card of AI factory is due in this page load. Asked only where the page started on a person's own drawing. */
  welcome: () => boolean
  /** This browser remembers that the offer was shown. */
  offered: boolean
  /** The address asks for something else: `?sample=`, `?doc=`, `?ui=0` or `?present=1`. */
  quiet: boolean
  /** A script drives the browser (`navigator.webdriver`). */
  scripted: boolean
  /** The card that says the app is agent native is this page load's card: the offer waits for the next load. */
  agentCard: boolean
}

/**
 * Whether the offer of a first run is due in this page load, and which. Pure. In AI factory alone; once in a
 * browser; never to a script; never beside the welcome card (two cards at once); never where the address asks
 * for something else; never beside the card that says the app is agent native, which goes first at a first run.
 * `?tutorial=offer` shows it whatever was remembered, to a script too.
 */
export function offerDue(facts: OfferFacts): OfferKind | null {
  if (!facts.factory || facts.quiet || facts.agentCard) return null
  if (!facts.asked && (facts.offered || facts.scripted)) return null
  if (facts.start === 'firstRun') return 'firstRun'
  // THE OWNER'S TO TURN: without this line the offer is shown at a first run alone, and never in a browser
  // that already holds a drawing.
  if (facts.start === 'own' && !facts.welcome()) return 'own'
  return null
}

/** The task a tutorial was left at (1 is the first); null when it was never left, or was finished. */
export function leftAt(id: string, progress: Progress = readProgress()): number | null {
  return progress.left[id] ?? null
}
