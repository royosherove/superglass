/**
 * The diagram of the workspace that was changed last: what a browser that keeps nothing of the app opens behind
 * a server whose workspace holds diagrams, where it would otherwise begin on an empty one. Read from the
 * server's list, apart from whoever opens it.
 */
import { isFoundId } from '../api/fields'

/**
 * How long a page waits for that diagram, from its start, before it is drawn with its empty one. The server
 * stands on the same computer as the browser and answers within milliseconds: a wait that ends here is of a
 * server that is gone or held up, and the page is not kept blank for it.
 */
export const START_WAIT_MS = 1500

/**
 * The most bytes of the server's list that are read. A workspace of 10,000 diagrams answers 2.1 MB where its
 * ids are twenty letters long, and 5.1 MB where its ids and names are as long as an id may be.
 */
export const LONGEST_LIST_BYTES = 8 * 1024 * 1024

/**
 * Reads the answer to `GET /api/diagrams`: the id of the diagram whose file changed last. A file that cannot be
 * read as a diagram is left out, and so is a row without a time, or whose id is none that a workspace gives a
 * diagram (`isFoundId`); of two that changed at the same moment the one that the list names first. Null for an answer that is no list, or that lists nothing to
 * open. Pure.
 */
export function changedLast(body: unknown): string | null {
  const rows = typeof body === 'object' && body !== null ? (body as { diagrams?: unknown }).diagrams : undefined
  if (!Array.isArray(rows)) return null
  let newest: { id: string; at: number } | null = null
  for (const row of rows as unknown[]) {
    if (typeof row !== 'object' || row === null) continue
    const { id, modified, error } = row as { id?: unknown; modified?: unknown; error?: unknown }
    if (typeof id !== 'string' || !isFoundId(id) || typeof modified !== 'string' || error !== undefined) continue
    const at = Date.parse(modified)
    if (!Number.isNaN(at) && (newest === null || at > newest.at)) newest = { id, at }
  }
  return newest?.id ?? null
}

/** The body of an answer as text, or null where it is longer than `most` bytes: it is given up there, unread to its end. */
async function textWithin(response: Response, most: number): Promise<string | null> {
  const reader = response.body?.getReader()
  if (!reader) return null
  const read = new TextDecoder()
  let text = ''
  let bytes = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + read.decode()
    bytes += value.byteLength
    if (bytes > most) {
      void reader.cancel()
      return null
    }
    text += read.decode(value, { stream: true })
  }
}

/**
 * Asks the server for that diagram. Null where the workspace holds none, where the answer is no list or does not
 * come, and where `giveUp` ended the wait: it never throws. The list is the page's own server's: an answer that
 * sends the ask on to another address is no list, and neither is one of more bytes than `LONGEST_LIST_BYTES`.
 */
export async function newestDiagram(giveUp: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch('/api/diagrams', { signal: giveUp, cache: 'no-store', redirect: 'error' })
    const list = response.ok ? await textWithin(response, LONGEST_LIST_BYTES) : null
    return list === null ? null : changedLast(JSON.parse(list))
  } catch {
    return null
  }
}
