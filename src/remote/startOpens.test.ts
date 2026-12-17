// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initPersistence, shutdownPersistence, startNewDocument } from '../persistence'
import { noteWorkspaceLeft } from '../persistence/opened'
import { diagram, edit, labels, openDocument, recordToasts, visit } from '../persistence/testing/app'
import { useDoc } from '../store/docStore'
import { startRemoteSync, workspaceAwaited } from './index'
import { START_WAIT_MS } from './newest'
import { disconnectFromWorkspace } from './sync'
import { aMoment, diagramAt, link, markedByServer, neverAnswered, thingsSettle, workspace } from './testkit'

/**
 * A page that began on an empty diagram in a browser that keeps nothing of the app, behind a server: it opens
 * the diagram of the workspace that was changed last, and is drawn first when that diagram stands on its stage,
 * or will not. The server is stood in (./testkit.ts); the time is the test's own.
 */

const HEALTH = 'GET /api/health'
const LIST = 'GET /api/diagrams'
const EMPTY = 'Untitled diagram'

let toasts: ReturnType<typeof recordToasts>
let unmark: (() => void) | null = null

/** What the stand-in says of its list: the moment each file changed, or the whole answer where it is no list. */
type Listed = { changed: Record<string, string> } | { answer: unknown } | 'never'

/**
 * The stand-in workspace with the list of its diagrams beside it, which the kit's own does not answer. A list
 * whose wait has ended is never sent, as the browser sends none.
 *
 * @param handsOutAt the moment, in milliseconds of the test's time from here, at which the workspace hands a
 *   diagram out: an ask that the page ends before then fails as a request that the page ended fails
 */
function serverWith(diagrams: Record<string, ReturnType<typeof diagram>>, listed: Listed, handsOutAt?: number) {
  const server = workspace(diagrams)
  const others = globalThis.fetch
  const due = handsOutAt === undefined ? null : new Promise<void>((resolve) => setTimeout(resolve, handsOutAt))
  let waiting = 0
  /** Until the workspace hands diagrams out, or the page ends its ask. */
  const untilDue = (init: RequestInit | undefined): Promise<void> =>
    new Promise((resolve, reject) => {
      let waits = true
      const over = (settle: () => void) => (): void => {
        if (!waits) return
        waits = false
        waiting -= 1
        settle()
      }
      waiting += 1
      void due?.then(over(resolve))
      init?.signal?.addEventListener('abort', over(() => reject(init.signal?.reason)))
    })
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (due !== null && String(input).startsWith('/api/diagrams/')) await untilDue(init)
    if (String(input) !== '/api/diagrams' || (init?.method ?? 'GET') !== 'GET') return others(input, init)
    if (init?.signal?.aborted) throw init.signal.reason
    server.asked.push(LIST)
    if (listed === 'never') return neverAnswered(init)
    const body = 'answer' in listed ? listed.answer : { diagrams: Object.keys(diagrams).map((id) => ({ id, name: diagrams[id].name, modified: listed.changed[id] })) }
    return new Response(JSON.stringify(body))
  })
  /** How many asks for a diagram wait for the workspace at this moment. */
  return Object.assign(server, { waiting: (): number => waiting })
}

/** The page of a browser that keeps nothing: its start lays the empty diagram, and says so to the link. */
function newBrowser(marked = true): void {
  if (marked) unmark ??= markedByServer()
  visit('')
  initPersistence({ simpleIsOwn: true, address: new URLSearchParams(window.location.search) })
  toasts = recordToasts()
  startRemoteSync(true)
}

/** Whether the wait of the first drawing is over at this moment. */
function drawn(): () => boolean {
  let over = false
  void workspaceAwaited()?.then(() => {
    over = true
  })
  return () => over
}

