// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findingsListedAgain } from '../factory/advice'
import { readFactory } from '../factory/engine'
import { BACKGROUNDS, createDocument, DEFAULT_SETTINGS } from '../model/defaults'
import { DocumentError, parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { bakery, savedWithOldKey } from '../testing/olderFileOfAgents'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { countsListedAgain } from './documents'
import {
  blankDiagramBackground,
  canReopenPrevious,
  downloadSetAside,
  forgetRecent,
  hasRepairs,
  hasSetAside,
  initPersistence,
  openFromText,
  openRecent,
  PREVIOUS_KEY,
  recentDiagrams,
  reopenPrevious,
  repairList,
  setAsideKind,
  shutdownPersistence,
  startNewDocument,
  useKeeping,
} from './index'
import { keepRecentText, RECENT_LIMIT } from './recent'
import { BACKUP_KEY, PREVIOUS_META_KEY, RECENT_KEY } from './storage'
import {
  catchDownloads,
  diagram,
  edit,
  fakeSamples,
  fillStorage,
  labels,
  leavePage,
  openDocument,
  recordToasts,
  showPage,
  latestKept,
  recentlyKept,
  storageContents,
  storedRecent,
  visit,
} from './testing/app'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  // What a tab remembers for itself: the diagram it has open and where it was looking.
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  // Every test starts as a first visit does: the "Welcome example" open, nothing stored.
  initPersistence()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

/** The most recent of the recent diagrams in browser storage (the one Reopen previous brings back), or null. */
const keptInStorage = latestKept

const KEPT = 'The previous one is kept: File, Reopen previous.'

describe('openFromText', () => {
  it('opens the diagram and says which', () => {
    const payments = diagram('Payments')
    openFromText(serializeDocument(payments))
    expect(openDocument()).toEqual(payments)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().past).toEqual([])
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Opened "Payments".', tone: 'success' })])
  })

  it('repairs a hand-made, broken file and says how much was repaired', () => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    openFromText(`{
      "format": "superglass",
      "version": 1,
      "id": "d_hand",
      "name": "Hand made",
      "layers": [{ "id": "l_1", "name": "Main", "visible": true, "locked": false, "color": "#5b8cff" }],
      "groundLayerId": "l_1",
      "nodes": {
        "web": { "id": "web", "layerId": "l_1", "kind": "trapezoid", "label": "Web", "position": { "x": 0, "z": 0 }, "lift": 0,
                 "size": { "width": 160, "depth": 80, "height": 28 }, "rotation": 0,
                 "style": { "fill": "#45b6ff", "stroke": "auto", "strokeWidth": 2, "textColor": "auto", "fontSize": 15, "bold": true, "italic": false, "opacity": 3 } },
        "db": { "id": "db", "layerId": "l_1", "kind": "cylinder", "label": "DB", "position": { "x": 300, "z": 0 }, "lift": 0,
                "size": { "width": 120, "depth": 120, "height": 90 }, "rotation": 0,
                "style": { "fill": "#3d6dff", "stroke": "auto", "strokeWidth": 2, "textColor": "auto", "fontSize": 15, "bold": true, "italic": false, "opacity": 1 } }
      },
      "edges": {
        "ok": { "id": "ok", "source": { "nodeId": "web", "side": "auto" }, "target": { "nodeId": "db", "side": "auto" }, "routing": "orthogonal", "label": "",
                "style": { "color": "auto", "width": 2.5, "dash": "solid", "arrowStart": "none", "arrowEnd": "arrow", "opacity": 1 } },
        "dangling": { "id": "dangling", "source": { "nodeId": "web", "side": "auto" }, "target": { "nodeId": "cache", "side": "auto" } }
      },
      "settings": { "background": "#0f2440", "layerSpacing": 240, "showLayerPlanes": true, "showGrid": true, "gridSize": 20, "snapToGrid": true,
                    "labelMode": "flat", "sim": { "speed": 1, "maxPackets": 400, "seed": 1, "showCounters": false } },
      "views": []
    }`)

    const doc = openDocument()
    expect(doc.name).toBe('Hand made')
    expect(doc.nodes.web.kind).toBe('roundedBox')
    expect(doc.nodes.web.style.opacity).toBe(1)
    expect(Object.keys(doc.edges)).toEqual(['ok'])
    // Counted, and the first one named: a count alone leaves the person guessing what is gone.
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message:
          'Opened "Hand made". 3 problems were repaired. The first: Shape "web": "kind" was "trapezoid", which is not allowed; used "roundedBox".',
        tone: 'info',
      }),
    ])
    // The whole list is there for the interface to show, and as text.
    expect(useKeeping.getState().repairs).toEqual({
      documentId: 'd_hand',
      label: '"Hand made"',
      repairs: 3,
      warnings: [
        'Shape "web": "kind" was "trapezoid", which is not allowed; used "roundedBox".',
        'Shape "web": "style.opacity" was 3, limited to 1.',
        'Connector "dangling" was removed: its target shape "cache" does not exist.',
      ],
    })
    expect(hasRepairs()).toBe(true)
    expect(repairList()).toBe(
      '3 problems were repaired when "Hand made" was opened:\n\n' +
        '- Shape "web": "kind" was "trapezoid", which is not allowed; used "roundedBox".\n' +
        '- Shape "web": "style.opacity" was 3, limited to 1.\n' +
        '- Connector "dangling" was removed: its target shape "cache" does not exist.\n',
    )
    // No longer what the text said, so it counts as changed.
    expect(useDoc.getState().dirty).toBe(true)
    expect(logged.mock.calls[0][0]).toBe(
      'Superglass repaired "Hand made":\n' +
        '- Shape "web": "kind" was "trapezoid", which is not allowed; used "roundedBox".\n' +
        '- Shape "web": "style.opacity" was 3, limited to 1.\n' +
        '- Connector "dangling" was removed: its target shape "cache" does not exist.',
    )
  })

  it.each([
    ['not JSON at all', 'just some text', /not valid JSON/],
    ['JSON that is not a diagram', '{"type":"excalidraw","elements":[]}', /does not carry a diagram's "format" marker/],
    ['a diagram from a newer Superglass', '{"format":"superglass","version":3}', /saved by a newer version/],
    ['nothing', '', /it is empty/],
  ])('throws a readable error for %s, and leaves the open diagram as it was', (_what, text, message) => {
    edit('Unsaved work')
    const before = useDoc.getState()
    expect(() => openFromText(text)).toThrow(DocumentError)
    expect(() => openFromText(text)).toThrow(message)
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(useDoc.getState().past).toBe(before.past)
    expect(useDoc.getState().dirty).toBe(true)
    expect(toasts.all).toEqual([])
    expect(localStorage.getItem(PREVIOUS_KEY)).toBeNull()
  })

  it('keeps the diagram it replaces, and mentions it when that one had unsaved changes', () => {
    edit('Unsaved work')
    const mine = openDocument()
    openFromText(serializeDocument(diagram('Payments')))
    expect(keptInStorage()).toEqual(mine)
    expect(toasts.messages()).toEqual(['Opened "Payments". The diagram you were working on is kept: File, Reopen previous.'])
  })

  it('keeps a replaced diagram without mentioning it when nothing in it was unsaved', () => {
    const welcome = openDocument()
    openFromText(serializeDocument(diagram('Payments')))
    expect(keptInStorage()).toEqual(welcome)
    expect(toasts.messages()).toEqual(['Opened "Payments".'])
  })
})

