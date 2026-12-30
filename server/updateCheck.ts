import { installedAs } from '../cli/host/installed'
import type { Installed } from '../cli/host/installed'
import { packageVersion } from '../cli/paths'
import { checkedOf } from '../cli/update/checked'
import type { Checked, WhyOff } from '../cli/update/checked'
import { FIRST_MS, HOUR_MS } from '../cli/update/daily'
import type { ReleaseNews } from '../cli/update/whatsNew'

/**
 * What a server learns by itself of a newer release, and says at GET /api/update.
 *
 * - It asks only through the asker that it is handed, and has no other way to a network. Handed none, it asks
 *   nobody, ever, and makes no timer.
 * - It begins its first question when `FIRST_MS` have gone by on the clock since the server listened, and the
 *   next when `HOUR_MS` have gone by since its last question: never sooner, whatever wakes it and however that
 *   question ended. A server that is closed before its first question has asked nothing.
 * - It keeps one version, what is new up to it and the moment of its question in memory, and nothing else. It writes nothing, starts
 *   nothing and says nothing but the object of the route.
 * - No answer is silence: an asker that fails is one that learned nothing, and what was learned before stands.
 */

/** What came of one question: a version, and what is new where the answer said it, both read strictly by the asker; or none. */
export type Asked = { state: 'known'; version: string; whatsNew?: ReleaseNews[] } | { state: 'unknown' }

/** What whoever starts the server says of the copy that runs it and of whom it asks. */
interface Said {
  /** The host that is asked, or would be, as the object names it. */
  registry: string | null
  /** How the copy came here. */
  installed: Installed
}

/** The check of a server: switched off, with why; or the asker, with the clock and the wait where they are not the process's own. */
export type UpdateCheck = Said &
  (
    | { off: WhyOff }
    | {
        /** Asks once which version is the latest. `gone` is ended when nobody waits for the answer any more. */
        ask: (gone: AbortSignal) => Promise<Asked>
        /** The clock, in milliseconds. */
        now?: () => number
        /** Calls `wake` once, after so many milliseconds, and hands back what calls it off. */
        wait?: (ms: number, wake: () => void) => () => void
      }
  )

export interface NewerRelease {
  /** Begins the wait for the first question. The server calls it once it listens, and waits for nothing. */
  start: () => void
  /** The object of GET /api/update, from memory. */
  says: () => Checked
  /** Ends the timer and lets a question that is under way go: nothing is asked or kept afterwards. */
  close: () => void
}

/** A timer of the process that does not keep it alive. */
function unheld(ms: number, wake: () => void): () => void {
  const timer = setTimeout(wake, ms)
  timer.unref()
  return () => clearTimeout(timer)
}

/** `learnt` is waited for before a version that an answer named is kept: what is said beside it is ready when it is said. It never fails. */
export function newerRelease(check?: UpdateCheck, learnt?: (version: string) => Promise<void>): NewerRelease {
  // The version that runs: read once, because the files of a copy can change under a server that runs.
  const copy = { version: packageVersion(), installed: check?.installed ?? installedAs() }
  const registry = check?.registry ?? null
  if (check === undefined || 'off' in check) {
    // Handed nothing, a program started this server for a use of its own.
    const off = check?.off ?? 'program'
    return { start: () => undefined, says: () => checkedOf({ copy, off, latest: null, asked: null, registry }), close: () => undefined }
  }

  const { ask, now = Date.now, wait = unheld } = check
  let kept: { latest: string | null; whatsNew?: ReleaseNews[]; asked: string | null } = { latest: null, asked: null }
  /** The moment that the wait runs from, by the clock: when the server listened, then when the last question was begun. */
  let from: number | null = null
  /** How long the wait is from that moment: a minute before the first question, an hour after every question. */
  let span = FIRST_MS
  let underWay: AbortController | null = null
  let stopWaiting = (): void => undefined
  let closed = false

  const question = async (at: number): Promise<void> => {
    // One question at the most is under way: one that has not ended by the next is let go.
    underWay?.abort()
    const mine = new AbortController()
    underWay = mine
    const asked = new Date(at).toISOString()
    let known: Extract<Asked, { state: 'known' }> | null = null
    try {
      const came = await ask(mine.signal)
      if (came.state === 'known') {
        await learnt?.(came.version)
        known = came
      }
    } catch {
      // An asker that fails learned nothing.
    }
    if (mine.signal.aborted) return
    underWay = null
    if (known !== null) kept = { latest: known.version, whatsNew: known.whatsNew, asked }
    else if (kept.latest === null) kept = { latest: null, asked }
  }

  const wake = (): void => {
    if (closed || from === null) return
    const at = now()
    // A clock that was set back: the wait is counted from the new time, so that none is longer than its span.
    if (at < from) from = at
    const left = from + span - at
    if (left <= 0) {
      from = at
      span = HOUR_MS
      void question(at)
    }
    stopWaiting = wait(left <= 0 ? HOUR_MS : left, wake)
  }

  return {
    start: () => {
      from = now()
      wake()
    },
    says: () => checkedOf({ copy, ...kept, registry }),
    close: () => {
      closed = true
      stopWaiting()
      underWay?.abort()
    },
  }
}
