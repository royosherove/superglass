// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { openDocumentFromFile, saveDocumentToFile } from './files'
import { canReopenPrevious, initPersistence, openFromText, reopenPrevious, shutdownPersistence, startNewDocument } from './index'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, BACKUP_KEY } from './storage'
import {
  autosaved,
  autosaveMeta,
  catchDownloads,
  diagram,
  diskFile,
  edit,
  fakeSamples,
  fillStorage,
  hidePage,
  installPickers,
  labels,
  leavePage,
  openDocument,
  recordToasts,
  removePickers,
  showPage,
  storageContents,
  visit,
  watchWrites,
  latestKept,
} from './testing/app'
import type { Download } from './testing/app'
import { nested, saved } from './testing/documents'

/**
 * Loading, saving and autosaving a document whose shapes explode into diagrams of their own. Opening such a
 * diagram rearranges the document in the store around it without changing what the document holds; everything
 * here must see through that.
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>
let downloads: Download[]

const store = () => useDoc.getState()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  // What a tab remembers for itself: the diagram it has open and where it was looking.
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  toasts = recordToasts()
  downloads = catchDownloads()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  removePickers()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

/** Puts a document in storage the way an earlier visit would have left it. */
function leftBehind(doc: ArchDocument, dirty: boolean): string {
  const text = serializeDocument(doc, { compact: true })
  localStorage.setItem(AUTOSAVE_KEY, text)
  localStorage.setItem(AUTOSAVE_META_KEY, JSON.stringify({ dirty, withoutPictures: false }))
  return text
}

/** Closes the app and opens it again, as a reload does: the store starts over and startup runs afresh. */
function reload(): void {
  leavePage()
  shutdownPersistence()
  store().setDocument(createDocument('Not loaded yet'))
  initPersistence()
}

/** The most recent of the recent diagrams in browser storage (the one Reopen previous brings back), or null. */
const keptInStorage = latestKept

/** Starts a visit with the document whose shapes have diagrams inside (see `nested`), as left by an earlier one. */
function visitWithNested(dirty = false): void {
  leftBehind(nested(), dirty)
  initPersistence()
  expect(openDocument()).toEqual(nested())
}

/* ----------------------------------------------------------------- autosave */