describe('startNewDocument', () => {
  it('opens a blank diagram, keeps the one that was open, and says where to find it', () => {
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()

    expect(openDocument().nodes).toEqual({})
    expect(openDocument().name).toBe('Untitled diagram')
    expect(openDocument().id).not.toBe(mine.id)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().past).toEqual([])
    expect(keptInStorage()).toEqual(mine)
    expect(canReopenPrevious()).toBe(true)
    expect(toasts.all).toEqual([expect.objectContaining({ message: `Started a new diagram. ${KEPT}`, tone: 'info' })])
  })

  it('keeps an untouched diagram too', () => {
    const welcome = openDocument()
    startNewDocument()
    expect(keptInStorage()).toEqual(welcome)
    expect(toasts.messages()).toEqual([`Started a new diagram. ${KEPT}`])
  })

  it('starts on the background that goes with the interface: paper in the light theme, the blueprint in the dark one', () => {
    const [blueprint] = BACKGROUNDS
    const paper = BACKGROUNDS.find((preset) => preset.id === 'paper')!
    expect(blueprint.id).toBe('blueprint')
    const theme = useUI.getState().theme
    try {
      useUI.setState({ theme: 'light' })
      startNewDocument()
      expect(openDocument().settings.background).toBe(paper.color)
      // It is a setting of the diagram from then on: written to the file, and read back as it was written.
      expect(parseDocument(serializeDocument(openDocument())).doc.settings.background).toBe(paper.color)
      // What a document that does not say gets (the CLI, the API, an old file) is not touched.
      expect(DEFAULT_SETTINGS.background).toBe(blueprint.color)
      expect(createDocument().settings.background).toBe(blueprint.color)

      useUI.setState({ theme: 'dark' })
      // Switching the theme changes the interface, not the diagram.
      expect(openDocument().settings.background).toBe(paper.color)
      startNewDocument()
      expect(openDocument().settings.background).toBe(blueprint.color)
    } finally {
      useUI.setState({ theme })
    }
  })

  it('tells whoever pictures a blank diagram beforehand which background it will start on (the checker\'s finding)', () => {
    const paper = BACKGROUNDS.find((preset) => preset.id === 'paper')!
    expect(blankDiagramBackground('light')).toBe(paper.color)
    expect(blankDiagramBackground('dark')).toBe(BACKGROUNDS[0].color)
    const theme = useUI.getState().theme
    try {
      // The very rule a new diagram goes by, in either theme.
      for (const chosen of ['light', 'dark'] as const) {
        useUI.setState({ theme: chosen })
        startNewDocument()
        expect(openDocument().settings.background).toBe(blankDiagramBackground(chosen))
      }
    } finally {
      useUI.setState({ theme })
    }
  })

  it('goes to the Build view of the AI factory interface, whichever view and interface were open', () => {
    const { appMode, factoryView } = useUI.getState()
    try {
      for (const view of ['story', 'simulate', 'observe', 'build'] as const) {
        for (const mode of ['factory', 'basic'] as const) {
          useUI.setState({ appMode: mode, factoryView: view })
          startNewDocument()
          expect(useUI.getState().factoryView).toBe('build')
          // A new diagram is no reason to change the interface a person chose.
          expect(useUI.getState().appMode).toBe(mode)
        }
      }
      // It is the view this browser remembers from then on.
      useUI.setState({ factoryView: 'observe' })
      startNewDocument()
      expect(localStorage.getItem('superglass.factoryView')).toBe('build')
    } finally {
      useUI.setState({ appMode, factoryView })
    }
  })

  it('is the only way of opening a diagram that changes the view: a file, pasted text and a recent diagram leave it', () => {
    const { factoryView } = useUI.getState()
    try {
      useUI.setState({ factoryView: 'simulate' })
      edit('An hour of work')
      openFromText(serializeDocument(diagram('From text')))
      expect(useUI.getState().factoryView).toBe('simulate')
      reopenPrevious()
      expect(useUI.getState().factoryView).toBe('simulate')
      const [recent] = recentDiagrams()
      openRecent(recent.id)
      expect(useUI.getState().factoryView).toBe('simulate')
    } finally {
      useUI.setState({ factoryView })
    }
  })

  it('does not let a blank diagram push the kept one out: New, twice by accident', () => {
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()
    startNewDocument()
    startNewDocument()
    expect(keptInStorage()).toEqual(mine)
    expect(toasts.messages()).toEqual([`Started a new diagram. ${KEPT}`, 'Started a new diagram.', 'Started a new diagram.'])
  })

  it('claims nothing when there was nothing to keep', () => {
    // A visit that starts on a blank diagram: no example to open.
    shutdownPersistence()
    fakeSamples.state = 'missing'
    initPersistence()
    expect(openDocument().nodes).toEqual({})
    startNewDocument()
    expect(localStorage.getItem(PREVIOUS_KEY)).toBeNull()
    expect(canReopenPrevious()).toBe(false)
    expect(toasts.messages()).toEqual(['Started a new diagram.'])
  })

  it('is honest about a copy that could not be put in storage, and says what keeps it before anything is lost', () => {
    edit('An hour of work')
    const mine = openDocument()
    fillStorage((key) => key.startsWith(`${RECENT_KEY}.`))
    startNewDocument()
    expect(storedRecent()).toEqual([])
    expect(toasts.messages()).toEqual([
      `This browser has no room left to keep "${mine.name}" once this window is closed: to keep it, open it (File, Recent diagrams) and save it to a file.`,
      'Started a new diagram. The previous one is kept until this tab is closed: File, Reopen previous.',
    ])
    expect(recentDiagrams()).toEqual([expect.objectContaining({ id: mine.id, unsaved: true, where: 'here' })])
    // And for as long as the tab is open, it is there.
    expect(canReopenPrevious()).toBe(true)
    reopenPrevious()
    expect(openDocument()).toEqual(mine)
  })
})

