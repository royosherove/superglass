import { useEffect } from 'react'
import { useRemote } from '../../remote/status'
import { clientId, sayTabsBehind } from '../../remote/sync'
import { updateNewsCame } from '../../remote/updateNews'
import { hearMade } from '../docTabs/made'
import { agentsNews, agentsNewsLost } from './news'
import { usePageSeen } from './tail'

/** After this many drops within `WITHIN_MS` the workspace's stream is closed for good. */
export const TRIES = 5
export const WITHIN_MS = 5 * 60_000

/** What the listener needs of an event stream: to hear its events by their names, and to close it. */
export interface Stream {
  addEventListener(type: string, listener: (event: Event) => void): void
  close(): void
  /** 1 while the stream stands, as the browser counts it. */
  readonly readyState: number
}

/**
 * Listens to the workspace's stream for who is at work, for a diagram that an agent made and for how an update of
 * the app stands, and for nothing else of it: for a tab that is linked to no workspace diagram, which has no diagram's stream to hear them from. Gives back what hangs up. An answer that
 * is no stream closes the source in the browser, which then asks no more. A stream that drops is asked again by
 * the browser itself, without end, whether it was refused or had come and said hello: after `TRIES` drops within
 * `WITHIN_MS` it is closed here, until this is called again. Every drop, and the hanging up, lets what was known
 * stand for a few seconds and then empties it (`agentsNewsLost`).
 */
export function hearWorkspace(open: (address: string) => Stream = (address) => new EventSource(address)): () => void {
  // The tab names itself, as on the stream of a diagram: the server counts it among the tabs that hear of a new diagram.
  const events = open(`/api/events?client=${encodeURIComponent(clientId)}`)
  let drops: number[] = []
  events.addEventListener('agents', (event) => agentsNews((event as MessageEvent<string>).data))
  events.addEventListener('made', (event) => hearMade((event as MessageEvent<string>).data))
  events.addEventListener('update', (event) => updateNewsCame((event as MessageEvent<string>).data))
  // The server forgot which diagrams this page holds in tabs behind when its last stream closed.
  events.addEventListener('hello', () => sayTabsBehind(events))
  events.addEventListener('error', () => {
    agentsNewsLost()
    const now = Date.now()
    drops = [...drops.filter((at) => now - at < WITHIN_MS), now]
    if (drops.length >= TRIES) events.close()
  })
  return () => {
    events.close()
    agentsNewsLost()
  }
}

/**
 * Keeps the one listener of the workspace's stream while this tab is linked to no workspace diagram, a server
 * of the app answers and the page is seen. A tab that is linked hears both from its diagram's stream.
 * A listener that was closed for its drops begins again when the tab is hidden and seen, linked and unlinked, or loaded.
 */
export function useWorkspaceNews(): void {
  const alone = useRemote((remote) => remote.connected && remote.documentId === null)
  const seen = usePageSeen()
  useEffect(() => (alone && seen ? hearWorkspace() : undefined), [alone, seen])
}
