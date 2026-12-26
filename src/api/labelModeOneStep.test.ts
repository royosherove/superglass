// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../remote/sync'
import { Stream } from '../remote/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyOps } from './ops'

/**
 * A batch of an agent that says how the names of twelve shapes are shown arrives in the page as ONE undo step:
 * the link of the page to the workspace (src/remote/sync.ts) takes the new version of the file, and one Undo
 * gives every shape back to the setting of the drawing, with no key left.
 */

const BERTHS = Array.from({ length: 12 }, (_, at) => `berth${at + 1}`)

/** A marina of twelve berths, none of which says how its name is shown. */
function marina(): ArchDocument {
  return applyOps(
    createDocument('Marina'),
    BERTHS.map((id, at) => ({ op: 'addShape', id, kind: 'box', label: `Berth ${at + 1}` })),
  ).doc
}

/** A stand-in for the server that holds one drawing as "marina": an agent changes the file by a batch, and the tabs are told. */
function fakeServer(doc: ArchDocument): { agentSends: (ops: readonly unknown[]) => void } {
  let held = doc
  let revision = 1
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  Stream.open = []
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams/marina' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    if (path === '/api/diagrams/marina' && method === 'PUT') {
      held = JSON.parse(String(init?.body)) as ArchDocument
      revision += 1
      return answer({ revision })
    }
    if (path === '/api/diagrams/marina/ui') return answer({})
    return answer({ error: 'Not here.' }, 404)
  })
  return {
    agentSends: (ops) => {
      held = applyOps(held, ops).doc
      revision += 1
      for (const stream of Stream.open) stream.emit('change', { kind: 'updated', revision, by: 'mcp' })
    },
  }
}

const steps = (): number => useDoc.getState().past.length
/** The word of each berth on the page now; the text `no key` where its style holds none. */
const words = (): unknown[] => BERTHS.map((id) => useDoc.getState().doc.nodes[id].style).map((style) => ('labelMode' in style ? style.labelMode : 'no key'))

describe('a batch of an agent that says how the names of twelve shapes are shown, in the page', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one undo step: one Undo leaves no shape with the word', async () => {
    const server = fakeServer(marina())
    expect(await openWorkspaceDiagram('marina')).toBe(true)
    const before = steps()
    expect(words()).toEqual(BERTHS.map(() => 'no key'))

    server.agentSends(BERTHS.map((shape, at) => ({ op: 'updateShape', shape, style: { labelMode: at % 2 ? 'flat' : 'billboard' } })))
    await vi.advanceTimersByTimeAsync(2000)
    expect(words()).toEqual(BERTHS.map((_, at) => (at % 2 ? 'flat' : 'billboard')))
    expect(steps()).toBe(before + 1)

    useDoc.getState().undo()
    expect(words()).toEqual(BERTHS.map(() => 'no key'))
  })
})
