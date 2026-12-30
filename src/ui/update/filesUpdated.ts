import { useEffect } from 'react'
import { pageHealth } from '../../remote/health'
import type { Health } from '../../remote/health'
import { useRemote } from '../../remote/status'
import { useUI } from '../../store/uiStore'
import { atRest } from './atRest'

/**
 * The page of a server whose files were updated while it runs says so once, in one sentence: the server goes on
 * with what it started as until it is started again. The page looks when it is at rest, when a person comes back
 * to its window (they updated the app in another one) and when its own line to the server is back; it has no
 * clock. It says nothing where no server answered it before.
 */

export const FILES_UPDATED = 'The files of this app were updated. To use them, stop it and start it again.'

/** How long a look answers for: a window that is gone to and fro asks once, in milliseconds. */
export const LOOK_AGAIN_MS = 30_000

export interface FilesUpdatedDeps {
  /** The page's question to its server. `again`: asked anew, where the first question of a page reads what the page knows. */
  health: (again: boolean) => Promise<Health>
  /** Tells `came` when a person comes back to the window, and when the line to the server is back; answers how to stop being told. */
  onReturn: (came: () => void) => () => void
  say: (sentence: string) => void
  now: () => number
}

/** Begins the looks, and answers what ends them. */
export function watchFiles({ health, onReturn, say, now }: FilesUpdatedDeps): () => void {
  /** The version that the page has spoken of: a later update is said again. */
  let said: string | null = null
  /** A server has answered this page. */
  let there = false
  let looked = -Infinity
  let ended = false
  const look = async (again: boolean): Promise<void> => {
    looked = now()
    const { answer, filesVersion = null } = await health(again)
    if (ended || answer !== 'there') return
    there = true
    if (filesVersion !== null && filesVersion !== said) say(FILES_UPDATED)
    said = filesVersion
  }
  void look(false)
  const unheard = onReturn(() => {
    if (there && now() - looked >= LOOK_AGAIN_MS) void look(true)
  })
  return () => {
    ended = true
    unheard()
  }
}

const onReturn = (came: () => void): (() => void) => {
  const seen = (): void => {
    if (document.visibilityState === 'visible') came()
  }
  window.addEventListener('focus', seen)
  document.addEventListener('visibilitychange', seen)
  const unheard = useRemote.subscribe((state, before) => {
    if (state.connected && !before.connected) came()
  })
  return () => {
    window.removeEventListener('focus', seen)
    document.removeEventListener('visibilitychange', seen)
    unheard()
  }
}

/** The door of the page: it draws nothing of its own, the sentence is a message like any other. */
export function FilesUpdated(): null {
  useEffect(() => atRest(() => watchFiles({ health: pageHealth, onReturn, say: (sentence) => useUI.getState().toast(sentence), now: () => performance.now() })), [])
  return null
}