describe('reopenPrevious', () => {
  it('brings back the diagram that was open before New', () => {
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()
    toasts.clear()

    reopenPrevious()
    expect(openDocument()).toEqual(mine)
    expect(useDoc.getState().past).toEqual([])
    // It exists nowhere but in the browser.
    expect(useDoc.getState().dirty).toBe(true)
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Reopened "Welcome example".', tone: 'success' })])
    // The blank diagram it replaced was not worth keeping, and the old copy must not linger to overwrite newer work.
    expect(canReopenPrevious()).toBe(false)
    expect(localStorage.getItem(PREVIOUS_KEY)).toBeNull()
  })

  it('swaps the two diagrams, so doing it again goes back', () => {
    edit('Mine')
    const mine = openDocument()
    openFromText(serializeDocument(diagram('Payments')))
    edit('Added to payments')
    const payments = openDocument()
    toasts.clear()

    reopenPrevious()
    expect(openDocument()).toEqual(mine)
    expect(keptInStorage()).toEqual(payments)
    expect(toasts.messages()).toEqual(['Reopened "Welcome example". The one you had open is kept: File, Reopen previous.'])

    reopenPrevious()
    expect(openDocument()).toEqual(payments)
    expect(keptInStorage()).toEqual(mine)

    reopenPrevious()
    expect(openDocument()).toEqual(mine)
  })

  it('still has the diagram after a reload', () => {
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    leavePage()
    shutdownPersistence()
    initPersistence()

    expect(openDocument().nodes).toEqual({})
    expect(canReopenPrevious()).toBe(true)
    reopenPrevious()
    expect(openDocument()).toEqual(mine)
  })

  it('says so when there is nothing to reopen', () => {
    expect(canReopenPrevious()).toBe(false)
    const before = openDocument()
    reopenPrevious()
    expect(openDocument()).toBe(before)
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'There is no previous diagram to reopen.', tone: 'info' })])
  })

  it('leaves everything as it is when the kept copy cannot be read', () => {
    localStorage.setItem(PREVIOUS_KEY, '{"format":"superglass","version":99}')
    shutdownPersistence()
    initPersistence()
    edit('Current work')
    const before = openDocument()

    reopenPrevious()
    expect(openDocument()).toBe(before)
    expect(localStorage.getItem(PREVIOUS_KEY)).toBe('{"format":"superglass","version":99}')
    expect(toasts.all).toHaveLength(1)
    expect(toasts.all[0].tone).toBe('error')
    expect(toasts.all[0].message).toMatch(/^"The previous diagram" could not be reopened\. This diagram was saved by a newer version/)
    // It stays on the list: it is somebody's work, and a newer Superglass can open it.
    expect(canReopenPrevious()).toBe(true)
  })

  it('sets a recent diagram that is damaged aside, where File offers it as a download, and says so (the checker\'s finding)', async () => {
    edit('An hour of work')
    startNewDocument()
    const [entry] = storedRecent()
    edit('Current work')
    const before = openDocument()

    // A copy written by a newer Superglass (another tab that has been updated) is not damaged, and is not called so.
    // It stays on the list: an updated Superglass opens it.
    localStorage.setItem(entry.key, '{"format":"superglass","version":99,"id":"x"}')
    toasts.clear()
    openRecent(entry.id)
    expect(toasts.messages()).toEqual([
      '"Welcome example" could not be reopened. This diagram was saved by a newer version of Superglass (format version 99; this one reads up to version 1). Update Superglass to open it.',
    ])
    expect(storedRecent()).toHaveLength(1)
    expect(hasSetAside()).toBe(false)

    const damaged = '{"format":"superglass","version":99,"id":"x"'
    localStorage.setItem(entry.key, damaged)
    toasts.clear()
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    openRecent(entry.id)
    expect(openDocument()).toBe(before)
    // In plain words, with the way out; what the parser made of the copy is in the console.
    expect(toasts.all).toEqual([
      expect.objectContaining({
        tone: 'error',
        message:
          '"Welcome example" could not be reopened: the copy kept in this browser is damaged, so it was set aside. ' +
          'To get it as it is: File, Download the diagram that could not be opened.',
      }),
    ])
    expect(logged.mock.calls[0][0]).toMatch(/^Superglass could not open the recent diagram "Welcome example": This is not a Superglass diagram: it is not valid JSON/)

    // Moved, exactly as it was: off the list (nothing fails on it a second time), and on offer in the File menu.
    expect(storedRecent()).toHaveLength(0)
    expect(recentDiagrams()).toEqual([])
    expect(useKeeping.getState().recent).toEqual([])
    expect(canReopenPrevious()).toBe(false)
    expect(localStorage.getItem(entry.key)).toBeNull()
    expect(localStorage.getItem(BACKUP_KEY)).toBe(damaged)
    expect(setAsideKind()).toBe('unread')
    expect(useKeeping.getState().setAside).toBe(true)
    toasts.clear()
    reopenPrevious()
    expect(toasts.messages()).toEqual(['There is no previous diagram to reopen.'])

    const downloads = catchDownloads()
    downloadSetAside()
    expect(downloads.map((download) => download.name)).toEqual(['Set-aside diagram.superglass.json'])
    expect(await downloads[0].text()).toBe(damaged)
  })

  it('does not write over a set-aside copy that is still waiting to be downloaded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    edit('An hour of work')
    startNewDocument()
    edit('Another hour')
    useDoc.getState().renameDocument('Second sketch')
    startNewDocument()
    const [second, first] = storedRecent()
    expect([first.name, second.name]).toEqual(['Welcome example', 'Second sketch'])
    localStorage.setItem(first.key, 'half of the fi')
    localStorage.setItem(second.key, 'half of the seco')

    openRecent(first.id)
    expect(localStorage.getItem(BACKUP_KEY)).toBe('half of the fi')
    toasts.clear()

    // The first one has not been downloaded: it stays where it is, the second stays listed, and the way is named.
    openRecent(second.id)
    expect(toasts.all).toEqual([
      expect.objectContaining({
        tone: 'error',
        message:
          '"Second sketch" could not be reopened: the copy kept in this browser is damaged. ' +
          'Another copy that could not be opened is waiting already: get that one first ' +
          '(File, Download the diagram that could not be opened), then reopen "Second sketch" to get this one the same way.',
      }),
    ])
    expect(localStorage.getItem(BACKUP_KEY)).toBe('half of the fi')
    expect(storedRecent().map((kept) => kept.name)).toEqual(['Second sketch'])
    expect(localStorage.getItem(second.key)).toBe('half of the seco')

    // With the first one downloaded, the second takes its place.
    const downloads = catchDownloads()
    downloadSetAside()
    expect(await downloads[0].text()).toBe('half of the fi')
    toasts.clear()
    openRecent(second.id)
    expect(toasts.messages()).toEqual([
      '"Second sketch" could not be reopened: the copy kept in this browser is damaged, so it was set aside. ' +
        'To get it as it is: File, Download the diagram that could not be opened.',
    ])
    expect(storedRecent()).toHaveLength(0)
    expect(localStorage.getItem(BACKUP_KEY)).toBe('half of the seco')
    downloadSetAside()
    expect(await downloads[1].text()).toBe('half of the seco')
  })

  it('leaves a damaged recent diagram on the list, and says only what happened, when storage will not take it a second time', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    edit('An hour of work')
    startNewDocument()
    const [entry] = storedRecent()
    localStorage.setItem(entry.key, 'half of it')
    fillStorage((key) => key === BACKUP_KEY)
    toasts.clear()

    openRecent(entry.id)
    expect(toasts.messages()).toEqual(['"Welcome example" could not be reopened: the copy kept in this browser is damaged.'])
    expect(storedRecent()).toHaveLength(1)
    expect(localStorage.getItem(entry.key)).toBe('half of it')
    expect(hasSetAside()).toBe(false)
  })

  it('repairs a kept copy that needs it', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const broken = JSON.parse(serializeDocument(diagram('Old one')))
    broken.settings.layerSpacing = 99_999
    localStorage.setItem(PREVIOUS_KEY, JSON.stringify(broken))
    shutdownPersistence()
    initPersistence()
    toasts.clear()

    reopenPrevious()
    expect(openDocument().settings.layerSpacing).toBe(2000)
    expect(toasts.messages()[0]).toBe(
      'Reopened "Old one". 1 problem was repaired: Settings: "layerSpacing" was 99999, limited to 2000. ' +
        'The one you had open is kept: File, Reopen previous.',
    )
  })

  describe('a copy of agents at work that this browser kept with the key of an older copy of the app', () => {
    /** The copy is kept as the one that was open before, and the message of the start has gone. */
    const keptWithKey = (): void => {
      localStorage.setItem(PREVIOUS_KEY, savedWithOldKey(bakery('three'), true))
      shutdownPersistence()
      initPersistence()
      toasts.clear()
    }
    const { appMode } = useUI.getState()
    beforeEach(() => useUI.setState({ appMode: 'factory' }))
    afterEach(() => useUI.setState({ appMode }))

    // The first of the two rows: nothing of this file has said how findings are counted yet.
    it('is reopened with its name alone while no part of the window counts findings', () => {
      keptWithKey()
      reopenPrevious()
      expect(toasts.messages()[0]).toBe('Reopened "Bakery line". The one you had open is kept: File, Reopen previous.')
    })

    it('says after its name how many findings about running it are listed again', () => {
      const asked = vi.fn((doc: Parameters<typeof findingsListedAgain>[0]) => findingsListedAgain(doc, readFactory(doc)))
      countsListedAgain(asked)
      keptWithKey()
      reopenPrevious()
      expect(toasts.messages()[0]).toBe(
        'Reopened "Bakery line". 3 findings about running this drawing are listed again. The one you had open is kept: File, Reopen previous.',
      )
      // As the message of an opening says it: a thing to read, not a thing done.
      expect(toasts.all[0]).toMatchObject({ tone: 'info' })
      expect(asked).toHaveBeenCalledTimes(1)
    })
  })
})

