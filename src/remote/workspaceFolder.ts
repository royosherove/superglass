/**
 * The folder of the workspace that the Superglass server behind the page keeps, as the server names it in
 * `GET /api/health`. What the browser remembers of one workspace is kept apart from what it remembers of
 * another by this name.
 */

let known: string | undefined

/**
 * The workspace's folder, or null where no Superglass server names one. The server is asked until it has answered
 * once in the life of the page. Never rejects.
 */
export async function workspaceFolder(): Promise<string | null> {
  if (known !== undefined) return known
  try {
    const response = await fetch('/api/health', { cache: 'no-store' })
    const body: unknown = response.ok ? await response.json() : null
    const folder = typeof body === 'object' && body !== null ? (body as { workspace?: unknown }).workspace : undefined
    if (typeof folder === 'string' && folder !== '') known = folder
  } catch {
    // No server answered: no folder is known.
  }
  return known ?? null
}
