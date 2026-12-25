// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { canvasRun } from '../model/fillRun'
import type { ArchDocument, DocSettings } from '../model/types'
import { serializeDocument } from '../model/validate'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../remote/sync'
import { Stream } from '../remote/testkit'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyOps } from './ops'

/**
 * A batch of an agent that lays a gradient on the canvas arrives in the page as ONE undo step: the link of the
 * page to the workspace (src/remote/sync.ts) takes the new version of the file, and one Undo gives the settings
 * of before back, key for key.
 */

/** A stand-in for the server that holds one drawing as "canvas": an agent changes the file by a batch, and the tabs are told. */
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
    if (path === '/api/diagrams/canvas' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    if (path === '/api/diagrams/canvas' && method === 'PUT') {
      held = JSON.parse(String(init?.body)) as ArchDocument
      revision += 1
      return answer({ revision })
    }
    if (path === '/api/diagrams/canvas/ui') return answer({})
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
const settings = (): DocSettings => useDoc.getState().doc.settings

describe('a batch of an agent that lays a gradient on the canvas, in the page', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one undo step: one Undo gives the settings of before back, key for key', async () => {
    const server = fakeServer(createDocument('Canvas'))
    expect(await openWorkspaceDiagram('canvas')).toBe(true)
    const before = steps()
    const stood = settings()
    expect(canvasRun(stood)).toBeUndefined()

    server.agentSends([
      { op: 'setSettings', backgroundFrom: '#12355b', backgroundTo: '#f4a261' },
      { op: 'setSettings', backgroundDirection: 'right' },
    ])
    await vi.advanceTimersByTimeAsync(2000)
    expect(canvasRun(settings())?.direction).toBe('right')
    expect(steps()).toBe(before + 1)

    useDoc.getState().undo()
    expect(settings()).toEqual(stood)
    expect(JSON.stringify(settings())).toBe(JSON.stringify(stood))
  })
})
