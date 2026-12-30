// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_TABS, withPin, withTabAt } from '../../docTabs/tabs'
import { notOpenAgain } from '../../docTabs/words'
import { createDocument } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { serializeDocument } from '../../model/validate'
import { forgetRecent, initPersistence, recentDiagrams, shutdownPersistence, startNewDocument } from '../../persistence'
import { noteWorkspaceDiagram, noteWorkspaceLeft } from '../../persistence/opened'
import { keepRecent } from '../../persistence/recent'
import { diagram, edit, fillStorage, labels, leavePage, recordToasts, storageContents, storedRecent, visit } from '../../persistence/testing/app'
import { useRemote } from '../../remote/status'
import { connectToWorkspace, disconnectFromWorkspace, openWorkspaceDiagram } from '../../remote/sync'
import { useDoc } from '../../store/docStore'
import { landNext } from './openTabs'
import { keptAsRead } from './remembered'
import { freshTabs, useDocTabs } from './store'
import { ofKept } from './Strip'
import { bringToFront } from './swap'
import { freshPage, keyOf, open, openChanged, settled, tabNames } from './testkit'

vi.mock('../../samples', async () => (await import('../../persistence/testing/app')).fakeSamplesModule())

const ROW = 'superglass.docTabs'
let toasts: ReturnType<typeof recordToasts>

/** The page is loaded anew: what the browser keeps stays, and the page's own memory of the tabs is gone. */
async function reload(search = ''): Promise<void> {
  await settled()
  leavePage()
  // A page that is loaded anew is linked to nothing.
  disconnectFromWorkspace()
  noteWorkspaceLeft()
  shutdownPersistence()
  visit(search)
  useDoc.getState().setDocument(createDocument())
  useDocTabs.setState(freshTabs())
  toasts.clear()
  initPersistence()
  await settled()
}

/** Three diagrams in tabs, the first two changed, the second in front. */
async function threeTabs(): Promise<void> {
  openChanged('One')
  open(diagram('Two'))
  edit('Two’s own')
  open(diagram('Three'))
  await bringToFront(keyOf('Two'))
  expect(tabNames()).toEqual(['One', 'Two*', 'Three'])
}

const keptOf = (name: string) => useDocTabs.getState().kept[keyOf(name)]

/** Lets what a server has answered reach the page: an answer is read some turns after it was sent. */
async function arrived(): Promise<void> {
  for (let turn = 0; turn < 4; turn++) await new Promise((next) => setTimeout(next, 0))
}

beforeEach(() => {
  freshPage()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
})

