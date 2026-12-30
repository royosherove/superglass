import { heldBy, useTake } from '../../record/takeSession'
import { bodyUpTo } from '../../remote/boundedBody'
import { handNow } from '../../remote/hand'
import { useRemote } from '../../remote/status'
import { hearUpdate } from '../../remote/updateNews'
import { useUI } from '../../store/uiStore'
import { agent } from '../agent/agent'
import { TAKE_LIST } from '../record/recordWords'
import { readAnswer } from './answer'
import { messageWaits } from './pageHeld'
import { MOST_SAID } from './press'
import { keepPressed, pressedHere } from './pressed'
import { createPressing } from './pressing'
import type { Sent } from './pressing'
import { isShown } from './releaseNews'
import { HOLDS, NOT_ANSWERED } from './words'

/** A press of Update and restart, handed the page's server, its stage and its tab. */

/** How long a press waits for its answer: the server looks at the copy first. */
const ANSWER_WITHIN_MS = 60_000
/** How long the page waits for the person's hand and for what it holds to be saved, before it says why it stays, in milliseconds. */
const SAVED_WITHIN_MS = 15_000

async function send(version: string): Promise<Sent> {
  try {
    const answer = await fetch('/api/update', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ version }), signal: AbortSignal.timeout(ANSWER_WITHIN_MS) })
    if (answer.status === 202) return { began: true }
    const { error } = JSON.parse((await bodyUpTo(answer, 2 * MOST_SAID)) ?? '{}') as { error?: unknown }
    return { began: false, says: isShown(error, MOST_SAID) ? error : NOT_ANSWERED }
  } catch {
    return null
  }
}

/** A film that is recorded, played or saved here, or one that nobody kept: a load of the page would end it. */
function filmHeld(): string | null {
  const held = heldBy(useTake.getState())
  if (held !== null) return `${TAKE_LIST.held[held]}.`
  return useUI.getState().exporting ? HOLDS.film : null
}

/** Whether the browser would ask before the page is left, asked the way the browser asks. */
const wouldAsk = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

async function loadAgain(): Promise<string> {
  const saved = (): boolean => {
    const { documentId, state } = useRemote.getState()
    return documentId === null || state === 'saved'
  }
  const until = performance.now() + SAVED_WITHIN_MS
  // A field of the inspector hands its words over when it is left: until then nothing else knows of them.
  const atRest = (): boolean => handNow() === 'free' && saved()
  const message = (): boolean => messageWaits(agent.store.getState())
  while (!atRest() && !message() && performance.now() < until) await new Promise((done) => setTimeout(done, 100))
  const film = filmHeld()
  if (film !== null) return film
  if (message()) return HOLDS.message
  if (handNow() !== 'free') return HOLDS.hand
  if (!saved() || wouldAsk()) return HOLDS.unsaved
  window.location.reload()
  // The page goes: nothing is said any more.
  return new Promise(() => undefined)
}

export const pressing = createPressing({
  send,
  readAnswer,
  hear: hearUpdate,
  heldBy: filmHeld,
  loadAgain,
  keep: keepPressed,
  kept: () => pressedHere()?.version ?? null,
  later: (run, ms) => {
    const timer = setTimeout(run, ms)
    return () => clearTimeout(timer)
  },
  now: () => performance.now(),
})
export const usePressing = pressing.store
