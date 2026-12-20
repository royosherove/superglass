import { create } from 'zustand'
import { readConnectFacts } from '../../api/connect'
import type { ConnectFacts } from '../../api/connect'
import { agentApi } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'

/**
 * What the page knows of the server behind it, for the status on the top bar and the dialog "Connect your own
 * agent": the server's own answer (`GET /api/connect`), asked without ever making a request that can fail
 * where no server is expected.
 */

/** The parts of the dialog; one that the dialog's list does not hold opens the first. */
export type ConnectPart = 'agent' | 'live'

export interface ConnectState {
  /** What the server last said of itself; null where none answers, or where this page may not ask for one. */
  facts: ConnectFacts | null
  /** False until the first look has ended: the bar says nothing before it knows. */
  known: boolean
  /** The moment of the last answer (or of the last silence), in milliseconds: what the status is said for. */
  at: number
  /** A look the person asked for ("Check again") is under way. */
  checking: boolean
  /** The part of the dialog that was asked for. */
  part: ConnectPart
}

export interface ConnectDeps {
  /** May this page ask for a server without being asked to (a page of plain files may not). */
  mayAskServer: () => boolean
  /** The quiet question whether a Superglass server is there. `again`: asked anew, where the first look of a page reads what the page knows. */
  serverIsThere: (again: boolean) => Promise<boolean>
  /** `GET /api/connect`; null where the server has no such route or did not answer. `fresh`: it reads its disk again. */
  readFacts: (fresh: boolean) => Promise<ConnectFacts | null>
  /** Tells `heard` each time the page's own line to its server is back (the tab's stream); answers how to stop being told. */
  onServerBack: (heard: () => void) => () => void
}

/** How often a page that has had a server asks it again, while the window is seen: the same beat whatever it last said. */
const ASK_EVERY_MS = 4000

const seen = (): boolean => document.visibilityState === 'visible'

export function createConnect(deps: ConnectDeps) {
  const store = create<ConnectState>()(() => ({ facts: null, known: false, at: 0, checking: false, part: 'agent' }))
  let asking: ReturnType<typeof setInterval> | null = null
  /** How many statuses on the bar follow the server now (`watch`): the asking at a beat is theirs. */
  let watching = 0
  let looking: Promise<void> | null = null
  let reading = false

  const rest = (): void => {
    if (asking !== null) clearInterval(asking)
    asking = null
  }

  /**
   * The first answer of a server begins the asking while a status is on the bar, and a failure does not end
   * it: a server that was stopped and is started again is found at the next beat, with no press, in a tab
   * that stays in view. A page that never had a server asks at no beat, and neither does the one look of a
   * dialog or a panel where no status is: nothing asks on after it is closed.
   */
  const take = (facts: ConnectFacts | null): void => {
    const before = store.getState().facts
    // An answer that says what the last one said is the last one: nothing that reads it is drawn again.
    const same = before !== null && facts !== null && JSON.stringify(before) === JSON.stringify(facts)
    store.setState({ facts: same ? before : facts, known: true, at: Date.now() })
    if (facts !== null && watching > 0) asking ??= setInterval(askAgain, ASK_EVERY_MS)
  }

  const askAgain = (): void => {
    if (reading || !seen()) return
    reading = true
    void deps
      .readFacts(false)
      .then(take)
      .finally(() => {
        reading = false
      })
  }

  /**
   * One look for a server; a second call while one is under way gets that one. `asked`: the person's own
   * press, which asks where the page would not. `fresh`: the server reads its disk again. `again`: the server
   * is asked anew whether it is there, as every look but the first of the bar asks.
   */
  const look = (asked: boolean, fresh = false, again = true): Promise<void> => {
    looking ??= (async () => {
      if (!asked && !deps.mayAskServer()) return take(null)
      if (asked) store.setState({ checking: true })
      const facts = (await deps.serverIsThere(again)) ? await deps.readFacts(fresh) : null
      store.setState({ checking: false })
      take(facts)
    })().finally(() => {
      looking = null
    })
    return looking
  }

  /** One look where no server is known of: a page whose server answers waits for its beat. */
  const lookIfNoneAnswers = (): void => {
    if (store.getState().facts === null) void look(false)
  }

  /**
   * Begun by the status on the bar: one look now; and, while no server answers, one at once each time the
   * window is seen again or the page's own line to its server is back. The asking at a beat ends with the
   * last status that leaves; a status that leaves is counted once, however often its ending is called.
   */
  const watch = (): (() => void) => {
    watching += 1
    void look(false, false, false)
    const seenAgain = (): void => {
      if (seen()) lookIfNoneAnswers()
    }
    document.addEventListener('visibilitychange', seenAgain)
    const deaf = deps.onServerBack(lookIfNoneAnswers)
    let left = false
    return () => {
      if (left) return
      left = true
      document.removeEventListener('visibilitychange', seenAgain)
      deaf()
      watching -= 1
      if (watching === 0) rest()
    }
  }

  /** Opens the dialog on a part, and looks once: the server reads the installation afresh for it. */
  const open = (part: ConnectPart = 'agent'): void => {
    store.setState({ part })
    useUI.getState().openDialog('connect')
    void look(false, true)
  }

  return { store, look, watch, open }
}

async function readFacts(fresh: boolean): Promise<ConnectFacts | null> {
  try {
    const response = await fetch(`/api/connect${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' })
    return response.ok ? readConnectFacts(await response.json()) : null
  } catch {
    return null
  }
}

/** The tab's own stream says hello again some seconds after its server is back (remote/sync.ts): the status hears it. */
const onServerBack = (heard: () => void): (() => void) =>
  useRemote.subscribe((state, before) => {
    if (state.connected && !before.connected) heard()
  })

/** The page's own: what the status and the dialog read, and what the live events' panel reads the address from. */
export const connect = createConnect({ mayAskServer, serverIsThere: (again) => agentApi.serverIsThere(again), readFacts, onServerBack })

export const useConnect = connect.store

export const openConnect = connect.open
