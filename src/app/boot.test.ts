// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../model/defaults'
import { serializeDocument } from '../model/validate'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY } from '../persistence/storage'

/** The name that the handle for scripts had before: the app still hangs the same object under it. */
const EARLIER = '__arch3d'

/**
 * The app's start, through the real `boot()`: which diagram a page comes up on and in which view mode
 * (docs/design/ai-factory-spec.md, 2.11). The app's own start is the flat view; an example says how it opens,
 * and the one a first run starts on asks for 3D.
 *
 * Every case is a page load of its own: what the browser kept, an address, and a fresh set of the app's modules.
 */

let stop: (() => void) | null = null

async function load(address: string, opts: { lifecycle?: boolean } = {}) {
  window.history.replaceState(null, '', address)
  vi.resetModules()
  const [{ boot }, { useDoc }, { useUI }, persistence, remote] = await Promise.all([
    import('./boot'),
    import('../store/docStore'),
    import('../store/uiStore'),
    import('../persistence'),
    import('../remote/sync'),
  ])
  // Every view mode the page is in from its first moment on: a start that passes through 3D shows it.
  const modes = [useUI.getState().viewMode]
  const unwatch = useUI.subscribe((state, prev) => {
    if (state.viewMode !== prev.viewMode) modes.push(state.viewMode)
  })
  // What opens and closes the views, as the app has it from the moment its strip is imported, before the start.
  const unfollow = opts.lifecycle ? (await import('../ui/factory/lifecycle')).startViewLifecycle() : null
  stop = () => {
    unfollow?.()
    unwatch()
    remote.disconnectFromWorkspace()
    persistence.shutdownPersistence()
  }
  boot()
  const where = () => ({
    name: useDoc.getState().doc.name,
    mode: useUI.getState().viewMode,
    app: useUI.getState().appMode,
    view: useUI.getState().factoryView,
  })
  return { useDoc, useUI, useKeeping: persistence.useKeeping, where, modes }
}

/** A Superglass server behind the page that holds one workspace diagram, `checker`; `listed`: what it answers when it is asked for its list. */
function fakeServer(name: string, listed?: unknown): string[] {
  const served = JSON.parse(serializeDocument(createDocument(name)))
  const asked: string[] = []
  class NoEvents {
    static CLOSED = 2
    readyState = 2
    onmessage = null
    onerror = null
    onopen = null
    addEventListener(): void {}
    removeEventListener(): void {}
    close(): void {}
  }
  vi.stubGlobal('EventSource', NoEvents)
  vi.stubGlobal('fetch', async (input: unknown, init?: { method?: string }) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    asked.push(`${method} ${url}`)
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
    if (url.startsWith('/api/health')) return json({ name: 'arch3d' })
    if (url === '/api/diagrams/checker' && method === 'GET') return json({ document: served, revision: 1 })
    if (url === '/api/diagrams' && method === 'GET' && listed !== undefined) return json(listed)
    return new Response(null, { status: 204 })
  })
  return asked
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

/** This browser keeps the classic UI as its choice: its page is no first run, which starts in the simple UI. */
const keepsClassicUI = (): void => localStorage.setItem('superglass.shell', 'full')

afterEach(async () => {
  stop?.()
  stop = null
  // The views and the pure halves load after the start: let them, so that nothing is still loading when the page goes.
  await vi.dynamicImportSettled()
  vi.unstubAllGlobals()
})

