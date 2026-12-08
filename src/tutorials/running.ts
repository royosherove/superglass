import { useSyncExternalStore } from 'react'

/**
 * Whether a tutorial is in hand in this tab, for the few places that must know before the engine has loaded: the
 * layer that mounts the card, the key that moves the keyboard into the card, Escape with nothing else to do.
 *
 * Until the engine loads (./engine.ts, at the first press) these are the honest empty answers: no tutorial runs,
 * and neither key has anything to do. The engine fills them in as it loads. One thing the page itself says, before
 * the engine can: that the tutorial its address asks for is on its way (`starting`).
 */

/** The tutorial in hand, as the chat with an agent is given it (the engine's ./told.ts makes it). */
export interface Told {
  /** The tutorial's title. */
  title: string
  /**
   * The task in hand: its number from 1, of how many, the card's sentence as plain text, and whether the person
   * did the task before it themselves (not at a first task, and not where "Do it for me", "Back" or "Put it back"
   * brought this one). Null while no task is in hand: the tutorial was left or is finished, its drawing is being
   * put back, or the card is carrying the task's keys out.
   */
  task: { number: number; of: number; say: string; byPerson: boolean } | null
  /** The last task is done: the tutorial is finished. */
  finished: boolean
  /** The person left it, in a tab of the tutorial's own: its card stays there, with "Continue". */
  left: boolean
  /** What an agent is told of the tutorial as the app stands at the moment this is called, line by line. */
  lines: () => string[]
}

export interface Running {
  /** A tutorial is in hand: its card is due. */
  running: () => boolean
  /** Moves the keyboard into the card, or from the card back to the stage. False when no tutorial is in hand. */
  toCard: () => boolean
  /** Moves the keyboard to the card's "Leave". False when no tutorial is in hand. */
  toLeave: () => boolean
  /** The practice drawing is being put on the stage, or back: every button of the card waits. False when no tutorial is in hand. */
  opening: () => boolean
  /** Starts a tutorial in this tab, which is a practice session, without a load. False when it did not start. */
  startHere: (id: string, task?: number) => boolean
  /** The tutorial in hand, for the chat with an agent. Null when no tutorial is in hand. */
  told: () => Told | null
}

const NOTHING: Running = { running: () => false, toCard: () => false, toLeave: () => false, opening: () => false, startHere: () => false, told: () => null }

let filled: Running = NOTHING
const listeners = new Set<() => void>()

/** The engine's answers, as it loads. Returns a function that takes them back (for tests). */
export function fillRunning(next: Partial<Running>): () => void {
  const mine = { ...NOTHING, ...next }
  filled = mine
  runningChanged()
  return () => {
    if (filled !== mine) return
    filled = NOTHING
    runningChanged()
  }
}

export function running(): boolean {
  return filled.running()
}

export function toCard(): boolean {
  return filled.toCard()
}

export function toLeave(): boolean {
  return filled.toLeave()
}

export function opening(): boolean {
  return filled.opening()
}

/** How many tutorials the address asked for are on their way to the stage. */
let starts = 0

/**
 * A tutorial the address asks for is on its way to the stage: from the moment the page says so (`startUnderWay`:
 * before a key can come) until its first task is in hand, or it is known that none starts. The engine and the
 * lesson are still loading for the first part of that time, when `running()` and `opening()` cannot answer yet.
 */
export function starting(): boolean {
  return starts > 0
}

/** The page says that it is starting the tutorial its address asks for; `work` settles when that is over, either way. */
export function startUnderWay(work: Promise<unknown>): void {
  starts++
  const over = (): void => {
    starts--
  }
  // The work's own failure stays the work's: nothing is caught here that was not before.
  void work.finally(over)
}

export function startHere(id: string, task?: number): boolean {
  return filled.startHere(id, task)
}

export function told(): Told | null {
  return filled.told()
}

/** Told when a tutorial comes into hand or goes, when its task in hand changes, and when the engine has loaded. */
export function onRunningChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether a tutorial is in hand, for a component: it is drawn again when one comes into hand or goes. */
export function useRunning(): boolean {
  return useSyncExternalStore(onRunningChanged, running, () => false)
}

/** The engine says so whenever `running()` or `told()` may answer otherwise. */
export function runningChanged(): void {
  for (const listener of [...listeners]) listener()
}