describe('autosave while diagrams inside shapes are opened and closed', () => {
  it('writes nothing, wakes up for nothing and leaves the saved mark alone', () => {
    visitWithNested()
    const writes = watchWrites()
    expect(store().dirty).toBe(false)

    expect(store().enterDiagram('n_api')).toBe(true)
    // Not even a timer: there is nothing to look at later.
    expect(vi.getTimerCount()).toBe(0)
    expect(store().enterDiagram('n_router')).toBe(true)
    vi.advanceTimersByTime(60_000)
    store().exitDiagram()
    store().exitDiagram()
    expect(store().enterDiagram('n_billing')).toBe(true)
    vi.advanceTimersByTime(60_000)
    hidePage()
    leavePage()

    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(writes(AUTOSAVE_META_KEY)).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
    expect(store().dirty).toBe(false)
    expect(store().past).toEqual([])
    expect(toasts.all).toEqual([])
  })

  it('stores nothing at all for looking inside the shapes of a diagram that was never changed', () => {
    initPersistence()
    // What the examples browser does. The example that was open goes to the previous-diagram slot.
    store().setDocument(nested())
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const before = storageContents()

    store().enterDiagram('n_api')
    store().enterDiagram('n_router')
    store().exitDiagram()
    vi.advanceTimersByTime(60_000)
    leavePage()
    expect(storageContents()).toEqual(before)
    expect(store().dirty).toBe(false)
  })

  it('keeps a change made inside a shape: the whole document, with the main diagram on top', () => {
    visitWithNested()
    store().enterDiagram('n_api')
    store().enterDiagram('n_router')
    const id = store().addNode({ layerId: 'l_1', label: 'Two levels down', x: 200, z: 0 })
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

    const written = JSON.parse(localStorage.getItem(AUTOSAVE_KEY)!)
    expect(written).not.toHaveProperty('openDiagramId')
    expect(written).not.toHaveProperty('trail')
    expect(Object.keys(written.nodes)).toEqual(['n_api', 'n_orders', 'n_billing'])
    expect(written.diagrams.g_router.nodes[id].label).toBe('Two levels down')
    expect(autosaved()).toEqual(saved(openDocument()))
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: false })
    // The stage is where it was.
    expect(openDocument().openDiagramId).toBe('g_router')
    expect(labels()).toEqual(['Rules', 'Two levels down'])
  })

  it('writes once for a change, however much opening and closing goes on around it', () => {
    visitWithNested()
    const writes = watchWrites()
    store().enterDiagram('n_api')
    store().updateNode('n_auth', { label: 'Sign in' })
    store().exitDiagram()
    store().enterDiagram('n_orders')
    store().exitDiagram()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(1)

    store().enterDiagram('n_api')
    store().enterDiagram('n_router')
    store().exitDiagram()
    store().exitDiagram()
    vi.advanceTimersByTime(60_000)
    hidePage()
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    expect(autosaved()!.diagrams!.g_api.nodes.n_auth.label).toBe('Sign in')
  })

  it('writes nothing for a change inside a shape that was undone', () => {
    visitWithNested()
    const writes = watchWrites()
    store().enterDiagram('n_api')
    store().updateNode('n_auth', { label: 'Changed my mind' })
    store().undo()
    store().exitDiagram()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    // Undo is a change as far as the unsaved mark goes, and that much is recorded.
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: false })
  })

  it('a reload from inside a shape comes back inside that shape, with everything in place', () => {
    visitWithNested()
    store().enterDiagram('n_api')
    const cache = store().addNode({ layerId: 'l_1', label: 'Cache', x: 600, z: 0 })
    const made = store().createSubDiagram(cache, 'Inside Cache')!
    expect(store().enterDiagram(cache)).toBe(true)
    store().addNode({ layerId: openDocument().layers[0].id, kind: 'cylinder', label: 'Typed a moment ago' })
    expect(openDocument().trail).toHaveLength(2)
    const whole = saved(openDocument())

    reload()
    // The same document, and the same place in it: two diagrams deep, where the typing was going on.
    expect(saved(openDocument())).toEqual(whole)
    expect(openDocument().openDiagramId).toBe(made)
    expect(openDocument().trail).toHaveLength(2)
    expect(labels()).toEqual(['Typed a moment ago'])
    expect(store().dirty).toBe(true)
    expect(store().past).toEqual([])
    expect(toasts.all).toEqual([])
    // Coming back in is not a change: nothing was written for it.
    expect(autosaved()).toEqual(whole)

    // The way out is all there.
    store().exitDiagram()
    expect(labels()).toEqual(['Router', 'Auth', 'Cache'])
    store().exitDiagram()
    expect(labels()).toEqual(['API', 'Orders', 'Billing'])
    expect(openDocument().trail).toEqual([])
  })

  it('a new tab, which has no memory of where anyone was looking, opens the main diagram', () => {
    visitWithNested()
    store().enterDiagram('n_api')
    store().addNode({ layerId: 'l_1', label: 'Cache', x: 600, z: 0 })
    const whole = saved(openDocument())
    leavePage()
    shutdownPersistence()
    sessionStorage.clear()
    store().setDocument(createDocument('Not loaded yet'))
    initPersistence()

    expect(openDocument()).toEqual(whole)
    expect(openDocument()).not.toHaveProperty('openDiagramId')
    expect(openDocument()).not.toHaveProperty('trail')
    expect(labels()).toEqual(['API', 'Orders', 'Billing'])
  })

  it('does not rewrite what it has just read, wherever the reload happened', () => {
    visitWithNested(true)
    store().enterDiagram('n_api')
    store().updateNode('n_auth', { label: 'Sign in' })
    leavePage()
    shutdownPersistence()

    const writes = watchWrites()
    initPersistence()
    store().enterDiagram('n_api')
    vi.advanceTimersByTime(60_000)
    leavePage()
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(writes(AUTOSAVE_META_KEY)).toBe(0)
    expect(labels()).toEqual(['Router', 'Sign in'])
  })

  it('takes the pictures out of every diagram when the document does not fit with them', () => {
    visitWithNested()
    const picture = `data:image/png;base64,${'A'.repeat(40_000)}`
    const image = createNode({ id: 'n_shot', kind: 'image', layerId: 'l_1', label: 'Screenshot', imageSrc: picture })
    store().enterDiagram('n_api')
    store().apply((d) => {
      d.nodes[image.id] = image
    })
    fillStorage((_key, value) => value.length > 20_000)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

    const stored = autosaved()!
    expect(stored.diagrams!.g_api.nodes.n_shot).toEqual({ ...image, imageSrc: undefined })
    expect(stored.diagrams!.g_api.nodes.n_shot).not.toHaveProperty('imageSrc')
    // Nothing else is missing.
    const whole = saved(openDocument())
    whole.diagrams!.g_api.nodes.n_shot = stored.diagrams!.g_api.nodes.n_shot
    expect(stored).toEqual(whole)
    // The diagram on the stage keeps its picture.
    expect(openDocument().nodes.n_shot.imageSrc).toBe(picture)
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: true })
    expect(toasts.messages()).toEqual([
      'This diagram is too large to keep in the browser with its pictures. Save it to a file so you do not lose them.',
    ])

    // Back at the main diagram the picture sits in a diagram that is not on the stage: still taken out.
    store().exitDiagram()
    edit('After the picture')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('After the picture')
    expect(autosaved()!.diagrams!.g_api.nodes.n_shot).not.toHaveProperty('imageSrc')
    expect(toasts.all).toHaveLength(1)
  })
})

