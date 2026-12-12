import { headersSaying, pageIsMarked } from '../api/wire.mjs'
import type { StreamNews } from './shelf'

/**
 * The workspace's shelf, as far as the first download knows it: whether the server that handed this page out
 * keeps one, the one small request of a page's start, and the news a diagram's stream carries on its way to the
 * tab's side of the shelf (`./client.ts`, loaded with the first extension).
 *
 * The server MARKS the page it hands out (`<meta name="superglass-extensions">`, server/static.ts). Only where the
 * mark is does the tab ask: no request fails in any console where the app is newer than its server, or has none
 * (the dev server, plain hosting).
 */

export const SHELF_ADDRESS = '/api/extensions'

let label: string | null = null
let hear: (news: StreamNews) => void = () => {}

/** Whether the server that handed this page out says it keeps a shelf of extensions. */
export function shelfIsMarked(): boolean {
  return typeof document !== 'undefined' && pageIsMarked(document, 'extensions')
}

/** The label this tab's requests carry once the workspace's shelf has answered it; null while the page's own shelf stands. */
export function workspaceLabel(): string | null {
  return label
}

/**
 * Asks the workspace's shelf what it holds, as the tab `as`: for a page that has the mark. Null where the request
 * fails; where the first one does, the page's own shelf stands for the life of the page.
 */
export async function askWorkspace(as: string): Promise<unknown> {
  try {
    const response = await fetch(SHELF_ADDRESS, { cache: 'no-store', headers: headersSaying({ client: as }) })
    if (!response.ok) return null
    const listing: unknown = await response.json()
    label = as
    return listing
  } catch {
    return null
  }
}

/** Whether a listing of the shelf holds nothing: nothing added, nothing offered, nothing to put back. */
export function holdsNothing(listing: unknown): boolean {
  const { extensions, takenOut } = (typeof listing === 'object' && listing !== null ? listing : {}) as { extensions?: unknown; takenOut?: unknown }
  return !(Array.isArray(extensions) && extensions.length > 0) && !(Array.isArray(takenOut) && takenOut.length > 0)
}

/** Who is told the news from now on: the tab's start, once the shelf has answered. */
export function onWorkspaceNews(listener: (news: StreamNews) => void): void {
  hear = listener
}

/** What a diagram's stream says of the shelf (`event: extensions`), as its text. Anything else than news is passed over. */
export function workspaceNews(data: string): void {
  let news: unknown
  try {
    news = JSON.parse(data)
  } catch {
    return
  }
  if (typeof news !== 'object' || news === null) return
  const { id, kind, what, by, from } = news as Record<string, unknown>
  if ([id, kind, what, from].every((value) => typeof value === 'string') && (by === 'agent' || by === 'person')) hear(news as StreamNews)
}
