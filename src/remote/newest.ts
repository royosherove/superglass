/**
 * The diagram of the workspace that was changed last: what a browser that keeps nothing of the app opens behind
 * a server whose workspace holds diagrams, where it would otherwise begin on an empty one. Read from the
 * server's list, apart from whoever opens it.
 */

/**
 * How long a page waits for that diagram, from its start, before it is drawn with its empty one. The server
 * stands on the same computer as the browser and answers within milliseconds: a wait that ends here is of a
 * server that is gone or held up, and the page is not kept blank for it.
 */
export const START_WAIT_MS = 1500

/**
 * Reads the answer to `GET /api/diagrams`: the id of the diagram whose file changed last. A file that cannot be
 * read as a diagram is left out, and so is a row without an id or without a time; of two that changed at the
 * same moment the one that the list names first. Null for an answer that is no list, or that lists nothing to
 * open. Pure.
 */
export function changedLast(body: unknown): string | null {
  const rows = typeof body === 'object' && body !== null ? (body as { diagrams?: unknown }).diagrams : undefined
  if (!Array.isArray(rows)) return null
  let newest: { id: string; at: number } | null = null
  for (const row of rows as unknown[]) {
    if (typeof row !== 'object' || row === null) continue
    const { id, modified, error } = row as { id?: unknown; modified?: unknown; error?: unknown }
    if (typeof id !== 'string' || id === '' || typeof modified !== 'string' || error !== undefined) continue
    const at = Date.parse(modified)
    if (!Number.isNaN(at) && (newest === null || at > newest.at)) newest = { id, at }
  }
  return newest?.id ?? null
}

/**
 * Asks the server for that diagram. Null where the workspace holds none, where the answer is no list or does not
 * come, and where `giveUp` ended the wait: it never throws.
 */
export async function newestDiagram(giveUp: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch('/api/diagrams', { signal: giveUp, cache: 'no-store' })
    return response.ok ? changedLast(await response.json()) : null
  } catch {
    return null
  }
}
