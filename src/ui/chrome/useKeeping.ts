import { useMemo, useSyncExternalStore } from 'react'
import { shallow } from 'zustand/shallow'
import { useKeeping } from '../../persistence/status'
import { useRemote } from '../../remote/status'
import { SAMPLES } from '../../samples'
import { canStoreAnything } from '../../store/browserMemory'
import { useDoc } from '../../store/docStore'
import { keeping } from './keeping'
import type { BrowserCopy, Keeping, KeepingFacts } from './keeping'

/**
 * Store wiring for the indicator of where the diagram is kept (`keeping.ts`).
 *
 * Three sources. The local server's status (`useRemote`) for workspace diagrams. The document store for the
 * file: `dirty` means "not in a file", and a save is the one thing that clears it without replacing the
 * document. And the persistence module (`useKeeping` in `src/persistence/status.ts`) for the browser copy, the
 * name of the file, and whether the diagram came back from the browser's copy, which only it knows for certain.
 *
 * The chrome also looks for itself at the two things it can see, and the more cautious answer wins: a page
 * whose address names an example keeps nothing (ARCHITECTURE.md section 4.7), and nothing can be kept where
 * the browser refuses to store anything. Saying "kept" when it is not is the one mistake this must never make.
 */

const BROWSER_COPIES: readonly BrowserCopy[] = ['kept', 'withoutPictures', 'example', 'practice', 'full', 'unavailable']

/** True while the address names a built-in example (`?sample=<id>`): startup keeps nothing of such a session. */
function openedFromExampleLink(): boolean {
  if (typeof window === 'undefined') return false
  const id = new URLSearchParams(window.location.search).get('sample')
  return id !== null && SAMPLES.some((sample) => sample.id === id)
}

function observeBrowserCopy(): BrowserCopy {
  if (openedFromExampleLink()) return 'example'
  return canStoreAnything() ? 'kept' : 'unavailable'
}

interface Observed {
  /** The id of the document that was saved to a file in this session; null when the one on the stage was not. */
  savedDocumentId: string | null
  browserCopy: BrowserCopy
}

let observed: Observed | null = null
const listeners = new Set<() => void>()
let stopWatching: (() => void) | null = null

function setObserved(next: Observed): void {
  if (observed?.savedDocumentId === next.savedDocumentId && observed.browserCopy === next.browserCopy) return
  observed = next
  for (const listener of listeners) listener()
}

/** What the chrome has seen for itself. The same object for as long as nothing changed. */
function observedSnapshot(): Observed {
  observed ??= { savedDocumentId: null, browserCopy: observeBrowserCopy() }
  return observed
}

function watchDocument(): () => void {
  return useDoc.subscribe((state, previous) => {
    const now = observedSnapshot()
    if (state.doc.id !== previous.doc.id) {
      // Another diagram came onto the stage: what was true of the last one's file is not true of this one,
      // and a session that began as an example may have started keeping its work (the address says so).
      setObserved({ savedDocumentId: null, browserCopy: observeBrowserCopy() })
    } else if (previous.dirty && !state.dirty && state.doc === previous.doc && useRemote.getState().documentId === null) {
      // In a tab that works on its own, saving to a file is the one thing that clears the mark and leaves the
      // document as it is. In a tab linked to a workspace diagram the workspace's save clears it too, and is no file.
      setObserved({ ...now, savedDocumentId: state.doc.id })
    } else if (!previous.dirty && state.dirty) {
      // The moment work starts to be at stake: look again at whether the browser can keep it.
      setObserved({ ...now, browserCopy: observeBrowserCopy() })
    }
  })
}

function subscribeObserved(listener: () => void): () => void {
  listeners.add(listener)
  stopWatching ??= watchDocument()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      stopWatching?.()
      stopWatching = null
    }
  }
}

/** What persistence says, or 'kept' when it says something this file does not know. */
function published(value: unknown): BrowserCopy {
  return BROWSER_COPIES.includes(value as BrowserCopy) ? (value as BrowserCopy) : 'kept'
}

let lastFacts: KeepingFacts | null = null

/**
 * The facts the indicator is made of, as the three sources and the chrome's own look have them this moment.
 * The one reader of them: the hook reads it inside React, and a test that holds the top bar to its word reads
 * it too. The same object for as long as no fact changed, which React asks of what it reads this way.
 */
export function keepingFacts(): KeepingFacts {
  const { dirty, doc } = useDoc.getState()
  const remote = useRemote.getState()
  const kept = useKeeping.getState()
  const seen = observedSnapshot()
  const said = published(kept.browserCopy)
  const fileName = kept.fileName || null
  const workspace = remote.documentId === null || remote.state === 'idle' ? null : remote.state
  const facts: KeepingFacts = {
    dirty,
    workspace,
    refused: workspace === 'error' ? remote.refused : null,
    // Persistence knows more (too large, kept without pictures); the chrome only overrules a plain "kept".
    browserCopy: said === 'kept' ? seen.browserCopy : said,
    hasFile: fileName !== null || seen.savedDocumentId === doc.id,
    fileName,
    restored: kept.restored === true,
  }
  if (lastFacts === null || !shallow(lastFacts, facts)) lastFacts = facts
  return lastFacts
}

/**
 * Calls `listener` whenever a fact may have changed, until the function it answers with is called. The chrome
 * looks at the document only while someone watches, so `keepingFacts()` is whole for a watcher alone.
 */
export function watchKeepingFacts(listener: () => void): () => void {
  const stops = [subscribeObserved(listener), useDoc.subscribe(listener), useRemote.subscribe(listener), useKeeping.subscribe(listener)]
  return () => stops.forEach((stop) => stop())
}

/** Where the diagram on the stage is kept right now, in words (see `keeping.ts`). */
export function useWhereKept(): Keeping {
  const facts = useSyncExternalStore(watchKeepingFacts, keepingFacts)
  return useMemo(() => keeping(facts), [facts])
}