const doc = (): string | null => new URLSearchParams(window.location.search).get('doc')
const twoDiagrams = () => ({ alpha: diagram('alpha line'), beta: diagram('beta line') })
const betaIsNewer = { changed: { alpha: '2026-12-02T10:00:00.000Z', beta: '2026-12-03T10:00:00.000Z' } }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 11, 17, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  unmark?.()
  unmark = null
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a page that began on an empty diagram in a browser that keeps nothing of the app, behind a server', () => {
  it('opens the diagram of the workspace that was changed last as an address that names it does: the tab is linked to it, the address names it, and nothing is said', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    newBrowser()
    expect(openDocument().name).toBe(EMPTY)
    await aMoment()
    await workspaceAwaited()
    expect(openDocument().name).toBe('beta line')
    expect(link()).toBe('beta saved')
    expect(doc()).toBe('beta')
    expect(server.asked).toEqual([HEALTH, LIST, diagramAt('beta')])
    expect(toasts.messages()).toEqual([])
  })

  it('is not drawn before that diagram stands on its stage', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    server.heldBack(diagramAt('beta'))
    newBrowser()
    const over = drawn()
    await aMoment()
    expect([over(), openDocument().name]).toEqual([false, EMPTY])
    await server.answers(diagramAt('beta'))
    expect([over(), openDocument().name]).toEqual([true, 'beta line'])
  })

  it('stays on its empty diagram where the workspace holds no diagram: the list is asked once and nothing after it', async () => {
    const server = serverWith({}, { changed: {} })
    newBrowser()
    const over = drawn()
    await aMoment()
    expect(over()).toBe(true)
    await thingsSettle()
    expect(openDocument().name).toBe(EMPTY)
    expect([link(), doc()]).toEqual(['null idle', null])
    expect(server.asked).toEqual([HEALTH, LIST])
    expect(toasts.messages()).toEqual([])
  })

  it('stays on its empty diagram where the answer is no list, and where the list names nothing that can be opened', async () => {
    for (const answer of ['<html>', { error: 'Not here.' }, { diagrams: [{ id: 'alpha', modified: '2026-12-02T10:00:00.000Z', error: 'It is not a diagram.' }] }]) {
      disconnectFromWorkspace()
      const server = serverWith(twoDiagrams(), { answer })
      newBrowser()
      await thingsSettle()
      expect(openDocument().name).toBe(EMPTY)
      expect([link(), doc()]).toEqual(['null idle', null])
      expect(server.asked).toEqual([HEALTH, LIST])
      expect(toasts.messages()).toEqual([])
    }
  })

  it('asks nothing and is drawn at once where no server marked its page', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    newBrowser(false)
    const over = drawn()
    await vi.advanceTimersByTimeAsync(0)
    expect(over()).toBe(true)
    await thingsSettle()
    expect(server.asked).toEqual([])
    expect(openDocument().name).toBe(EMPTY)
  })

  it('is drawn with its empty diagram when the list has not come by the end of the wait, and no sooner; the list is given up then and nothing is opened', async () => {
    const server = serverWith(twoDiagrams(), 'never')
    newBrowser()
    const over = drawn()
    await vi.advanceTimersByTimeAsync(START_WAIT_MS - 1)
    expect(over()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(over()).toBe(true)
    await thingsSettle()
    expect(openDocument().name).toBe(EMPTY)
    expect([link(), doc()]).toEqual(['null idle', null])
    expect(server.asked).toEqual([HEALTH, LIST])
    expect(toasts.messages()).toEqual([])
  })

  it('does not ask for the list where the server was found only after the wait: the empty diagram that was drawn stays', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    server.heldBack(HEALTH)
    newBrowser()
    const over = drawn()
    await vi.advanceTimersByTimeAsync(START_WAIT_MS)
    expect(over()).toBe(true)
    await server.answers(HEALTH)
    await thingsSettle()
    expect(server.asked).toEqual([HEALTH])
    expect(openDocument().name).toBe(EMPTY)
    expect([link(), doc()]).toEqual(['null idle', null])
  })

  it('has that diagram at its first drawing where the workspace hands it out a moment before the end of the wait', async () => {
    serverWith(twoDiagrams(), betaIsNewer, START_WAIT_MS - 1)
    newBrowser()
    const over = drawn()
    await vi.advanceTimersByTimeAsync(START_WAIT_MS - 2)
    expect([over(), openDocument().name]).toEqual([false, EMPTY])
    await vi.advanceTimersByTimeAsync(1)
    expect([over(), openDocument().name]).toEqual([true, 'beta line'])
  })

  it('opens that diagram a moment after its first drawing too, where nothing was done to the empty diagram meanwhile', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer, START_WAIT_MS + 1)
    newBrowser()
    const over = drawn()
    await vi.advanceTimersByTimeAsync(START_WAIT_MS)
    expect([over(), openDocument().name, server.waiting()]).toEqual([true, EMPTY, 1])
    await vi.advanceTimersByTimeAsync(1)
    expect(openDocument().name).toBe('beta line')
    expect([link(), doc(), server.waiting()]).toEqual(['beta saved', 'beta', 0])
    expect(toasts.messages()).toEqual([])
  })

  it('leaves the stage to a shape that was drawn on the empty diagram before the workspace handed its own out: the ask is ended at once, nothing is opened and nothing is said', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer, 2600)
    newBrowser()
    await vi.advanceTimersByTimeAsync(1800)
    expect([link(), server.waiting()]).toEqual(['beta loading', 1])
    edit('Drawn meanwhile')
    await vi.advanceTimersByTimeAsync(0)
    expect([link(), doc(), server.waiting()]).toEqual(['null idle', null, 0])
    await thingsSettle()
    expect(labels()).toEqual(['Drawn meanwhile'])
    expect(openDocument().name).toBe(EMPTY)
    expect([link(), doc(), server.waiting()]).toEqual(['null idle', null, 0])
    expect(server.asked).toEqual([HEALTH, LIST])
    expect(toasts.messages()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('leaves the stage to an empty diagram that a shape was drawn on and taken back from: a step of its history is a deed too', async () => {
    serverWith(twoDiagrams(), betaIsNewer, 2600)
    newBrowser()
    await vi.advanceTimersByTimeAsync(1800)
    edit('Drawn and taken back')
    useDoc.getState().undo()
    await thingsSettle()
    expect([openDocument().name, labels()]).toEqual([EMPTY, []])
    expect([link(), doc()]).toEqual(['null idle', null])
    expect(toasts.messages()).toEqual([])
  })

  it('does not take the stage from a diagram that was started after the wait, before the workspace handed its own out: the address names none', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    server.heldBack(diagramAt('beta'))
    newBrowser()
    await vi.advanceTimersByTimeAsync(START_WAIT_MS)
    startNewDocument()
    edit('Drawn into the new drawing')
    await server.answers(diagramAt('beta'))
    await thingsSettle()
    expect(labels()).toEqual(['Drawn into the new drawing'])
    expect([link(), doc()]).toEqual(['null idle', null])
    expect(toasts.messages()).toEqual(['Started a new diagram.'])
  })
})

