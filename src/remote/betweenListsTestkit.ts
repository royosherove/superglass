import { vi } from 'vitest'

/** What the rows of the rest between two lists (./betweenLists.ts) are written with. Nothing of the app reads it. */

/** The channel of the page in the hands of a row: its message waits until the row hands it on, which is one turn of the thread. */
export class MadeChannel {
  /** The messages that wait for their turn, the oldest first. */
  static waiting: Array<() => void> = []
  /** How many channels the page made, and how many of them it has not closed. */
  static made = 0
  static open = 0
  private closed = false
  readonly port1 = { onmessage: null as (() => void) | null, close: (): void => this.close() }
  readonly port2 = {
    postMessage: (): void =>
      void MadeChannel.waiting.push(() => {
        if (!this.closed) this.port1.onmessage?.()
      }),
  }
  constructor() {
    MadeChannel.made++
    MadeChannel.open++
  }
  private close(): void {
    if (this.closed) return
    this.closed = true
    MadeChannel.open--
  }
}

/** The frames of the page in the hands of a row: how many were asked for, and those that have not come. */
export const frames = {
  asked: 0,
  waiting: new Map<number, () => void>(),
  /** The page draws: every frame that was asked for comes. */
  draw(): void {
    const due = [...frames.waiting.values()]
    frames.waiting.clear()
    for (const comes of due) comes()
  },
}

/** Lays the made channel and the counted frames in the place of the page's own, from nought. `vi.unstubAllGlobals` takes them away. */
export function madeTurnsAndFrames(): void {
  Object.assign(MadeChannel, { waiting: [], made: 0, open: 0 })
  frames.asked = 0
  frames.waiting.clear()
  vi.stubGlobal('MessageChannel', MadeChannel)
  vi.stubGlobal('requestAnimationFrame', (comes: () => void): number => {
    frames.waiting.set(++frames.asked, comes)
    return frames.asked
  })
  vi.stubGlobal('cancelAnimationFrame', (asked: number): void => void frames.waiting.delete(asked))
}

/** Every promise that is ready runs to its end: no timer and no turn of the thread passes. */
export const drained = (): Promise<void> => new Promise((resolve) => process.nextTick(resolve))

/** One turn of the thread: the page is handed the message of its channel that waits longest. False where none waits. */
export async function turn(): Promise<boolean> {
  const next = MadeChannel.waiting.shift()
  if (next === undefined) return false
  next()
  await drained()
  return true
}

/** Turns and frames until none waits or a frame brings no turn: every rest ends and all that was laid aside is heard. */
export async function toTheEnd(): Promise<void> {
  for (let at = 0; at < 1_000_000; at++) {
    if (await turn()) continue
    if (frames.waiting.size === 0) return
    frames.draw()
    await drained()
    // A frame that the page asked for something else than a rest: no rest stands.
    if (MadeChannel.waiting.length === 0) return
  }
  throw new Error('The page never came to its end')
}

/** The page is in the background, or seen again: a page in the background draws no frame. */
export function pageSeen(seen: boolean): void {
  if (seen) Reflect.deleteProperty(document, 'visibilityState')
  else Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
}
