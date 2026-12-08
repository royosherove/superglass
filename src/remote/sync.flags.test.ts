// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { ticketLine } from '../flags/testing'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { clearFlags, flagsOf, useFlags } from '../store/flags'
import { useUI } from '../store/uiStore'
import { clientId, disconnectFromWorkspace, openWorkspaceDiagram } from './sync'
import { Stream } from './testkit'

/**
 * The door between the page's link to the workspace and the flags (the four places of ./sync.ts that set, read
 * and empty `Session.outside`): whatever others changed passes `noteOutsideChange` with the two versions of the
 * file, and what this tab's own hand sent never does.
 */

/** A stand-in for the server that holds the ticket line as "line": the test changes the file in others' names. */
function fakeServer(doc: ArchDocument) {
  let held = doc
  let revision = 1
  let refused = 0
  let fetched = 0
  let answersAfter = 0
  let greetsAtSave = false
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  Stream.open = []
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    const method = init?.method ?? 'GET'
    if (path === '/api/health') return answer({ name: 'arch3d' })
    if (path === '/api/diagrams/line' && method === 'GET') {
      fetched += 1
      if (answersAfter > 0) await new Promise((done) => setTimeout(done, answersAfter))
      return answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision })
    }
    if (path === '/api/diagrams/line' && method === 'PUT') {
      if (refused) return answer({ error: 'Changed elsewhere.' }, refused)
      held = JSON.parse(String(init?.body)) as ArchDocument
      revision += 1
      if (greetsAtSave) hello()
      greetsAtSave = false
      return answer({ revision })
    }
    if (path === '/api/diagrams/line/ui') return answer({})
    return answer({ error: 'Not here.' }, 404)
  })
  const write = (ops: readonly unknown[]): void => {
    held = applyOps(held, ops).doc
    revision += 1
  }
  const tell = (by: string): void => {
    for (const stream of Stream.open) stream.emit('change', { kind: 'updated', revision, by })
  }
  const hello = (): void => {
    for (const stream of Stream.open) stream.emit('hello', { revision })
  }
  return {
    /** Somebody changes the file by a batch of operations, and the tabs are told who. */
    change: (ops: readonly unknown[], by = 'mcp'): void => {
      write(ops)
      tell(by)
    },
    /** Somebody puts another drawing into the file. */
    replace: (doc: ArchDocument, by = 'mcp'): void => {
      held = doc
      revision += 1
      tell(by)
    },
    /** The file changes and no tab is told (the connection was down). */
    changeUnheard: write,
    /** The connection comes back: the server says which revision it holds. */
    hello,
    /** The connection comes back the moment the page's next save is written, before the page has the save's answer. */
    helloAtNextSave: (): void => {
      greetsAtSave = true
    },
    /** The file is answered this many milliseconds after it is asked for. */
    answerAfter: (ms: number): void => {
      answersAfter = ms
    },
    refuse: (status: number): void => {
      refused = status
    },
    fetches: (): number => fetched,
  }
}

const RENAME = [{ op: 'updateShape', shape: 'Reviewer', label: 'Senior reviewer' }]
const flagged = (): string[] => flagsOf(useDoc.getState().doc.id).map((flag) => `${flag.changed.how} ${flag.changed.name} ${flag.by ?? 'nobody named'}`)
const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(2000)
}

