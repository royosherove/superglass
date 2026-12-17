// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { hasSetAside, initPersistence, recentDiagrams, shutdownPersistence, startNewDocument, useKeeping } from './index'
import { whenStarted } from './startup'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, BACKUP_KEY, BACKUP_UNREAD_KEY, PREVIOUS_KEY, recentKey } from './storage'
import {
  autosaved,
  blockStorage,
  diagram,
  edit,
  fakeSamples,
  fillStorage,
  hidePage,
  labels,
  leavePage,
  openDocument,
  recentlyKept,
  recordToasts,
  showPage,
  storageContents,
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
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

/** Puts a diagram in storage the way an earlier visit would have left it. */
function leftBehind(name = 'My work'): string {
  const text = serializeDocument(diagram(name), { compact: true })
  localStorage.setItem(AUTOSAVE_KEY, text)
  localStorage.setItem(AUTOSAVE_META_KEY, '{"dirty":true,"withoutPictures":false}')
  return text
}

describe('which diagram the app opens with', () => {
  it('a first visit opens the first-run example, unchanged and unsaved-mark free', () => {
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().past).toEqual([])
    expect(toasts.all).toEqual([])
    expect(localStorage.length).toBe(0)
  })

  it('opens a blank diagram when there is no first-run example', () => {
    fakeSamples.state = 'missing'
    initPersistence()
    expect(openDocument().name).toBe('Untitled diagram')
    expect(openDocument().nodes).toEqual({})
    expect(openDocument().layers).toHaveLength(1)
  })

  it('opens a blank diagram when the examples are broken, and still starts autosaving', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    fakeSamples.state = 'broken'
    initPersistence()
    expect(openDocument().nodes).toEqual({})
    expect(logged).toHaveBeenCalled()
    edit('First shape')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toEqual(['First shape'])
  })

  it('prefers the autosaved diagram to the first-run example', () => {
    leftBehind('My work')
    initPersistence()
    expect(openDocument().name).toBe('My work')
    expect(labels()).toEqual(['API', 'Orders'])
    expect(toasts.all).toEqual([])
  })

  it('starts even when storage cannot be read at all', () => {
    blockStorage()
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
  })
})

describe('a page at a plain address in a browser whose own interface is the simple UI', () => {
  /** What such a page knows of itself before its drawing is chosen. */
  const own = () => ({ simpleIsOwn: true, address: new URLSearchParams(window.location.search) })

  it('with no drawing to bring back, opens an empty diagram of the person’s own: nothing is kept, nothing is said, and no example is named', () => {
    initPersistence(own())
    expect(openDocument().name).toBe('Untitled diagram')
    expect(openDocument().nodes).toEqual({})
    expect(openDocument().layers).toHaveLength(1)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().past).toEqual([])
    expect(toasts.all).toEqual([])
    expect(localStorage.length).toBe(0)
    expect(useKeeping.getState()).toMatchObject({ firstRunSample: null, nothingToBringBack: true, restored: false })
  })

  it('loaded again untouched, opens empty again; once it has a shape the browser keeps it and brings it back', () => {
    initPersistence(own())
    shutdownPersistence()
    initPersistence(own())
    expect(openDocument().nodes).toEqual({})
    expect(localStorage.length).toBe(0)

    edit('First shape')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    shutdownPersistence()
    initPersistence(own())
    expect(labels()).toEqual(['First shape'])
    expect(useKeeping.getState()).toMatchObject({ nothingToBringBack: false, restored: true })
  })

  it.each(['light', 'dark'] as const)('under the %s theme the empty diagram is on the paper that a new diagram gets', (theme) => {
    const before = useUI.getState().theme
    useUI.setState({ theme })
    initPersistence(own())
    const paper = openDocument().settings.background
    startNewDocument()
    expect(paper).toBe(openDocument().settings.background)
    useUI.setState({ theme: before })
  })

  it('a kept drawing, an example from a link and a practice session come before it', () => {
    leftBehind('My work')
    initPersistence(own())
    expect(openDocument().name).toBe('My work')
    shutdownPersistence()

    localStorage.clear()
    visit('?sample=welcome')
    initPersistence(own())
    expect(openDocument().name).toBe('Welcome example')
    expect(useKeeping.getState().nothingToBringBack).toBe(false)
  })

  it('a kept drawing that is damaged is set aside and said, over the empty diagram', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    localStorage.setItem(AUTOSAVE_KEY, '{ this is no drawing')
    initPersistence(own())
    expect(openDocument().name).toBe('Untitled diagram')
    expect(openDocument().nodes).toEqual({})
    expect(toasts.all.map((toast) => toast.tone)).toEqual(['error'])
    expect(toasts.all[0].message).toMatch(/^The diagram kept in this browser is damaged and could not be opened, so it was set aside\./)
    expect(hasSetAside()).toBe(true)
  })

  it('where the simple UI is not the browser’s own, or the address asks for more, the page opens the first-run example', () => {
    initPersistence({ simpleIsOwn: false, address: new URLSearchParams() })
    expect(openDocument().name).toBe('Welcome example')
    shutdownPersistence()

    visit('?theme=light')
    initPersistence(own())
    expect(openDocument().name).toBe('Welcome example')
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
  })
})