describe('a browser that has never run the app (2.11)', () => {
  it('opens on an empty diagram of the person’s own, flat, in the simple UI, which is on a plain diagram until AI factory is asked for; loaded again untouched, the same', async () => {
    const kept: string[][] = []
    for (const visit of ['a new browser', 'loaded again']) {
      stop?.()
      const page = await load('/')
      kept.push(Object.keys(localStorage).sort())
      expect(page.where(), visit).toEqual({ name: 'Untitled diagram', mode: '2d', app: 'basic', view: 'build' })
      expect(page.useDoc.getState().doc.nodes, visit).toEqual({})
      expect(page.modes, visit).toEqual(['2d'])
      expect(page.useKeeping.getState(), visit).toMatchObject({ firstRunSample: null, nothingToBringBack: true })
      expect((await import('../store/shellChoice')).leanInUse(), visit).toBe(true)
      // Nothing of a person's is in the tab: a tutorial started from it runs in this tab, as from the example.
      expect((await import('../tutorials/address')).holdsNothingOfAPersons(), visit).toBe(true)
    }
    // The empty diagram is kept nowhere until it is changed: the start writes the keys that a first run on the
    // example writes, no drawing among them.
    expect(kept[1]).toEqual(kept[0])
    expect(kept[0].filter((key) => /autosave|recent|backup|previous/i.test(key))).toEqual([])
    stop?.()
    localStorage.clear()
    expect((await load('/?lens=none')).where().name).toBe('Agent platform 2027')
    expect(Object.keys(localStorage).sort()).toEqual(kept[0])
  })

  it('a new browser whose address says 3D opens its empty diagram in 3D', async () => {
    const page = await load('/?mode=3d&shell=lean&agent=native')
    expect(page.where()).toMatchObject({ name: 'Untitled diagram', mode: '3d' })
  })

  it.each(['/?theme=light', '/?shell=full', '/?view=story', '/?present=1'])('a new browser whose address asks for more (%s) opens the reference, as before', async (address) => {
    const page = await load(address)
    expect(page.where()).toMatchObject({ name: 'Agent platform 2027', mode: '3d' })
  })

  it('where the browser keeps the classic UI and no drawing, opens the reference in AI factory, in Build, in 3D', async () => {
    keepsClassicUI()
    const page = await load('/')
    expect(page.where()).toEqual({ name: 'Agent platform 2027', mode: '3d', app: 'factory', view: 'build' })
    expect(page.useKeeping.getState().firstRunSample).toBe('agent-platform-2027')
    // The saved view the example names is there to be shown once the stage is up.
    expect(page.useDoc.getState().doc.views.map((view) => view.name)).toContain('Overview')
  })

  it('a view mode in the address wins', async () => {
    keepsClassicUI()
    const page = await load('/?mode=2d')
    expect(page.where()).toMatchObject({ name: 'Agent platform 2027', mode: '2d' })
    expect(page.modes).toEqual(['2d'])
  })

  it('sent to a workspace diagram (?doc=<id>), shows that diagram flat: it is no example, and the page is never in 3D on the way', async () => {
    const asked = fakeServer('A workspace diagram')
    const page = await load('/?doc=checker')
    // The example stands there while the workspace diagram is fetched.
    expect(page.where()).toMatchObject({ name: 'Agent platform 2027', mode: '2d' })
    await vi.waitFor(() => expect(page.where().name).toBe('A workspace diagram'), { timeout: 20_000, interval: 20 })
    expect(asked.slice(0, 2)).toEqual(['GET /api/health', 'GET /api/diagrams/checker'])
    expect(page.where()).toMatchObject({ mode: '2d', app: 'basic', view: 'build' })
    expect(page.modes).toEqual(['2d'])
  })

  it('a page asks its server who it is once as it starts, however many parts of the app want to know, and once more at the first look of the chat', async () => {
    const asked = fakeServer('A workspace diagram')
    const health = (): string[] => asked.filter((request) => request === 'GET /api/health')
    // The link to the workspace asks as the page starts.
    const page = await load('/?doc=checker')
    // And so do a tab that comes back, the status of the bar, the news, and the folder of the workspace as its module loads.
    const [{ readWorkspaceDiagrams }, { connect }, { updateNews }, { agent }] = await Promise.all([
      import('../remote/sync'),
      import('../ui/connect/store'),
      import('../ui/update/own'),
      import('../ui/agent/agent'),
      import('../ui/linked/checkDue'),
    ])
    const unwatch = [connect.watch(), updateNews.watch(), stop]
    stop = () => unwatch.forEach((end) => end?.())
    const tab = await readWorkspaceDiagrams(['checker'])[0]
    // Each part went on to what it asks a server that is there.
    await vi.waitFor(() => expect(asked).toEqual(expect.arrayContaining(['GET /api/connect', 'GET /api/update'])), { timeout: 20_000, interval: 20 })
    await vi.waitFor(() => expect(page.where().name).toBe('A workspace diagram'), { timeout: 20_000, interval: 20 })
    expect(tab).toMatchObject({ name: 'A workspace diagram' })
    expect(health()).toHaveLength(1)
    // The chat asks for itself at every look, its first too, and goes on to the list of agents.
    await agent.check()
    expect(asked).toContain('GET /api/agent/harnesses')
    expect(health()).toHaveLength(2)
  })
})