describe('the open tabs after a reload', () => {
  it('stand again in their order with the same one in front, each with its changes, and nothing is said', async () => {
    await threeTabs()
    await reload()
    expect(tabNames()).toEqual(['One', 'Two*', 'Three'])
    expect(labels()).toContain('Two’s own')
    expect(useDoc.getState().dirty).toBe(true)
    expect(labels(keptOf('One').doc)).toContain('One\'s own')
    expect(keptOf('One').dirty).toBe(true)
    expect(keptOf('Three').dirty).toBe(false)
    expect(toasts.messages()).toEqual([])
  })

  it('are pinned again as they were, first on the strip, by one field of the row that the browser keeps of the open tabs and by no other key of its memory', async () => {
    await threeTabs()
    const keysBefore = Object.keys(localStorage).sort()
    useDocTabs.setState({ strip: withPin(useDocTabs.getState().strip, keyOf('Three'), true) })
    await settled()
    expect(JSON.parse(localStorage.getItem(ROW) ?? '{}').pinned).toEqual([useDocTabs.getState().kept[keyOf('Three')].doc.id])
    expect(Object.keys(localStorage).sort()).toEqual(keysBefore)
    await reload()
    expect(tabNames()).toEqual(['Three', 'One', 'Two*'])
    expect(useDocTabs.getState().strip.tabs.map((tab) => tab.pinned === true)).toEqual([true, false, false])
    useDocTabs.setState({ strip: withPin(useDocTabs.getState().strip, keyOf('Three'), false) })
    await settled()
    expect('pinned' in JSON.parse(localStorage.getItem(ROW) ?? '{}')).toBe(false)
    await reload()
    expect(useDocTabs.getState().strip.tabs.some((tab) => tab.pinned)).toBe(false)
  })

  it('come to the front as any tab does, without the Undo steps the page alone held, and their copy leaves the list', async () => {
    await threeTabs()
    await reload()
    expect(keptOf('One').past).toEqual([])
    await bringToFront(keyOf('One'))
    expect(tabNames()).toEqual(['One*', 'Two', 'Three'])
    expect(labels()).toContain('One\'s own')
    expect(useDoc.getState().dirty).toBe(true)
    expect(recentDiagrams().map((entry) => entry.name)).not.toContain('One')
  })

  it('stand again after a second reload as well, and after a switch between them', async () => {
    await threeTabs()
    await reload()
    await bringToFront(keyOf('Three'))
    await reload()
    expect(tabNames()).toEqual(['One', 'Two', 'Three*'])
  })

  it('stand again when they are more than the list of recent diagrams has places: every changed tab with its changes', async () => {
    const names = Array.from({ length: MAX_TABS }, (_, n) => `Tab ${n + 1}`)
    for (const name of names) openChanged(name)
    await reload()
    expect(tabNames()).toEqual([...names.slice(0, -1), `${names.at(-1)}*`])
    for (const name of names.slice(0, -1)) expect(labels(keptOf(name).doc), name).toContain(`${name}'s own`)
    expect(toasts.messages()).toEqual([])
  })

  it('leave out a tab whose diagram this browser no longer has, and one sentence says so', async () => {
    await threeTabs()
    await settled()
    forgetRecent(keptOf('One').doc.id)
    await reload()
    expect(tabNames()).toEqual(['Two*', 'Three'])
    expect(toasts.messages()).toEqual([notOpenAgain(['browser'], ['One'])])
  })

  it('are remembered each with the name of its diagram, in this browser’s storage, so that a tab that is not open again is said by its name', async () => {
    await threeTabs()
    await settled()
    const names = { [keptOf('One').doc.id]: 'One', [useDoc.getState().doc.id]: 'Two', [keptOf('Three').doc.id]: 'Three' }
    expect(JSON.parse(localStorage.getItem(ROW)!)).toMatchObject({ names })
    expect(JSON.parse(sessionStorage.getItem(ROW)!)).toMatchObject({ names })
    forgetRecent(keptOf('One').doc.id)
    forgetRecent(keptOf('Three').doc.id)
    await reload()
    expect(tabNames()).toEqual(['Two*'])
    expect(toasts.messages()).toEqual(['“One”, “Three” are not open again: this browser no longer has them.'])
  })

  it.each([
    ['no names, as a row that was written before the names were kept', undefined],
    ['a name that is no text', { toString: 'One' }],
  ])('say how many tabs are not open again, as before the names were kept, where the browser’s row holds %s', async (_what, name) => {
    await threeTabs()
    await settled()
    const one = keptOf('One').doc.id
    const row = JSON.parse(localStorage.getItem(ROW)!) as Record<string, unknown>
    const held = JSON.stringify({ ...row, names: name && { [one]: name } })
    localStorage.setItem(ROW, held)
    sessionStorage.setItem(ROW, held)
    forgetRecent(one)
    await reload()
    expect(tabNames()).toEqual(['Two*', 'Three'])
    expect(toasts.messages()).toEqual([notOpenAgain(['browser'])])
  })

  it('leave out a tab whose copy cannot be read, which stays a row of the recent diagrams', async () => {
    await threeTabs()
    await settled()
    const one = storedRecent().find((entry) => entry.name === 'One')!
    localStorage.setItem(one.key, '{"not": "a diagram"')
    await reload()
    expect(tabNames()).toEqual(['Two*', 'Three'])
    expect(toasts.messages()).toEqual([notOpenAgain(['browser'], ['One'])])
    expect(recentDiagrams().map((entry) => entry.name)).toContain('One')
  })

  it('say nothing of an empty tab, which no browser keeps: it is not remembered', async () => {
    openChanged('One')
    landNext('tab')
    startNewDocument()
    await bringToFront(keyOf('One'))
    expect(tabNames()).toEqual(['One*', 'Untitled diagram'])
    await reload()
    expect(tabNames()).toEqual(['One*'])
    expect(toasts.messages()).toEqual([])
  })

  it('never read a tab of a workspace diagram from the copy this browser holds of it: where the workspace does not answer it is left out, and one sentence says so', async () => {
    const shared = open(diagram('Shared'))
    noteWorkspaceDiagram(shared.id, shared.name, 'shared-place', () => undefined)
    landNext('tab')
    open(diagram('Mine'))
    keepRecent(shared, false)
    expect(tabNames()).toEqual(['Shared', 'Mine*'])
    expect(keptOf('Shared').workspace).toBe('shared-place')
    await reload()
    await arrived()
    expect(tabNames()).toEqual(['Mine*'])
    expect(toasts.messages()).toEqual([notOpenAgain(['unanswered'], ['Shared'])])
  })

  it('are this browser tab’s own where another window wrote its tabs later, and the browser’s in a window opened anew', async () => {
    await threeTabs()
    await settled()
    const others = JSON.stringify({ drawings: [keptOf('Three').doc.id, useDoc.getState().doc.id], front: useDoc.getState().doc.id })
    localStorage.setItem(ROW, others)
    await reload()
    expect(tabNames()).toEqual(['One', 'Two*', 'Three'])
    // A window opened anew has no tabs of its own to come back to: it begins with what the browser was told last.
    await settled()
    localStorage.setItem(ROW, others)
    sessionStorage.removeItem(ROW)
    await reload()
    expect(tabNames()).toEqual(['Three', 'Two*'])
  })

  it('are neither read nor written by a session that keeps nothing: an example from a link', async () => {
    await threeTabs()
    await settled()
    const written = localStorage.getItem(ROW)
    await reload('?sample=tiny')
    expect(tabNames()).toEqual(['Tiny example*'])
    expect(localStorage.getItem(ROW)).toBe(written)
  })
})

