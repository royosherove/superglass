// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileCommands } from '../commands/defs/file'
import { commandHint, forgetCommandMeta, splitDefs } from '../commands/meta'
import { clearRecentCommands, noteRecentCommand, recentCommandIds } from '../commands/palette/recent'
import { pickScenario } from '../factory/runStore'
import { createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { useRemote } from '../remote/status'
import { connectToWorkspace, disconnectFromWorkspace } from '../remote/sync'
import { useDoc } from '../store/docStore'
import { storedElsewhere } from '../store/doorTestkit'
import { useUI } from '../store/uiStore'
import { freshTabs, useDocTabs } from '../ui/docTabs/store'
import { saveToWorkspace } from '../ui/agent/workspace'
import { forgetWelcomeDecision, WELCOME_KEY, welcomeDue } from '../ui/factory/welcomeOnce'
import { KEPT_KEY as PATTERNS_KEY } from '../ui/patterns/kept'
import { BASIC_SHAPES } from '../ui/rail/families'
import { forgetLastUsed, lastUsed, rememberUse } from '../ui/rail/lastUsed'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { saveDocumentToFile } from './files'
import { initPersistence, openFromText, recentDiagrams, reopenPrevious, shutdownPersistence, startNewDocument, useKeeping } from './index'
import { wouldLoseWork } from './leaving'
import { inPractice, leavePracticePage, PRACTICE_NAME, practiceAsked, putPractice } from './practice'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, browserKey, FILE_KEY, RECENT_KEY, recentKey, TAB_KEY, VIEW_KEY } from './storage'
import {
  askedOnLeaving,
  autosaved,
  catchDownloads,
  diagram,
  edit,
  fakeSamples,
  hidePage,
  labels,
  leavePage,
  openDocument,
  otherTabWrites,
  recentlyKept,
  recordToasts,
  showPage,
  storedRecent,
  visit,
  watchWrites,
} from './testing/app'

/**
 * The practice session (`practice.ts`): the session a tutorial runs in. What these hold: a practice drawing can be
 * put on the stage of a practice session and of no other; nothing of the browser's is read or written while one
 * lasts; it ends as the session of an example from a link ends, with the practice drawing on no list.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** While a row says so, the door knows a key by other letters than the key is declared with. */
const door = vi.hoisted(() => ({ elsewhere: false }))
vi.mock('../store/browserMemory', async (original) =>
  (await import('../store/doorTestkit')).doorHearingElsewhere(await original<typeof import('../store/browserMemory')>(), () => door.elsewhere),
)

/** What a key of the app begins with as it is declared, and under the first other word that is read. */
const WRITTEN = TECH.browserPrefix.written
const OTHER = TECH.browserPrefix.read.find((prefix) => prefix !== WRITTEN) ?? WRITTEN

/** The key under which a browser of the other word holds a key of the app. */
const underOther = (key: string): string => `${OTHER}${key.slice(WRITTEN.length)}`

/** The browser's own three functions, taken before any session could lay its own over them. */
const browsers = {
  getItem: Storage.prototype.getItem,
  setItem: Storage.prototype.setItem,
  removeItem: Storage.prototype.removeItem,
}

/**
 * Every key of `localStorage` and of `sessionStorage` as the BROWSER holds it, read with the browser's own
 * function, but the tutorials' own (`superglass.tutorials`, `superglass.tutorial.*`), which a tutorial is meant to change.
 */
function browserHolds(): Record<string, string | null> {
  const all: Record<string, string | null> = {}
  for (const [name, storage] of [
    ['local', localStorage],
    ['tab', sessionStorage],
  ] as const) {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key === null || key === 'superglass.tutorials' || key.startsWith('superglass.tutorial.')) continue
      all[`${name}: ${key}`] = browsers.getItem.call(storage, key)
    }
  }
  return all
}

/** What the browser itself holds under a key of `localStorage`. */
function inBrowser(key: string): string | null {
  return browsers.getItem.call(localStorage, key)
}

/** The own parts of the keys under which persistence keeps the diagrams for the browser. */
const DIAGRAM_PARTS = ['autosave', 'recent', 'previous', 'tab', 'view', 'file']

/** What the browser remembers beside the diagrams persistence keeps for it: every switch, to the byte. */
function switchesHeld(): Record<string, string | null> {
  return Object.fromEntries(Object.entries(browserHolds()).filter(([name]) => !DIAGRAM_PARTS.some((part) => name.includes(`: ${WRITTEN}${part}.`))))
}

/** Another tab writes a key: straight into the browser, as that tab's own page would. */
function otherTabSets(key: string, value: string): void {
  browsers.setItem.call(localStorage, key, value)
}

let toasts: ReturnType<typeof recordToasts>
/** The switches of the UI store as they were, put back after each test. */
let switches: Pick<ReturnType<typeof useUI.getState>, 'appMode' | 'factoryView' | 'dock' | 'waits' | 'theme'>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  // The kit's page lives on: a page begins with one tab.
  useDocTabs.setState(freshTabs())
  toasts = recordToasts()
  const { appMode, factoryView, dock, waits, theme } = useUI.getState()
  switches = { appMode, factoryView, dock, waits, theme }
})