/* ------------------------------------------------------------------ startup */

describe('a stored document that claims a diagram was open', () => {
  it('is opened at its main diagram, with a word about the repair, and stored again as a file should be', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    // No build of Superglass stores this. A document dumped as it sits in the store, from inside "API", would look so.
    store().setDocument(nested())
    store().enterDiagram('n_api')
    const dumped = JSON.stringify(openDocument())
    localStorage.setItem(AUTOSAVE_KEY, dumped)
    localStorage.setItem(AUTOSAVE_META_KEY, '{"dirty":false,"withoutPictures":false}')

    initPersistence()
    expect(openDocument()).not.toHaveProperty('openDiagramId')
    expect(openDocument()).not.toHaveProperty('trail')
    expect(toasts.messages()).toHaveLength(1)
    expect(toasts.messages()[0]).toMatch(/^Restored your diagram\. 1 problem was repaired: Ignored "openDiagramId" and "trail": a file always holds/)
    expect(localStorage.getItem(BACKUP_KEY)).toBe(dumped)
    expect(localStorage.getItem(AUTOSAVE_KEY)).not.toMatch(/"openDiagramId"|"trail"/)
    expect(autosaved()).toEqual(openDocument())
    expect(store().dirty).toBe(true)
  })
})

/* -------------------------------------------------------------- replacement */

describe('opening or closing a diagram is not another document taking the place of this one', () => {
  beforeEach(() => {
    // Every test starts as a first visit does: the "Welcome example" open, nothing stored.
    initPersistence()
  })

  it('keeps nothing as the previous diagram and says nothing', () => {
    // Freshly opened: no unsaved changes and no undo history, which is what a replacement leaves behind too.
    openFromText(serializeDocument(nested()))
    expect(keptInStorage()!.name).toBe('Welcome example')
    const before = storageContents()
    toasts.clear()

    store().enterDiagram('n_api')
    store().enterDiagram('n_router')
    store().exitDiagram()
    store().exitDiagram()
    store().enterDiagram('n_orders')
    expect(storageContents()).toEqual(before)
    expect(keptInStorage()!.name).toBe('Welcome example')
    expect(toasts.all).toEqual([])
  })

  it('keeps the link to the file: Save from inside a shape writes the whole document straight back to it', async () => {
    const file = diskFile('Shop.superglass.json', serializeDocument(nested()))
    const pickers = installPickers({ open: file.handle, save: null })
    expect(await openDocumentFromFile()).toBe(true)

    expect(store().enterDiagram('n_api')).toBe(true)
    store().addNode({ layerId: 'l_1', label: 'Rate limiter', x: 600, z: 0 })
    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).not.toHaveBeenCalled()
    expect(downloads).toEqual([])

    const back = parseDocument(file.contents)
    expect(back.warnings).toEqual([])
    expect(back.doc).toEqual(saved(openDocument()))
    expect(labels(back.doc)).toEqual(['API', 'Orders', 'Billing'])
    expect(labels(back.doc.diagrams!.g_api as unknown as ArchDocument)).toEqual(['Router', 'Auth', 'Rate limiter'])
    expect(file.contents).toBe(serializeDocument(saved(openDocument())))
    expect(store().dirty).toBe(false)
    // Saving does not move the stage.
    expect(openDocument().openDiagramId).toBe('g_api')

    // And again after closing the diagram: the same file, not a new one.
    store().exitDiagram()
    edit('At the top')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).not.toHaveBeenCalled()
    expect(file.writes).toHaveLength(2)
  })

  it('still sees a different document for what it is, from inside a shape as from anywhere', async () => {
    const mine = diskFile('Shop.superglass.json', serializeDocument(nested()))
    const pickers = installPickers({ open: mine.handle, save: null })
    await openDocumentFromFile()
    store().enterDiagram('n_api')
    const whole = saved(openDocument())
    toasts.clear()

    // What the examples browser does, while the diagram inside "API" is on the stage.
    store().setDocument(diagram('An example'))
    expect(keptInStorage()).toEqual(whole)

    const elsewhere = diskFile('Elsewhere.superglass.json')
    pickers.save.mockImplementation(async () => elsewhere.handle)
    edit('Something else entirely')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).toHaveBeenCalledTimes(1)
    expect(mine.writes).toEqual([])
    expect(labels(parseDocument(elsewhere.contents).doc)).toContain('Something else entirely')
  })
})