interface Workspace {
  /** The workspace's diagrams, by the ids it knows them by. */
  holds: Map<string, ArchDocument>
  /** Every address that was asked for, in order. */
  asked: string[]
  /** From here on an answer to a question for a diagram waits until `through` names it. */
  holdBack: () => void
  /** Lets the answer through that waits for the tabs' own question (`'tabs'`) or for the link's (`'link'`) for the diagram `id`. */
  through: (who: 'tabs' | 'link', id: string) => Promise<void>
  /** From here on no server answers. */
  stop: () => void
}

/** A server behind the page, with a workspace that holds a diagram for each name, by the name in small letters. */
function workspaceOf(...names: string[]): Workspace {
  const holds = new Map(names.map((name) => [name.toLowerCase(), diagram(name)]))
  const asked: string[] = []
  const waiting = new Map<string, () => void>()
  let holdsBack = false
  let answers = true
  const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
  const mark = document.createElement('meta')
  mark.name = 'superglass-server'
  document.head.append(mark)
  vi.stubGlobal(
    'EventSource',
    class {
      static readonly CLOSED = 2
      readyState = 1
      addEventListener(): void {}
      close(): void {}
    },
  )
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    asked.push(path)
    if (!answers) throw new TypeError('Failed to fetch')
    if (path === '/api/health') return answer({ name: 'arch3d' })
    const id = /^\/api\/diagrams\/([^/]+)$/.exec(path)?.[1]
    if (id === undefined || (init?.method ?? 'GET') !== 'GET') return answer({ revision: 2 })
    // Both questions come with a signal, so the two are told by who asks: the tabs' own question is asked by
    // `readDiagram` of src/remote/sync.ts, which stands in the stack of this call; the link's is not.
    const who = (new Error().stack ?? '').includes('readDiagram') ? 'tabs' : 'link'
    if (holdsBack) await new Promise<void>((through) => waiting.set(`${who}:${id}`, through))
    const held = holds.get(id)
    return held ? answer({ document: JSON.parse(serializeDocument(held)) as unknown, revision: 1 }) : answer({ error: 'Not here.' }, 404)
  })
  return {
    holds,
    asked,
    holdBack: () => {
      holdsBack = true
    },
    through: async (who, id) => {
      const through = waiting.get(`${who}:${id}`)
      if (!through) throw new Error(`no question of the ${who} waits for "${id}"`)
      waiting.delete(`${who}:${id}`)
      through()
      await arrived()
    },
    stop: () => {
      answers = false
    },
  }
}