describe('the handle for scripts (ai-factory-toc.md, T3.7 and T10, row 12)', () => {
  type Half = Record<string, unknown>
  const factory = (): Record<string, Half | undefined> | undefined =>
    (window as unknown as { __app?: { factory?: Record<string, Half | undefined> } }).__app?.factory

  it('has what work waits for and the playbook under factory.waits and factory.bottleneck, each name the pure folder’s own', async () => {
    await load('/?sample=review-bottleneck')
    await vi.waitFor(
      () => {
        expect(typeof factory()?.waits?.waitingAt).toBe('function')
        expect(typeof factory()?.waits?.signs).toBe('function')
        expect(typeof factory()?.bottleneck?.playsFor).toBe('function')
      },
      { timeout: 20_000, interval: 20 },
    )
    const [waits, bottleneck]: Half[] = await Promise.all([import('../factory/waits'), import('../factory/bottleneck')])
    const onHandle = factory()
    // Every name of the two folders, the same function or table: nothing is written a second time for the handle.
    for (const name of Object.keys(waits)) expect(onHandle?.waits?.[name], `waits.${name}`).toBe(waits[name])
    for (const name of Object.keys(bottleneck)) expect(onHandle?.bottleneck?.[name], `bottleneck.${name}`).toBe(bottleneck[name])
    expect(Object.keys(waits)).toEqual(expect.arrayContaining(['waitingAt', 'constraintOf', 'sayStop', 'WAIT_WORDS']))
    expect(Object.keys(bottleneck)).toEqual(expect.arrayContaining(['PLAYS', 'playsFor', 'bottleneckText', 'bottleneckDocument']))
    // The halves that were there before are still there, and so is the runtime.
    for (const name of ['advice', 'findings', 'lenses', 'story', 'simulate', 'observe', 'words', 'useRun', 'engine', 'stage']) expect(onHandle?.[name], name).toBeDefined()
  })

  it('lists the signs the scene reads at this frame under factory.waits.signs(): one row a shape that carries one, none with no run', async () => {
    await load('/?sample=review-bottleneck')
    await vi.waitFor(() => expect(typeof factory()?.waits?.signs).toBe('function'), { timeout: 20_000, interval: 20 })
    const signs = factory()?.waits?.signs as () => Array<{ at: string; sign: string; beat: number }>
    expect(signs()).toEqual([])
    // What the stage says of a shape is what a row says: a look that carries a sign is listed with the shape's id.
    const stage = factory()?.stage as { stationLook: (id: string) => object }
    const real = stage.stationLook
    const at = (await import('../factory')).factoryGraph().stations.keys().next().value as string
    const sign = { sign: 'holds', cause: 'closed', line: false, text: 'closed · 403 wait', count: 403, keeps: false, never: false, tone: 'plain', pace: true, beat: 0.25, past: false }
    const spy = vi.spyOn(await import('../factory/stage'), 'stationLook').mockImplementation((id) => ({ ...real(id), ...(id === at ? { wait: sign } : {}) }) as never)
    try {
      expect(signs()).toEqual([{ at, ...sign }])
    } finally {
      spy.mockRestore()
    }
  })

  it('a handle a view puts under a half’s name is laid over the half, never in its place', async () => {
    await load('/?sample=review-bottleneck')
    await vi.waitFor(() => expect(typeof factory()?.bottleneck?.playsFor).toBe('function'), { timeout: 20_000, interval: 20 })
    const handle = window as unknown as { __app: { factory: Record<string, Half | undefined> } }
    const useBottleneck = () => 'the view’s own'
    handle.__app.factory = { ...handle.__app.factory, bottleneck: { useBottleneck } }
    expect(factory()?.bottleneck?.useBottleneck).toBe(useBottleneck)
    expect(typeof factory()?.bottleneck?.playsFor).toBe('function')
    expect(typeof factory()?.waits?.signs).toBe('function')
    expect(typeof factory()?.waits?.waitingAt).toBe('function')
  })

  it('is one object on the window under two names: its own, and the one that it had before', async () => {
    const page = await load('/')
    const held = window as unknown as Record<string, { useDoc?: unknown } | undefined>
    expect(held.__app?.useDoc).toBe(page.useDoc)
    expect(held[EARLIER]).toBe(held.__app)
  })

  it('gives the one writer of the layer names choice, by which the page of a picture lets the names go', async () => {
    await load('/')
    const held = window as unknown as Record<string, { chooseLayerNames?: unknown } | undefined>
    const { chooseLayerNames } = await import('../ui/settings/layerNameChoices')
    expect(held.__app?.chooseLayerNames).toBe(chooseLayerNames)
  })
})

