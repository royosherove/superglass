// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { sentHeader } from '../api/wire.mjs'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { openDiagramOfWorkspace } from '../remote/openDiagram'
import { useRemote } from '../remote/status'
import { connectToWorkspace, disconnectFromWorkspace, openWorkspaceDiagram } from '../remote/sync'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { keeping } from '../ui/chrome/keeping'
import type { Keeping } from '../ui/chrome/keeping'
import { keepingFacts, watchKeepingFacts } from '../ui/chrome/useKeeping'
import { previousInWorkspace } from './documents'
import { initPersistence, openFromText, reopenPrevious, shutdownPersistence, startNewDocument } from './index'
import { noteWorkspaceLeft } from './opened'
import { clearRecentList, openRecentRow, recentRows, reopenPreviousFromWorkspace } from './recentList'
import type { RecentRow } from './recentList'
import { AUTOSAVE_KEY } from './storage'
import { autosaved, autosaveMeta, diagram, edit, fillStorage, labels, openDocument, recordToasts, storedRecent, visit } from './testing/app'

/**
 * File, Recent diagrams in a tab that is linked to the workspace, with the real link (`src/remote/sync.ts`) and
 * a workspace of the test's own behind it: what a row puts on the stage, and what reaches the workspace's files.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

type Heard = (event: MessageEvent<string>) => void

/** The browser's event stream: it carries what the test's workspace says to the tab, and nothing by itself. */
class Stream {
  static readonly CLOSED = 2
  /** The stream the tab follows its workspace diagram on; null while it follows none. */
  static open: Stream | null = null
  readyState = 1
  /** The place of the workspace diagram it follows. */
  readonly place: string
  private readonly heard = new Map<string, Heard>()
  constructor(address: string) {
    this.place = /^\/api\/diagrams\/([^/]+)\/events/.exec(address)?.[1] ?? ''
    Stream.open = this
  }
  addEventListener(type: string, heard: Heard): void {
    this.heard.set(type, heard)
  }
  carry(type: string, data: unknown): void {
    this.heard.get(type)?.({ data: JSON.stringify(data) } as MessageEvent<string>)
  }
  close(): void {
    this.readyState = Stream.CLOSED
    if (Stream.open === this) Stream.open = null
  }
}

/** A stand-in for the local server: a workspace of diagrams by their places, which says what was written into which. */
function workspace(diagrams: Record<string, ArchDocument>) {
  const held = new Map(Object.entries(diagrams))
  /** How many saves each place took: its revision is one more, as the server counts them. */
  const saves = new Map<string, number>()
  const revision = (place: string): number => 1 + (saves.get(place) ?? 0)
  const threeSeconds = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 3000))
  const server = {
    /** The places that were written into, in order. */
    written: [] as string[],
    /** False: the server does not answer. */
    answers: true,
    /** The place whose saves the server turns down. */
    refuses: null as string | null,
    /** The place whose saves take three seconds to reach the server: each is answered as the workspace is then. */
    slow: null as string | null,
    /** The place whose diagram takes three seconds to come from the server: it is handed out as it is then. */
    late: null as string | null,
    holds: (place: string): ArchDocument => held.get(place)!,
    /** Another hand (an agent) changes a diagram in the workspace; a diagram of `null` takes it out. */
    change: (place: string, next: ArchDocument | null): void => void (next ? held.set(place, next) : held.delete(place)),
    /** The workspace tells the tab what became of the diagram it follows, as its event stream does. */
    tellsTheTab: (kind: 'deleted'): void => Stream.open?.carry('change', { kind }),
  }
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  vi.stubGlobal('EventSource', Stream)
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!server.answers) throw new TypeError('The server does not answer.')
    const path = String(input)
    if (path === '/api/health') return answer({ name: 'arch3d' })
    const [, place, view] = /^\/api\/diagrams\/([^/]+)(\/ui)?$/.exec(path) ?? []
    const asked = (init?.method ?? 'GET') === 'GET' && !view
    if (place === (asked ? server.late : view ? null : server.slow)) await threeSeconds()
    const doc = place === undefined ? undefined : held.get(place)
    if (place === undefined || !doc) return answer({ error: 'Not here.' }, 404)
    if (view) return answer({})
    if (asked) return answer({ document: JSON.parse(serializeDocument(doc)) as unknown, revision: revision(place) })
    if (place === server.refuses) return answer({ error: 'The disk is full.' }, 500)
    // A save names the revision it was made on, and is turned down when the file has moved on since.
    const headers = (init?.headers ?? {}) as Record<string, string>
    if (headers['If-Match'] !== `"${revision(place)}"`) return answer({ error: 'The diagram was changed elsewhere.' }, 409)
    held.set(place, parseDocument(String(init?.body)).doc)
    saves.set(place, revision(place))
    server.written.push(place)
    // The tab that follows the diagram is told of every save and of who made it, its own saves too.
    if (Stream.open?.place === place) Stream.open.carry('change', { kind: 'updated', revision: revision(place), by: String(sentHeader(headers, 'client')) })
    return answer({ revision: revision(place) })
  })
  return server
}

const line = (place: string): ArchDocument => diagram(`${place} line`)

/** The diagram as an agent leaves it in the workspace. */
function withAgentsWork(doc: ArchDocument): ArchDocument {
  return { ...doc, nodes: { ...doc.nodes, n_api: { ...doc.nodes.n_api, label: 'The agent’s work' } } }
}

let toasts: ReturnType<typeof recordToasts>
/** Ends the top bar's watch of its facts. */
let topBarLooksAway: () => void

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(new Date(2026, 10, 24, 12, 0, 0))
  localStorage.clear()
  sessionStorage.clear()
  visit()
  // The top bar is on the screen from the page's first moment: its facts are watched as React watches them.
  topBarLooksAway = watchKeepingFacts(() => {})
  initPersistence()
  toasts = recordToasts()
})