describe('the recent diagrams do not give up unsaved work', () => {
  /** What the list holds, most recent first, as `name` or `name*` for a diagram with unsaved changes. */
  const listed = () => recentDiagrams().map((entry) => `${entry.name}${entry.unsaved ? '*' : ''}`)
  const look = (name: string) => useDoc.getState().setDocument(diagram(name))

  it('one stray edit in an example does not cost the unsaved diagram (the review finding)', () => {
    // My own work, never saved.
    startNewDocument()
    edit('MY OWN WORK')
    const mine = openDocument()
    // An example, nudged by accident (any change at all marks it unsaved)…
    look('Delivery workflow')
    edit('stray')
    const nudged = openDocument()
    // …and then another example.
    look('AI software factory')

    expect(listed()).toEqual(['Delivery workflow*', 'Untitled diagram*', 'Welcome example'])
    expect(recentlyKept('Untitled diagram')).toEqual(mine)
    expect(recentlyKept('Delivery workflow')).toEqual(nudged)
    // Each time the person was told the truth: the diagram they were working on was kept, and it was.
    expect(toasts.matching(/^The diagram you were working on is kept: File, Reopen previous\.$/)).toHaveLength(2)

    // Reopen previous brings back the latest; the one before it is one more step away, and still whole.
    reopenPrevious()
    expect(openDocument()).toEqual(nudged)
    openRecent(mine.id)
    expect(openDocument()).toEqual(mine)
    expect(labels()).toContain('MY OWN WORK')
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('New, a box, New again: the first diagram is still there', () => {
    edit('A')
    const first = openDocument()
    startNewDocument()
    edit('one box')
    startNewDocument()
    expect(listed()).toEqual(['Untitled diagram*', 'Welcome example*'])
    expect(recentlyKept('Welcome example')).toEqual(first)
  })

  it('looking at examples in a row keeps them too, and the unsaved diagram with them', () => {
    edit('An hour of work')
    const mine = openDocument()
    look('Example one')
    look('Example two')
    look('Example three')

    expect(listed()).toEqual(['Example two', 'Example one', 'Welcome example*'])
    expect(recentlyKept('Welcome example')).toEqual(mine)
    // Said once, when it happened; the untouched examples that followed had nothing to announce.
    expect(toasts.messages()).toEqual(['The diagram you were working on is kept: File, Reopen previous.'])
    openRecent(mine.id)
    expect(openDocument()).toEqual(mine)
    // The swap still works: the example that was open takes a place on the list.
    expect(keptInStorage()!.name).toBe('Example three')
  })

  it('holds five diagrams; the ones that can be had again go first, oldest first', () => {
    edit('An hour of work')
    const mine = openDocument()
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']) look(name)

    // Seven went by; six were put away. The oldest untouched one made way, the unsaved diagram did not.
    expect(listed()).toEqual(['Six', 'Five', 'Four', 'Three', 'Welcome example*'])
    expect(recentlyKept('Welcome example')).toEqual(mine)
    expect(RECENT_LIMIT).toBe(5)
    // Nothing of the ones that went is left in storage.
    expect(Object.keys(storageContents()).filter((key) => key.startsWith(`${RECENT_KEY}.`))).toHaveLength(5)
    expect(toasts.matching(/make way/)).toEqual([])
  })

  it('never drops an unsaved diagram: the list grows, and nothing is said', () => {
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) {
      edit(`Work in ${name}`)
      look(name)
    }
    // Six unsaved diagrams were put away and the list has five places: it grows, the oldest stays, and nothing is said.
    expect(listed()).toEqual(['Five*', 'Four*', 'Three*', 'Two*', 'One*', 'Welcome example*'])
    expect(toasts.matching(/make way|gone|no room/)).toEqual([])
  })

  it('never lets a diagram that can be had again push out work that was never saved', () => {
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) {
      edit(`Work in ${name}`)
      look(name)
    }
    const five = listed()
    expect(five).toEqual(['Four*', 'Three*', 'Two*', 'One*', 'Welcome example*'])
    toasts.clear()
    // Browsing on: the example on the stage was only looked at, and the examples have it at any time.
    look('Six')
    look('Seven')

    expect(listed()).toEqual(five)
    expect(toasts.matching(/make way/)).toEqual([])
  })

  it('replaces the copy of the same diagram, and no other', () => {
    edit('First edit')
    const id = openDocument().id
    startNewDocument()
    reopenPrevious()
    edit('Second edit')
    const later = openDocument()
    look('Example one')

    expect(recentDiagrams().filter((entry) => entry.id === id)).toHaveLength(1)
    expect(recentlyKept('Welcome example')).toEqual(later)
  })

  it('does not let a copy that can be had again replace unsaved work on the same diagram', () => {
    edit('Unsaved edit')
    const edited = openDocument()
    const fromFile = serializeDocument(diagram('Payments'))
    openFromText(fromFile)
    edit('Work on the file')
    const worked = openDocument()
    // The same file again, untouched this time, and then on to something else.
    openFromText(fromFile)
    startNewDocument()

    expect(recentlyKept('Payments')).toEqual(worked)
    expect(recentlyKept('Welcome example')).toEqual(edited)
  })

  it('keeps both when two versions of one diagram have unsaved changes: its file opened again, a stray key (the checker\'s finding)', () => {
    // A diagram from a file, then an hour of work that was never saved.
    const fromFile = serializeDocument(diagram('Payments'))
    openFromText(fromFile)
    edit('AN HOUR OF WORK')
    const worked = openDocument()
    // The same file again (a slip, or a look at what was saved), one stray key in it, and on to something else.
    openFromText(fromFile)
    edit('Stray')
    const stray = openDocument()
    expect(stray.id).toBe(worked.id)
    toasts.clear()
    startNewDocument()

    // The one just put away is the diagram's entry; the hour of work is beside it, as a diagram of its own.
    expect(listed()).toEqual(['Payments*', 'Payments (other version)*', 'Welcome example'])
    expect(recentlyKept('Payments')).toEqual(stray)
    const other = recentlyKept('Payments (other version)')!
    expect(labels(other)).toContain('AN HOUR OF WORK')
    expect(other.id).not.toBe(worked.id)
    expect(storedRecent().map((entry) => entry.id)).toContain(other.id)
    expect(toasts.messages()).toEqual([
      'Two versions of "Payments" have changes that were never saved to a file, so both are kept: File, Recent diagrams. ' +
        'The earlier one is "Payments (other version)".',
      `Started a new diagram. ${KEPT}`,
    ])
    expect(toasts.matching(/make way/)).toEqual([])

    // It opens like any other recent diagram, unsaved as it was, and leaves nothing behind.
    openRecent(other.id)
    expect(labels()).toContain('AN HOUR OF WORK')
    expect(openDocument().id).toBe(other.id)
    expect(useDoc.getState().dirty).toBe(true)
    expect(listed()).toEqual(['Payments*', 'Welcome example'])
  })

  it('keeps both across Save as: two files of one diagram, unsaved work on the second, a stray key in the first', () => {
    const v1 = serializeDocument(diagram('Payments'))
    openFromText(v1)
    edit('V2 BOX')
    const v2 = serializeDocument(openDocument())
    useDoc.getState().markSaved()
    edit('UNSAVED V2 WORK')
    // A look at the first file, one stray key, back to the second file, and Reopen previous.
    openFromText(v1)
    edit('Stray')
    openFromText(v2)

    expect(listed()).toEqual(['Payments*', 'Payments (other version)*', 'Welcome example'])
    expect(labels(recentlyKept('Payments (other version)')!)).toContain('UNSAVED V2 WORK')
    expect(labels(recentlyKept('Payments')!)).toContain('Stray')
    expect(Object.values(storageContents()).filter((text) => text.includes('UNSAVED V2 WORK'))).toHaveLength(1)
  })

  it('replaces the listed version when it is the very same text, or a copy another tab moved out of the autosave slot', () => {
    const text = (label: string) => {
      const doc = diagram('Payments')
      doc.id = 'd_same'
      doc.nodes.n_api.label = label
      return serializeDocument(doc, { compact: true })
    }
    const about = { id: 'd_same', name: 'Payments', unsaved: true }
    const one = text('One')
    expect(keepRecentText(one, about).apart).toEqual([])
    expect(keepRecentText(one, about).apart).toEqual([])
    expect(listed()).toEqual(['Payments*'])

    // The tab that has a diagram open holds the newer form of the copy that was moved out of the slot.
    forgetRecent('d_same')
    keepRecentText(text('As the slot had it'), about, { fromSlot: true })
    expect(keepRecentText(text('As the tab has it'), about).apart).toEqual([])
    expect(listed()).toEqual(['Payments*'])
    expect(labels(recentlyKept('Payments')!)).toContain('As the tab has it')

    // And the other way round (two tabs, two diagrams): a diagram put away in one tab while another tab still
    // has it open is replaced by that tab's newer version when it is moved out of the slot.
    expect(keepRecentText(text('As that tab wrote it since'), about, { fromSlot: true }).apart).toEqual([])
    expect(listed()).toEqual(['Payments*'])
    expect(labels(recentlyKept('Payments')!)).toContain('As that tab wrote it since')
  })

  it('keeps a version set apart beyond the places of a list that is full of work never saved', () => {
    const text = (id: string, label: string) => {
      const doc = diagram(id === 'd_same' ? 'Payments' : `Diagram ${id}`)
      doc.id = id
      doc.nodes.n_api.label = label
      return serializeDocument(doc, { compact: true })
    }
    // The oldest entry is unsaved work on "Payments"; four more unsaved diagrams fill the list.
    keepRecentText(text('d_same', 'Earlier work'), { id: 'd_same', name: 'Payments', unsaved: true })
    for (const id of ['d_1', 'd_2', 'd_3', 'd_4']) keepRecentText(text(id, 'Work'), { id, name: `Diagram ${id}`, unsaved: true })
    expect(listed()).toHaveLength(RECENT_LIMIT)

    const outcome = keepRecentText(text('d_same', 'Later work'), { id: 'd_same', name: 'Payments', unsaved: true })
    // Six with work that was never saved: the list grows by the earlier version, which is the oldest, and none leaves.
    expect(listed()).toHaveLength(RECENT_LIMIT + 1)
    expect(outcome.apart).toEqual([expect.objectContaining({ name: 'Payments (other version)', unsaved: true })])
    expect(labels(recentlyKept('Payments')!)).toContain('Later work')
  })

  it('newer unsaved work is the one Reopen previous brings back', () => {
    edit('Older work')
    openFromText(serializeDocument(diagram('Payments')))
    edit('Newer work')
    const newer = openDocument()
    startNewDocument()
    expect(keptInStorage()).toEqual(newer)
    expect(listed()).toEqual(['Payments*', 'Welcome example*'])
  })

  it('remembers across a reload what it holds and which of it was never saved', () => {
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()
    expect(storedRecent()).toEqual([expect.objectContaining({ id: mine.id, name: 'Welcome example', unsaved: true })])
    leavePage()
    shutdownPersistence()
    initPersistence()

    expect(listed()).toEqual(['Welcome example*'])
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) look(name)
    expect(recentlyKept('Welcome example')).toEqual(mine)

    // And the other way round: a diagram that was saved to a file is known to be replaceable after a reload.
    openRecent(mine.id)
    useDoc.getState().markSaved()
    startNewDocument()
    expect(storedRecent()[0]).toEqual(expect.objectContaining({ id: mine.id, unsaved: false }))
    leavePage()
    shutdownPersistence()
    initPersistence()
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) look(name)
    expect(recentlyKept('Welcome example')).toBeNull()
  })

  it('comes back as it was put away: unsaved work unsaved, an untouched example untouched', () => {
    look('Example one')
    startNewDocument()
    reopenPrevious()
    expect(openDocument().name).toBe('Example one')
    expect(useDoc.getState().dirty).toBe(false)

    edit('Now changed')
    startNewDocument()
    reopenPrevious()
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('lists the one diagram an older build kept, where it lies, and treats unknown standing as unsaved', () => {
    localStorage.setItem(PREVIOUS_KEY, serializeDocument(diagram('From an older build'), { compact: true }))
    for (const meta of [null, 'not json', '{}', '{"unsaved":"no"}']) {
      if (meta === null) localStorage.removeItem(PREVIOUS_META_KEY)
      else localStorage.setItem(PREVIOUS_META_KEY, meta)
      shutdownPersistence()
      localStorage.removeItem(RECENT_KEY)
      initPersistence()
      expect(listed()).toEqual(['From an older build*'])
      for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) look(name)
      expect(listed()).toContain('From an older build*')
    }
    localStorage.setItem(PREVIOUS_META_KEY, '{"unsaved":false}')
    shutdownPersistence()
    localStorage.removeItem(RECENT_KEY)
    initPersistence()
    expect(listed()).toEqual(['From an older build'])
    // Reopened from where it lies, and the old slot is then empty.
    reopenPrevious()
    expect(openDocument().name).toBe('From an older build')
    expect(storageContents()).not.toHaveProperty(PREVIOUS_KEY)
    expect(storageContents()).not.toHaveProperty(PREVIOUS_META_KEY)
  })

  it('leaves nothing behind once a diagram has been reopened or forgotten', () => {
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()
    reopenPrevious()
    expect(Object.keys(storageContents()).filter((key) => key.startsWith(`${RECENT_KEY}.`))).toEqual([])
    expect(storedRecent()).toEqual([])

    startNewDocument()
    expect(recentDiagrams()).toHaveLength(1)
    forgetRecent(mine.id)
    expect(recentDiagrams()).toEqual([])
    expect(Object.keys(storageContents()).filter((key) => key.startsWith(`${RECENT_KEY}.`))).toEqual([])
    expect(canReopenPrevious()).toBe(false)
  })

  it('publishes the list for the interface to show', () => {
    expect(useKeeping.getState().recent).toEqual([])
    edit('An hour of work')
    const mine = openDocument()
    startNewDocument()
    expect(useKeeping.getState().recent).toEqual([
      { id: mine.id, name: 'Welcome example', unsaved: true, keptAt: expect.any(Number), where: 'stored' },
    ])
    expect(recentDiagrams()).toEqual(useKeeping.getState().recent)
    reopenPrevious()
    expect(useKeeping.getState().recent).toEqual([])
  })

  it('says so when asked for a diagram that is no longer on the list', () => {
    const before = openDocument()
    openRecent('d_gone')
    expect(openDocument()).toBe(before)
    expect(toasts.messages()).toEqual(['That diagram is no longer among the recent ones.'])
  })
})