describe('the fifth view’s id in the address (ai-factory-toc.md, T3.1)', () => {
  it('?view=bottleneck opens Bottleneck once the view is there, with the load on the stage; in Basic it opens nothing', async () => {
    const page = await load('/?sample=review-bottleneck&view=bottleneck')
    const { useRun } = await import('../factory')
    await vi.waitFor(
      () => {
        expect(page.where()).toMatchObject({ name: 'Review becomes the bottleneck', app: 'factory', view: 'bottleneck' })
        expect(useRun.getState().part).toBe('load')
      },
      { timeout: 20_000, interval: 20 },
    )
    stop?.()
    await vi.dynamicImportSettled()
    const basic = await load('/?sample=review-bottleneck&app=basic&view=bottleneck')
    expect(basic.where()).toMatchObject({ name: 'Review becomes the bottleneck', app: 'basic' })
  })

  it('carries out what the address asked for beside the view when Build opened in its place: the view’s folder failed to load, last of all', async () => {
    const FOLDER = '../ui/factory/bottleneck/index.ts'
    const handle = (): { useRun?: unknown } | undefined => (window as unknown as { __app?: { factory?: { useRun?: unknown } } }).__app?.factory
    // The folder fails once everything else has happened: the runtime is up and waits for the view the address
    // asked for, and the four other views have registered, so nobody registers after Build has opened.
    vi.doMock(FOLDER, async () => {
      const { factoryViewParts } = await import('../ui/factory/slots')
      // `needsCard` has left the table of views: here the fifth view waits for its card as a
      // view of the test's own, in this page's set of modules, before its folder has ended loading.
      ;(await import('../ui/factory/viewsTestkit')).waitForCard('bottleneck')
      await vi.waitFor(
        () => {
          expect(handle()?.useRun).toBeDefined()
          for (const view of ['build', 'story', 'simulate', 'observe'] as const) expect(Object.keys(factoryViewParts(view)), view).not.toHaveLength(0)
        },
        { timeout: 20_000, interval: 10 },
      )
      throw new Error('The folder of the fifth view failed to load')
    })
    const failed = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const page = await load('/?sample=review-bottleneck&view=bottleneck&part=load&present=1', { lifecycle: true })
      const { useRun } = await import('../factory')
      // The view the address asked for is the open one until its folder has ended loading.
      expect(page.where()).toMatchObject({ app: 'factory', view: 'bottleneck' })
      await vi.waitFor(() => expect(page.where()).toMatchObject({ app: 'factory', view: 'build' }), { timeout: 20_000, interval: 10 })
      expect(failed.mock.calls.some((call) => String(call[0]).includes('could not be loaded'))).toBe(true)
      // Build plays the lead as it opens; the address has the last word for this load, and the page presents.
      await vi.waitFor(
        () => {
          expect(useRun.getState().part).toBe('load')
          expect(page.useUI.getState().presenting).toBe(true)
        },
        { timeout: 10_000, interval: 10 },
      )
      expect(page.where()).toMatchObject({ app: 'factory', view: 'build' })
    } finally {
      failed.mockRestore()
      vi.doUnmock(FOLDER)
    }
  })
})

describe('a step, a moment or Play in the address, on an example that carries the mark `factory.picture`', () => {
  // A run is AI factory's, where a page of the classic UI starts.
  beforeEach(keepsClassicUI)

  /** Starts the page and says whether a run was on the stage at any moment until the view had opened and settled, and whether something had started by then: a run, or something that plays. */
  async function runsMade(address: string): Promise<{ made: boolean; started: boolean; view: string; step: number; said: string[] }> {
    const page = await load(address, { lifecycle: true })
    const { useRun } = await import('../factory')
    const { somethingPlays } = await import('../sim/pulse')
    const { factoryViewParts } = await import('../ui/factory/slots')
    let made = useRun.getState().run !== null
    const unwatch = useRun.subscribe((state) => {
      if (state.run !== null) made = true
    })
    await vi.waitFor(() => expect(Object.keys(factoryViewParts(page.where().view))).not.toHaveLength(0), { timeout: 20_000, interval: 10 })
    await vi.dynamicImportSettled()
    await new Promise((settled) => setTimeout(settled, 50))
    unwatch()
    return { made, started: made || somethingPlays(), view: page.where().view, step: useRun.getState().beat, said: page.useUI.getState().toasts.map((toast) => toast.message) }
  }

  it.each(['beat=1', 'at=5'])('?%s makes its run in Build and says no sentence', async (asked) => {
    expect(await runsMade(`/?sample=open-factory-ticket-line&${asked}`)).toMatchObject({ made: true, view: 'build', said: [] })
  })

  it('?play=1 starts something in Build and says no sentence', async () => {
    expect(await runsMade('/?sample=open-factory-ticket-line&play=1')).toMatchObject({ started: true, view: 'build', said: [] })
  })

  it('?view=phases&beat=1 makes its run in Phases and says no sentence', async () => {
    expect(await runsMade('/?sample=open-factory-ticket-line&view=phases&beat=1')).toMatchObject({ made: true, view: 'phases', said: [] })
  })

  it('?view=story&beat=1 stands on that step of the story, whether the view or the address is read first', async () => {
    expect(await runsMade('/?sample=open-factory-ticket-line&view=story&beat=1')).toEqual({ made: true, started: true, view: 'story', step: 1, said: [] })
  })

  it('?beat=1 on an example that runs as a factory makes its run in Build, as it always did', async () => {
    expect(await runsMade('/?sample=ticket-to-pull-request&beat=1')).toMatchObject({ made: true, view: 'build' })
  })
})