afterEach(() => {
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  topBarLooksAway()
  toasts.stop()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const minutePasses = (): void => void vi.setSystemTime(Date.now() + 60_000)

/** Long enough for an edit that waits to be sent, were there one. */
const thingsSettle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(5000)

/** The list as a person reads it. */
const said = (): string[] => recentRows().map((row) => `${row.name} / ${row.detail}`)

function rowOf(name: string, lives: RegExp = /./): RecentRow {
  const row = recentRows().find((candidate) => candidate.slot !== null && candidate.name === name && lives.test(candidate.detail))
  if (!row) throw new Error(`No row that opens "${name}" (${lives}): ${JSON.stringify(said())}`)
  return row
}

const choose = (name: string, lives?: RegExp): Promise<void> => openRecentRow(rowOf(name, lives), openWorkspaceDiagram)

/** A tab that opened beta, then alpha, by their addresses: it is linked to alpha, and beta is on the list. */
async function linkedToAlpha() {
  const server = workspace({ alpha: line('alpha'), beta: line('beta') })
  expect(await openWorkspaceDiagram('beta')).toBe(true)
  minutePasses()
  expect(await openWorkspaceDiagram('alpha')).toBe(true)
  minutePasses()
  return server
}

describe('File, Recent diagrams in a tab that is linked to the workspace', () => {
  it('opens a workspace diagram as the workspace has it now, names it once, and writes nothing into its file', async () => {
    const server = await linkedToAlpha()
    await choose('beta line')
    server.change('alpha', withAgentsWork(server.holds('alpha')))
    minutePasses()
    await choose('alpha line')
    expect(labels()).toContain('The agent’s work')
    expect(useRemote.getState().documentId).toBe('alpha')
    // The copy of alpha from before the agent's work is still kept, and is no second row.
    expect(said()).toEqual(['alpha line / workspace · open now', 'beta line / workspace · 12:02'])
    await thingsSettle()
    expect(server.written).toEqual([])
    expect(labels(server.holds('alpha'))).toContain('The agent’s work')
  })

  it('never lets a kept copy reach a linked stage: the copy of the very diagram the tab is linked to has the tab let go first, says so, and nothing but the workspace’s own diagram is written into its file', async () => {
    const server = await linkedToAlpha()
    // The workspace does not take the last change: the copy the browser keeps holds work that is nowhere else.
    server.refuses = 'alpha'
    edit('Drawn and not sent yet')
    await choose('beta line')
    await thingsSettle()
    server.refuses = null
    server.change('alpha', withAgentsWork(server.holds('alpha')))
    server.written.length = 0
    await choose('alpha line', /^workspace/)
    expect(said()).toContain('alpha line / not saved · just now')

    await choose('alpha line', /^not saved/)
    expect(labels()).toContain('Drawn and not sent yet')
    expect(labels()).not.toContain('The agent’s work')
    expect(useRemote.getState().documentId).toBeNull()
    expect(window.location.search).toBe('')
    expect(toasts.messages()).toContain('This tab now shows the copy this browser kept, so it is no longer linked to "alpha" in the workspace. It is kept in this browser from here on.')
    // The row says where the copy on the stage lives, and the workspace's own diagram has its row again.
    expect(said().slice(0, 2)).toEqual(['alpha line / not saved · open now', 'alpha line / workspace · just now'])
    await thingsSettle()
    expect(server.written).toEqual([])
    // The link that let go sends nothing more: the copy is left for another workspace diagram, and alpha's file
    // is still the workspace's own.
    await choose('beta line')
    await thingsSettle()
    expect(openDocument().name).toBe('beta line')
    expect(server.written).toEqual([])
    expect(labels(server.holds('alpha'))).toContain('The agent’s work')
  })

  it('holds that through "Reopen previous diagram" alike, and for two workspace diagrams that go by one document: both are listed, and the copy of one is never written into the other', async () => {
    const beta = line('beta')
    const server = workspace({ beta, 'beta-two': { ...beta, name: 'beta line, second take' } })
    await openWorkspaceDiagram('beta-two')
    minutePasses()
    await openWorkspaceDiagram('beta')
    minutePasses()
    await choose('beta line, second take')
    expect(said()).toEqual(['beta line, second take / workspace · open now', 'beta line / workspace · 12:01'])

    reopenPrevious()
    expect(openDocument().name).toBe('beta line')
    expect(useRemote.getState().documentId).toBeNull()
    expect(toasts.matching(/^This tab now shows the copy this browser kept, so it is no longer linked to "beta-two"/)).toHaveLength(1)
    await thingsSettle()
    expect(server.written).toEqual([])
    expect(server.holds('beta-two').name).toBe('beta line, second take')
  })

  it('says "workspace" of the open diagram only while the tab is linked to it: a copy that the browser keeps says so, and the workspace’s own diagram has a row', async () => {
    await linkedToAlpha()
    await choose('beta line')
    // Beta is on the stage and alpha's copy is the previous diagram: another diagram, so the link lets go by itself.
    reopenPrevious()
    expect(openDocument().name).toBe('alpha line')
    expect(useRemote.getState().documentId).toBeNull()
    expect(said()).toEqual(['alpha line / in this browser · open now', 'beta line / workspace · just now', 'alpha line / workspace · 12:01'])
  })

  describe('"Reopen previous diagram" as File runs it', () => {
    /** The two roads of the command `file.reopenPrevious` (src/commands/defs/file.ts): the workspace's where it holds the previous diagram, else the kept copy. */
    const reopenPreviousDiagram = (inWorkspace: typeof openWorkspaceDiagram): void => void (reopenPreviousFromWorkspace(inWorkspace) || reopenPrevious())

    it('brings a previous diagram that the workspace holds back as the workspace has it now: the tab is linked to its own file, and nothing is written into it', async () => {
      const server = await linkedToAlpha()
      await choose('beta line')
      server.change('alpha', withAgentsWork(server.holds('alpha')))
      expect(previousInWorkspace()).toBe('alpha')
      reopenPreviousDiagram(openWorkspaceDiagram)
      await thingsSettle()
      expect([openDocument().name, useRemote.getState().documentId]).toEqual(['alpha line', 'alpha'])
      expect(labels()).toContain('The agent’s work')
      expect(server.written).toEqual([])
    })

    it('goes there and back between two diagrams of the workspace, each its own file, and no copy takes the stage', async () => {
      const server = await linkedToAlpha()
      await choose('beta line')
      const linkedTo: Array<string | null> = []
      for (let press = 0; press < 4; press++) {
        reopenPreviousDiagram(openWorkspaceDiagram)
        await thingsSettle()
        linkedTo.push(useRemote.getState().documentId)
      }
      expect(linkedTo).toEqual(['alpha', 'beta', 'alpha', 'beta'])
      expect(server.written).toEqual([])
    })

    it('brings a drawing that lives in this browser back as it was kept, as it always did: the workspace has no place to open it from', async () => {
      workspace({ alpha: line('alpha') })
      startNewDocument()
      edit('Mine, never saved')
      expect(await openWorkspaceDiagram('alpha')).toBe(true)
      expect(previousInWorkspace()).toBeNull()
      reopenPreviousDiagram(openWorkspaceDiagram)
      expect([labels(), useRemote.getState().documentId]).toEqual([['Mine, never saved'], null])
    })

    it('brings a drawing of the browser that was saved to the workspace since back from the workspace as well, where the browser\'s own slot still holds it', async () => {
      const server = workspace({ alpha: line('alpha') })
      startNewDocument()
      // Saved to the workspace as it stands and linked there, as the chat's save does; then another diagram takes the stage.
      server.change('mine', useDoc.getState().doc)
      expect(await openWorkspaceDiagram('mine')).toBe(true)
      minutePasses()
      expect(await openWorkspaceDiagram('alpha')).toBe(true)
      expect(previousInWorkspace()).toBe('mine')
      reopenPreviousDiagram(openWorkspaceDiagram)
      await thingsSettle()
      expect(useRemote.getState().documentId).toBe('mine')
    })

    it('brings the copy this browser kept where that copy holds work the workspace never took', async () => {
      const server = await linkedToAlpha()
      server.refuses = 'alpha'
      edit('Drawn and not sent yet')
      await choose('beta line')
      await thingsSettle()
      expect(previousInWorkspace()).toBeNull()
      reopenPreviousDiagram(openWorkspaceDiagram)
      expect([labels().includes('Drawn and not sent yet'), useRemote.getState().documentId]).toEqual([true, null])
    })

    it('leaves the stage as it was where the previous diagram has gone from the workspace, and the next press brings the copy this browser kept', async () => {
      const server = await linkedToAlpha()
      await choose('beta line')
      server.change('alpha', null)
      reopenPreviousDiagram(openWorkspaceDiagram)
      await thingsSettle()
      expect([openDocument().name, useRemote.getState().documentId]).toEqual(['beta line', 'beta'])
      reopenPreviousDiagram(openWorkspaceDiagram)
      expect([openDocument().name, useRemote.getState().documentId]).toEqual(['alpha line', null])
    })
  })

  it('still says "workspace" of the linked diagram after the list is cleared, and leaves its place on the list', async () => {
    await linkedToAlpha()
    clearRecentList()
    expect(said()).toEqual(['alpha line / workspace · open now'])
    expect(useRemote.getState().documentId).toBe('alpha')
    expect(JSON.parse(localStorage.getItem('superglass.opened.workspace.v1')!)).toMatchObject([{ place: 'alpha' }])
  })

  it('takes a row off when its diagram is gone from the workspace, and leaves it when the server does not answer for a moment', async () => {
    const server = await linkedToAlpha()
    server.answers = false
    await choose('beta line')
    expect(toasts.messages()).toContain('"beta line" could not be opened from the workspace just now. It stays on the list of recent diagrams.')
    expect(said()).toEqual(['alpha line / workspace · open now', 'beta line / workspace · 12:00'])

    server.answers = true
    server.change('beta', null)
    toasts.clear()
    await choose('beta line')
    // One sentence for the one thing: the link says that it is gone.
    expect(toasts.messages()).toEqual(['There is no diagram called "beta" in the workspace.'])
    expect(said()).toEqual(['alpha line / workspace · open now'])
    expect(useRemote.getState().documentId).toBe('alpha')
  })

  it('says that the copy this browser kept stays on the list when its diagram is gone from the workspace, and the list shows it', async () => {
    const server = await linkedToAlpha()
    await choose('beta line')
    server.change('alpha', null)
    toasts.clear()
    await choose('alpha line', /^workspace/)
    expect(toasts.all.map((toast) => `${toast.tone}: ${toast.message}`)).toEqual([
      'error: There is no diagram called "alpha" in the workspace.',
      'info: The copy this browser kept of "alpha line" stays on the list of recent diagrams.',
    ])
    expect(said()).toEqual(['beta line / workspace · open now', 'alpha line / in this browser · just now'])
  })

  it('takes the workspace’s row of a diagram off the list when the tab learns that it is gone while it is open: the diagram on the stage is the browser’s own, and nothing says the workspace has it', async () => {
    const server = await linkedToAlpha()
    server.change('alpha', null)
    edit('Drawn after it was deleted')
    await thingsSettle()
    expect(useRemote.getState().documentId).toBeNull()
    expect(said()).toEqual(['alpha line / not saved · open now', 'beta line / workspace · 12:00'])
  })

  it('says it plainly when the tab lets go because the person chose another diagram, and as an error when the workspace’s diagram is gone', async () => {
    const server = await linkedToAlpha()
    startNewDocument()
    expect(toasts.matching(/^This tab now shows another diagram, so it is no longer linked to "alpha"/).map((toast) => toast.tone)).toEqual(['info'])

    await choose('beta line')
    server.change('beta', null)
    edit('Drawn after it was deleted')
    await thingsSettle()
    expect(toasts.matching(/^"beta" is no longer in the workspace, so this copy is no longer saved there\./).map((toast) => toast.tone)).toEqual(['error'])
  })

  it('says the name a workspace diagram goes by now, once the tab has left it: one that was renamed in the app is listed under its new name', async () => {
    await linkedToAlpha()
    useDoc.getState().renameDocument('alpha line, renamed')
    await choose('beta line')
    await thingsSettle()
    expect(said()).toEqual(['beta line / workspace · open now', 'alpha line, renamed / workspace · 12:01'])
  })

  it('sends an edit that still waits to the workspace before it opens another workspace diagram, as before New and Open', async () => {
    const server = await linkedToAlpha()
    edit('Drawn and not sent yet')
    await choose('beta line')
    await thingsSettle()
    expect(server.written).toEqual(['alpha'])
    expect(labels(server.holds('alpha'))).toContain('Drawn and not sent yet')
    expect(openDocument().name).toBe('beta line')
  })
})

/** What the top bar says of where the diagram on the stage is kept: the words of the facts its indicator reads (`useWhereKept`). */
const bar = (): Keeping => keeping(keepingFacts())

/** Holds the top bar to its word: the place it names has the diagram on the stage, as it is on the stage. */
function expectBarIsTrue(server: ReturnType<typeof workspace>): void {
  const { place, label } = bar()
  const stage = openDocument()
  if (place === 'workspace') {
    expect(labels(server.holds(useRemote.getState().documentId!)), label).toEqual(labels(stage))
    return
  }
  expect(place, label).toBe('browser')
  expect(autosaved()?.id, label).toBe(stage.id)
  expect(labels(autosaved()!), label).toEqual(labels(stage))
}

/** The same browser loads the app anew, at its own address unless another is given: a reload of a tab, or a new tab. */
function pageLoadsAnew(search = ''): void {
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  visit(search)
  initPersistence()
}

/** The same browser loads a workspace diagram's address: a reload of a tab that is linked to it, or a new tab on it. */
async function pageLoadsOn(place: string): Promise<void> {
  pageLoadsAnew(`?doc=${place}`)
  await connectToWorkspace()
}

/** A tab at the app's own address, in a browser that opened the workspace's alpha before: alpha is on the list. */
async function ownTabThatKnowsAlpha() {
  const server = workspace({ alpha: line('alpha') })
  expect(await openWorkspaceDiagram('alpha')).toBe(true)
  minutePasses()
  pageLoadsAnew()
  return server
}

const names = (): string[] => recentRows().map((row) => row.name)

describe('a tab whose stage holds the browser’s own diagram is kept by the browser, however it came to hold it', () => {
  it('keeps what is drawn after a trip to a workspace diagram and back by the drawing’s own row, and the top bar is true at every step', async () => {
    const server = await ownTabThatKnowsAlpha()
    startNewDocument()
    edit('Before the trip')
    await thingsSettle()
    expect(bar().label).toBe('Kept in this browser')
    expectBarIsTrue(server)

    await choose('alpha line', /^workspace/)
    expect(bar().label).toBe('Saved to the workspace')
    expectBarIsTrue(server)

    await choose('Untitled diagram', /^not saved/)
    expect(labels()).toEqual(['Before the trip'])
    // True the moment it says so, with no time passed.
    expect(bar().label).toBe('Kept in this browser')
    expectBarIsTrue(server)
    expect(toasts.messages()).toContain('This tab now shows another diagram, so it is no longer linked to "alpha" in the workspace. It is kept in this browser from here on.')

    edit('After the trip')
    await thingsSettle()
    expectBarIsTrue(server)
    pageLoadsAnew()
    expect(labels()).toEqual(['Before the trip', 'After the trip'])
    // The drawing is one diagram still: the trip made no second version of it, and wrote nothing into alpha.
    expect(names().filter((name) => name.startsWith('Untitled diagram'))).toEqual(['Untitled diagram'])
    expect(server.written).toEqual([])
  })

  it('names this browser, never a file, of a diagram that is deleted from the workspace while it is open: the workspace’s save was no save to a file', async () => {
    const server = await linkedToAlpha()
    edit('Reached the workspace')
    await thingsSettle()
    expect(server.written).toEqual(['alpha'])
    expect(bar().label).toBe('Saved to the workspace')
    expectBarIsTrue(server)

    server.change('alpha', null)
    server.tellsTheTab('deleted')
    expect(toasts.messages()).toContain('"alpha" was deleted from the workspace. It stays open here. It is kept in this browser from here on.')
    // True the moment the tab lets go, with no time passed: the browser has the diagram, and no file ever did.
    expectBarIsTrue(server)

    edit('Drawn after it was deleted')
    await thingsSettle()
    expect(bar().label).toBe('Kept in this browser')
    expectBarIsTrue(server)
  })

  it('names the drawing once when the app is opened anew after a trip that ended on the workspace diagram: it is on the stage, whole', async () => {
    await ownTabThatKnowsAlpha()
    startNewDocument()
    edit('Before the trip')
    await choose('alpha line', /^workspace/)
    expect(said()).toContain('Untitled diagram / not saved · just now')
    // The tab is closed on alpha; the app's own address is opened in a new one.
    pageLoadsAnew()
    expect(labels()).toEqual(['Before the trip'])
    expect(said().filter((row) => row.startsWith('Untitled diagram'))).toEqual(['Untitled diagram / not saved · open now'])
  })

  it('keeps it through "Reopen previous diagram" alike, and a new diagram made after the trip too', async () => {
    const server = await ownTabThatKnowsAlpha()
    startNewDocument()
    edit('Before the trip')
    await choose('alpha line', /^workspace/)
    reopenPrevious()
    edit('After the trip')
    await thingsSettle()
    expect(bar().label).toBe('Kept in this browser')
    expectBarIsTrue(server)

    startNewDocument()
    edit('A new drawing after the trip')
    await thingsSettle()
    expectBarIsTrue(server)
    pageLoadsAnew()
    expect(labels()).toEqual(['A new drawing after the trip'])
    reopenPrevious()
    expect(labels()).toEqual(['Before the trip', 'After the trip'])
  })

  it('keeps the diagram of a tab that began on a workspace diagram from the moment it lets go: a copy with work the workspace never took outlives a reload', async () => {
    const server = await linkedToAlpha()
    server.refuses = 'alpha'
    edit('Only in the copy')
    await choose('beta line')
    await thingsSettle()
    expect(toasts.matching(/^Your last change to "alpha" was not saved to the workspace\./)).toHaveLength(1)

    await choose('alpha line', /^not saved/)
    expect(bar().label).toBe('Kept in this browser')
    expectBarIsTrue(server)
    edit('Made on the copy')
    await thingsSettle()
    expectBarIsTrue(server)
    pageLoadsAnew()
    expect(labels()).toEqual(expect.arrayContaining(['Only in the copy', 'Made on the copy']))
    expect(labels(server.holds('alpha'))).not.toContain('Only in the copy')
  })

  it('keeps a diagram that replaces the workspace’s on the stage (New, an example), and what is drawn on it when another takes its place', async () => {
    const server = await linkedToAlpha()
    // As the examples browser puts one on the stage: nobody asks persistence first.
    useDoc.getState().setDocument(diagram('An example'))
    expect(useRemote.getState().documentId).toBeNull()
    expectBarIsTrue(server)
    edit('Mine on the example')
    useDoc.getState().setDocument(diagram('Another example'))
    await choose('An example', /^not saved/)
    expect(labels()).toContain('Mine on the example')
    await thingsSettle()
    expect(server.written).toEqual([])
  })

  it('never lays an older copy the browser has of a workspace diagram over a newer one on the list: both are kept', async () => {
    const server = workspace({})
    startNewDocument()
    edit('Drawn in the browser')
    await thingsSettle()
    // As "Save to the workspace" does: the diagram goes into the workspace and the tab is linked with its stage as it is.
    server.change('mine', openDocument())
    expect(await openWorkspaceDiagram('mine')).toBe(true)
    server.refuses = 'mine'
    edit('Never reached the workspace')
    startNewDocument()
    await thingsSettle()
    expect(names()).toEqual(expect.arrayContaining(['Untitled diagram', 'Untitled diagram (other version)']))
    await choose('Untitled diagram', /^not saved/)
    expect(labels()).toEqual(['Drawn in the browser', 'Never reached the workspace'])
  })
})

describe('the list is the same list wherever the tab stands', () => {
  it('still lists what the browser keeps and the files when a workspace diagram takes the stage, and when the tab lets go again', async () => {
    await ownTabThatKnowsAlpha()
    openFromText(serializeDocument(diagram('Pasted one')))
    minutePasses()
    openFromText(serializeDocument(diagram('Pasted two')))
    minutePasses()
    const before = names()
    expect(before).toEqual(['Pasted two', 'Pasted one', 'Welcome example', 'alpha line'])

    await choose('alpha line', /^workspace/)
    expect(said()).toEqual(['alpha line / workspace · open now', 'Pasted two / in this browser · just now', 'Pasted one / in this browser · 12:02', 'Welcome example / in this browser · 12:01'])

    await choose('Pasted one')
    expect(useRemote.getState().documentId).toBeNull()
    expect(names()).toEqual(['Pasted one', 'Pasted two', 'alpha line', 'Welcome example'])
  })
})

describe('a copy the browser keeps of a workspace diagram takes no place from a diagram that is not the workspace’s', () => {
  const PLACES = ['alpha', 'beta', 'gamma', 'delta', 'epsilon']
  const OWN = ['One of mine', 'Two of mine', 'Three of mine', 'Four of mine', 'Five of mine']

  /** A tab at the app's own address, in a browser that opened five workspace diagrams before: they are on the list. */
  async function ownTabThatKnowsFive() {
    const server = workspace(Object.fromEntries(PLACES.map((place) => [place, line(place)])))
    for (const place of PLACES) {
      expect(await openWorkspaceDiagram(place)).toBe(true)
      minutePasses()
    }
    pageLoadsAnew()
    return server
  }

  /** A diagram of the person's own that is in no file, with nothing changed since: the browser's copy is the only one. */
  function paste(name: string): void {
    openFromText(serializeDocument(diagram(name)))
    minutePasses()
  }

  /** Chooses the rows of these workspace diagrams one after another: each leaves the stage as the workspace has it. */
  async function walk(places: readonly string[]): Promise<void> {
    for (const place of places) {
      await choose(`${place} line`, /^workspace/)
      minutePasses()
    }
  }

  it('never pushes a kept copy that is no workspace diagram’s off the list, however many workspace diagrams are left one after another', async () => {
    await ownTabThatKnowsFive()
    paste('My pasted plan')
    await walk([...PLACES, 'alpha'])
    expect(names()).toEqual(expect.arrayContaining(['My pasted plan', 'Welcome example']))
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])

    await choose('My pasted plan')
    expect(openDocument().name).toBe('My pasted plan')
    expect(labels()).toEqual(['API', 'Orders'])
  })

  it('keeps no copy of a workspace diagram that is left while every place holds a diagram of the person’s own: all five stay, and its row opens it from the workspace', async () => {
    const server = await ownTabThatKnowsFive()
    for (const name of OWN) paste(name)
    // The first row puts the fifth of the person's own away: from here on every place holds one of them.
    await walk(['epsilon', 'delta', 'gamma', 'beta', 'epsilon'])
    expect(names()).toEqual(expect.arrayContaining(OWN))

    server.change('beta', withAgentsWork(server.holds('beta')))
    await choose('beta line', /^workspace/)
    expect(labels()).toContain('The agent’s work')
    expect(names()).toEqual(expect.arrayContaining(OWN))
  })

  it('still keeps the copy of a workspace diagram that is left with work the workspace never took: beyond the places, in the browser, while every place holds a diagram of the person’s own, and all five stay', async () => {
    const server = await ownTabThatKnowsFive()
    for (const name of OWN) paste(name)
    await walk(['beta'])
    server.refuses = 'beta'
    edit('Only in the copy')
    await walk(['gamma'])
    await thingsSettle()
    expect(said()).toContain('beta line / not saved · 12:11')
    expect(names()).toEqual(expect.arrayContaining(OWN))
    await choose('beta line', /^not saved/)
    expect(labels()).toContain('Only in the copy')
  })

  it('never gives up a drawing that is in no file for workspace diagrams that are left with a quick hand, each before its last change was sent', async () => {
    const server = await ownTabThatKnowsFive()
    for (const mine of ['First of mine', 'Second of mine']) {
      startNewDocument()
      edit(mine)
      minutePasses()
    }
    await choose('alpha line', /^workspace/)
    for (const next of ['beta', 'gamma', 'delta', 'epsilon', 'alpha']) {
      edit(`Drawn on the way to ${next}`)
      await choose(`${next} line`, /^workspace/)
      await thingsSettle()
    }
    expect(server.written).toEqual(PLACES)
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])
    // Each file holds its change, so no workspace diagram has a second row, and both drawings have theirs.
    expect(said().filter((row) => row.includes(' / not saved'))).toEqual([
      expect.stringMatching(/^Untitled diagram \/ not saved · /),
      expect.stringMatching(/^Untitled diagram \/ not saved · /),
    ])
  })
})