describe('who asked to be told that a page has started', () => {
  afterEach(() => whenStarted(null))

  it('is told once, with the page’s diagram on the stage, where this browser keeps the session', () => {
    leftBehind('My work')
    const onStage: string[] = []
    whenStarted(() => onStage.push(openDocument().name))
    initPersistence()
    expect(onStage).toEqual(['My work'])
  })

  it('is not told of a session that keeps nothing, an example from a link, and no longer once it has asked not to be', () => {
    const told = vi.fn()
    whenStarted(told)
    visit('?sample=tiny')
    initPersistence()
    expect(told).not.toHaveBeenCalled()
    shutdownPersistence()
    whenStarted(null)
    visit()
    initPersistence()
    expect(told).not.toHaveBeenCalled()
  })
})

describe('which sample a first run started on (the specification, 2.11)', () => {
  it('a browser with nothing stored: the id of the first-run sample, and no view mode is set', () => {
    const mode = useUI.getState().viewMode
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
    expect(useKeeping.getState().restored).toBe(false)
    // How an example opens is the app's to honour: persistence only says which one it is.
    expect(useUI.getState().viewMode).toBe(mode)
  })

  it('a restored diagram: null', () => {
    leftBehind('My work')
    initPersistence()
    expect(openDocument().name).toBe('My work')
    expect(useKeeping.getState()).toMatchObject({ firstRunSample: null, restored: true })
  })

  it('an example from a link: null, also when the link names the first-run sample itself', () => {
    visit('?sample=tiny')
    initPersistence()
    expect(openDocument().name).toBe('Tiny example')
    expect(useKeeping.getState()).toMatchObject({ firstRunSample: null, browserCopy: 'example' })
    shutdownPersistence()

    visit('?sample=welcome')
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(useKeeping.getState()).toMatchObject({ firstRunSample: null, browserCopy: 'example' })
  })

  it('a blank diagram, because the example could not be had: null', () => {
    fakeSamples.state = 'missing'
    initPersistence()
    expect(openDocument().name).toBe('Untitled diagram')
    expect(useKeeping.getState().firstRunSample).toBeNull()
    shutdownPersistence()

    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    fakeSamples.state = 'broken'
    initPersistence()
    expect(openDocument().nodes).toEqual({})
    expect(useKeeping.getState().firstRunSample).toBeNull()
    expect(logged).toHaveBeenCalled()
  })

  it('a link to an example that does not exist falls back to a first run, and says which sample', () => {
    visit('?sample=nope')
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
  })

  it('is null after a reload once the browser keeps the diagram, and the id again while nothing is kept', () => {
    initPersistence()
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
    // Nothing of an example nobody has changed is kept, so a reload is a first run again.
    leavePage()
    shutdownPersistence()
    expect(localStorage.length).toBe(0)
    initPersistence()
    expect(useKeeping.getState().firstRunSample).toBe('welcome')

    // The first change is kept, and from then on a reload brings back the person's own diagram.
    edit('Mine now')
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
    leavePage()
    shutdownPersistence()
    initPersistence()
    expect(labels()).toContain('Mine now')
    expect(useKeeping.getState()).toMatchObject({ firstRunSample: null, restored: true })
  })

  it('is null again once another diagram takes the stage, through this module or any other part of the app', () => {
    initPersistence()
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
    startNewDocument()
    expect(useKeeping.getState().firstRunSample).toBeNull()
    shutdownPersistence()

    localStorage.clear()
    sessionStorage.clear()
    initPersistence()
    expect(useKeeping.getState().firstRunSample).toBe('welcome')
    // What the examples browser does.
    useDoc.getState().setDocument(diagram('Another example'))
    expect(useKeeping.getState().firstRunSample).toBeNull()
  })
})