afterEach(() => {
  door.elsewhere = false
  disconnectFromWorkspace()
  shutdownPersistence()
  // The kit's page stands for many: what a page that was a practice session answers from goes with it.
  leavePracticePage()
  toasts.stop()
  useUI.setState(switches)
  forgetWelcomeDecision()
  document.querySelector('meta[name="superglass-server"]')?.remove()
  vi.unstubAllGlobals()
  Object.defineProperty(navigator, 'webdriver', { value: undefined, configurable: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const pause = () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

/** A practice drawing as a tutorial builds one: two shapes and a connector, with an id of its own each time. */
function practiceDrawing(name = 'Practice: first steps'): ArchDocument {
  return diagram(name)
}

/** Opens the page at an address, as a new page load does. */
function open(search: string): void {
  visit(search)
  initPersistence()
}

/** A reload of the page at the address it has. (The kit's page lives on, so what a new page starts without is ended by hand.) */
function reload(search: string): void {
  leavePage()
  shutdownPersistence()
  open(search)
}

/** Another tab autosaves `doc`: the text goes into the slot, then the facts about it, and this tab hears of both. */
function otherTabSaves(doc: ArchDocument, revision: string): string {
  const text = serializeDocument(doc, { compact: true })
  otherTabWrites(AUTOSAVE_KEY, text)
  otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: doc.id, rev: revision }))
  return text
}

function withShape(doc: ArchDocument, label: string): ArchDocument {
  const node = createNode({ layerId: doc.layers[0].id, label, x: 200, z: 200 })
  return { ...doc, nodes: { ...doc.nodes, [node.id]: node } }
}

/**
 * A browser as a person left it: "My factory" with unsaved changes in the slot, and two recent diagrams, made by
 * the app itself in an ordinary session. Answers with the text of the slot.
 */
function aPersonsBrowser(): string {
  fakeSamples.state = 'missing'
  initPersistence()
  openFromText(serializeDocument(diagram('First drawing')))
  openFromText(serializeDocument(diagram('Second drawing')))
  edit('A change of mine')
  openFromText(serializeDocument(diagram('My factory')))
  edit('My own shape')
  pause()
  leavePage()
  shutdownPersistence()
  fakeSamples.state = 'ok'
  toasts.clear()
  expect(storedRecent().map((entry) => entry.name)).toEqual(['Second drawing', 'First drawing'])
  expect(autosaved()!.name).toBe('My factory')
  return localStorage.getItem(AUTOSAVE_KEY)!
}

/* ------------------------------------------------------------------------- P1 */

describe('what the address asks to practise (P1)', () => {
  it('answers the value of ?tutorial=, trimmed and 40 characters at the most', () => {
    visit('?tutorial=first-steps')
    expect(practiceAsked()).toBe('first-steps')
    visit('?tutorial=%20%20drawing%20&task=3')
    expect(practiceAsked()).toBe('drawing')
    visit(`?tutorial=${'x'.repeat(39)}%20yz`)
    expect(practiceAsked()).toBe('x'.repeat(39))
    visit(`?tutorial=${'y'.repeat(70)}`)
    expect(practiceAsked()).toBe('y'.repeat(40))
    // Persistence knows no tutorial's name: anything that is not empty and not "offer" is asked for.
    visit('?tutorial=anything')
    expect(practiceAsked()).toBe('anything')
    visit('?sample=tiny&tutorial=x&mode=3d')
    expect(practiceAsked()).toBe('x')
  })

  it('answers null with no ?tutorial=, an empty one, "offer", and whenever the address names a workspace diagram', () => {
    for (const search of ['', '?sample=tiny', '?tutorial=', '?tutorial=%20%20', '?tutorial=offer', '?tutorial=%20offer%20', '?tutorial=x&doc=y', '?doc=y&tutorial=x', '?tutorial=x&doc=']) {
      visit(search)
      expect(practiceAsked(), search).toBeNull()
    }
  })

  it('does nothing as it is loaded: the three functions of storage are the browser\'s own and no session lasts', () => {
    expect(Storage.prototype.getItem).toBe(browsers.getItem)
    expect(Storage.prototype.setItem).toBe(browsers.setItem)
    expect(Storage.prototype.removeItem).toBe(browsers.removeItem)
    expect(inPractice()).toBe(false)
  })

  it('does nothing as it is loaded, at an address that asks for a practice session: no storage is touched and no listener is added', async () => {
    visit('?tutorial=first-steps')
    localStorage.setItem('superglass.interface', 'basic')
    vi.resetModules()
    // Everything it imports is loaded first, so that only its own lines run under the watch.
    await Promise.all([
      import('../model/defaults'),
      import('../store/uiStore'),
      import('./autosave'),
      import('./documents'),
      import('./openFile'),
      import('./recent'),
      import('./replace'),
      import('./status'),
      import('./storage'),
    ])
    const watched = [
      vi.spyOn(Storage.prototype, 'getItem'),
      vi.spyOn(Storage.prototype, 'setItem'),
      vi.spyOn(Storage.prototype, 'removeItem'),
      vi.spyOn(window, 'addEventListener'),
      vi.spyOn(document, 'addEventListener'),
      vi.spyOn(window.history, 'replaceState'),
    ]
    const fresh = await import('./practice')
    for (const spy of watched) expect(spy).not.toHaveBeenCalled()
    expect(fresh.inPractice()).toBe(false)
    expect(fresh.putPractice(practiceDrawing())).toBe(false)
    // Asked, it reads the address; loaded, it had not.
    expect(fresh.practiceAsked()).toBe('first-steps')
    expect(window.location.search).toBe('?tutorial=first-steps')
  })
})

describe('a page opened with ?tutorial= is a practice session (P1)', () => {
  it('starts on a blank diagram named "Practice drawing", whatever the browser holds and before ?sample=', () => {
    aPersonsBrowser()
    const mode = useUI.getState().viewMode
    open('?tutorial=first-steps&sample=tiny')

    expect(inPractice()).toBe(true)
    expect(openDocument().name).toBe('Practice drawing')
    expect(openDocument().name).toBe(PRACTICE_NAME)
    expect(openDocument().nodes).toEqual({})
    expect(openDocument().layers).toHaveLength(1)
    expect(useDoc.getState()).toMatchObject({ dirty: false, past: [], future: [] })
    expect(useKeeping.getState()).toMatchObject({ browserCopy: 'practice', restored: false, firstRunSample: null, fileName: null })
    // A session that keeps nothing: the person's recent diagrams are not its to list, and no view is put back.
    expect(recentDiagrams()).toEqual([])
    expect(useUI.getState().viewMode).toBe(mode)
    expect(toasts.all).toEqual([])
    expect(window.location.search).toBe('?tutorial=first-steps&sample=tiny')
  })

  it('goes with the interface it is started in, as File, New does: paper under the light theme', () => {
    useUI.setState({ theme: 'light' })
    open('?tutorial=first-steps')
    const light = openDocument().settings.background
    shutdownPersistence()
    useUI.setState({ theme: 'dark' })
    open('?tutorial=first-steps')
    expect(openDocument().settings.background).not.toBe(light)
  })

  it('"offer", an example from a link and a workspace address are no practice session', () => {
    aPersonsBrowser()
    open('?tutorial=offer')
    expect(inPractice()).toBe(false)
    expect(openDocument().name).toBe('My factory')
    expect(useKeeping.getState()).toMatchObject({ browserCopy: 'kept', restored: true })
    shutdownPersistence()

    open('?sample=tiny')
    expect(inPractice()).toBe(false)
    expect(openDocument().name).toBe('Tiny example')
    // An example from a link is what it was, word for word.
    expect(useKeeping.getState().browserCopy).toBe('example')
    shutdownPersistence()

    open('?tutorial=x&doc=y')
    expect(inPractice()).toBe(false)
    expect(openDocument().name).toBe('My factory')
    expect(useKeeping.getState().browserCopy).toBe('kept')
  })
})

/* ------------------------------------------------------------------------- P3 */

describe('putPractice (P3)', () => {
  it('REFUSES in every session that is not a practice session: false, and the store holds the very same objects', () => {
    const tried: string[] = []
    /** Asks `putPractice` here and holds that nothing at all moved. */
    const refused = (where: string): void => {
      tried.push(where)
      const before = useDoc.getState()
      const { doc, past, future, dirty } = before
      const keeping = useKeeping.getState()
      const held = browserHolds()
      const said = toasts.all.length

      expect(putPractice(practiceDrawing()), where).toBe(false)

      const after = useDoc.getState()
      // The state object itself: nothing was set, so no listener of the store heard anything.
      expect(after, where).toBe(before)
      expect(after.doc, where).toBe(doc)
      expect(after.past, where).toBe(past)
      expect(after.future, where).toBe(future)
      expect(after.dirty, where).toBe(dirty)
      expect(useKeeping.getState(), where).toBe(keeping)
      expect(browserHolds(), where).toEqual(held)
      expect(toasts.all.length, where).toBe(said)
      expect(inPractice(), where).toBe(false)
    }

    // Before anything has started.
    refused('no session at all')

    // A person's own drawing, restored, with two undo steps, one of them taken back, and unsaved changes.
    aPersonsBrowser()
    open('')
    expect(openDocument().name).toBe('My factory')
    edit('One')
    edit('Two')
    useDoc.getState().undo()
    expect(useDoc.getState()).toMatchObject({ dirty: true })
    expect(useDoc.getState().past.length).toBe(1)
    expect(useDoc.getState().future.length).toBe(1)
    refused('a person\'s own drawing with history and unsaved changes')
    pause()
    refused('the same, once it is autosaved')
    shutdownPersistence()
    refused('after persistence was shut down')

    // A first run, which holds nothing of a person's.
    localStorage.clear()
    sessionStorage.clear()
    open('')
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
    refused('a first run')
    shutdownPersistence()

    // An example from a link: it keeps nothing either, and is still no practice session.
    open('?sample=tiny')
    edit('Scribble')
    refused('an example from a link')
    shutdownPersistence()

    // The address asks for the offer, or names a workspace diagram.
    open('?tutorial=offer')
    refused('?tutorial=offer')
    shutdownPersistence()
    open('?tutorial=x&doc=y')
    refused('?tutorial=x&doc=y')
    shutdownPersistence()

    // A practice session that has ended: another diagram was asked onto its stage.
    open('?tutorial=first-steps')
    expect(putPractice(practiceDrawing())).toBe(true)
    startNewDocument()
    edit('A person\'s work, begun in what was a practice tab')
    refused('a practice session that ended with File, New')
    shutdownPersistence()

    expect(tried).toHaveLength(9)
  })

  it('puts a practice drawing on the stage of a practice session, and the session stays what it is', () => {
    aPersonsBrowser()
    open('?tutorial=first-steps')
    const held = browserHolds()
    edit('Scribble on the blank one')

    const first = practiceDrawing()
    expect(putPractice(first)).toBe(true)
    // On the stage as a loaded document is: the very object, no history, no unsaved mark.
    expect(useDoc.getState().doc).toBe(first)
    expect(useDoc.getState()).toMatchObject({ dirty: false, past: [], future: [] })
    expect(inPractice()).toBe(true)
    expect(useKeeping.getState().browserCopy).toBe('practice')
    // Nothing was put away and nothing was said: the blank one with its scribble is on no list.
    expect(recentDiagrams()).toEqual([])
    expect(toasts.all).toEqual([])
    expect(window.location.search).toBe('?tutorial=first-steps')

    edit('A task done')
    const second = practiceDrawing('Practice: scenarios')
    expect(second.id).not.toBe(first.id)
    expect(putPractice(second)).toBe(true)
    expect(useDoc.getState().doc).toBe(second)
    expect(useDoc.getState()).toMatchObject({ dirty: false, past: [], future: [] })
    expect(inPractice()).toBe(true)
    expect(recentDiagrams()).toEqual([])
    expect(toasts.all).toEqual([])
    vi.advanceTimersByTime(60_000)
    expect(browserHolds()).toEqual(held)
  })
})

/* -------------------------------------------------------------------- P2, P4 */

describe('nothing of the browser\'s is written while it lasts, and how it ends (P2, P4)', () => {
  it('a practice session beside a person\'s work: no key of the browser changes; then File, New: their diagram goes to the recent list whole, and the practice drawing on none', () => {
    aPersonsBrowser()
    const myFactory = autosaved()!
    // What this tab remembered for itself before it became a practice tab stays as well.
    sessionStorage.setItem(TAB_KEY, 'd_what_this_tab_had')
    sessionStorage.setItem(VIEW_KEY, '{"id":"d_what_this_tab_had","mode":"3d","layer":"l_1"}')
    sessionStorage.setItem(FILE_KEY, '{"id":"d_what_this_tab_had","name":"Mine.superglass.json"}')
    const before = browserHolds()
    expect(Object.keys(before)).toHaveLength(8)

    open('?tutorial=first-steps')
    expect(browserHolds()).toEqual(before)

    // Five changes and two undos on a practice drawing.
    const first = practiceDrawing()
    expect(putPractice(first)).toBe(true)
    edit('One')
    edit('Two')
    edit('Three')
    useDoc.getState().undo()
    edit('Four')
    edit('Five')
    useDoc.getState().undo()
    vi.advanceTimersByTime(60_000)
    expect(labels()).toEqual(['API', 'Orders', 'One', 'Two', 'Four'])
    expect(browserHolds()).toEqual(before)

    // Meanwhile the person's own tab autosaves "My factory": the first of three times.
    let theirs = withShape(myFactory, 'Theirs, one')
    let slot = otherTabSaves(theirs, 'tab-b:1')
    const stage = useDoc.getState()
    // The practice tab neither says nor takes anything: the very same state, and nothing more in the browser.
    expect(useDoc.getState()).toBe(stage)
    expect(toasts.all).toEqual([])
    expect(recentDiagrams()).toEqual([])
    const withTheirs = (text: string, revision: string): Record<string, string | null> => ({
      ...before,
      [`local: ${AUTOSAVE_KEY}`]: text,
      [`local: ${AUTOSAVE_META_KEY}`]: JSON.stringify({ dirty: true, withoutPictures: false, id: myFactory.id, rev: revision }),
    })
    expect(browserHolds()).toEqual(withTheirs(slot, 'tab-b:1'))

    // A reload in the middle: the blank practice drawing again, and still nothing written.
    hidePage()
    reload('?tutorial=first-steps')
    expect(inPractice()).toBe(true)
    expect(openDocument().name).toBe('Practice drawing')
    expect(openDocument().nodes).toEqual({})
    expect(browserHolds()).toEqual(withTheirs(slot, 'tab-b:1'))

    theirs = withShape(theirs, 'Theirs, two')
    slot = otherTabSaves(theirs, 'tab-b:2')

    // A second practice drawing, changed and saved to a file.
    const second = practiceDrawing('Practice: scenarios')
    expect(putPractice(second)).toBe(true)
    edit('Six')
    useDoc.getState().markSaved()
    edit('Seven')
    vi.advanceTimersByTime(60_000)
    hidePage()
    showPage()

    theirs = withShape(theirs, 'Theirs, three')
    slot = otherTabSaves(theirs, 'tab-b:3')
    expect(toasts.all).toEqual([])
    expect(labels()).toEqual(['API', 'Orders', 'Six', 'Seven'])
    expect(browserHolds()).toEqual(withTheirs(slot, 'tab-b:3'))
    expect(useKeeping.getState().browserCopy).toBe('practice')

    // File, New in the practice tab: a session like any other from here.
    startNewDocument()
    expect(inPractice()).toBe(false)
    expect(putPractice(practiceDrawing())).toBe(false)
    expect(window.location.search).toBe('')
    expect(useKeeping.getState().browserCopy).toBe('kept')
    // Nothing is said to be kept of a practice drawing, changed as it was: it went on no list.
    expect(toasts.messages()).toEqual(['Started a new diagram.'])
    // Nothing of the person's was written over or pushed out to make room.
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBe(slot)
    expect(recentDiagrams().map((entry) => entry.name)).toEqual(['Second drawing', 'First drawing'])

    edit('An hour of work')
    const work = openDocument()
    pause()
    expect(autosaved()).toEqual(work)
    // The diagram the slot held is first among the recent diagrams, whole, as the person's own tab last wrote it.
    expect(recentDiagrams().map((entry) => entry.name)).toEqual(['My factory', 'Second drawing', 'First drawing'])
    expect(localStorage.getItem(recentKey(myFactory.id))).toBe(slot)
    expect(recentlyKept('My factory')).toEqual(theirs)
    expect(labels(recentlyKept('My factory')!)).toEqual(['API', 'Orders', 'My own shape', 'Theirs, one', 'Theirs, two', 'Theirs, three'])
    // The practice drawings are on no list, in the browser or in this tab's memory.
    const listed = [...recentDiagrams().map((entry) => entry.id), ...storedRecent().map((entry) => entry.id)]
    for (const drawing of [first, second]) {
      expect(listed).not.toContain(drawing.id)
      expect(localStorage.getItem(recentKey(drawing.id))).toBeNull()
    }
    expect(Object.keys(browserHolds()).filter((key) => key.includes(RECENT_KEY)).sort()).toEqual(
      [RECENT_KEY, recentKey(myFactory.id), ...storedRecent().slice(1).map((entry) => entry.key)].map((key) => `local: ${key}`).sort(),
    )
    expect(toasts.matching(/had to make way|other version|changed somewhere else/)).toEqual([])
  })

  it('ends the same way when another part of the app puts a diagram in the store (the examples browser)', () => {
    const mine = aPersonsBrowser()
    open('?tutorial=first-steps&task=4')
    const drawing = practiceDrawing()
    putPractice(drawing)
    edit('A task done')

    useDoc.getState().setDocument(diagram('Another example'))
    expect(inPractice()).toBe(false)
    expect(putPractice(practiceDrawing())).toBe(false)
    expect(openDocument().name).toBe('Another example')
    expect(window.location.search).toBe('')
    expect(useKeeping.getState().browserCopy).toBe('kept')
    // The page goes on answering its switches from its own map, for its life.
    expect(Storage.prototype.setItem).not.toBe(browsers.setItem)
    // Nothing is said: no "The diagram you were working on is kept" of a practice drawing.
    expect(toasts.all).toEqual([])
    expect(recentDiagrams().map((entry) => entry.name)).toEqual(['Second drawing', 'First drawing'])

    pause()
    expect(autosaved()!.name).toBe('Another example')
    expect(localStorage.getItem(recentKey(JSON.parse(mine).id))).toBe(mine)
    expect(recentDiagrams().map((entry) => entry.name)).toEqual(['My factory', 'Second drawing', 'First drawing'])
    expect(localStorage.getItem(recentKey(drawing.id))).toBeNull()
  })

  it('no session lasts over a drawing that is not its own: whoever listened to the document BEFORE persistence did hears of an example with the session over already', () => {
    otherTabSets('superglass.interface', 'basic')
    // A store that listens to the document since its module loaded, so it is told of a change before persistence is.
    const heard: Array<{ name: string; inPractice: boolean; put: boolean | null; reads: string | null }> = []
    const stopListening = useDoc.subscribe((state, before) => {
      if (state.doc.id === before.doc.id) return
      const example = state.doc.name === 'Another example'
      heard.push({
        name: state.doc.name,
        inPractice: inPractice(),
        put: example ? putPractice(practiceDrawing('Too late')) : null,
        reads: localStorage.getItem('superglass.interface'),
      })
      localStorage.setItem('superglass.story', `written as "${state.doc.name}" arrived`)
    })
    try {
      open('?tutorial=first-steps')
      putPractice(practiceDrawing())
      // While the session lasts, also before its first drawing is on the stage: the listener is in it.
      expect(heard).toEqual([
        { name: PRACTICE_NAME, inPractice: true, put: null, reads: null },
        { name: 'Practice: first steps', inPractice: true, put: null, reads: null },
      ])
      expect(inBrowser('superglass.story')).toBeNull()

      // The examples browser puts its example in the store itself.
      const example = diagram('Another example')
      useDoc.getState().setDocument(example)
      expect(heard[2]).toEqual({ name: 'Another example', inPractice: false, put: false, reads: null })
      expect(heard).toHaveLength(3)
      expect(useDoc.getState().doc).toBe(example)
      expect(inPractice()).toBe(false)
      expect(useKeeping.getState().browserCopy).toBe('kept')
      // The switches stay the page's own for its life: what that listener wrote is not in the browser.
      expect(inBrowser('superglass.story')).toBeNull()
      expect(localStorage.getItem('superglass.story')).toBe('written as "Another example" arrived')
    } finally {
      stopListening()
    }
  })

  it('ends also where persistence sees no replacement: a drawing of another id that arrives with unsaved changes', () => {
    const mine = aPersonsBrowser()
    open('?tutorial=first-steps&task=2')
    const drawing = practiceDrawing()
    putPractice(drawing)
    edit('A task done')
    const before = browserHolds()

    // Not what "another diagram was loaded" looks like to the watcher (it has unsaved changes), and still not the session's.
    const other = diagram('Not of the session')
    useDoc.setState({ doc: other, dirty: true })
    expect(inPractice()).toBe(false)
    expect(putPractice(practiceDrawing())).toBe(false)
    expect(useDoc.getState().doc).toBe(other)
    expect(window.location.search).toBe('')
    expect(useKeeping.getState().browserCopy).toBe('kept')
    expect(browserHolds()).toEqual(before)

    // A session like any other: the drawing is kept from here, and what the slot held is among the recent diagrams.
    pause()
    expect(autosaved()!.name).toBe('Not of the session')
    expect(localStorage.getItem(recentKey(JSON.parse(mine).id))).toBe(mine)
    expect(localStorage.getItem(recentKey(drawing.id))).toBeNull()
  })

  it('costs a full list of recent diagrams nothing: the practice drawing takes no place there, not even for a moment in storage', () => {
    // Five recent diagrams, each with changes that are in no file, and a sixth in the slot.
    fakeSamples.state = 'missing'
    initPersistence()
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) {
      openFromText(serializeDocument(diagram(name)))
      edit(`A change in ${name}`)
    }
    pause()
    leavePage()
    shutdownPersistence()
    fakeSamples.state = 'ok'
    toasts.clear()
    const five = storedRecent().map((entry) => entry.name)
    expect(five).toEqual(['Five', 'Four', 'Three', 'Two', 'One'])
    const before = browserHolds()

    // The kit's spy goes on before the session starts: the session lays its own functions over what it finds.
    const writes = watchWrites()
    open('?tutorial=first-steps')
    putPractice(practiceDrawing())
    edit('A task done')
    startNewDocument()

    // Not one write to the browser for it, nobody had to make way, and the five are whole.
    expect(writes(RECENT_KEY)).toBe(0)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(toasts.matching(/had to make way/)).toEqual([])
    expect(recentDiagrams().map((entry) => entry.name)).toEqual(five)
    expect(browserHolds()).toEqual(before)
  })

  it('a blank practice drawing that nobody touched leaves without a word about a previous diagram', () => {
    open('?tutorial=anything')
    startNewDocument()
    expect(toasts.messages()).toEqual(['Started a new diagram.'])
    expect(recentDiagrams()).toEqual([])
    expect(inPractice()).toBe(false)
  })

  it('a file or a text opened over a changed practice drawing says what was opened, and nothing of a diagram that is kept', () => {
    open('?tutorial=first-steps')
    const drawing = practiceDrawing()
    putPractice(drawing)
    edit('A task done')
    openFromText(serializeDocument(diagram('Checkout')))
    expect(toasts.messages()).toEqual(['Opened "Checkout".'])
    expect(inPractice()).toBe(false)
    expect(recentDiagrams()).toEqual([])
    pause()
    expect(localStorage.getItem(recentKey(drawing.id))).toBeNull()
    expect(localStorage.getItem(RECENT_KEY)).toBeNull()
  })

  it('from then on every diagram is put away as always: the next one that leaves is among the recent diagrams', () => {
    open('?tutorial=first-steps')
    putPractice(practiceDrawing())
    edit('A task done')
    startNewDocument()
    edit('A person\'s work, begun in what was a practice tab')
    const work = openDocument()
    startNewDocument()
    expect(recentDiagrams().map((entry) => [entry.name, entry.unsaved])).toEqual([['Untitled diagram', true]])
    expect(recentlyKept('Untitled diagram')).toEqual(work)
    // It has changes, so it keeps its tab beside the new one: where it is kept is not said.
    expect(toasts.messages()).toEqual(['Started a new diagram.', 'Started a new diagram.'])
  })
})