describe('a workspace diagram that is left before its last change was sent', () => {
  const rowsOfAlpha = (): string[] => said().filter((row) => row.startsWith('alpha line'))
  const THE_WORKSPACES_ROW_ALONE = [expect.stringMatching(/^alpha line \/ workspace · /)]

  it('has no second row "not saved" once the workspace took the change, left through the list', async () => {
    const server = await linkedToAlpha()
    edit('Drawn and not sent yet')
    await choose('beta line')
    await thingsSettle()
    expect(server.written).toEqual(['alpha'])
    expect(rowsOfAlpha()).toEqual(THE_WORKSPACES_ROW_ALONE)
  })

  it('has none either when it is left for a new diagram', async () => {
    const server = await linkedToAlpha()
    edit('Drawn and not sent yet')
    startNewDocument()
    await thingsSettle()
    expect(server.written).toEqual(['alpha'])
    expect(rowsOfAlpha()).toEqual(THE_WORKSPACES_ROW_ALONE)
  })

  it('is kept as work that was not saved, and says so, while a slow save is on its way, and is given up the moment the save has gone through', async () => {
    const server = await linkedToAlpha()
    server.slow = 'alpha'
    edit('Drawn and not sent yet')
    await choose('beta line')
    expect(rowsOfAlpha()).toContain('alpha line / not saved · just now')
    await thingsSettle()
    expect(labels(server.holds('alpha'))).toContain('Drawn and not sent yet')
    expect(rowsOfAlpha()).toEqual(THE_WORKSPACES_ROW_ALONE)
  })

  it.each<[string, () => Promise<unknown>, boolean]>([
    ['a row of the list, which puts the diagram away as it leaves', () => choose('beta line'), true],
    ['the link alone, which puts nothing away', () => openWorkspaceDiagram('beta'), false],
  ])('says that the diagram is kept, when the workspace does not take the last change, only where the diagram was put away as it left the stage: left by %s', async (_door, leave, kept) => {
    const server = await linkedToAlpha()
    server.refuses = 'alpha'
    edit('Drawn and not sent yet')
    await leave()
    await thingsSettle()
    expect(useRemote.getState().documentId).toBe('beta')
    expect(rowsOfAlpha().some((row) => row.startsWith('alpha line / not saved'))).toBe(kept)
    expect(toasts.matching(/^Your last change/).map((toast) => toast.message)).toEqual([`Your last change to "alpha" was not saved to the workspace.${kept ? ' The diagram is kept: File, Reopen previous.' : ''}`])
  })

  it.each([
    ['sent as the tab left', 0],
    ['already on its way as the tab left', 700],
  ])('is not written over by the next change when the tab is back on it before its slow save was answered (%s): the workspace ends with both changes', async (_how, sentAfter) => {
    const server = await linkedToAlpha()
    server.slow = 'alpha'
    edit('Drawn before the trip')
    await vi.advanceTimersByTimeAsync(sentAfter)
    await choose('beta line')
    // Back on alpha while the save is still on its way: the workspace hands alpha out without the change.
    await choose('alpha line', /^workspace/)
    expect(labels()).not.toContain('Drawn before the trip')
    server.slow = null
    await thingsSettle()
    // The save has landed. It was the link before this one that sent it: the tab reads the diagram again.
    expect(labels()).toContain('Drawn before the trip')
    expect(toasts.matching(/^Updated /)).toEqual([])

    edit('Drawn after the trip')
    await thingsSettle()
    expect(labels(server.holds('alpha'))).toEqual(expect.arrayContaining(['Drawn before the trip', 'Drawn after the trip']))
    expect(rowsOfAlpha()).toEqual(['alpha line / workspace · open now'])
  })
})

