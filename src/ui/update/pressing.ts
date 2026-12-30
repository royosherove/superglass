import { create } from 'zustand'
import { readPress } from './press'
import type { Press } from './press'
import { NOT_ANSWERED, SILENT } from './words'

/**
 * A press of Update and restart, from the page's side.
 *
 * - `press` asks the server, which answers whether it begins. A film that this page records or saves holds the
 *   press back, and so does whatever the server says stands in the way: the sentence is shown and nothing begins.
 * - While an update runs, whoever pressed, the page hears its steps from its stream and asks the server once a
 *   second, since the stream ends with the server that is replaced. The new version answering is the end.
 * - The page that pressed then saves what it holds and loads itself again. Where it may not, it says why and
 *   leaves the load to the person. Any other page has a message with the button (./filesUpdated.ts).
 */

export const ASK_EVERY_MS = 1000
/** How long a server may give no answer while it is updated, in milliseconds: longer than a hand-over takes. */
export const SILENT_MS = 60_000

export interface Pressing {
  /** How it stands, once this page knows more than the card's news said. */
  press: Press | null
  /** The press was sent and is not answered yet. */
  sending: boolean
  /** Why the last press began nothing. */
  refused: string | null
  /** The new version runs, and this page is still the one before: why it did not load itself again, where it was the page that was pressed. */
  over: { version: string; stays: string | null } | null
}

/** What came of a press: it began, or the server's sentence why not; null where no answer came. */
export type Sent = { began: true } | { began: false; says: string } | null

export interface PressingDeps {
  send: (version: string) => Promise<Sent>
  /** GET /api/update as it came; null where nothing came that can be read. */
  readAnswer: () => Promise<unknown>
  /** Hears the event of the stream; answers how to stop. */
  hear: (heard: (data: string) => void) => () => void
  /** What this page is in the middle of that a load would end, as a sentence. */
  heldBy: () => string | null
  /** Saves what the page holds and loads it again; answers only where it does not: why. */
  loadAgain: () => Promise<string>
  /** Keeps that this page pressed, for the page that is loaded after it; null forgets it. */
  keep: (pressed: { version: string; then: readonly string[] } | null) => void
  /** The version that a page of this tab pressed for. */
  kept: () => string | null
  later: (run: () => void, ms: number) => () => void
  now: () => number
}

export function createPressing(deps: PressingDeps) {
  const store = create<Pressing>()(() => ({ press: null, sending: false, refused: null, over: null }))
  /** The update that is followed, and what calls its next question off. */
  let followed: { version: string; stop: () => void } | null = null
  let heardAt = 0

  const ends = (): void => {
    followed?.stop()
    followed = null
  }
  const mine = (version: string): boolean => deps.kept() === version

  const failed = (press: Extract<Press, { state: 'failed' }>): void => {
    ends()
    if (mine(press.version)) deps.keep(null)
    store.setState({ press })
  }

  const taken = async (version: string): Promise<void> => {
    ends()
    store.setState({ over: { version, stays: mine(version) ? await deps.loadAgain() : null } })
  }

  const take = (press: Press | null): void => {
    if (press?.state === 'failed') return failed(press)
    if (press?.state !== 'running') return
    heardAt = deps.now()
    if (mine(press.version)) deps.keep({ version: press.version, then: press.then })
    store.setState({ press, refused: null })
    if (followed?.version !== press.version) follow(press.version)
  }

  const look = async (version: string): Promise<void> => {
    const answer = (await deps.readAnswer()) as { version?: unknown; press?: unknown } | null
    if (followed?.version !== version) return
    if (answer?.version === version) return taken(version)
    const press = readPress(answer?.press)
    if (answer === null) {
      if (deps.now() - heardAt >= SILENT_MS) return failed({ state: 'failed', version, says: SILENT, line: null, again: false })
    } else if (press === null || press.state === 'ready' || press.state === 'refused') {
      // A server that knows of no update is another one than the one that began it: it was stopped and started.
      ends()
      if (mine(version)) deps.keep(null)
      return store.setState({ press })
    } else take(press)
    // The end of one that failed is followed no further.
    if (followed?.version === version) next(version)
  }
  const next = (version: string): void => {
    followed = { version, stop: deps.later(() => void look(version), ASK_EVERY_MS) }
  }
  const follow = (version: string): void => {
    ends()
    heardAt = deps.now()
    next(version)
  }

  return {
    store,
    /**
     * Follows an update that runs already as the card is drawn, and hears of every later one. `press`: as the news said
     * it. A card that stood back meanwhile, as for a dialog, goes on from what it knew.
     */
    watch: (press: Press | undefined): (() => void) => {
      const deaf = deps.hear((data) => {
        try {
          take(readPress(JSON.parse(data)))
        } catch {
          // What is no JSON is no news.
        }
      })
      take(store.getState().press ?? press ?? null)
      return () => {
        deaf()
        ends()
      }
    },
    press: async (version: string): Promise<void> => {
      if (store.getState().sending) return
      const held = deps.heldBy()
      if (held !== null) return store.setState({ refused: held })
      store.setState({ sending: true, refused: null })
      // Kept before the answer: the first step may be heard before it.
      deps.keep({ version, then: [] })
      const sent = await deps.send(version)
      store.setState({ sending: false })
      // A step may have been heard before the answer: it is later than the first.
      if (followed !== null) return
      if (sent?.began === true) return take({ state: 'running', version, step: 'waiting', then: [] })
      deps.keep(null)
      store.setState({ refused: sent === null ? NOT_ANSWERED : sent.says })
    },
  }
}