/* ------------------------------------------------------------------------- P5 */

describe('it says what it is, and asks nothing (P5)', () => {
  it('says nothing at the first change, where an example from a link says its sentence', () => {
    open('?tutorial=first-steps')
    edit('First change')
    putPractice(practiceDrawing())
    edit('Another')
    vi.advanceTimersByTime(60_000)
    expect(toasts.all).toEqual([])
    shutdownPersistence()

    // The example from a link still says what it said, word for word.
    open('?sample=tiny')
    edit('First change')
    expect(toasts.messages()).toEqual([
      'Changes to this example are not kept in the browser, because it was opened from a link. Save it to a file to keep them.',
    ])
  })

  it('never has the browser ask before the page is left, whatever was changed: a practice drawing is nobody\'s work', () => {
    open('?tutorial=first-steps')
    putPractice(practiceDrawing())
    edit('A change that is in no file')
    expect(useDoc.getState().dirty).toBe(true)
    expect(askedOnLeaving()).toBe(false)
    expect(wouldLoseWork(true, 'practice')).toBe(false)
    shutdownPersistence()

    // An example from a link with a change in no file: the browser asks, as it did.
    open('?sample=tiny')
    edit('A change that is in no file')
    expect(askedOnLeaving()).toBe(true)
    expect(wouldLoseWork(true, 'example')).toBe(true)
  })

  it('is saved to a file as an example is, and the browser holds what it held', async () => {
    aPersonsBrowser()
    sessionStorage.setItem(FILE_KEY, '{"id":"d_what_this_tab_had","name":"Mine.superglass.json"}')
    const before = browserHolds()
    const downloads = catchDownloads()
    open('?tutorial=first-steps')
    putPractice(practiceDrawing('Practice: first steps'))
    edit('Worth keeping')

    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads.map((download) => download.name)).toEqual(['Practice first steps.superglass.json'])
    expect(await downloads[0].text()).toContain('Worth keeping')
    expect(useDoc.getState().dirty).toBe(false)
    expect(useKeeping.getState()).toMatchObject({ browserCopy: 'practice', fileName: 'Practice first steps.superglass.json' })
    expect(inPractice()).toBe(true)
    expect(browserHolds()).toEqual(before)

    // The next practice drawing is not in that file.
    putPractice(practiceDrawing('Practice: scenarios'))
    expect(useKeeping.getState().fileName).toBeNull()
    expect(browserHolds()).toEqual(before)
  })
})