/* ----------------------------------------------------------------- previous */

describe('the previous-diagram slot holds the whole document', () => {
  beforeEach(() => {
    initPersistence()
  })

  it('New from inside the still empty diagram of a shape keeps the work left behind', () => {
    edit('An hour of work')
    store().createSubDiagram('n_api')
    expect(store().enterDiagram('n_api')).toBe(true)
    // Nothing on the stage, a diagram full of work underneath it.
    expect(openDocument().nodes).toEqual({})
    const mine = saved(openDocument())
    expect(labels(mine)).toEqual(['API', 'Orders', 'An hour of work'])

    startNewDocument()
    expect(openDocument().nodes).toEqual({})
    expect(openDocument()).not.toHaveProperty('diagrams')
    expect(keptInStorage()).toEqual(mine)
    expect(toasts.messages()).toEqual(['Started a new diagram. The previous one is kept: File, Reopen previous.'])

    reopenPrevious()
    expect(openDocument()).toEqual(mine)
    expect(openDocument().openDiagramId ?? null).toBeNull()
    expect(store().enterDiagram('n_api')).toBe(true)
  })

  it('keeps a document whose only shapes are inside a diagram nothing opens any more', () => {
    const orphaned = createDocument('Only inside')
    const within = newSubDiagram('Left over', 'g_left')
    const node = createNode({ id: 'n_kept', layerId: within.layers[0].id, label: 'Still here' })
    orphaned.diagrams = { g_left: { ...within, nodes: { n_kept: node } } }
    store().setDocument(orphaned)

    startNewDocument()
    expect(keptInStorage()).toEqual(orphaned)
    expect(canReopenPrevious()).toBe(true)
  })

  it('turns down a document with no shape in any of its diagrams, as it does an empty diagram', () => {
    edit('An hour of work')
    const mine = openDocument()
    const empty = createDocument('Nothing drawn')
    empty.diagrams = { g_empty: newSubDiagram('Empty too', 'g_empty') }
    store().setDocument(empty)
    expect(keptInStorage()).toEqual(mine)

    startNewDocument()
    startNewDocument()
    expect(keptInStorage()).toEqual(mine)
  })
})

/* ------------------------------------------------------------------- saving */

describe('saving from inside a shape', () => {
  beforeEach(() => {
    initPersistence()
    store().setDocument(nested())
  })

  it('downloads the whole document with its main diagram on top, named after the document, and marks it saved', async () => {
    store().enterDiagram('n_api')
    store().enterDiagram('n_router')
    store().updateNode('n_rules', { label: 'Routing rules' })
    expect(store().dirty).toBe(true)

    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads).toHaveLength(1)
    // The document's name, not the name of the diagram on the stage.
    expect(downloads[0].name).toBe('Shop.superglass.json')
    const text = await downloads[0].text()
    expect(text).not.toMatch(/"openDiagramId"|"trail"/)
    expect(parseDocument(text)).toEqual({ doc: saved(openDocument()), warnings: [], repairs: 0, kept: [] })
    expect(JSON.parse(text).diagrams.g_router.nodes.n_rules.label).toBe('Routing rules')
    expect(store().dirty).toBe(false)
    expect(openDocument().openDiagramId).toBe('g_router')
  })

  it('still calls the document saved when a diagram was opened while the file was being written', async () => {
    const file = diskFile('Slow disk.superglass.json')
    installPickers({ save: file.handle })
    const slow = file.handle.createWritable.bind(file.handle)
    vi.spyOn(file.handle, 'createWritable').mockImplementation(async () => {
      const stream = await slow()
      // The person looks inside a shape while the disk is busy: nothing that was written has changed.
      store().enterDiagram('n_api')
      return stream
    })
    edit('Before the save')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(openDocument().openDiagramId).toBe('g_api')
    expect(store().dirty).toBe(false)
  })

  it('does not call it saved when something inside a shape changed while the file was being written', async () => {
    const file = diskFile('Slow disk.superglass.json')
    installPickers({ save: file.handle })
    const slow = file.handle.createWritable.bind(file.handle)
    vi.spyOn(file.handle, 'createWritable').mockImplementation(async () => {
      const stream = await slow()
      store().enterDiagram('n_api')
      store().updateNode('n_auth', { label: 'Changed during the save' })
      store().exitDiagram()
      return stream
    })
    edit('Before the save')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(file.contents).not.toContain('Changed during the save')
    expect(store().dirty).toBe(true)
  })
})