describe('whether a page started with nothing to bring back', () => {
  const nothingBack = (): boolean => useKeeping.getState().nothingToBringBack

  it('yes on the first-run example', () => {
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(nothingBack()).toBe(true)
  })

  it('yes on the blank diagram that stands where the example cannot be had, which names no example', () => {
    fakeSamples.state = 'missing'
    initPersistence()
    expect(openDocument().name).toBe('Untitled diagram')
    expect(useKeeping.getState()).toMatchObject({ nothingToBringBack: true, firstRunSample: null })
  })

  it('no in a practice session', () => {
    visit('?tutorial=first-steps')
    initPersistence()
    expect(useKeeping.getState()).toMatchObject({ nothingToBringBack: false, browserCopy: 'practice' })
  })

  it('no on an example from a link, also when the link names the first-run sample itself', () => {
    visit('?sample=welcome')
    initPersistence()
    expect(useKeeping.getState()).toMatchObject({ nothingToBringBack: false, browserCopy: 'example' })
  })

  it('no on a diagram that this browser kept', () => {
    leftBehind('My work')
    initPersistence()
    expect(useKeeping.getState()).toMatchObject({ nothingToBringBack: false, restored: true })
  })

  it('no on a copy that was set aside and opens now', () => {
    localStorage.setItem(BACKUP_KEY, serializeDocument(diagram('Set aside'), { compact: true }))
    localStorage.setItem(BACKUP_UNREAD_KEY, '1')
    initPersistence()
    expect(openDocument().name).toBe('Set aside')
    expect(useKeeping.getState()).toMatchObject({ nothingToBringBack: false, restored: true })
  })

  it('no longer once another diagram takes the stage, with the example or without it', () => {
    initPersistence()
    startNewDocument()
    expect(nothingBack()).toBe(false)
    shutdownPersistence()

    localStorage.clear()
    sessionStorage.clear()
    fakeSamples.state = 'missing'
    initPersistence()
    expect(nothingBack()).toBe(true)
    useDoc.getState().setDocument(diagram('Another example'))
    expect(nothingBack()).toBe(false)
  })
})