describe('a what-if in the address (?whatif=)', () => {
  it('is put on the stage by a name the app gave it before, however it is typed: a link written before the names changed still works', async () => {
    await load('/?sample=emails-filtered&view=simulate&scenario=A%20reply%20that%20waits%20over%20the%20weekend&whatif=%20LET%20go%20%20while%20it%20waits')
    const { useRun } = await import('../factory')
    await vi.waitFor(() => expect(useRun.getState().whatIf).toBe('w_let_go_weekend'), { timeout: 20_000, interval: 20 })
  })
})

describe('a browser that is not at a first run is not touched', () => {
  it('a diagram of its own comes back flat, as the app starts', async () => {
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(createDocument('My work'), { compact: true }))
    localStorage.setItem(AUTOSAVE_META_KEY, '{"dirty":true,"withoutPictures":false}')
    const page = await load('/')
    expect(page.where()).toEqual({ name: 'My work', mode: '2d', app: 'factory', view: 'build' })
    expect(page.useKeeping.getState().firstRunSample).toBeNull()
    expect(page.modes).toEqual(['2d'])
  })

  it('an example from a link opens flat, also the one a first run starts on, unless the address says 3D', async () => {
    const page = await load('/?sample=agent-platform-2027')
    expect(page.where()).toMatchObject({ name: 'Agent platform 2027', mode: '2d' })
    expect(page.useKeeping.getState().firstRunSample).toBeNull()
    stop?.()
    await vi.dynamicImportSettled()
    const other = await load('/?sample=agent-platform-2027&mode=3d')
    expect(other.where()).toMatchObject({ name: 'Agent platform 2027', mode: '3d' })
  })
})

