import type { Diagrams } from './list'

/**
 * The workspace's diagrams as the server lists them, for the chat history: a kept chat names its diagram by the
 * workspace's id, and the list says which of those the workspace still has, and what each is called now.
 */

/** Reads the answer to `GET /api/diagrams`: each diagram's id with its name. Null for an answer that is no list. */
export function diagramsListed(body: unknown): Diagrams | null {
  const rows = typeof body === 'object' && body !== null ? (body as { diagrams?: unknown }).diagrams : undefined
  if (!Array.isArray(rows)) return null
  const named = new Map<string, string>()
  for (const row of rows as { id?: unknown; name?: unknown }[]) {
    if (typeof row?.id === 'string' && row.id) named.set(row.id, typeof row.name === 'string' && row.name ? row.name : row.id)
  }
  return named
}

/** Asks the server for the workspace's diagrams. Null where it gives no list, or does not answer: it never throws. */
export async function workspaceDiagrams(): Promise<Diagrams | null> {
  try {
    const response = await fetch('/api/diagrams', { cache: 'no-store' })
    return response.ok ? diagramsListed(await response.json()) : null
  } catch {
    return null
  }
}
