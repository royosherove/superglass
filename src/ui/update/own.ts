import { agentApi } from '../../remote/agent'
import { useRemote } from '../../remote/status'
import { inPractice } from '../../persistence/practice'
import { useKeeping } from '../../persistence/status'
import { useUI } from '../../store/uiStore'
import { mayAskServer } from '../agent/agent'
import { welcomeDue } from '../factory/welcomeOnce'
import { hadFirstCard } from '../tutorials/mount'
import { readAnswer } from './answer'
import type { LoadFacts } from './due'
import { skippedVersion, skipVersion } from './skipped'
import { createUpdateNews } from './store'
import { visitNow } from './visited'

/** The page's own news of a newer version: the store of the card, handed the page's server, its line and its browser. */

/** The tab's own stream says hello when its server is there, and fails when it is gone (remote/sync.ts). */
const onLine = (heard: (up: boolean) => void): (() => void) =>
  useRemote.subscribe((state, before) => {
    if (state.connected !== before.connected) heard(state.connected)
  })

const later = (run: () => void, ms: number): (() => void) => {
  const timer = window.setTimeout(run, ms)
  return () => window.clearTimeout(timer)
}

const onSeen = (heard: () => void): (() => void) => {
  const changed = (): void => {
    if (!document.hidden) heard()
  }
  document.addEventListener('visibilitychange', changed)
  return () => document.removeEventListener('visibilitychange', changed)
}

const load = (): LoadFacts => {
  // Asked for first, so that a load which brings a drawing back leaves its mark as well.
  const visit = visitNow()
  // Where nothing is kept every load looks like the first and has the first run's cards: no later load is quieter.
  const waits = visit !== 'unknown'
  return {
    firstCard: waits && hadFirstCard(),
    // The welcome card is AI factory's: Basic has none to wait for.
    welcome: waits && useUI.getState().appMode === 'factory' && welcomeDue(),
    firstRun: visit === 'first' && useKeeping.getState().nothingToBringBack,
    practice: inPractice(),
  }
}

export const updateNews = createUpdateNews({ mayAskServer, serverIsThere: (again) => agentApi.serverIsThere(again), readAnswer, onLine, load, skipped: skippedVersion, skip: skipVersion, later, hidden: () => document.hidden, onSeen })

export const useUpdateNews = updateNews.store