describe('a page at a plain address that the server marks as its own, over a workspace that holds diagrams', () => {
  /** The list as the server orders it, by name: `checker` was changed last. */
  const LISTED = {
    diagrams: [
      { id: 'checker', name: 'A workspace diagram', modified: '2026-12-03T10:00:00.000Z' },
      { id: 'later-by-name', name: 'An older diagram', modified: '2026-12-02T10:00:00.000Z' },
    ],
  }
  const list = (asked: readonly string[]): string[] => asked.filter((request) => request.startsWith('GET /api/diagrams'))
  let unmark: (() => void) | null = null

  beforeEach(async () => {
    unmark = (await import('../remote/testkit')).markedByServer()
  })
  afterEach(() => unmark?.())

  /** The page has heard of its server, and what follows from that at once has happened. */
  async function serverHeard(): Promise<void> {
    const { useRemote } = await import('../remote')
    await vi.waitFor(() => expect(useRemote.getState().connected).toBe(true), { timeout: 20_000, interval: 20 })
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  it('in a browser that has never run the app opens the diagram that was changed last, flat, and its address names it; the first drawing waits for it', async () => {
    const asked = fakeServer('A workspace diagram', LISTED)
    const page = await load('/')
    expect(page.where().name).toBe('Untitled diagram')
    const { workspaceAwaited } = await import('../remote')
    await workspaceAwaited()
    expect(page.where()).toEqual({ name: 'A workspace diagram', mode: '2d', app: 'basic', view: 'build' })
    // As its line to the server comes up the page also asks which speech services that server was started with: no ask of the drawing.
    expect(asked.filter((ask) => ask !== 'GET /api/voice?only=speech').slice(0, 3)).toEqual(['GET /api/health', 'GET /api/diagrams', 'GET /api/diagrams/checker'])
    expect(new URLSearchParams(window.location.search).get('doc')).toBe('checker')
    expect(page.modes).toEqual(['2d'])
    // No drawing is kept in the browser for it: the diagram lives in its file.
    expect(Object.keys(localStorage).filter((key) => /autosave|backup|previous/i.test(key))).toEqual([])
  })

  it('in a new browser whose address asks for more than the simple UI opens the reference and asks for no list', async () => {
    const asked = fakeServer('A workspace diagram', LISTED)
    const page = await load('/?theme=light')
    expect((await import('../remote')).workspaceAwaited()).toBeNull()
    await serverHeard()
    expect(page.where().name).toBe('Agent platform 2027')
    expect(list(asked)).toEqual([])
  })

  it.each([
    ['a drawing of its own', { [AUTOSAVE_KEY]: serializeDocument(createDocument('My work'), { compact: true }), [AUTOSAVE_META_KEY]: '{"dirty":true,"withoutPictures":false}' }, 'My work'],
    ['a drawing of its own and the simple UI', { [AUTOSAVE_KEY]: serializeDocument(createDocument('My work'), { compact: true }), 'superglass.shell': 'lean' }, 'My work'],
    ['the simple UI and no drawing', { 'superglass.shell': 'lean' }, 'Untitled diagram'],
    ['the classic UI and no drawing', { 'superglass.shell': 'full' }, 'Agent platform 2027'],
    ['a drawing that cannot be read, and the simple UI', { [AUTOSAVE_KEY]: '{"format":', 'superglass.shell': 'lean' }, 'Untitled diagram'],
    ['a key of the app that is no drawing and no choice', { 'superglass.theme': 'light' }, 'Agent platform 2027'],
  ])('in a browser that keeps %s asks for no list: it opens what it opens with no workspace behind it, and keeps the same keys', async (_, kept, opens) => {
    const lay = (): void => Object.entries(kept).forEach(([key, text]) => localStorage.setItem(key, text))
    // With no server behind the page, as it was.
    lay()
    const alone = await load('/')
    const without = { opens: alone.where(), keeps: { ...localStorage } }
    expect(without.opens.name).toBe(opens)
    stop?.()
    await vi.dynamicImportSettled()
    localStorage.clear()
    sessionStorage.clear()
    // And behind a server whose workspace holds diagrams.
    lay()
    const asked = fakeServer('A workspace diagram', LISTED)
    const page = await load('/')
    expect((await import('../remote')).workspaceAwaited()).toBeNull()
    await serverHeard()
    expect(list(asked)).toEqual([])
    expect(page.where()).toEqual(without.opens)
    expect(new URLSearchParams(window.location.search).has('doc')).toBe(false)
    // The tabs' row names the diagram of this load, which is made anew at each: every other key holds the same text.
    const same = (keys: Record<string, string>): Record<string, string> => Object.fromEntries(Object.entries(keys).filter(([key]) => key !== 'superglass.docTabs'))
    expect(same({ ...localStorage })).toEqual(same(without.keeps))
    expect(Object.keys(localStorage).sort()).toEqual(Object.keys(without.keeps).sort())
  })
})

describe('a diagram that says which view it opens with (its start view)', () => {
  /** This browser's own diagram, which opens in 3D. */
  function keepADiagramThatOpensIn3D(): void {
    const kept = createDocument('My work')
    kept.views = [{ id: 'v_start', name: 'Start view', pose: { position: [900, 700, 900], target: [0, 0, 0], projection: 'perspective', zoom: 1 }, start: true }]
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(kept, { compact: true }))
    localStorage.setItem(AUTOSAVE_META_KEY, '{"dirty":true,"withoutPictures":false}')
  }

  it('comes back in that view mode from the first moment', async () => {
    keepADiagramThatOpensIn3D()
    const page = await load('/')
    expect(page.where()).toMatchObject({ name: 'My work', mode: '3d' })
  })

  it('gives way to a view mode in the address: the page is in that one from the first moment', async () => {
    keepADiagramThatOpensIn3D()
    const page = await load('/?mode=2d')
    expect(page.where()).toMatchObject({ name: 'My work', mode: '2d' })
    expect(page.modes).toEqual(['2d'])
  })

  it('only stands there while a workspace diagram is fetched (?doc=<id>): that diagram comes up flat, and the page is never in 3D on the way', async () => {
    keepADiagramThatOpensIn3D()
    fakeServer('A workspace diagram')
    const page = await load('/?doc=checker')
    expect(page.where()).toMatchObject({ name: 'My work', mode: '2d' })
    await vi.waitFor(() => expect(page.where().name).toBe('A workspace diagram'), { timeout: 20_000, interval: 20 })
    expect(page.modes).toEqual(['2d'])
  })
})