/* ------------------------------------------------------------------------- P6 */

describe('the welcome card takes a practice session for an example (P6)', () => {
  it('is not shown and not remembered as shown, in a browser that holds a diagram and has not seen the card', () => {
    aPersonsBrowser()
    open('?tutorial=first-steps')
    forgetWelcomeDecision()
    expect(welcomeDue()).toBe(false)
    expect(inBrowser(WELCOME_KEY)).toBeNull()
    shutdownPersistence()

    // The same browser opened on its own diagram: the card is due, as it was.
    open('')
    forgetWelcomeDecision()
    expect(welcomeDue()).toBe(true)
  })
})

/* ------------------------------------------------------------------------- P7 */

describe('the switches this browser remembers are neither read nor changed (P7)', () => {
  /** A browser that remembers Basic, Story with its dock open, the signs off, a scenario in hand and a recent command. */
  function rememberedSwitches(): void {
    localStorage.setItem('superglass.interface', 'basic')
    localStorage.setItem('superglass.factoryView', 'story')
    localStorage.setItem('superglass.dock.2', '{"story":{"open":true,"height":300}}')
    localStorage.setItem('superglass.waits', 'off')
    localStorage.setItem('superglass.scenarios', '{"d_mine":"s_told"}')
    localStorage.setItem('superglass.palette.recent', '["view.fit"]')
    localStorage.setItem('superglass.story', '{"speed":2}')
    localStorage.setItem('superglass.theme', 'dark')
  }

  it('a session that changes every switch: no key of the browser differs, and the session reads back what it wrote', () => {
    aPersonsBrowser()
    rememberedSwitches()
    const before = browserHolds()
    open('?tutorial=first-steps')
    const drawing = practiceDrawing()
    putPractice(drawing)
    expect(Storage.prototype.getItem).not.toBe(browsers.getItem)
    expect(Storage.prototype.setItem).not.toBe(browsers.setItem)
    expect(Storage.prototype.removeItem).not.toBe(browsers.removeItem)

    // What the browser holds reads as not there: the session starts as a browser that remembers nothing.
    for (const key of ['superglass.interface', 'superglass.factoryView', 'superglass.dock.2', 'superglass.waits', 'superglass.scenarios', 'superglass.palette.recent', 'superglass.story']) {
      expect(localStorage.getItem(key), key).toBeNull()
      expect(inBrowser(key), key).not.toBeNull()
    }

    // The interface and the view through their setters, a dock, the signs, the scenario in hand, a recent command.
    const ui = useUI.getState()
    ui.setAppMode(ui.appMode === 'basic' ? 'factory' : 'basic')
    ui.setFactoryView(ui.factoryView === 'simulate' ? 'observe' : 'simulate')
    const view = useUI.getState().factoryView
    ui.setDock({ open: !useUI.getState().dock[view].open, height: 333 })
    ui.setWaits(!ui.waits)
    pickScenario('s_practice')
    noteRecentCommand('edit.undo')
    localStorage.removeItem('superglass.story')
    localStorage.setItem('superglass.bottleneck', '{"signs":true}')
    vi.advanceTimersByTime(60_000)

    expect(browserHolds()).toEqual(before)
    // And the session reads back what it wrote.
    expect(localStorage.getItem('superglass.interface')).toBe(useUI.getState().appMode)
    expect(localStorage.getItem('superglass.factoryView')).toBe(view)
    expect(JSON.parse(localStorage.getItem('superglass.dock.2')!)).toEqual({ [view]: { open: useUI.getState().dock[view].open, height: 333 } })
    expect(localStorage.getItem('superglass.waits')).toBe(useUI.getState().waits ? 'on' : 'off')
    expect(JSON.parse(localStorage.getItem('superglass.scenarios')!)).toEqual({ [drawing.id]: 's_practice' })
    expect(recentCommandIds()[0]).toBe('edit.undo')
    expect(JSON.parse(localStorage.getItem('superglass.palette.recent')!)[0]).toBe('edit.undo')
    expect(localStorage.getItem('superglass.story')).toBeNull()
    expect(localStorage.getItem('superglass.bottleneck')).toBe('{"signs":true}')

    // A reload in the middle starts the session's map empty again.
    reload('?tutorial=first-steps')
    for (const key of ['superglass.interface', 'superglass.factoryView', 'superglass.dock.2', 'superglass.waits', 'superglass.scenarios', 'superglass.palette.recent', 'superglass.bottleneck']) {
      expect(localStorage.getItem(key), key).toBeNull()
    }
    expect(browserHolds()).toEqual(before)
  })

  it('a practice session answers for its own keys by the door\'s answer, and removes nothing of the browser\'s', () => {
    // The browser holds a key of the session's own kind under the letters by which this door knows it, and under
    // the letters that the key is declared with, which are nobody's to this door.
    const own = storedElsewhere(PATTERNS_KEY)
    localStorage.setItem(own, 'a person\'s')
    localStorage.setItem(PATTERNS_KEY, 'nobody\'s')
    door.elsewhere = true
    open('?tutorial=first-steps')
    putPractice(practiceDrawing())

    expect(localStorage.getItem(own)).toBeNull()
    localStorage.setItem(own, 'the session\'s')
    expect(localStorage.getItem(own)).toBe('the session\'s')
    localStorage.removeItem(own)
    expect(localStorage.getItem(own)).toBeNull()
    expect(inBrowser(own)).toBe('a person\'s')
    // What the door does not call the app's goes through to the browser.
    expect(localStorage.getItem(PATTERNS_KEY)).toBe('nobody\'s')

    // The tab's one key is the session's by the door's answer too.
    const file = storedElsewhere(FILE_KEY)
    sessionStorage.setItem(file, 'the session\'s')
    expect(sessionStorage.getItem(file)).toBe('the session\'s')
    expect(browsers.getItem.call(sessionStorage, file)).toBeNull()
  })

  it('a practice session answers for a key of the word in use: in a browser of the word that is not written its own key stays in its map, and a key that goes through is written under that word', () => {
    // The browser holds a key of the session's own kind under the other word, and no key of the word that is written.
    const own = underOther(PATTERNS_KEY)
    localStorage.setItem(own, 'a person\'s')
    open('?tutorial=first-steps')
    putPractice(practiceDrawing())

    expect(localStorage.getItem(own)).toBeNull()
    localStorage.setItem(own, 'the session\'s')
    expect(localStorage.getItem(own)).toBe('the session\'s')
    expect(inBrowser(own)).toBe('a person\'s')

    // The theme goes through to the browser, by its setter: under the word that the browser is on.
    useUI.getState().setTheme('light')
    expect(inBrowser(underOther(browserKey('theme')))).toBe('light')
    expect(inBrowser(browserKey('theme'))).toBeNull()
  })

  it('what goes through is written and read for real: the person\'s own choices, the tutorials\' key, persistence\'s keys, another site\'s keys', () => {
    rememberedSwitches()
    open('?tutorial=first-steps')
    // The theme through its setter.
    useUI.getState().setTheme('light')
    expect(inBrowser('superglass.theme')).toBe('light')
    expect(localStorage.getItem('superglass.theme')).toBe('light')

    const through = [
      'superglass.singleKeys',
      'superglass.keyboardLayout',
      'superglass.pointer',
      'superglass.scroll',
      'superglass.scrollSaid',
      'superglass.scrollPanSaid',
      'superglass.scrollWheelSaid',
      'superglass.marker',
      'superglass.textSize',
      'superglass.startEnd',
      'superglass.names',
      'superglass.offers',
      'superglass.roomLight',
      'superglass.sidePanelWidth',
      'superglass.sheetSliders',
      'superglass.liveFeedUrl',
      'superglass.agent.model',
      'superglass.agent.chats',
      'superglass.tutorials',
      'superglass.tutorial.anything',
      'superglass.factoryWelcome',
      'superglass.probe',
      AUTOSAVE_KEY,
      AUTOSAVE_META_KEY,
      RECENT_KEY,
      recentKey('d_some_diagram'),
      'superglass.previous.v1',
      'superglass.opened.v1',
      'superglass.opened.workspace.v1',
      'somebody.elses.key',
      'arch3dnot.ours',
    ]
    for (const key of through) {
      localStorage.setItem(key, `written ${key}`)
      expect(inBrowser(key), key).toBe(`written ${key}`)
      expect(localStorage.getItem(key), key).toBe(`written ${key}`)
      localStorage.removeItem(key)
      expect(inBrowser(key), key).toBeNull()
    }

    // The tab's own storage is the browser's, but the one key that says which file the tab's diagram is in.
    for (const key of ['superglass.tutorial.from', TAB_KEY, VIEW_KEY, 'superglass.interface', 'anything']) {
      sessionStorage.setItem(key, 'in the tab')
      expect(browsers.getItem.call(sessionStorage, key), key).toBe('in the tab')
      sessionStorage.removeItem(key)
      expect(browsers.getItem.call(sessionStorage, key), key).toBeNull()
    }
    sessionStorage.setItem(FILE_KEY, 'the session\'s')
    expect(browsers.getItem.call(sessionStorage, FILE_KEY)).toBeNull()
    expect(sessionStorage.getItem(FILE_KEY)).toBe('the session\'s')
  })

  it('another tab\'s write of a session\'s key meanwhile is in the browser afterwards as that tab wrote it', () => {
    rememberedSwitches()
    open('?tutorial=first-steps')
    useUI.getState().setFactoryView(useUI.getState().factoryView === 'simulate' ? 'observe' : 'simulate')
    const mine = useUI.getState().factoryView

    // The person opens another view in their own tab, and turns the signs on there.
    otherTabSets('superglass.factoryView', 'bottleneck')
    otherTabSets('superglass.waits', 'on')
    // The practice tab goes on reading its own.
    expect(localStorage.getItem('superglass.factoryView')).toBe(mine)
    useUI.getState().setWaits(!useUI.getState().waits)
    useUI.getState().setAppMode(useUI.getState().appMode === 'basic' ? 'factory' : 'basic')

    // However the practice tab goes away: closed (its page is gone), or ended.
    leavePage()
    expect(inBrowser('superglass.factoryView')).toBe('bottleneck')
    expect(inBrowser('superglass.waits')).toBe('on')
    expect(inBrowser('superglass.interface')).toBe('basic')
    expect(inBrowser('superglass.dock.2')).toBe('{"story":{"open":true,"height":300}}')
    shutdownPersistence()
    // Ended, the tab still reads its own; the page that is loaded next reads the browser's.
    expect(localStorage.getItem('superglass.factoryView')).toBe(mine)
    leavePracticePage()
    expect(localStorage.getItem('superglass.factoryView')).toBe('bottleneck')
    expect(localStorage.getItem('superglass.waits')).toBe('on')
    expect(localStorage.getItem('superglass.interface')).toBe('basic')
  })

  it('after the session has ended the tab keeps its switches to itself for the page\'s life: every switch turned, File, New, ONE switch turned, and the browser remembers what it did, to the byte', () => {
    aPersonsBrowser()
    rememberedSwitches()
    // What a person's own page left there by using the app: a command from the palette, a shape from the rail.
    initPersistence()
    clearRecentCommands()
    noteRecentCommand('view.fit')
    noteRecentCommand('view.zoomIn')
    forgetLastUsed()
    rememberUse(BASIC_SHAPES, 'diamond')
    leavePage()
    shutdownPersistence()
    const before = switchesHeld()
    expect(before['local: superglass.palette.recent']).toBe('["view.zoomIn","view.fit"]')
    expect(before['local: superglass.railLastUsed']).toBe(`{"${BASIC_SHAPES}":"diamond"}`)

    open('?tutorial=first-steps')
    putPractice(practiceDrawing())
    // The rail and the palette begin as in a browser that remembers nothing, though they read before the session began.
    expect(lastUsed()).toEqual({})
    expect(recentCommandIds()).toEqual([])
    expect(switchesHeld()).toEqual(before)

    // Every switch turned in the session.
    const ui = useUI.getState()
    ui.setAppMode(ui.appMode === 'basic' ? 'factory' : 'basic')
    ui.setFactoryView('simulate')
    ui.setDock({ open: !useUI.getState().dock.simulate.open, height: 333 })
    ui.setWaits(!ui.waits)
    pickScenario('s_practice')
    noteRecentCommand('edit.undo')
    rememberUse(BASIC_SHAPES, 'ellipse')
    localStorage.setItem('superglass.story', '{"closeIn":false,"dim":true}')
    expect(switchesHeld()).toEqual(before)

    // File, New in the practice tab: the session is over, and the person works on there.
    startNewDocument()
    expect(inPractice()).toBe(false)
    expect(putPractice(practiceDrawing())).toBe(false)
    expect(window.location.search).toBe('')
    expect(Storage.prototype.getItem).not.toBe(browsers.getItem)
    expect(Storage.prototype.setItem).not.toBe(browsers.setItem)
    expect(Storage.prototype.removeItem).not.toBe(browsers.removeItem)

    // ONE switch of each kind turned now. Each store writes its WHOLE key, with what the session left it for the rest.
    useUI.getState().setFactoryView('observe')
    useUI.getState().setDock({ open: !useUI.getState().dock.observe.open })
    useUI.getState().setWaits(!useUI.getState().waits)
    noteRecentCommand('edit.redo')
    rememberUse(BASIC_SHAPES, 'roundedBox')
    localStorage.setItem('superglass.story', '{"closeIn":false,"dim":false}')
    edit('A shape of my own')
    pause()
    // The diagram is kept as any, and of the switches the browser remembers what it did, to the byte.
    expect(autosaved()!.nodes).not.toEqual({})
    expect(switchesHeld()).toEqual(before)
    // The tab reads back its own.
    expect(localStorage.getItem('superglass.factoryView')).toBe('observe')
    expect(recentCommandIds()[0]).toBe('edit.redo')
    // A choice of the person's own goes through, as it did all along.
    useUI.getState().setTheme('light')
    expect(inBrowser('superglass.theme')).toBe('light')

    // The page loaded again is a page like any other: it reads what the browser remembers, and a switch
    // changed there is written for real.
    reload('')
    expect(Storage.prototype.getItem).toBe(browsers.getItem)
    expect(Storage.prototype.setItem).toBe(browsers.setItem)
    expect(Storage.prototype.removeItem).toBe(browsers.removeItem)
    expect(localStorage.getItem('superglass.interface')).toBe('basic')
    expect(localStorage.getItem('superglass.story')).toBe('{"speed":2}')
    useUI.getState().setWaits(true)
    useUI.getState().setWaits(false)
    expect(inBrowser('superglass.waits')).toBe('off')
    useUI.getState().setWaits(true)
    expect(inBrowser('superglass.waits')).toBe('on')
  })

  it('is laid over whatever stands on the three functions as it starts, and gives exactly that back', () => {
    // The kit's own spy, put there before the session starts.
    const writes = watchWrites()
    const spied = Storage.prototype.setItem
    open('?tutorial=first-steps')
    expect(Storage.prototype.setItem).not.toBe(spied)
    useUI.getState().setWaits(!useUI.getState().waits)
    useUI.getState().setTheme(useUI.getState().theme === 'light' ? 'dark' : 'light')
    // A session's key never reaches the browser's function; a key that goes through does.
    expect(writes('superglass.waits')).toBe(0)
    expect(writes('superglass.theme')).toBe(1)
    // It stays for the page's life, and goes with the page.
    shutdownPersistence()
    expect(Storage.prototype.setItem).not.toBe(spied)
    leavePracticePage()
    expect(Storage.prototype.setItem).toBe(spied)
  })

  it('answers nothing where storage is not this page\'s own: a call on another object is the browser\'s to refuse', () => {
    open('?tutorial=first-steps')
    expect(() => Storage.prototype.getItem.call({}, 'superglass.interface')).toThrow()
    expect(() => Storage.prototype.setItem.call({}, 'superglass.interface', 'basic')).toThrow()
  })
})