describe('the drawing the browser keeps has its row wherever the tab stands', () => {
  /** A drawing made at the app's own address, which the browser keeps; then the same tab goes to alpha's address. */
  async function drawnThenOnAlpha() {
    const server = workspace({ alpha: line('alpha') })
    startNewDocument()
    edit('Order desk')
    await thingsSettle()
    await pageLoadsOn('alpha')
    return server
  }

  const THE_TWO_FIRST_ROWS = ['alpha line / workspace · open now', 'Untitled diagram / not saved · just now']

  it('lists the drawing that was made a moment ago on a workspace diagram that was opened by its address, and still after the page is loaded anew there, twice', async () => {
    await drawnThenOnAlpha()
    expect(said().slice(0, 2)).toEqual(THE_TWO_FIRST_ROWS)
    await pageLoadsOn('alpha')
    await pageLoadsOn('alpha')
    expect(said().slice(0, 2)).toEqual(THE_TWO_FIRST_ROWS)
  })

  it('puts it on the stage whole when its row is chosen: the browser keeps it as the top bar says, as one drawing, and nothing is written into the workspace', async () => {
    const server = await drawnThenOnAlpha()
    await choose('Untitled diagram', /^not saved/)
    expect(labels()).toEqual(['Order desk'])
    expect(useRemote.getState().documentId).toBeNull()
    expectBarIsTrue(server)
    edit('Kitchen line')
    await thingsSettle()
    expect(bar().label).toBe('Kept in this browser')
    expectBarIsTrue(server)
    expect(names().filter((name) => name.startsWith('Untitled diagram'))).toEqual(['Untitled diagram'])
    expect(server.written).toEqual([])
  })

  it('is what "Reopen previous diagram" goes to, not past it', async () => {
    await drawnThenOnAlpha()
    reopenPrevious()
    expect(labels()).toEqual(['Order desk'])
  })

  it('keeps its row when a tab that reached the workspace diagram through the list is loaded anew', async () => {
    await ownTabThatKnowsAlpha()
    startNewDocument()
    edit('Order desk')
    await choose('alpha line', /^workspace/)
    expect(said()).toContain('Untitled diagram / not saved · just now')
    await pageLoadsOn('alpha')
    expect(said()).toContain('Untitled diagram / not saved · just now')
  })
})