describe('the room of the simple UI (UI-v2) as a page starts', () => {
  const KEY = 'superglass.shell'
  /** Where the store keeps the docks a person chose (src/store/uiStore.ts). */
  const DOCK_KEY = 'superglass.dock.2'
  /** The side panel and the messages once `boot()` has returned. */
  async function startedWith(address: string) {
    const { useUI } = await load(address, { lifecycle: true })
    const { panels, sidePanel, toasts } = useUI.getState()
    return { panels, sidePanel, said: toasts.map((toast) => toast.message) }
  }
  const FRESH = { panels: { layers: true, inspector: true }, sidePanel: 'design', said: [] }

  it('where this browser keeps `lean`, the side panel and every panel under the drawing are closed when the page has started, and no message is up', async () => {
    localStorage.setItem(KEY, 'lean')
    expect(await startedWith('/')).toEqual({ panels: { layers: false, inspector: false }, sidePanel: 'design', said: [] })
    const { useUI } = await import('../store/uiStore')
    expect(Object.values(useUI.getState().dock).filter((dock) => dock.open)).toEqual([])
  })

  it('where this browser keeps `lean` and a panel under the drawing open, that panel is closed when the page has started and once the views’ files have settled, all seven are, and what the browser keeps is the same text', async () => {
    const kept = JSON.stringify({ build: { open: true, height: 180 } })
    localStorage.setItem(KEY, 'lean')
    localStorage.setItem(DOCK_KEY, kept)
    const { useUI } = await load('/', { lifecycle: true })
    const open = () => Object.entries(useUI.getState().dock).flatMap(([view, dock]) => (dock.open ? [view] : []))
    expect([open(), useUI.getState().dock.build.height]).toEqual([[], 180])
    await vi.dynamicImportSettled()
    expect([open(), Object.keys(useUI.getState().dock).length, localStorage.getItem(DOCK_KEY)]).toEqual([[], 7, kept])
  })

  it('where this browser keeps the classic UI, the side panel is as a page starts it and no message is up (a guard)', async () => {
    keepsClassicUI()
    expect(await startedWith('/')).toEqual(FRESH)
  })

  it('a tutorial’s page has the side panel as a page starts it and no message, whatever this browser keeps (a guard)', async () => {
    localStorage.setItem(KEY, 'lean')
    try {
      expect(await startedWith('/?tutorial=firstSteps')).toEqual(FRESH)
    } finally {
      // A practice page answers its own keys of the browser's storage for the page's life: the cases after this one are other pages.
      ;(await import('../persistence/practice')).leavePracticePage()
    }
  })
})