/* ------------------------------------------------------------------------- P8 */

describe('with the local server (P8)', () => {
  /**
   * A stand-in for the Superglass server that holds one diagram, "checkout", takes a new one as "saved-here", and
   * lists every request made of it.
   */
  function fakeServer(doc: ArchDocument): { asked: string[]; streams: number; created: string | null } {
    const server = { asked: [] as string[], streams: 0, created: null as string | null }
    const answer = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status })
    class Stream {
      static readonly CLOSED = 2
      readyState = 1
      constructor() {
        server.streams += 1
      }
      addEventListener(): void {}
      close(): void {
        this.readyState = 2
      }
    }
    vi.stubGlobal('EventSource', Stream)
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input)
      const method = init?.method ?? 'GET'
      server.asked.push(`${method} ${path}`)
      if (path === '/api/health') return answer({ name: 'arch3d' })
      if (path === '/api/diagrams/checkout' && method === 'GET') return answer({ document: JSON.parse(serializeDocument(doc)) as unknown, revision: 1 })
      if (path === '/api/diagrams/checkout' && method === 'PUT') return answer({ revision: 2 })
      if (path === '/api/diagrams/checkout/ui') return answer({})
      // A diagram that lives only in the browser is given a file: what "Save to the workspace and continue" asks.
      if (path === '/api/diagrams' && method === 'POST') {
        server.created = String(init?.body)
        return answer({ id: 'saved-here' }, 201)
      }
      if (path === '/api/diagrams/saved-here' && method === 'GET' && server.created !== null) return answer({ document: JSON.parse(server.created) as unknown, revision: 1 })
      if (path === '/api/diagrams/saved-here' && method === 'PUT') return answer({ revision: 2 })
      if (path === '/api/diagrams/saved-here/ui') return answer({})
      return answer({ error: 'Not here.' }, 404)
    })
    // The page is served by the Superglass server, which marks it so.
    const mark = document.createElement('meta')
    mark.name = 'superglass-server'
    document.head.append(mark)
    return server
  }

  it('a practice session links nothing: it saves nothing to the workspace, reports no view and listens for no change', async () => {
    const checkout = diagram('Checkout')
    const server = fakeServer(checkout)
    open('?tutorial=first-steps')
    await connectToWorkspace()
    // The server is found, and that is all.
    expect(server.asked).toEqual(['GET /api/health'])
    expect(useRemote.getState()).toMatchObject({ connected: true, documentId: null, state: 'idle' })

    putPractice(practiceDrawing())
    edit('A task done')
    useUI.getState().setViewMode(useUI.getState().viewMode === '3d' ? '2d' : '3d')
    useUI.getState().select({ nodeIds: [Object.keys(openDocument().nodes)[0]] })
    await vi.advanceTimersByTimeAsync(60_000)

    expect(server.asked).toEqual(['GET /api/health'])
    expect(server.streams).toBe(0)
    expect(useRemote.getState().documentId).toBeNull()
    expect(inPractice()).toBe(true)
  })

  it('ends when the person links the tab themselves: the chat\'s "Save to the workspace and continue"', async () => {
    localStorage.setItem('superglass.waits', 'on')
    const server = fakeServer(diagram('Checkout'))
    open('?tutorial=first-steps&task=3')
    await connectToWorkspace()
    const drawing = practiceDrawing()
    putPractice(drawing)
    edit('A task done')
    useUI.getState().setWaits(false)
    expect(inBrowser('superglass.waits')).toBe('on')
    expect(server.asked).toEqual(['GET /api/health'])

    // What the button runs (src/ui/agent/workspace.ts): the drawing on the stage is given a file in the
    // workspace and this tab is linked to it.
    expect(await saveToWorkspace()).toBe('saved-here')

    expect(server.created).toContain('A task done')
    expect(useRemote.getState().documentId).toBe('saved-here')
    expect(inPractice()).toBe(false)
    expect(putPractice(practiceDrawing())).toBe(false)
    expect(useKeeping.getState().browserCopy).not.toBe('practice')
    expect(window.location.search).toBe('?doc=saved-here')
    // The drawing stays on the stage: it is the workspace's diagram now, and no longer a practice drawing.
    expect(openDocument().id).toBe(drawing.id)
    expect(labels()).toContain('A task done')
    expect(recentDiagrams()).toEqual([])
    // The tab keeps its switches to itself for the page's life: one changed now is not the browser's.
    expect(Storage.prototype.setItem).not.toBe(browsers.setItem)
    useUI.getState().setWaits(true)
    useUI.getState().setWaits(false)
    expect(inBrowser('superglass.waits')).toBe('on')
    // The page that is loaded next writes it for real.
    leavePracticePage()
    expect(Storage.prototype.setItem).toBe(browsers.setItem)
    useUI.getState().setWaits(true)
    useUI.getState().setWaits(false)
    expect(inBrowser('superglass.waits')).toBe('off')
  })

  it('ends with shutdownPersistence, and says no longer that it is a practice drawing', () => {
    open('?tutorial=first-steps&task=2')
    const drawing = practiceDrawing()
    putPractice(drawing)
    const stage = useDoc.getState()
    shutdownPersistence()
    expect(inPractice()).toBe(false)
    expect(putPractice(practiceDrawing())).toBe(false)
    expect(useKeeping.getState().browserCopy).toBe('kept')
    expect(window.location.search).toBe('')
    // The drawing on the stage stays where it is.
    expect(useDoc.getState()).toBe(stage)
  })
})