describe('the tabs of workspace diagrams after a reload', () => {
  let workspace: Workspace

  /** Opens the workspace's diagram `id` in a tab of its own beside the one in front. */
  async function openBeside(id: string): Promise<void> {
    landNext('tab')
    expect(await openWorkspaceDiagram(id)).toBe(true)
    await settled()
  }

  /** The page is loaded anew at the address it has, and the link looks for the diagram the address names, as the app's start does. */
  async function reloadLinked(): Promise<void> {
    await reload(window.location.search)
    void connectToWorkspace()
    await arrived()
  }

  /** What was said of tabs that are not open again. */
  const saidOfTabs = (): string[] => toasts.messages().filter((message) => message.includes('not open again'))

  beforeEach(() => {
    workspace = workspaceOf('Plan', 'Map', 'Notes')
  })

  afterEach(() => {
    disconnectFromWorkspace()
    noteWorkspaceLeft()
    document.head.querySelector('meta[name="superglass-server"]')?.remove()
    vi.unstubAllGlobals()
  })

  it('are remembered with the id the workspace knows each by, and so is a drawing of the browser’s own that waits behind one of them', async () => {
    const mine = openChanged('Mine')
    await openBeside('plan')
    await openBeside('map')
    expect(tabNames()).toEqual(['Mine', 'Plan', 'Map*'])
    const plan = workspace.holds.get('plan')!.id
    const map = workspace.holds.get('map')!.id
    expect(JSON.parse(localStorage.getItem(ROW)!)).toMatchObject({ drawings: [mine.id, plan, map], front: map, workspace: { [plan]: 'plan', [map]: 'map' } })
  })

  it.each([
    ['plan', 'map', 'notes'],
    ['plan', 'notes', 'map'],
    ['map', 'plan', 'notes'],
    ['map', 'notes', 'plan'],
    ['notes', 'plan', 'map'],
    ['notes', 'map', 'plan'],
  ])('stand again at the places they had as the workspace answers for %s, then %s, then %s: each as the workspace has it now, and nothing is said', async (...order) => {
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    landNext('tab')
    openChanged('Mine')
    await openBeside('map')
    await openBeside('notes')
    await bringToFront(keyOf('Mine'))
    expect(tabNames()).toEqual(['Plan', 'Mine*', 'Map', 'Notes'])
    workspace.holds.set('map', { ...workspace.holds.get('map')!, name: 'Map, changed outside' })
    workspace.holdBack()
    await reload()
    await arrived()
    expect(tabNames()).toEqual(['Mine*'])
    const whole = ['Plan', 'Mine*', 'Map, changed outside', 'Notes']
    for (const id of order) {
      await workspace.through('tabs', id)
      expect(whole.filter((name) => tabNames().includes(name)), `after ${id}`).toEqual(tabNames())
    }
    expect(tabNames()).toEqual(whole)
    expect(['Plan', 'Map, changed outside', 'Notes'].map((name) => keptOf(name).workspace)).toEqual(['plan', 'map', 'notes'])
    expect(labels()).toContain('Mine\'s own')
    expect(toasts.messages()).toEqual([])
    // A press on one goes the workspace's road: it is linked again.
    const pressed = bringToFront(keyOf('Notes'))
    await arrived()
    await workspace.through('link', 'notes')
    expect(await pressed).toBe(true)
    expect(useRemote.getState().documentId).toBe('notes')
    // And a second reload finds the row whole.
    await reload()
    await arrived()
    for (const id of ['plan', 'map', 'notes']) await workspace.through('tabs', id)
    expect(tabNames()).toEqual(whole)
  })

  it.each(['the link’s opening', 'the tabs’ own answers'])('bring the one in front back once, in front and at its place, when %s come first, and the browser’s own drawing keeps its tab', async (first) => {
    openChanged('Mine')
    await openBeside('plan')
    await openBeside('map')
    await bringToFront(keyOf('Plan'))
    expect(tabNames()).toEqual(['Mine', 'Plan*', 'Map'])
    workspace.holdBack()
    await reloadLinked()
    expect(tabNames()).toEqual(['Mine*'])
    if (first === 'the link’s opening') {
      await workspace.through('link', 'plan')
      expect(tabNames()).toEqual(['Mine', 'Plan*'])
      await workspace.through('tabs', 'plan')
      await workspace.through('tabs', 'map')
    } else {
      await workspace.through('tabs', 'plan')
      await workspace.through('tabs', 'map')
      expect(tabNames()).toEqual(['Mine*', 'Plan', 'Map'])
      await workspace.through('link', 'plan')
    }
    expect(tabNames()).toEqual(['Mine', 'Plan*', 'Map'])
    expect(useRemote.getState().documentId).toBe('plan')
    expect(labels(keptOf('Mine').doc)).toContain('Mine\'s own')
    expect(saidOfTabs()).toEqual([])
  })

  it('leave no tab behind of a drawing of the browser’s own that had none: the one in front takes the tab that drawing began in', async () => {
    expect(await openWorkspaceDiagram('plan')).toBe(true)
    await openBeside('map')
    await bringToFront(keyOf('Plan'))
    expect(tabNames()).toEqual(['Plan*', 'Map'])
    workspace.holdBack()
    workspace.asked.length = 0
    await reloadLinked()
    expect(useDocTabs.getState().strip.tabs).toHaveLength(1)
    await workspace.through('tabs', 'map')
    await workspace.through('link', 'plan')
    expect(tabNames()).toEqual(['Plan*', 'Map'])
    // The one in front is the link's to bring: the tabs do not ask for it a second time.
    expect(workspace.asked.filter((path) => path === '/api/diagrams/plan')).toHaveLength(1)
    expect(saidOfTabs()).toEqual([])
  })

  it('never ask a server for a place that is not an id a workspace gives, whatever the browser’s storage holds', async () => {
    openChanged('Mine')
    await settled()
    const row = JSON.parse(localStorage.getItem(ROW)!) as { drawings: string[] }
    const forged = JSON.stringify({ ...row, drawings: [...row.drawings, 'd_other'], workspace: { d_other: '../../secret' } })
    localStorage.setItem(ROW, forged)
    sessionStorage.setItem(ROW, forged)
    workspace.asked.length = 0
    await reload()
    await arrived()
    expect(tabNames()).toEqual(['Mine*'])
    expect(workspace.asked).toEqual([])
    expect(toasts.messages()).toEqual([])
  })

  it('are left out where no server answers, and one sentence says so: nothing hangs, and nothing is asked for a second time', async () => {
    openChanged('Mine')
    await openBeside('plan')
    await openBeside('map')
    await bringToFront(keyOf('Mine'))
    workspace.stop()
    workspace.asked.length = 0
    await reload()
    await arrived()
    expect(tabNames()).toEqual(['Mine*'])
    expect(toasts.messages()).toEqual([notOpenAgain(['unanswered', 'unanswered'], ['Plan', 'Map'])])
    expect(workspace.asked).toEqual(['/api/health'])
  })

  it('leave out one that the workspace no longer has, and say it once every answer has come, in one message with a tab whose diagram this browser no longer has', async () => {
    openChanged('Gone here')
    landNext('tab')
    openChanged('Mine')
    await openBeside('plan')
    await openBeside('map')
    await bringToFront(keyOf('Mine'))
    await settled()
    forgetRecent(keptOf('Gone here').doc.id)
    workspace.holds.delete('plan')
    workspace.holdBack()
    await reload()
    await arrived()
    await workspace.through('tabs', 'map')
    expect(toasts.messages()).toEqual([])
    await workspace.through('tabs', 'plan')
    expect(tabNames()).toEqual(['Mine*', 'Map'])
    expect(toasts.messages()).toEqual([notOpenAgain(['browser', 'workspace'], ['Gone here', 'Plan'])])
  })

  it('name the diagrams that are not open again in the order their tabs had, whichever answer came first', async () => {
    openChanged('Mine')
    await openBeside('plan')
    await openBeside('map')
    await bringToFront(keyOf('Mine'))
    await settled()
    workspace.holds.delete('plan')
    workspace.holds.delete('map')
    workspace.holdBack()
    await reload()
    await arrived()
    await workspace.through('tabs', 'map')
    await workspace.through('tabs', 'plan')
    expect(toasts.messages()).toEqual(['“Plan”, “Map” are not open again: the workspace no longer has them.'])
  })

  it('are asked for a few at a time where a hundred tabs are open: none waits for its turn on the time that its request has, and all of them stand again', async () => {
    const names = Array.from({ length: MAX_TABS - 1 }, (_, at) => `Sheet-${at + 1}`)
    workspace.stop()
    workspace = workspaceOf(...names)
    openChanged('Mine')
    let { strip, kept } = useDocTabs.getState()
    for (const name of names) {
      const doc = workspace.holds.get(name.toLowerCase())!
      strip = withTabAt(strip, doc.id, strip.tabs.length)
      kept = { ...kept, [strip.tabs.at(-1)!.key]: keptAsRead(doc, { dirty: false, workspace: name.toLowerCase(), picturesUnder: null }) }
    }
    useDocTabs.setState({ strip, kept })
    workspace.holdBack()
    await reload()
    await arrived()
    const askedFor = (): number => workspace.asked.filter((path) => path.startsWith('/api/diagrams/sheet-')).length
    let waitingAtOnce = askedFor()
    expect(waitingAtOnce).toBeGreaterThan(1)
    for (const [answered, name] of names.entries()) {
      waitingAtOnce = Math.max(waitingAtOnce, askedFor() - answered)
      await workspace.through('tabs', name.toLowerCase())
    }
    // A browser sends six requests to one server at a time, and the streams of the page are two of them.
    expect(waitingAtOnce).toBeLessThanOrEqual(4)
    expect(tabNames()).toEqual(['Mine*', ...names])
    expect(toasts.messages()).toEqual([])
  })
})