describe('the interface a page starts in: the classic UI, or the simple one (UI-v2)', () => {
  const KEY = 'superglass.shell'
  /** Whether UI-v2 is in use once the page has started, and what the browser keeps. */
  async function started(address: string): Promise<[lean: boolean, kept: string | null]> {
    await load(address)
    const { leanInUse } = await import('../store/shellChoice')
    return [leanInUse(), localStorage.getItem(KEY)]
  }

  /** A key of the app that is no choice of an interface: a browser that holds it has run the app before. */
  const USED_BEFORE = 'superglass.theme'

  it('a browser that keeps nothing of the app opens UI-v2, and `lean` is kept at once', async () => {
    expect(await started('/')).toEqual([true, 'lean'])
  })

  it('a browser that keeps something of the app and no choice of an interface opens the classic UI, and nothing is kept', async () => {
    localStorage.setItem(USED_BEFORE, 'dark')
    expect(await started('/')).toEqual([false, null])
  })

  it('`?shell=full` in a browser that keeps nothing of the app opens the classic UI for this load, and `lean` is kept for the next', async () => {
    expect(await started('/?shell=full')).toEqual([false, 'lean'])
  })

  it('`?shell=lean` in a browser that keeps no choice opens UI-v2 for this load, and nothing is kept', async () => {
    localStorage.setItem(USED_BEFORE, 'dark')
    expect(await started('/?shell=lean')).toEqual([true, null])
  })

  it('opens UI-v2 where this browser keeps `lean`', async () => {
    localStorage.setItem(KEY, 'lean')
    expect(await started('/')).toEqual([true, 'lean'])
  })

  it('`?shell=full` over a kept `lean` opens the classic UI for this load, and `lean` is still kept', async () => {
    localStorage.setItem(KEY, 'lean')
    expect(await started('/?shell=full')).toEqual([false, 'lean'])
  })

  it('a tutorial’s page in a browser that keeps nothing of the app is in the classic UI, and no choice is kept', async () => {
    try {
      const [lean] = await started('/?tutorial=firstSteps')
      expect(lean).toBe(false)
    } finally {
      // A practice page answers its own keys of the browser's storage for the page's life: what the browser keeps is read after it.
      ;(await import('../persistence/practice')).leavePracticePage()
    }
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('a tutorial’s page is in the classic UI, whatever this browser keeps and whatever its address says', async () => {
    localStorage.setItem(KEY, 'lean')
    const [lean] = await started('/?tutorial=firstSteps&shell=lean')
    expect(lean).toBe(false)
  })
})

describe('the two lines of the simple UI (UI-v2) as a page starts', () => {
  const KEY = 'superglass.shell'
  // The case before this one may have been a practice page, which answers its own keys of the browser's storage for the page's life.
  beforeEach(async () => (await import('../persistence/practice')).leavePracticePage())
  /**
   * What the page's start asked for, in the order it asked: whether the two lines' door had been asked for their
   * folder by the time the views were asked for, and the views. The door is the page's own; the folder and the
   * views' loader are stand-ins, laid before the page's modules are loaded and let go after.
   */
  async function askedAtStart(address: string): Promise<string[]> {
    const asked: string[] = []
    vi.doMock('../ui/lean', () => ({ TopLine: () => null, PlaceLine: () => null }))
    vi.doMock('./factoryViews', async () => {
      const door = await import('./leanFolder')
      return { loadFactoryViews: () => void asked.push(door.leanAsked() === null ? 'not the two lines' : 'the two lines', 'the views') }
    })
    try {
      await load(address)
    } finally {
      for (const stoodIn of ['../ui/lean', './factoryViews']) vi.doUnmock(stoodIn)
    }
    return asked
  }

  it('where this browser keeps `lean` or nothing of the app, the folder of the two lines is asked for when `boot()` returns, and before the views; where it keeps the classic UI, and on a tutorial’s page, it is not asked for', async () => {
    localStorage.setItem(KEY, 'lean')
    expect(await askedAtStart('/'), 'where `lean` is kept').toEqual(['the two lines', 'the views'])
    localStorage.clear()
    expect(await askedAtStart('/'), 'where nothing of the app is kept').toEqual(['the two lines', 'the views'])
    keepsClassicUI()
    expect(await askedAtStart('/'), 'where the classic UI is kept').toEqual(['not the two lines', 'the views'])
    localStorage.setItem(KEY, 'lean')
    try {
      expect(await askedAtStart('/?tutorial=firstSteps'), 'on a tutorial’s page').toEqual(['not the two lines', 'the views'])
    } finally {
      // A practice page answers its own keys of the browser's storage for the page's life: the cases after this one are other pages.
      ;(await import('../persistence/practice')).leavePracticePage()
    }
  })
})

describe('the app’s interface a page of the simple UI (UI-v2) starts in: a plain diagram until AI factory is asked for', () => {
  const KEY = 'superglass.lean.interface'
  /** Where the page is once it has started, and what the browser keeps of the simple UI's interface. */
  async function startedIn(address: string): Promise<[app: string, view: string, kept: string | null]> {
    const { where } = await load(address)
    return [where().app, where().view, localStorage.getItem(KEY)]
  }

  it('`?shell=lean` in a browser that never was in the simple UI starts in Basic, and that is kept; the classic UI starts in AI factory as it did (a guard)', async () => {
    expect(await startedIn('/?shell=lean')).toEqual(['basic', 'build', 'basic'])
    localStorage.clear()
    keepsClassicUI()
    expect(await startedIn('/')).toEqual(['factory', 'build', null])
  })

  it('starts where the simple UI was last; an address that names the interface or a view starts there, and what is kept stays', async () => {
    localStorage.setItem(KEY, 'factory')
    expect(await startedIn('/?shell=lean')).toEqual(['factory', 'build', 'factory'])
    localStorage.setItem(KEY, 'basic')
    expect(await startedIn('/?shell=lean&view=observe')).toEqual(['factory', 'observe', 'basic'])
    expect(await startedIn('/?shell=lean&app=factory')).toEqual(['factory', 'build', 'basic'])
  })
})