describe('opened from an example link (?sample=)', () => {
  it('opens the example, whatever is stored', () => {
    leftBehind('My work')
    visit('?sample=tiny')
    initPersistence()
    expect(openDocument().name).toBe('Tiny example')
    expect(useDoc.getState().dirty).toBe(false)
    expect(toasts.all).toEqual([])
  })

  it('leaves the stored work alone for as long as the example from the link is on the stage', () => {
    const mine = leftBehind('My work')
    localStorage.setItem(PREVIOUS_KEY, 'the diagram from before')
    visit('?sample=tiny&mode=3d')
    initPersistence()
    const before = storageContents()
    expect(Object.keys(before).sort()).toEqual([AUTOSAVE_KEY, AUTOSAVE_META_KEY, PREVIOUS_KEY].sort())
    expect(useKeeping.getState().browserCopy).toBe('example')

    edit('Scribble')
    vi.advanceTimersByTime(60_000)
    useDoc.getState().markSaved()
    edit('More scribble')
    vi.advanceTimersByTime(60_000)
    hidePage()
    leavePage()

    expect(storageContents()).toEqual(before)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBe(mine)
    expect(localStorage.getItem(PREVIOUS_KEY)).toBe('the diagram from before')
    expect(useKeeping.getState().browserCopy).toBe('example')
    expect(window.location.search).toBe('?sample=tiny&mode=3d')
  })

  it('becomes a session like any other the moment another diagram takes the example\'s place (the review finding)', () => {
    const mine = leftBehind('My work')
    visit('?sample=tiny&mode=3d')
    initPersistence()
    edit('Scribble')
    const scribbled = openDocument()

    startNewDocument()
    // The address no longer names the example, so a reload brings back what is on the stage. The rest of it stays.
    expect(window.location.search).toBe('?mode=3d')
    expect(useKeeping.getState().browserCopy).toBe('kept')
    edit('An hour of work')
    const work = openDocument()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

    // The new diagram is autosaved…
    expect(autosaved()).toEqual(work)
    // …the work a real session left in the slot was moved to the recent diagrams rather than written over…
    expect(localStorage.getItem(recentKey(JSON.parse(mine).id))).toBe(mine)
    expect(recentDiagrams().map((entry) => entry.name)).toEqual(['My work', 'Tiny example'])
    // …and so was the scribbled example.
    expect(recentlyKept('Tiny example')).toEqual(scribbled)

    // A reload: the hour of work is there.
    leavePage()
    shutdownPersistence()
    useDoc.getState().setDocument(diagram('Not loaded yet'))
    initPersistence()
    expect(openDocument()).toEqual(work)
    expect(labels()).toContain('An hour of work')
  })

  it('does the same when the example is replaced by another part of the app, or by a file', async () => {
    visit('?sample=tiny')
    initPersistence()
    // What the examples browser does.
    useDoc.getState().setDocument(diagram('Another example'))
    expect(window.location.search).toBe('')
    expect(useKeeping.getState().browserCopy).toBe('kept')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(autosaved()!.name).toBe('Another example')
    // The pristine example from the link was kept too, quietly.
    expect(recentDiagrams().map((entry) => [entry.name, entry.unsaved])).toEqual([['Tiny example', false]])
  })

  it('tells the person, once and at their first change, that changes here are not kept', () => {
    visit('?sample=tiny')
    initPersistence()
    vi.advanceTimersByTime(60_000)
    expect(toasts.all).toEqual([])

    edit('First change')
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message:
          'Changes to this example are not kept in the browser, because it was opened from a link. ' +
          'Save it to a file to keep them.',
        tone: 'info',
      }),
    ])
    edit('Second change')
    useDoc.getState().undo()
    useDoc.getState().markSaved()
    edit('After saving to a file')
    expect(toasts.all).toHaveLength(1)
  })

  it('does not say so for merely opening another diagram, nor in a normal visit, nor to a script', () => {
    visit('?sample=tiny')
    initPersistence()
    useDoc.getState().setDocument(diagram('Another example'))
    expect(toasts.all).toEqual([])
    shutdownPersistence()

    visit()
    initPersistence()
    edit()
    expect(toasts.all).toEqual([])
    shutdownPersistence()

    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    try {
      visit('?sample=tiny')
      initPersistence()
      edit()
      expect(toasts.all).toEqual([])
    } finally {
      Object.defineProperty(navigator, 'webdriver', { value: undefined, configurable: true })
    }
  })

  it('goes back to the stored work once the link is gone', () => {
    leftBehind('My work')
    visit('?sample=tiny')
    initPersistence()
    edit('Scribble')
    leavePage()

    visit()
    initPersistence()
    expect(openDocument().name).toBe('My work')
    expect(labels()).not.toContain('Scribble')
  })

  it('says so when there is no such example, and carries on as a normal visit', () => {
    leftBehind('My work')
    visit('?sample=does-not-exist')
    initPersistence()
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'There is no example called "does-not-exist".', tone: 'error' })])
    expect(openDocument().name).toBe('My work')
    // A normal visit autosaves.
    edit('Kept')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('Kept')
  })

  it('ignores an empty ?sample=', () => {
    leftBehind('My work')
    visit('?sample=')
    initPersistence()
    expect(openDocument().name).toBe('My work')
    expect(toasts.all).toEqual([])
  })

  it('keeps a long, hostile example name out of the message', () => {
    visit(`?sample=${encodeURIComponent('<img src=x onerror=alert(1)>'.repeat(50))}`)
    initPersistence()
    expect(toasts.all).toHaveLength(1)
    expect(toasts.all[0].message.length).toBeLessThan(80)
  })
})