/* ------------------------------------------ the second check: one diagram in two tabs, and the palette's row */

/** This page as the person's own: "My factory" with three changes of theirs, kept in the browser. Answers with the slot's text. */
function myOwnPage(): string {
  open('')
  openFromText(serializeDocument(diagram('My factory')))
  edit('Mine one')
  edit('Mine two')
  edit('Mine three')
  pause()
  toasts.clear()
  return inBrowser(AUTOSAVE_KEY)!
}

describe('a person\'s own page keeps its undo history when the tutorial\'s tab reopens their diagram (the second check)', () => {
  it('what the tutorial\'s tab does: after File, New and "Reopen previous diagram" there, it writes the person\'s diagram back to the slot byte for byte', () => {
    const mine = aPersonsBrowser()
    const mineId = autosaved()!.id
    open('?tutorial=first-steps')
    edit('Tried in practice')
    startNewDocument()
    pause()
    // P4 to the letter: what the slot held is first among the recent diagrams, and the slot is this tab's.
    expect(recentDiagrams()[0].name).toBe('My factory')
    expect(inBrowser(AUTOSAVE_KEY)).not.toBe(mine)
    // The practice drawing is on no list, so "Reopen previous diagram" there brings the person's own diagram.
    reopenPrevious()
    expect(openDocument().id).toBe(mineId)
    expect(toasts.messages()).toContain('Reopened "My factory".')
    pause()
    // What the person's own page is told of: its very text, as another tab's newer version.
    expect(inBrowser(AUTOSAVE_KEY)).toBe(mine)
    expect(JSON.parse(inBrowser(AUTOSAVE_META_KEY)!)).toMatchObject({ id: mineId, dirty: true })
  })

  it('a tab that is told of the very diagram it has takes nothing over: the store holds the same objects, and Mod+Z takes the last change back', () => {
    const text = myOwnPage()
    const before = useDoc.getState()
    const listed = recentDiagrams()
    expect(before.past).toHaveLength(3)
    expect(text).toBe(serializeDocument(before.doc, { compact: true }))

    // The tutorial's tab reopened this diagram and wrote it back unchanged (the test above).
    otherTabWrites(AUTOSAVE_KEY, text)
    otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: before.doc.id, rev: 'tab-tutorial:2' }))
    expect(useDoc.getState()).toBe(before)
    expect(useDoc.getState().past).toBe(before.past)
    expect(toasts.messages()).toEqual([])

    useDoc.getState().undo()
    expect(labels()).not.toContain('Mine three')
    expect(useDoc.getState().past).toHaveLength(2)
    pause()
    // This tab's next write is the newer version of what that tab wrote, as between any two tabs: nothing is
    // "also changed somewhere else", and no second version is listed.
    expect(inBrowser(AUTOSAVE_KEY)).toBe(serializeDocument(openDocument(), { compact: true }))
    expect(toasts.messages()).toEqual([])
    expect(recentDiagrams()).toEqual(listed)
  })

  it('only the unsaved mark follows what that tab says of the very same diagram', () => {
    const text = myOwnPage()
    const before = useDoc.getState()
    expect(before.dirty).toBe(true)
    otherTabWrites(AUTOSAVE_KEY, text)
    otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: false, withoutPictures: false, id: before.doc.id, rev: 'tab-tutorial:3' }))
    const after = useDoc.getState()
    expect(after.doc).toBe(before.doc)
    expect(after.past).toBe(before.past)
    expect(after.future).toBe(before.future)
    expect(after.dirty).toBe(false)
  })

  it('a version that differs in one character is taken over as always', () => {
    myOwnPage()
    const before = useDoc.getState()
    otherTabSaves({ ...before.doc, name: `${before.doc.name}.` }, 'tab-other:1')
    const after = useDoc.getState()
    expect(after.doc.name).toBe('My factory.')
    expect(labels()).toEqual(labels(before.doc))
    expect(after.past).toEqual([])
    expect(after.future).toEqual([])
    expect(after.dirty).toBe(true)
  })
})

describe('the palette\'s row "New diagram" says what is so (P5)', () => {
  it('"This practice drawing is not kept" while a practice session lasts, and what it always said in every other session', () => {
    const ids = splitDefs(fileCommands()).map((command) => command.id)
    try {
      open('')
      expect(commandHint('file.new')).toBe('The open one is kept and can be reopened')

      reload('?tutorial=first-steps')
      expect(inPractice()).toBe(true)
      expect(commandHint('file.new')).toBe('This practice drawing is not kept')
      // The session ends by P4: the diagram on the stage now is one that is kept.
      startNewDocument()
      expect(inPractice()).toBe(false)
      expect(commandHint('file.new')).toBe('The open one is kept and can be reopened')

      reload('?sample=tiny')
      expect(commandHint('file.new')).toBe('The open one is kept and can be reopened')
    } finally {
      forgetCommandMeta(ids)
    }
  })
})