describe('what passes from the link to the workspace to the flags', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useUI.setState({ toasts: [] })
    useFlags.setState({ runs: {} })
  })

  afterEach(() => {
    disconnectFromWorkspace()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('flags what an agent changed, with who', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    expect(flagged()).toEqual([])
    server.change(RENAME)
    await settle()
    expect(flagged()).toEqual(['changed Senior reviewer mcp'])
  })

  it('flags nothing of the person’s own: an edit that is saved, its echo, an Undo', async () => {
    fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    useDoc.getState().renameDocument('The line, second draft')
    await settle()
    useDoc.getState().undo()
    await settle()
    expect(flagged()).toEqual([])
  })

  it('flags nothing for a save that an earlier link of this same tab sent', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.change(RENAME, `${clientId}.0`)
    await settle()
    expect(Object.values(useDoc.getState().doc.nodes).some((node) => node.label === 'Senior reviewer')).toBe(true)
    expect(flagged()).toEqual([])
  })

  it('flags what another window of the same person changed', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.change(RENAME, 'browser-zzzzzz.1')
    await settle()
    expect(flagged()).toEqual(['changed Senior reviewer browser-zzzzzz.1'])
  })

  it('flags what changed while the connection was down, naming nobody', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.changeUnheard(RENAME)
    server.hello()
    await settle()
    expect(flagged()).toEqual(['changed Senior reviewer nobody named'])
  })

  it('flags the newer version that turned a save down (409), naming nobody', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.changeUnheard(RENAME)
    server.refuse(409)
    useDoc.getState().renameDocument('Mine')
    await settle()
    expect(flagged()).toContain('changed Senior reviewer nobody named')
  })

  it('tells an own earlier save and another’s change that come in one fetch as others’: a flag too many, never one too few', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.change([{ op: 'updateShape', shape: 'Ticket', label: 'Issue' }], `${clientId}.0`)
    server.change(RENAME)
    await settle()
    expect(flagged()).toEqual(['changed Issue mcp', 'changed Senior reviewer mcp'])
  })

  it('keeps the person’s unsent work out of the flags: only what the file changed is flagged', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    const ticket = Object.values(useDoc.getState().doc.nodes).find((node) => node.label === 'Ticket')!
    useDoc.getState().updateNode(ticket.id, { label: 'My ticket' })
    server.change(RENAME)
    await settle()
    expect(Object.values(useDoc.getState().doc.nodes).map((node) => node.label)).toEqual(expect.arrayContaining(['My ticket', 'Senior reviewer']))
    expect(flagged()).toEqual(['changed Senior reviewer mcp'])
  })

  it('forgets that others may have changed the file where the version it asked for is the one it stands on: its own next save wears no flag', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.answerAfter(50)
    server.helloAtNextSave()
    useDoc.getState().renameDocument('The line, second draft')
    await settle()
    expect(flagged()).toEqual([])
    server.change(RENAME, `${clientId}.0`)
    await settle()
    expect(Object.values(useDoc.getState().doc.nodes).some((node) => node.label === 'Senior reviewer')).toBe(true)
    expect(flagged()).toEqual([])
  })

  it('forgets it where the file holds another drawing altogether: an own save of that drawing wears no flag', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    server.replace({ ...ticketLine(), id: 'd_other' })
    await settle()
    expect(useDoc.getState().doc.id).toBe('d_other')
    server.change(RENAME, `${clientId}.0`)
    await settle()
    expect(Object.values(useDoc.getState().doc.nodes).some((node) => node.label === 'Senior reviewer')).toBe(true)
    expect(flagged()).toEqual([])
  })

  it('makes one run, with one drawing kept, of forty operations that each arrive as their own change', async () => {
    const server = fakeServer(ticketLine())
    expect(await openWorkspaceDiagram('line')).toBe(true)
    const before = server.fetches()
    for (let at = 0; at < 40; at++) {
      server.change([{ op: 'addShape', kind: 'box', label: `Shape ${at}` }])
      await vi.advanceTimersByTimeAsync(25)
    }
    await settle()
    const runs = useFlags.getState().runs[useDoc.getState().doc.id]
    expect(runs).toHaveLength(1)
    expect(runs[0].flags).toHaveLength(40)
    expect(server.fetches() - before).toBeLessThanOrEqual(40)
    expect(useUI.getState().toasts.filter((toast) => toast.message.startsWith('Updated'))).toHaveLength(1)
    expect(clearFlags(useDoc.getState().doc.id)).toBe(40)
  })
})
