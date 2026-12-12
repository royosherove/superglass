// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../name.mjs'
import { note, recordingTaker } from './testKind'

// The shell's part and the host of added views are other seats'; the tab's name is the diagram session's.
vi.mock('../ui/factory/lifecycle', () => ({ holdAddedViews: () => {} }))
vi.mock('../ui/factory/added', () => ({ take: () => ({ giveBack: () => {} }) }))
vi.mock('../remote/sync', () => ({ clientId: 'browser-test' }))

/**
 * The tab's start on a page that a server with a shelf handed out: one request, and the first taking is over
 * when what the shelf holds was taken in by its taker, however late that arrives, or failed.
 */

const KEPT = { ...note('x-a', 'A', 'one'), by: 'person', made: '2026-11-24T07:10:00Z', changed: '2026-11-24T07:10:00Z', accepted: true, on: true }
const ROW = { id: 'x-a', kind: 'note', name: 'A', about: 'A note for the tests.', by: 'person', made: KEPT.made, changed: KEPT.changed, accepted: true, on: true, canPutBack: false }

/** What the shelf lists with one extension on it; asked with `?whole=x-a` the same answer carries that extension as kept. */
const LISTED = { kinds: [], builtIn: [], extensions: [ROW], takenOut: [] }

let asked: string[] = []

/** A server's answers, by address; anything else is not there. */
function serve(answers: Record<string, unknown>): void {
  vi.stubGlobal('fetch', async (address: string) => {
    asked.push(address)
    const body = answers[address]
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body ?? { error: 'Not there.' } }
  })
}

function mark(): void {
  const meta = document.createElement('meta')
  meta.name = 'superglass-extensions'
  meta.content = '1'
  document.head.append(meta)
}

async function freshStart() {
  vi.resetModules()
  const start = await import('./start')
  const taking = await import('./taking')
  const { list } = await import('./listing')
  const kinds = await import('./kinds')
  return { ...start, ...taking, list, kinds }
}

beforeEach(() => {
  asked = []
})
afterEach(() => {
  vi.unstubAllGlobals()
  document.head.querySelector('meta[name="superglass-extensions"]')?.remove()
})