describe('every other page behind a server', () => {
  it('asks for no list and waits for nothing: the server is looked for, as before', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    unmark = markedByServer()
    visit('')
    initPersistence()
    startRemoteSync()
    expect(workspaceAwaited()).toBeNull()
    await thingsSettle()
    expect(server.asked).toEqual([HEALTH])
    expect(openDocument().name).toBe('Agent platform 2027')
  })

  it('says of a diagram that its address names and the workspace does not hold, what was named with every mark written out, and sixty letters of a long name', async () => {
    const turned = `a${String.fromCodePoint(0x202e)}b${String.fromCodePoint(10)}c${String.fromCodePoint(0x1b)}`
    const said: Array<[string, string]> = [
      [turned, '"a\\u202eb\\nc\\u001b"'],
      ['n'.repeat(200), `"${'n'.repeat(60)}…"`],
      ['gone', '"gone"'],
    ]
    for (const [named, shown] of said) {
      disconnectFromWorkspace()
      serverWith({}, { changed: {} })
      unmark ??= markedByServer()
      visit(`?doc=${encodeURIComponent(named)}`)
      initPersistence()
      toasts = recordToasts()
      startRemoteSync()
      await thingsSettle()
      expect(toasts.messages()).toEqual([`There is no diagram called ${shown} in the workspace.`])
    }
  })

  it('opens the diagram that its address names, whatever the list says, and the first drawing does not wait for it', async () => {
    const server = serverWith(twoDiagrams(), betaIsNewer)
    unmark = markedByServer()
    visit('?doc=alpha')
    initPersistence()
    startRemoteSync()
    expect(workspaceAwaited()).toBeNull()
    await thingsSettle()
    expect(server.asked).toEqual([HEALTH, diagramAt('alpha')])
    expect(openDocument().name).toBe('alpha line')
  })
})