describe('one drawing takes one place of the five the browser keeps besides the stage', () => {
  it('keeps all six drawings that are in no file when a workspace diagram’s row is chosen from the sixth: none makes way, and each comes back whole', async () => {
    await ownTabThatKnowsAlpha()
    const drawings = ['First drawing', 'Second drawing', 'Third drawing', 'Fourth drawing', 'Fifth drawing', 'Sixth drawing']
    for (const drawing of drawings) {
      startNewDocument()
      edit(drawing)
      minutePasses()
    }
    await choose('alpha line', /^workspace/)
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])
    expect(toasts.messages()).toContain('The diagram you were working on is kept: File, Reopen previous.')

    // The oldest row of a drawing is chosen six times over: each time another of the six is on the stage.
    const seen: string[] = []
    for (let n = 0; n < drawings.length; n++) {
      const mine = recentRows().filter((row) => row.slot !== null && row.detail.startsWith('not saved'))
      await openRecentRow(mine[mine.length - 1], openWorkspaceDiagram)
      seen.push(...labels())
      minutePasses()
    }
    expect(seen.sort()).toEqual([...drawings].sort())
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])
  })

  it('goes back to the sixth by "Reopen previous diagram", and the browser holds it once', async () => {
    await ownTabThatKnowsAlpha()
    for (const drawing of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) {
      startNewDocument()
      edit(drawing)
      minutePasses()
    }
    await choose('alpha line', /^workspace/)
    expect(JSON.parse(localStorage.getItem('superglass.recent.v1')!)).toHaveLength(5)
    reopenPrevious()
    expect(labels()).toEqual(['Six'])
    expect(said().filter((row) => row.startsWith('Untitled diagram'))).toHaveLength(6)
  })

  /** Six drawings that are in no file, the sixth with a picture the browser's own place has no room for: it is kept without it. */
  async function sixthIsKeptWithoutItsPicture(): Promise<void> {
    await ownTabThatKnowsAlpha()
    for (const drawing of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) {
      startNewDocument()
      edit(drawing)
      minutePasses()
    }
    const { doc, addNode } = useDoc.getState()
    addNode({ layerId: doc.layers[0].id, kind: 'image', label: 'Screenshot', imageSrc: `data:image/png;base64,${'A'.repeat(40_000)}`, x: 0, z: 300 })
    // The browser's own place has no room for the picture, as when the pictures of the other drawings fill storage.
    const full = fillStorage((key, value) => key === AUTOSAVE_KEY && value.length > 20_000)
    onTestFinished(() => full.mockRestore())
    await thingsSettle()
    expect(autosaveMeta()).toMatchObject({ withoutPictures: true })
  }

  it('keeps all six when the browser holds the sixth without its largest pictures: that slim copy is the drawing, and no second copy of it costs the oldest its place', async () => {
    await sixthIsKeptWithoutItsPicture()

    await choose('alpha line', /^workspace/)
    expect(toasts.matching(/had to make way|no room left/)).toEqual([])
    expect(storedRecent()).toHaveLength(5)
    expect(said().filter((row) => row.startsWith('Untitled diagram'))).toHaveLength(6)

    // Back on the sixth by its row: it is the one drawing it was, with no "(other version)" beside it.
    await choose('Untitled diagram', /^not saved/)
    expect(labels()).toEqual(['Six', 'Screenshot'])
    expect(said().filter((row) => row.startsWith('Untitled diagram'))).toHaveLength(6)
    expect(toasts.matching(/had to make way|no room left|Two versions/)).toEqual([])
  })

  it('writes nothing over the slot’s copy as the sixth comes back by its row: a tab that dies in that moment finds it said to be without its largest pictures and never saved, as it is', async () => {
    await sixthIsKeptWithoutItsPicture()
    const kept = { text: localStorage.getItem(AUTOSAVE_KEY), facts: autosaveMeta() }
    expect(kept.facts).toMatchObject({ dirty: true })

    await choose('alpha line', /^workspace/)
    await choose('Untitled diagram', /^not saved/)
    // Not a moment has passed: the stage has the drawing, and neither its pictures nor its unsaved mark yet.
    expect(autosaveMeta()).toEqual(kept.facts)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBe(kept.text)

    await thingsSettle()
    expect(autosaveMeta()).toMatchObject({ withoutPictures: true, dirty: true })
    expect(useDoc.getState().dirty).toBe(true)
  })
})