describe('a hundred tabs', () => {
  afterEach(() => vi.restoreAllMocks())

  /** What the browser's storage holds, in letters, besides what lies under `but`. */
  const taken = (but?: string): number => Object.entries(storageContents()).reduce((sum, [key, value]) => (key === but ? sum : sum + key.length + value.length), 0)

  /** Diagrams of the person's own, "Plan 1" and on, each changed and in a tab: those numbered `from` to `to`. */
  function changed(to: number, from = 1): string[] {
    const names = Array.from({ length: to - from + 1 }, (_, at) => `Plan ${from + at}`)
    for (const name of names) openChanged(name)
    return names
  }

  const onPageOnly = (names: string[]): string[] => names.filter((name) => keptOf(name) && ofKept(keptOf(name)).mark === 'pageOnly')

  it('that were changed stand again after a reload, each with its change', async () => {
    const names = changed(MAX_TABS)
    expect(useDocTabs.getState().strip.tabs).toHaveLength(MAX_TABS)
    expect(onPageOnly(names)).toEqual([])
    await reload()
    expect(tabNames()).toEqual([...names.slice(0, -1), `Plan ${MAX_TABS}*`])
    for (const name of names.slice(0, -1)) expect(Object.values(keptOf(name).doc.nodes).map((node) => node.label)).toContain(`${name}'s own`)
    expect(toasts.messages()).toEqual([])
  })

  it('that the browser has no room for: each that is kept by the page alone wears the warning and is named in the message, none loses its change while the page is open, and after a reload every tab that is not there is counted', async () => {
    changed(1)
    await settled()
    const room = taken() * 12
    // The row of the tabs lies in the store of the page’s own browser tab as well, which has room of its own.
    fillStorage((key, value) => key !== ROW && taken(key) + key.length + value.length > room)
    const names = ['Plan 1', ...changed(MAX_TABS, 2)]
    const alone = onPageOnly(names)
    expect(alone.length).toBeGreaterThan(MAX_TABS / 2)
    expect(alone.length).toBeLessThan(MAX_TABS)
    for (const name of names.slice(0, -1)) expect(Object.values(keptOf(name).doc.nodes).map((node) => node.label)).toContain(`${name}'s own`)
    // One message, said anew with each: the newest three by name, and how many more.
    const last = alone.slice(-3).reverse().map((name) => `"${name}"`).join(', ')
    expect(toasts.messages().at(-1)).toContain(`has no room left to keep ${last} and ${alone.length - 3} more once this window is closed: to keep them, open each`)
    await reload()
    // Those that had room stand again; every other is counted. The one that was in front is the browser's own question before the page goes.
    expect(tabNames().slice(0, -1)).toEqual(names.slice(0, -1).filter((name) => !alone.includes(name)))
    const [first, second, third] = alone
    expect(toasts.messages()).toEqual([notOpenAgain(alone.map(() => 'browser'), alone)])
    expect(toasts.messages()[0]).toContain(`“${first}”, “${second}”, “${third}” and ${alone.length - 3} more are not open again`)
  })
})
