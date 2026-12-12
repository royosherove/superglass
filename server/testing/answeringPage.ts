import type { ViewState } from '../../src/api/view'
import { follow } from './follow'

/**
 * A stand-in for a page of the app that answers numbered view requests, for the tests of the Node side: it
 * follows the diagram's events as a tab does, has reported what it shows once (so that the server knows it
 * answers), and says what became of each list it takes up (docs/api.md, "The view").
 */

/** What the stand-in says it shows, beside what a report always holds: the fields a page of this build adds. */
export const PAGE_SHOWS: Partial<ViewState> = { viewMode: '3d', zoom: 85, viewpoint: 'iso', inWindow: { shapes: 2, of: 5 }, hiddenHere: [], hand: 'free', seen: true }

export interface AnsweringPage {
  /** Takes up the next list relayed to the page and answers it: each action `done`, or what `did` says. */
  takes: (did?: (actions: unknown[]) => string[]) => Promise<{ actions: unknown[]; request?: number }>
  close: () => void
}

export async function answeringPage(base: string, id: string, options: { client?: string; shows?: Partial<ViewState> } = {}): Promise<AnsweringPage> {
  const client = options.client ?? 'browser-reach01'
  const view = { ...PAGE_SHOWS, ...options.shows }
  const followed = await follow(base, id, client)
  const report = (body: Record<string, unknown>): Promise<Response> =>
    fetch(`${base}/api/diagrams/${id}/ui`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Superglass-Client': client }, body: JSON.stringify({ view, ...body }) })
  await report({})
  return {
    takes: async (did = (actions) => actions.map(() => 'done')) => {
      for (;;) {
        const { event, data } = await followed.next()
        if (event !== 'ui') continue
        const { actions, request } = data as { actions: unknown[]; request?: number }
        if (request !== undefined) await report({ request, did: did(actions) })
        return { actions, request }
      }
    },
    close: followed.close,
  }
}