describe('a row whose answer comes late takes the stage as it is when the answer comes', () => {
  /** A tab at the app's own address, in a browser that opened the workspace's beta and alpha before. */
  async function ownTabThatKnowsBoth() {
    const server = await linkedToAlpha()
    pageLoadsAnew()
    return server
  }

  /** Alpha's row is chosen and its answer is three seconds away; resolves when alpha has taken the stage. */
  function alphaIsAwaited(server: ReturnType<typeof workspace>): Promise<void> {
    server.late = 'alpha'
    return choose('alpha line', /^workspace/)
  }

  it('sends a change made on another workspace diagram a moment before to its file, and keeps the diagram until the file has it', async () => {
    const server = await ownTabThatKnowsBoth()
    await choose('beta line', /^workspace/)
    expect(useRemote.getState().documentId).toBe('beta')
    const alphaTakesTheStage = alphaIsAwaited(server)
    server.slow = 'beta'
    await vi.advanceTimersByTimeAsync(2700)
    // 300 ms before alpha's answer: the save of this change has not gone out yet.
    edit('Drawn on beta while alpha was awaited')
    await vi.advanceTimersByTimeAsync(300)
    await alphaTakesTheStage
    expect(openDocument().name).toBe('alpha line')
    expect(said()).toContain('beta line / not saved · just now')

    await thingsSettle()
    expect(labels(server.holds('beta'))).toContain('Drawn on beta while alpha was awaited')
    expect(said().filter((row) => row.startsWith('beta line'))).toEqual([expect.stringMatching(/^beta line \/ workspace · /)])
    expect(server.written).toEqual(['beta'])
  })

  it('lets the answer go when another row was chosen after it: the diagram that was asked for last has the stage, and nothing is said of the row that was passed over, which stays', async () => {
    const server = await ownTabThatKnowsBoth()
    toasts.clear()
    const alphaIsPassedOver = alphaIsAwaited(server)
    await vi.advanceTimersByTimeAsync(200)
    await choose('beta line', /^workspace/)
    await vi.advanceTimersByTimeAsync(3000)
    await alphaIsPassedOver
    expect(openDocument().name).toBe('beta line')
    expect(useRemote.getState()).toMatchObject({ documentId: 'beta', state: 'saved' })
    expectBarIsTrue(server)
    expect(said().filter((row) => row.startsWith('alpha line'))).toEqual([expect.stringMatching(/^alpha line \/ workspace · /)])
    expect(toasts.messages()).toEqual([])
  })

  it('keeps a change made on the browser’s own drawing meanwhile in that drawing: one row, which opens it as it left the stage', async () => {
    const server = await ownTabThatKnowsBoth()
    startNewDocument()
    edit('Drawn before the row was chosen')
    await thingsSettle()
    const alphaTakesTheStage = alphaIsAwaited(server)
    await vi.advanceTimersByTimeAsync(2700)
    edit('Drawn while alpha was awaited')
    await vi.advanceTimersByTimeAsync(300)
    await alphaTakesTheStage
    expect(openDocument().name).toBe('alpha line')
    expect(said().filter((row) => row.startsWith('Untitled diagram'))).toEqual(['Untitled diagram / not saved · just now'])

    await choose('Untitled diagram', /^not saved/)
    expect(labels()).toEqual(['Drawn before the row was chosen', 'Drawn while alpha was awaited'])
    await thingsSettle()
    expect(names().filter((name) => name.startsWith('Untitled diagram'))).toEqual(['Untitled diagram'])
    expect(server.written).toEqual([])
  })

  it('waits for a hand that is in the middle of a change: a name that is being typed as the answer comes is finished first, and goes to the file of the diagram it was typed on', async () => {
    const server = await ownTabThatKnowsBoth()
    await choose('beta line', /^workspace/)
    const alphaTakesTheStage = alphaIsAwaited(server)
    await vi.advanceTimersByTimeAsync(2800)
    const shape = edit('A shape with no name yet')
    useUI.getState().setEditing({ type: 'node', id: shape })
    // Alpha's answer has come by now, and the name is still being typed.
    await vi.advanceTimersByTimeAsync(1000)
    expect(openDocument().name).toBe('beta line')
    useDoc.getState().updateNode(shape, { label: 'Named after the answer came' })
    useUI.getState().setEditing(null)
    await vi.advanceTimersByTimeAsync(200)
    await alphaTakesTheStage
    expect(openDocument().name).toBe('alpha line')
    await thingsSettle()
    expect(labels(server.holds('beta'))).toContain('Named after the answer came')
    expect(labels(server.holds('alpha'))).not.toContain('Named after the answer came')
  })

  it('stays linked to the diagram it stands on when a save of the diagram it left is answered late with "gone": that link has let go already, and the change is kept and said', async () => {
    const server = await linkedToAlpha()
    server.slow = 'alpha'
    edit('On its way when alpha was deleted')
    // The usual save has gone out and is three seconds away when the tab leaves for beta.
    await vi.advanceTimersByTimeAsync(700)
    await choose('beta line')
    server.slow = null
    server.change('alpha', null)
    await thingsSettle()
    expect(useRemote.getState().documentId).toBe('beta')
    expectBarIsTrue(server)
    expect(toasts.messages()).toContain('Your last change to "alpha" was not saved to the workspace. The diagram is kept: File, Reopen previous.')
    expect(toasts.matching(/no longer in the workspace/)).toEqual([])
    await choose('alpha line', /^not saved/)
    expect(labels()).toContain('On its way when alpha was deleted')
  })

  it('says where the tab stands now when a diagram that was asked for meanwhile cannot be opened: the diagram it is linked to, not the one it was linked to before', async () => {
    const server = workspace({ alpha: line('alpha'), beta: line('beta'), gamma: line('gamma') })
    for (const place of ['gamma', 'beta', 'alpha']) expect(await openWorkspaceDiagram(place)).toBe(true)
    // Beta is asked for and is three seconds away; gamma is asked for after it and comes at once.
    server.late = 'beta'
    const betaIsGivenUp = choose('beta line', /^workspace/)
    await vi.advanceTimersByTimeAsync(200)
    await choose('gamma line', /^workspace/)
    server.change('beta', null)
    await vi.advanceTimersByTimeAsync(3000)
    await betaIsGivenUp
    expect(openDocument().name).toBe('gamma line')
    expect(useRemote.getState()).toMatchObject({ documentId: 'gamma', state: 'saved' })
    expectBarIsTrue(server)
  })
})