describe('an autosaved diagram that cannot be opened', () => {
  const DAMAGED =
    'The diagram kept in this browser is damaged and could not be opened, so it was set aside. ' +
    'To get it as it is: File, Download the diagram that could not be opened.'
  /** What the person is told, and what the parser made of the copy (in the console; null when the toast says it all). */
  const corrupt: Array<[what: string, text: string, told: string, detail: RegExp | null]> = [
    ['is not JSON', '{"format":"superglass","nodes":{"n_a":{"id":', DAMAGED, /not valid JSON/],
    ['is some other JSON', '{"hello":"world"}', DAMAGED, /does not carry a diagram's "format" marker/],
    ['is empty', '', DAMAGED, /This is not a Superglass diagram: it is empty\./],
    ['is JSON null', 'null', DAMAGED, /expected a diagram object/],
    [
      'comes from a newer Superglass',
      '{"format":"superglass","version":9,"nodes":{}}',
      'The diagram kept in this browser could not be opened, so it was set aside. This diagram was saved by a newer version of Superglass ' +
        '(format version 9; this one reads up to version 1). Update Superglass to open it.',
      null,
    ],
  ]

  it.each(corrupt)('%s: it is set aside, the person is told in plain words, and the example opens instead', (_what, text, told, detail) => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    localStorage.setItem(AUTOSAVE_KEY, text)
    localStorage.setItem(AUTOSAVE_META_KEY, '{"dirty":true,"withoutPictures":false}')
    initPersistence()

    expect(openDocument().name).toBe('Welcome example')
    expect(localStorage.getItem(BACKUP_KEY)).toBe(text)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()
    expect(localStorage.getItem(AUTOSAVE_META_KEY)).toBeNull()
    expect(toasts.all).toEqual([expect.objectContaining({ tone: 'error', message: told })])
    // The way out the toast names is really there.
    expect(hasSetAside()).toBe(true)
    if (detail) {
      expect(logged).toHaveBeenCalledTimes(1)
      expect(logged.mock.calls[0][0]).toMatch(/^Superglass could not open the diagram kept in this browser: This /)
      expect(logged.mock.calls[0][0]).toMatch(detail)
    } else {
      expect(logged).not.toHaveBeenCalled()
    }
  })

  it('is not disturbed by the work that follows', () => {
    const text = '{"format":"superglass","version":9}'
    localStorage.setItem(AUTOSAVE_KEY, text)
    initPersistence()
    edit('New work')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('New work')
    expect(localStorage.getItem(BACKUP_KEY)).toBe(text)

    // The next visit opens the new work and has nothing to complain about.
    toasts.clear()
    leavePage()
    initPersistence()
    expect(labels()).toContain('New work')
    expect(toasts.all).toEqual([])
  })

  it('stays where it is when it cannot be set aside', () => {
    const text = 'not a diagram'
    localStorage.setItem(AUTOSAVE_KEY, text)
    fillStorage((key) => key === BACKUP_KEY)
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBe(text)
  })
})

describe('an autosaved diagram that needs repairs', () => {
  function damaged(): string {
    const doc = JSON.parse(serializeDocument(diagram('Slightly broken')))
    doc.nodes.n_api.style.opacity = 7
    doc.edges.e_gone = { id: 'e_gone', source: { nodeId: 'n_api', side: 'auto' }, target: { nodeId: 'n_missing', side: 'auto' } }
    return JSON.stringify(doc)
  }

  it('is repaired, the person is told how much, and the copy as found is kept', () => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const text = damaged()
    localStorage.setItem(AUTOSAVE_KEY, text)
    localStorage.setItem(AUTOSAVE_META_KEY, '{"dirty":false,"withoutPictures":false}')
    initPersistence()

    expect(openDocument().name).toBe('Slightly broken')
    expect(openDocument().nodes.n_api.style.opacity).toBe(1)
    expect(Object.keys(openDocument().edges)).toEqual(['e_reads'])
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message: 'Restored your diagram. 2 problems were repaired. The first: Shape "n_api": "style.opacity" was 7, limited to 1.',
        tone: 'info',
      }),
    ])
    // The whole list is kept where the interface can show it.
    expect(useKeeping.getState().repairs).toEqual(
      expect.objectContaining({ documentId: openDocument().id, label: 'the diagram kept in this browser', repairs: 2 }),
    )
    expect(localStorage.getItem(BACKUP_KEY)).toBe(text)
    // What was repaired is spelled out for whoever looks.
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls[0][0]).toContain('"style.opacity" was 7, limited to 1.')
    expect(logged.mock.calls[0][0]).toContain('Connector "e_gone" was removed')
  })

  it('is stored again in its repaired form straight away, so the next visit is quiet', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    localStorage.setItem(AUTOSAVE_KEY, damaged())
    initPersistence()
    expect(autosaved()).toEqual(openDocument())
    // It no longer matches anything saved to a file.
    expect(useDoc.getState().dirty).toBe(true)

    toasts.clear()
    leavePage()
    initPersistence()
    expect(toasts.all).toEqual([])
    expect(openDocument().nodes.n_api.style.opacity).toBe(1)
  })

  it('says "1 problem was" for a single repair', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const doc = JSON.parse(serializeDocument(diagram()))
    doc.settings.gridSize = 0
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(doc))
    initPersistence()
    expect(toasts.messages()).toEqual(['Restored your diagram. 1 problem was repaired: Settings: "gridSize" was 0, raised to 1.'])
  })
})