describe('the start on a page with the server\'s mark', () => {
  it('asks the shelf once; with nothing on it the first taking is over and nothing more is asked', async () => {
    mark()
    serve({ '/api/extensions': { kinds: [], builtIn: [], extensions: [], takenOut: [] } })
    const { startExtensions, whenFirstTaken, firstTaken } = await freshStart()
    startExtensions()
    expect(firstTaken()).toBe(false)
    await whenFirstTaken()
    expect(firstTaken()).toBe(true)
    expect(asked).toEqual(['/api/extensions'])
  })

  it('asks the shelf once on a page with the mark of today\'s word', async () => {
    const meta = document.createElement('meta')
    meta.name = `${TECH.pageMark.read[0]}extensions`
    document.head.append(meta)
    serve({ '/api/extensions': { kinds: [], builtIn: [], extensions: [], takenOut: [] } })
    const { startExtensions, whenFirstTaken } = await freshStart()
    startExtensions()
    await whenFirstTaken()
    meta.remove()
    expect(asked).toEqual(['/api/extensions'])
  })

  it('asks nothing where the mark is not: the first taking is over before the start returns', async () => {
    serve({})
    const { startExtensions, firstTaken } = await freshStart()
    startExtensions()
    expect(firstTaken()).toBe(true)
    expect(asked).toEqual([])
  })

  it('is over only when a taker that arrives late has taken in what the shelf holds', async () => {
    mark()
    serve({ '/api/extensions': LISTED, '/api/extensions?whole=x-a': { ...LISTED, whole: { 'x-a': KEPT } } })
    const { startExtensions, whenFirstTaken, firstTaken, lazyTaker, takenIds, list } = await freshStart()
    // The kind and its taker belong to the registry the fresh start reads: register them there.
    const { registerKind } = await import('./kinds')
    const { noteRow, noteWork } = await import('./testKind')
    registerKind(noteRow, noteWork)
    let arrive: () => void = () => {}
    const { take } = recordingTaker()
    lazyTaker('note', () => new Promise((resolve) => (arrive = () => resolve({ take }))))
    startExtensions()
    await vi.waitFor(() => expect(asked).toEqual(['/api/extensions', '/api/extensions?whole=x-a']))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(firstTaken()).toBe(false)
    expect(takenIds()).toEqual([])
    arrive()
    await whenFirstTaken()
    expect(firstTaken()).toBe(true)
    expect(takenIds()).toEqual(['x-a'])
    expect(list()).toMatchObject([{ id: 'x-a', accepted: true, shown: true }])
  })

  it('is over when the taker fails to arrive, and the list says so', async () => {
    mark()
    serve({ '/api/extensions': LISTED, '/api/extensions?whole=x-a': { ...LISTED, whole: { 'x-a': KEPT } } })
    const { startExtensions, whenFirstTaken, firstTaken, lazyTaker, takenIds, list } = await freshStart()
    const { registerKind } = await import('./kinds')
    const { noteRow, noteWork } = await import('./testKind')
    registerKind(noteRow, noteWork)
    lazyTaker('note', () => Promise.reject(new Error('its part of the app did not arrive')))
    startExtensions()
    await whenFirstTaken()
    expect(firstTaken()).toBe(true)
    expect(takenIds()).toEqual([])
    expect(list()).toMatchObject([{ id: 'x-a', shown: false, fault: 'could not be shown: its part of the app did not arrive' }])
  })

  it('reads the list once more where news came while the first list was on its way', async () => {
    mark()
    serve({ '/api/extensions': { kinds: [], builtIn: [], extensions: [], takenOut: [] } })
    const { startExtensions, whenFirstTaken } = await freshStart()
    const { workspaceNews } = await import('./workspace')
    startExtensions()
    workspaceNews(JSON.stringify({ id: 'x-a', kind: 'note', what: 'offered', by: 'agent', from: 'mcp' }))
    await whenFirstTaken()
    expect(asked).toEqual(['/api/extensions', '/api/extensions'])
  })

  it('reads the list again when the diagram\'s stream is back after having been down, and not at the page\'s first stream', async () => {
    mark()
    serve({ '/api/extensions': { kinds: [], builtIn: [], extensions: [], takenOut: [] } })
    const { startExtensions, whenFirstTaken } = await freshStart()
    const { useRemote } = await import('../remote/status')
    startExtensions()
    await whenFirstTaken()
    // The page's first stream says hello: nothing was missed, nothing is asked.
    useRemote.setState({ connected: true })
    useRemote.setState({ state: 'saved' })
    expect(asked).toEqual(['/api/extensions'])
    // The server goes and comes back: what changed meanwhile was news this tab never got.
    useRemote.setState({ connected: false })
    expect(asked).toEqual(['/api/extensions'])
    useRemote.setState({ connected: true })
    await vi.waitFor(() => expect(asked).toEqual(['/api/extensions', '/api/extensions']))
    useRemote.setState({ connected: false, state: 'idle' })
  })

  it('reads the list once when the tab comes to follow a workspace diagram in place, and at nothing that diagram does afterwards', async () => {
    mark()
    serve({ '/api/extensions': { kinds: [], builtIn: [], extensions: [], takenOut: [] } })
    const { startExtensions, whenFirstTaken } = await freshStart()
    const { useRemote } = await import('../remote/status')
    startExtensions()
    await whenFirstTaken()
    // A tab on a browser drawing whose server is there: it follows no stream, and what was offered meanwhile was no news to it.
    useRemote.setState({ connected: true })
    // "Save to the workspace and continue": the diagram is being opened, then the tab is linked to it.
    useRemote.setState({ documentId: 'flow', state: 'loading' })
    expect(asked).toEqual(['/api/extensions'])
    useRemote.setState({ documentId: 'flow', state: 'saved', revision: 1 })
    await vi.waitFor(() => expect(asked).toEqual(['/api/extensions', '/api/extensions']))
    // Its saves, and the stream's hello, are no coming to another diagram.
    useRemote.setState({ state: 'unsaved' })
    useRemote.setState({ state: 'saved', revision: 2 })
    useRemote.setState({ connected: true })
    // Another diagram that could not be opened leaves the tab where it was.
    useRemote.setState({ documentId: 'gone', state: 'loading' })
    useRemote.setState({ documentId: 'flow', state: 'saved' })
    expect(asked).toEqual(['/api/extensions', '/api/extensions'])
    // From one diagram to another: the first one's stream ended without a word.
    useRemote.setState({ documentId: 'other', state: 'loading' })
    useRemote.setState({ documentId: 'other', state: 'saved', revision: 1 })
    await vi.waitFor(() => expect(asked).toHaveLength(3))
    // Let go of (the diagram was deleted), and linked again later.
    useRemote.setState({ documentId: null, state: 'idle', revision: null })
    expect(asked).toHaveLength(3)
    useRemote.setState({ documentId: 'other', state: 'saved', revision: 1 })
    await vi.waitFor(() => expect(asked).toHaveLength(4))
    useRemote.setState({ connected: false, documentId: null, state: 'idle', revision: null })
  })

  describe('on a page whose address names a workspace diagram', () => {
    const address = window.location.href
    beforeEach(() => window.history.replaceState(null, '', '?doc=flow'))
    afterEach(() => window.history.replaceState(null, '', address))

    /** The start with the page's own link as far as `before` brought it when the first list is in; `after` is the rest of it. */
    async function startedWith(before: (set: (status: object) => void) => void, after: (set: (status: object) => void) => void): Promise<void> {
      mark()
      serve({ '/api/extensions': { kinds: [], builtIn: [], extensions: [], takenOut: [] } })
      const { startExtensions, whenFirstTaken } = await freshStart()
      const { useRemote } = await import('../remote/status')
      before((status) => useRemote.setState(status))
      startExtensions()
      await whenFirstTaken()
      after((status) => useRemote.setState(status))
      await new Promise((resolve) => setTimeout(resolve, 20))
      useRemote.setState({ connected: false, documentId: null, state: 'idle', revision: null })
    }
    const found = { connected: true }
    const opening = { documentId: 'flow', state: 'loading' }
    const linked = { documentId: 'flow', state: 'saved', revision: 1 }

    it('asks nothing more for that diagram, however far its link is when the first list is in', async () => {
      const orders: ((set: (status: object) => void) => void)[][] = [
        [() => {}, (set) => [found, opening, linked].forEach(set)],
        [(set) => [found, opening].forEach(set), (set) => set(linked)],
        [(set) => [found, opening, linked].forEach(set), (set) => set({ state: 'unsaved' })],
      ]
      for (const [before, after] of orders) {
        asked = []
        await startedWith(before, after)
        expect(asked).toEqual(['/api/extensions'])
      }
    })

    it('reads the list when that diagram could not be opened and the tab comes to it later', async () => {
      const notThere = { documentId: null, state: 'idle' }
      await startedWith((set) => [found, opening, notThere].forEach(set), (set) => [opening, linked].forEach(set))
      expect(asked).toEqual(['/api/extensions', '/api/extensions'])
    })
  })

  it('keeps the page\'s own shelf where the server does not answer the request', async () => {
    mark()
    serve({})
    const { startExtensions, whenFirstTaken } = await freshStart()
    startExtensions()
    await whenFirstTaken()
    const { keptForThePageOnly } = await import('./client')
    expect(keptForThePageOnly()).toBe(true)
    expect(asked).toEqual(['/api/extensions'])
  })
})