describe('a workspace diagram that is known by its id alone opens by the row’s road (`openDiagramOfWorkspace`)', () => {
  /** A drawing of the browser's own with work that was never saved, on the stage of a tab that knows no workspace diagram. */
  function ownDrawing(): ArchDocument {
    edit('Mine, never saved')
    return openDocument()
  }

  it('resolves true once the diagram has the stage: the drawing that was there is kept, and "Reopen previous diagram" goes back to it', async () => {
    workspace({ alpha: line('alpha') })
    ownDrawing()
    expect(await openDiagramOfWorkspace('alpha')).toBe(true)
    expect(openDocument().name).toBe('alpha line')
    expect(useRemote.getState().documentId).toBe('alpha')
    expect(new URLSearchParams(window.location.search).get('doc')).toBe('alpha')

    reopenPrevious()
    expect(labels()).toContain('Mine, never saved')
    expect(useRemote.getState().documentId).toBeNull()
  })

  it('resolves false when the workspace has no diagram by that id: the stage is as it was, and the link says so', async () => {
    workspace({ alpha: line('alpha') })
    const mine = ownDrawing()
    expect(await openDiagramOfWorkspace('gone')).toBe(false)
    expect(openDocument()).toBe(mine)
    expect(useRemote.getState().documentId).toBeNull()
    expect(toasts.messages()).toEqual(['There is no diagram called "gone" in the workspace.'])
  })

  it('resolves false when no server answers: the stage is as it was', async () => {
    const server = workspace({ alpha: line('alpha') })
    server.answers = false
    const mine = ownDrawing()
    expect(await openDiagramOfWorkspace('alpha')).toBe(false)
    expect(openDocument()).toBe(mine)
    expect(useRemote.getState().documentId).toBeNull()
  })

  it('resolves true when its answer comes late and the person drew meanwhile: what they drew left the stage with the drawing, and is kept', async () => {
    const server = workspace({ alpha: line('alpha') })
    ownDrawing()
    server.late = 'alpha'
    const opened = openDiagramOfWorkspace('alpha')
    await vi.advanceTimersByTimeAsync(200)
    edit('Drawn while alpha was awaited')
    await vi.advanceTimersByTimeAsync(3000)
    expect(await opened).toBe(true)
    expect(openDocument().name).toBe('alpha line')

    reopenPrevious()
    expect(labels()).toEqual(expect.arrayContaining(['Mine, never saved', 'Drawn while alpha was awaited']))
  })
})