describe('a diagram replaced by another part of the app', () => {
  it('is kept as well, and the person is told when it had unsaved changes', () => {
    edit('Unsaved work')
    const mine = openDocument()
    // What the examples browser does.
    useDoc.getState().setDocument(diagram('An example'))

    expect(keptInStorage()).toEqual(mine)
    expect(canReopenPrevious()).toBe(true)
    expect(toasts.all).toEqual([
      expect.objectContaining({ message: 'The diagram you were working on is kept: File, Reopen previous.', tone: 'info' }),
    ])
    reopenPrevious()
    expect(openDocument()).toEqual(mine)
  })

  it('is kept quietly when nothing in it was unsaved: browsing examples does not chatter', () => {
    const welcome = openDocument()
    useDoc.getState().setDocument(diagram('Example one'))
    useDoc.getState().setDocument(diagram('Example two'))
    expect(keptInStorage()!.name).toBe('Example one')
    expect(keptInStorage()).not.toEqual(welcome)
    expect(toasts.all).toEqual([])
  })

  it('says nothing when the replaced diagram, though changed, had nothing in it to keep', () => {
    // A visit that starts on a blank diagram, which is then changed without anything being drawn.
    shutdownPersistence()
    fakeSamples.state = 'missing'
    initPersistence()
    useDoc.getState().updateSettings({ gridSize: 40 })
    expect(useDoc.getState().dirty).toBe(true)

    useDoc.getState().setDocument(diagram('An example'))
    expect(toasts.all).toEqual([])
    expect(canReopenPrevious()).toBe(false)
  })

  it('covers the store starting a new document by itself', () => {
    edit('Unsaved work')
    const mine = openDocument()
    useDoc.getState().newDocument('Fresh')
    expect(keptInStorage()).toEqual(mine)
    expect(toasts.messages()).toEqual(['The diagram you were working on is kept: File, Reopen previous.'])
  })

  it('is not confused by editing, undo, redo or drags', () => {
    const store = useDoc.getState()
    const id = edit('One')
    edit('Two')
    store.undo()
    store.undo()
    store.redo()
    store.begin()
    store.updateNode(id, { position: { x: 500 } })
    store.cancel()
    store.begin()
    store.updateNode(id, { position: { x: 600 } })
    store.commit()
    store.markSaved()
    store.undo()
    store.updateSettings({ gridSize: 40 })
    store.apply((d) => {
      d.name = 'Renamed without history'
    }, { history: false })
    expect(storageContents()).not.toHaveProperty(PREVIOUS_KEY)
    expect(canReopenPrevious()).toBe(false)
    expect(toasts.all).toEqual([])
  })

  it('in a session opened from an example link, the example that gives way is kept like any other diagram', () => {
    shutdownPersistence()
    localStorage.setItem(PREVIOUS_KEY, 'left by a real session')
    visit('?sample=tiny')
    initPersistence()
    // While the example from the link is on the stage, what a real session left is neither offered nor touched.
    expect(canReopenPrevious()).toBe(false)
    edit('Scribble')
    const scribbled = openDocument()
    startNewDocument()

    // From here on it is a session like any other: the scribbled example is kept in storage, not only in this tab.
    expect(localStorage.getItem(PREVIOUS_KEY)).toBe('left by a real session')
    expect(toasts.messages()).toEqual([
      'Changes to this example are not kept in the browser, because it was opened from a link. Save it to a file to keep them.',
      `Started a new diagram. ${KEPT}`,
    ])
    expect(recentlyKept('Tiny example')).toEqual(scribbled)
    reopenPrevious()
    expect(openDocument()).toEqual(scribbled)
    expect(labels()).toContain('Scribble')
    expect(localStorage.getItem(PREVIOUS_KEY)).toBe('left by a real session')
  })
})
