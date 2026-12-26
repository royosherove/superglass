import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { TECH } from '../src/name.mjs'

/*
 * The stand-in of a workspace for the browser cases of a view action: no server of the app runs. The routes of
 * the page answer as a workspace with one diagram does. A list of actions is written into the next answer of
 * the stream of that diagram, as the server sends one, and what the page says of it is read from its report.
 */

/** What the page says of a list that found the person's own window standing as it arrived. */
export const IN_A_DIALOG = "dropped: the hand was busy. The person's hand was busy (in a dialog): nothing was changed. Try again."

/** The workspace: one diagram, every save counted, and the lists of actions that a caller sends to its page. */
export async function workspaceOf(page: Page, place: string, document: object) {
  const file = { doc: document, revision: 1 }
  let unsaid: string[] = []
  const did = new Map<number, string[]>()
  let requests = 0
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/health') return route.fulfill({ json: { name: TECH.healthName.written } })
      if (path === '/api/events') return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ api: 1 })}\n\n` })
      const [, written, rest] = /^\/api\/diagrams\/([^/]+)(\/.*)?$/.exec(path) ?? []
      if (written === undefined || decodeURIComponent(written) !== place || (rest !== undefined && rest !== '/ui' && rest !== '/events')) return route.fulfill({ status: 404, json: { error: 'Not here.' } })
      if (rest === '/ui') {
        const report = JSON.parse(request.postData() ?? '{}') as { request?: number; did?: string[] }
        if (typeof report.request === 'number' && Array.isArray(report.did)) did.set(report.request, report.did)
        return route.fulfill({ json: {} })
      }
      if (rest === '/events') {
        const lists = unsaid
        unsaid = []
        return route.fulfill({ contentType: 'text/event-stream', body: `retry: 300\n\nevent: hello\ndata: ${JSON.stringify({ id: place, revision: file.revision })}\n\n${lists.join('')}` })
      }
      if (request.method() === 'GET') return route.fulfill({ json: { document: file.doc, revision: file.revision } })
      file.doc = JSON.parse(request.postData() ?? '') as object
      file.revision += 1
      return route.fulfill({ json: { revision: file.revision, warnings: [], changed: true } })
    },
  )
  return {
    /** Sends the page one list of actions, and answers with what the page says of each. */
    async sends(...actions: object[]): Promise<string[]> {
      const request = ++requests
      unsaid.push(`event: ui\ndata: ${JSON.stringify({ id: place, actions, by: 'mcp', revision: file.revision, request })}\n\n`)
      await expect.poll(() => did.get(request), { timeout: 30_000 }).toBeDefined()
      return did.get(request)!
    },
    /** How often the drawing was written to the workspace. */
    saves: (): number => file.revision - 1,
  }
}
