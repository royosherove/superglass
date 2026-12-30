import { useEffect } from 'react'
import { registerCommands } from '../../commands/registry'
import { pageHealth } from '../../remote/health'
import type { Health } from '../../remote/health'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { atRest } from './atRest'
import { keepPressed, pressedHere } from './pressed'
import type { PressedHere } from './pressed'
import { RELOAD_PAGE, RELOAD_SAYS, runsNow, UPDATED_ELSEWHERE } from './versionNow'

/**
 * What a page says of an update of the app that it did not begin itself, each once and in one sentence:
 *
 * - The files were updated while the server runs: it goes on with what it started as until it is started again.
 * - A server of another version answers than the one that this page was loaded from: the page is of the version
 *   before, and the message has the button that loads it again.
 *
 * The page looks when it is at rest, when a person comes back to its window (they updated the app in another one)
 * and when its own line to the server is back; it has no clock, but a look that a busy server left without an answer
 * as the line came back is made again, `TRIES` times at the most. It says nothing where no server answered it before.
 * A page that was loaded after its own press says which version runs now.
 */

export const FILES_UPDATED = 'The files of this app were updated. To use them, stop it and start it again.'

/** How long a look answers for: a window that is gone to and fro asks once, in milliseconds. */
export const LOOK_AGAIN_MS = 30_000

/** How often a look is made again that got no answer, and how long after it, in milliseconds. */
export const TRIES = 4
export const TRY_AGAIN_MS = 5_000

export interface FilesUpdatedDeps {
  /** The page's question to its server. `again`: asked anew, where the first question of a page reads what the page knows. */
  health: (again: boolean) => Promise<Health>
  /** Tells `came` when a person comes back to the window, and when the line to the server is back (`line`); answers how to stop being told. */
  onReturn: (came: (line?: boolean) => void) => () => void
  /** Says a sentence; `reload`: with the button that loads the page again. */
  say: (sentence: string, reload?: boolean) => void
  /** The version that a press in this very page is installing or installed, and what forgets it. */
  pressed: () => PressedHere | null
  forget: () => void
  now: () => number
  /** Runs `run` once, so many milliseconds from now; answers what calls that off. */
  later: (run: () => void, ms: number) => () => void
}

/** Begins the looks, and answers what ends them. */
export function watchFiles({ health, onReturn, say, now, pressed, forget, later }: FilesUpdatedDeps): () => void {
  /** The version that the page has spoken of: a later update is said again. */
  let said: string | null = null
  /** The version of the server that this page was loaded from, then of the one that it has spoken of. */
  let runs: string | undefined
  /** A server has answered this page. */
  let there = false
  let looked = -Infinity
  let ended = false
  let stopWaiting = (): void => undefined
  const look = async (again: boolean, tries = 0): Promise<void> => {
    looked = now()
    stopWaiting()
    const { answer, version, filesVersion = null } = await health(again)
    if (ended) return
    if (answer !== 'there') {
      if (there && tries > 0) stopWaiting = later(() => void look(true, tries - 1), TRY_AGAIN_MS)
      return
    }
    const mine = pressed()
    if (!there && mine !== null && mine.version === version) {
      forget()
      // One message: the simple interface has room for one at a time.
      say([runsNow(mine.version), ...mine.then].join(' '))
    }
    // The page that was pressed loads itself again, or says why not.
    if (there && version !== runs && version !== undefined && mine?.version !== version) say(UPDATED_ELSEWHERE, true)
    runs = version ?? runs
    there = true
    if (filesVersion !== null && filesVersion !== said) say(FILES_UPDATED)
    said = filesVersion
  }
  void look(false)
  const unheard = onReturn((line = false) => {
    if (there && (line || now() - looked >= LOOK_AGAIN_MS)) void look(true, line ? TRIES : 0)
  })
  return () => {
    ended = true
    unheard()
    stopWaiting()
  }
}

const onReturn = (came: (line?: boolean) => void): (() => void) => {
  const seen = (): void => {
    if (document.visibilityState === 'visible') came()
  }
  window.addEventListener('focus', seen)
  document.addEventListener('visibilitychange', seen)
  const unheard = useRemote.subscribe((state, before) => {
    if (state.connected && !before.connected) came(true)
  })
  return () => {
    window.removeEventListener('focus', seen)
    document.removeEventListener('visibilitychange', seen)
    unheard()
  }
}

const later = (run: () => void, ms: number): (() => void) => {
  const timer = setTimeout(run, ms)
  return () => clearTimeout(timer)
}

const say = (sentence: string, reload = false): void => useUI.getState().toast(sentence, 'info', reload ? { stays: true, action: RELOAD_PAGE } : {})

/** The door of the page: it draws nothing of its own, the sentence is a message like any other. */
export function FilesUpdated(): null {
  // The browser's own reload, for the button of the message: no list has it.
  useEffect(() => registerCommands([{ id: RELOAD_PAGE, title: RELOAD_SAYS, group: 'Help', hidden: true, run: () => window.location.reload() }]), [])
  useEffect(() => atRest(() => watchFiles({ health: pageHealth, onReturn, say, now: () => performance.now(), pressed: pressedHere, forget: () => keepPressed(null), later })), [])
  return null
}
