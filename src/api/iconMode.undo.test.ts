// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { flattenToRoot, subDiagramsOf } from '../model/diagrams'
import type { ArchDocument, IconMode } from '../model/types'
import { serializeDocument } from '../model/validate'
import { disconnectFromWorkspace, openWorkspaceDiagram } from '../remote/sync'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { applyOps } from './ops'

/**
 * An agent's batch that draws every icon of a drawing in one colour arrives in the page as ONE undo step: the
 * page's link to the workspace (src/remote/sync.ts) takes the file's new version, and one Undo brings every icon
 * back as it was made.
 */

/** The browser's event stream, in the test's hands. */
class Stream {
  static open: Stream[] = []
  readyState = 1
  private readonly listeners = new Map<string, Array<(event: MessageEvent<string>) => void>>()
  constructor() {
    Stream.open.push(this)
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  emit(type: string, data: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener({ data: JSON.stringify(data) } as MessageEvent<string>)
  }
  close(): void {
    this.readyState = 2
  }
}

/** A stand-in for the server that holds one drawing as "icons": an agent changes the file by a batch, and the tabs are told. */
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
    if (path === '/api/diagrams/icons' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    if (path === '/api/diagrams/icons' && method === 'PUT') {
      held = JSON.parse(String(init?.body)) as ArchDocument
      revision += 1
      return answer({ revision })
    }
    if (path === '/api/diagrams/icons/ui') return answer({})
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

/** Two icon tiles on the stage and one in the diagram inside a box. */
function drawing(): ArchDocument {
  return applyOps(createDocument('Icons'), [
    { op: 'setSettings', shapeTheme: 'tiles' },
    { op: 'addShape', id: 'tile', concept: 'database' },
    { op: 'addShape', id: 'lambda', concept: 'aws-lambda' },
    { op: 'addShape', id: 'box', kind: 'roundedBox', label: 'Box' },
    { op: 'createSubDiagram', shape: 'box', name: 'Inside' },
    { op: 'addShape', id: 'deep', concept: 'service', diagram: 'g1' },
  ]).doc
}

const steps = (): number => useDoc.getState().past.length
/** How the three icons are drawn on the page now. */
function modes(): Array<IconMode | undefined> {
  const doc = flattenToRoot(useDoc.getState().doc)
  return [doc.nodes.tile, doc.nodes.lambda, subDiagramsOf(doc).g1.nodes.deep].map((node) => node.style.iconMode)
}

describe('an agent\'s batch that draws every icon in one colour, in the page', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is one undo step: one Undo brings every icon back as it was made', async () => {
    const server = fakeServer(drawing())
    expect(await openWorkspaceDiagram('icons')).toBe(true)
    const before = steps()
    expect(modes()).toEqual([undefined, undefined, undefined])

    server.agentSends([{ op: 'updateWhere', shapes: { kind: 'art' }, everywhere: true, set: { style: { iconMode: 'mono' } } }])
    await vi.advanceTimersByTimeAsync(2000)
    expect(modes()).toEqual(['mono', 'mono', 'mono'])
    expect(steps()).toBe(before + 1)

    useDoc.getState().undo()
    expect(modes()).toEqual([undefined, undefined, undefined])
  })
})
