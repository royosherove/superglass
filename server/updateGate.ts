import { NAME } from '../src/name.mjs'

/**
 * The one place that says whether a restart of this server would cut something off now, and that keeps such
 * work from beginning while the app is updated and starts anew.
 *
 * - Whoever begins work that a restart would cut says so (`begin`) and says when it has ended. `blocked` is the
 *   sentence of what is under way, or null.
 * - An agent of another program works through many short requests, and its server sees no beginning and no end:
 *   it counts as at work for `AGENT_QUIET_MS` after its last request (`agentAsked`).
 * - While the gate is held, `refused` is the sentence for new work. A hold ends when it is let go, or by itself
 *   after its time: an update that never comes back does not leave a server that takes no work.
 * - One update is under way at a time. It takes its hold with `beginUpdate`, and a second one is given none.
 */

/** Work that a restart would cut, by what it is. */
export type Work = 'turn' | 'trial' | 'export' | 'upload' | 'pack' | 'link' | 'speech' | 'dialog'

/** What is under way, each as a sentence. The first of this list that is under way is the one that is said. */
const UNDER_WAY: Readonly<Record<Work, string>> = {
  turn: 'An agent is working in a chat.',
  trial: 'An agent is being tried.',
  export: 'An export is being written.',
  upload: 'A file is being added.',
  pack: 'A pack is being looked at or installed.',
  link: 'A linked diagram is being downloaded.',
  speech: 'Speech is being written down or read aloud.',
  dialog: 'The window that chooses a folder is open.',
}

/** How long after the last request of an agent of another program the server waits for its next, in milliseconds. */
export const AGENT_QUIET_MS = 60_000
/** The longest that one hold lasts, in milliseconds: an install is fetched and laid in twice five minutes at the most. */
export const MOST_HELD_MS = 12 * 60_000
/** How many seconds new work that is refused is told to wait (`Retry-After`). */
export const ASK_AGAIN_SECONDS = 60

export const gateWords = {
  underWay: (work: Work): string => `${UNDER_WAY[work]} A restart would cut it off: try again when it has ended.`,
  agentAsked: `An agent used ${NAME.display} within the last minute. A restart could cut its work off: try again in a minute.`,
  held: `${NAME.display} is being updated and starts again soon. Try again in a minute.`,
} as const

export interface UpdateGate {
  /** What a restart would cut off now, as a sentence; null where it would cut nothing. */
  blocked: () => string | null
  /** Keeps new work from beginning until what it answers is called, or until `ms` have gone by. */
  hold: (ms?: number) => () => void
  /** Takes the hold of an update and answers what lets it go; null, with nothing held, where an update is under way already. */
  beginUpdate: () => (() => void) | null
  /** Whether an update is under way: from `beginUpdate` until its hold is let go, however long that takes. */
  updating: () => boolean
  /** The sentence for work that wants to begin while the gate is held; null while it is not. */
  refused: () => string | null
  /** Says that work has begun, and answers what says that it has ended. It refuses nothing: `refused` is asked first. */
  begin: (work: Work) => () => void
  /** Says that an agent's tools have just asked this server for something. */
  agentAsked: () => void
}

/** The clock of the gate: milliseconds that only go forward, whatever the clock of the computer is set to. */
export function updateGate(now: () => number = () => performance.now()): UpdateGate {
  const underWay = new Map<Work, number>()
  /** Until when each hold lasts. */
  const holds = new Map<symbol, number>()
  let asked: number | null = null
  const held = (): boolean => [...holds.values()].some((until) => now() < until)
  const hold = (ms = MOST_HELD_MS): (() => void) => {
    const mine = Symbol('hold')
    holds.set(mine, now() + Math.min(ms, MOST_HELD_MS))
    return () => void holds.delete(mine)
  }
  /** The update that is under way, by what lets its hold go. */
  let update: (() => void) | null = null

  return {
    blocked: () => {
      const work = (Object.keys(UNDER_WAY) as Work[]).find((one) => (underWay.get(one) ?? 0) > 0)
      if (work !== undefined) return gateWords.underWay(work)
      return asked !== null && now() - asked < AGENT_QUIET_MS ? gateWords.agentAsked : null
    },
    hold,
    beginUpdate: () => {
      if (update !== null) return null
      const letIn = hold()
      const over = (): void => {
        letIn()
        if (update === over) update = null
      }
      return (update = over)
    },
    updating: () => update !== null,
    refused: () => (held() ? gateWords.held : null),
    begin: (work) => {
      underWay.set(work, (underWay.get(work) ?? 0) + 1)
      let over = false
      return () => {
        if (over) return
        over = true
        underWay.set(work, (underWay.get(work) ?? 1) - 1)
      }
    },
    agentAsked: () => {
      asked = now()
    },
  }
}

/** The work that a request under /api begins, by its method and its address; undefined for one that a restart waits for. */
export function workOf(method: string, parts: readonly string[]): Work | undefined {
  if (method !== 'POST') return undefined
  const [first, second, third, fourth] = parts
  if (first === 'diagrams' && third === 'export' && parts.length === 3) return 'export'
  // One picture of several diagrams: it is made as an export is.
  if (first === 'sheet' && parts.length === 1) return 'export'
  if (first === 'files' && parts.length === 1) return 'upload'
  if (first === 'pack-install') return 'pack'
  if (first === 'linked') return 'link'
  if (first === 'voice') return 'speech'
  if (first !== 'agent') return undefined
  if (second === 'chats' && fourth === 'turns') return 'turn'
  if (second === 'harnesses' && fourth === 'trial') return 'trial'
  return second === 'folder-dialog' ? 'dialog' : undefined
}
