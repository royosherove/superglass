// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { bridge } from '../scene/bridge'
import { useDoc } from '../store/docStore'
import { storedElsewhere } from '../store/doorTestkit'
import { useUI } from '../store/uiStore'
import { AUTOSAVE_DELAY_MS } from './autosave'
import { openDocumentFromFile, saveDocumentToFile } from './files'
import {
  downloadRepairs,
  downloadSetAside,
  hasRepairs,
  hasSetAside,
  initPersistence,
  recentDiagrams,
  reopenPrevious,
  shutdownPersistence,
  startNewDocument,
  setAsideKind,
  useKeeping,
} from './index'
import { picturesBack } from './slot'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, BACKUP_KEY, BACKUP_UNREAD_KEY, RECENT_KEY, recentKey, TAB_KEY, VIEW_KEY } from './storage'
import {
  askedOnLeaving,
  autosaved,
  autosaveMeta,
  autosaveStamp,
  catchDownloads,
  diagram,
  diskFile,
  edit,
  fakeSamples,
  fillStorage,
  installPickers,
  labels,
  leavePage,
  openDocument,
  otherTabWrites,
  recentlyKept,
  recordToasts,
  removePickers,
  showPage,
  storageContents,
  storedRecent,
  visit,
} from './testing/app'
import type { Download } from './testing/app'

/**
 * What the browser copy survives: a second tab, a reload of one of two tabs, storage that is nearly full, and
 * the things that are published about it all (`useKeeping`).
 */

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** While a row says so, the door knows a key by other letters than the key is declared with. */
const door = vi.hoisted(() => ({ elsewhere: false }))
vi.mock('../store/browserMemory', async (original) =>
  (await import('../store/doorTestkit')).doorHearingElsewhere(await original<typeof import('../store/browserMemory')>(), () => door.elsewhere),
)

let toasts: ReturnType<typeof recordToasts>
let downloads: Download[]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  sessionStorage.clear()
  visit()
  fakeSamples.state = 'ok'
  toasts = recordToasts()
  downloads = catchDownloads()
})

afterEach(() => {
  door.elsewhere = false
  shutdownPersistence()
  toasts.stop()
  removePickers()
  Object.defineProperty(navigator, 'webdriver', { value: undefined, configurable: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

const pause = () => vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

/** Another tab autosaves `doc`: the text goes into the slot, then the facts about it, and this tab hears of both. */
function otherTabSaves(doc: ArchDocument, revision: string, dirty = true): string {
  const text = serializeDocument(doc, { compact: true })
  otherTabWrites(AUTOSAVE_KEY, text)
  otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty, withoutPictures: false, id: doc.id, rev: revision }))
  return text
}

/** The open diagram with one more shape, as another tab would have it after an edit of its own. */
function withShape(doc: ArchDocument, label: string): ArchDocument {
  const node = createNode({ layerId: doc.layers[0].id, label, x: 200, z: 200 })
  return { ...doc, nodes: { ...doc.nodes, [node.id]: node } }
}

const PICTURE = `data:image/png;base64,${'A'.repeat(400)}`

/** Adds an image shape with its picture to the open diagram and returns its id. */
function addPicture(): string {
  const { doc, addNode } = useDoc.getState()
  return addNode({ layerId: doc.layers[0].id, kind: 'image', label: 'Screenshot', imageSrc: PICTURE, x: 0, z: 300 })
}

/** The document as it goes into storage when the picture of that shape does not fit: without it. */
function withoutPictureOf(doc: ArchDocument, shape: string): ArchDocument {
  const bare = { ...doc.nodes[shape] }
  delete bare.imageSrc
  return { ...doc, nodes: { ...doc.nodes, [shape]: bare } }
}

/** Everything stored about the autosaved copy. */
function wholeMeta(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(AUTOSAVE_META_KEY) ?? '{}') as Record<string, unknown>
}

/* ------------------------------------------------------------------ two tabs */

describe('two tabs, two diagrams', () => {
  it('never lets the last tab to write cost the other tab its work (the review finding)', () => {
    // Tab A: this page.
    initPersistence()
    edit('TAB A first')
    pause()
    const first = openDocument()
    expect(autosaved()).toEqual(first)

    // Tab B started a new diagram of its own and drew in it: the slot is B's now.
    const theirs = diagram('Tab B diagram')
    otherTabSaves(theirs, 'tab-b:1')
    expect(autosaved()!.name).toBe('Tab B diagram')
    // (Tab B moved A's copy to the recent diagrams as it wrote, the way this tab is about to move B's.)

    // Tab A keeps drawing.
    edit('TAB A second')
    pause()
    const second = openDocument()

    // The slot holds A's latest, and B's diagram was put among the recent diagrams, whole.
    expect(autosaved()).toEqual(second)
    expect(recentlyKept('Tab B diagram')).toEqual(theirs)
    expect(recentDiagrams()).toEqual([expect.objectContaining({ id: theirs.id, name: 'Tab B diagram', unsaved: true, where: 'stored' })])
    // Nothing to announce: nothing was lost and nothing changed on this tab's stage.
    expect(toasts.all).toEqual([])

    // B writes again (moving A's copy away first, as any tab does), then A: each finds the other's latest.
    const theirsLater = withShape(theirs, 'TAB B second')
    localStorage.setItem(recentKey(second.id), localStorage.getItem(AUTOSAVE_KEY)!)
    localStorage.setItem(
      RECENT_KEY,
      JSON.stringify([{ id: second.id, name: second.name, unsaved: true, keptAt: Date.now() + 1, key: recentKey(second.id), fromSlot: true }, ...storedRecent()]),
    )
    otherTabSaves(theirsLater, 'tab-b:2')
    edit('TAB A third')
    pause()
    expect(labels(autosaved()!)).toEqual(expect.arrayContaining(['TAB A first', 'TAB A second', 'TAB A third']))
    expect(labels(recentlyKept('Tab B diagram')!)).toContain('TAB B second')
    // The older copy of this tab's own diagram, which the other tab had moved aside, is gone: the slot has the newer one.
    expect(storedRecent().map((entry) => entry.name)).toEqual(['Tab B diagram'])
    expect(Object.keys(storageContents()).filter((key) => key.startsWith(`${RECENT_KEY}.`))).toEqual([recentKey(theirs.id)])
  })

  it('a reload brings back the diagram this tab had open, not the one another tab wrote last', () => {
    initPersistence()
    edit('TAB A work')
    pause()
    const mine = openDocument()
    expect(sessionStorage.getItem(TAB_KEY)).toBe(mine.id)

    // Tab B writes its own diagram over the slot, having moved this tab's copy to the recent diagrams first.
    const theirs = diagram('Tab B diagram')
    localStorage.setItem(recentKey(mine.id), localStorage.getItem(AUTOSAVE_KEY)!)
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ id: mine.id, name: mine.name, unsaved: true, keptAt: 5, key: recentKey(mine.id), fromSlot: true }]))
    otherTabSaves(theirs, 'tab-b:1')

    // This tab is reloaded.
    leavePage()
    shutdownPersistence()
    useDoc.getState().setDocument(createDocument('Not loaded yet'))
    initPersistence()
    expect(openDocument()).toEqual(mine)
    expect(useDoc.getState().dirty).toBe(true)
    // And a brand-new tab (no memory of its own) opens whatever was written last.
    pause()
    expect(autosaved()).toEqual(mine)
    expect(recentlyKept('Tab B diagram')).toEqual(theirs)
  })
})

describe('two tabs, the same diagram', () => {
  it('a tab with nothing of its own to write follows the other tab (the review finding)', () => {
    initPersistence()
    edit('TAB A one')
    pause()
    const mine = openDocument()

    // Tab B restored the same diagram and added two boxes.
    const theirs = withShape(withShape(mine, 'TAB B one'), 'TAB B two')
    otherTabSaves(theirs, 'tab-b:1')

    // Tab A shows them at once, without a word and without writing anything.
    expect(labels()).toEqual(expect.arrayContaining(['TAB A one', 'TAB B one', 'TAB B two']))
    expect(useDoc.getState().dirty).toBe(true)
    expect(toasts.all).toEqual([])
    pause()
    expect(autosaveStamp()).toEqual({ id: mine.id, rev: 'tab-b:1' })

    // Tab A adds another box: the next visit has all four.
    edit('TAB A two')
    pause()
    expect(labels(autosaved()!)).toEqual(expect.arrayContaining(['TAB A one', 'TAB B one', 'TAB B two', 'TAB A two']))
    expect(recentDiagrams()).toEqual([])
    expect(toasts.all).toEqual([])
  })

  it('a listener hears a key by the door\'s answer, not by its letters', () => {
    door.elsewhere = true
    initPersistence()
    edit('TAB A one')
    pause()
    // Tab B restored the same diagram, added a box and wrote both the text and the facts about it.
    const theirs = withShape(openDocument(), 'TAB B one')
    const facts = JSON.stringify({ dirty: true, withoutPictures: false, id: theirs.id, rev: 'tab-b:1' })
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(theirs, { compact: true }))
    localStorage.setItem(AUTOSAVE_META_KEY, facts)
    const told = (key: string): void => void window.dispatchEvent(new StorageEvent('storage', { key, newValue: facts, storageArea: localStorage }))

    // The letters that the key is declared with are nobody's to a door that knows it by others.
    told(AUTOSAVE_META_KEY)
    expect(labels()).not.toContain('TAB B one')
    told(storedElsewhere(AUTOSAVE_META_KEY))
    expect(labels()).toContain('TAB B one')
  })

  it('learns from the other tab that the diagram was saved to a file there', () => {
    initPersistence()
    edit('Work')
    pause()
    const { id } = openDocument()
    const stamp = autosaveStamp()!
    expect(useDoc.getState().dirty).toBe(true)
    otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: false, withoutPictures: false, id, rev: stamp.rev }))
    expect(useDoc.getState().dirty).toBe(false)
    // Knowing it is not a change: nothing is written back, so the two tabs do not go round in circles.
    const before = storageContents()
    pause()
    expect(storageContents()).toEqual(before)
  })

  it('keeps both versions when both tabs changed it: the other one becomes a diagram of its own', () => {
    initPersistence()
    edit('Shared start')
    pause()
    const start = openDocument()

    // This tab is in the middle of a change when the other tab writes.
    edit('Only in tab A')
    const theirs = withShape(start, 'Only in tab B')
    otherTabSaves(theirs, 'tab-b:1')
    // Not taken over: this tab has work of its own.
    expect(labels()).toContain('Only in tab A')
    expect(labels()).not.toContain('Only in tab B')
    pause()

    expect(labels(autosaved()!)).toContain('Only in tab A')
    const [kept] = recentDiagrams()
    expect(kept).toEqual(expect.objectContaining({ name: 'Welcome example (other version)', unsaved: true, where: 'stored' }))
    expect(kept.id).not.toBe(start.id)
    expect(labels(recentlyKept('Welcome example (other version)')!)).toContain('Only in tab B')
    expect(toasts.messages()).toEqual([
      'This diagram was also changed somewhere else: in another window or tab of this browser, or on an earlier visit. ' +
        `That version is kept: File, Recent diagrams, "${kept.name}".`,
    ])

    // Once is enough: this tab's further writes find its own work in the slot.
    toasts.clear()
    edit('More in tab A')
    pause()
    expect(recentDiagrams()).toHaveLength(1)
    expect(toasts.all).toEqual([])
  })

  it('takes over a version stored without its largest pictures, and gives it the pictures this tab has (the checker\'s finding)', () => {
    initPersistence()
    const shot = addPicture()
    pause()
    const mine = openDocument()

    // Tab B added a box. The diagram did not fit with its picture, so the slot holds it without.
    const theirs = withoutPictureOf(withShape(mine, 'TAB B one'), shot)
    otherTabWrites(AUTOSAVE_KEY, serializeDocument(theirs, { compact: true }))
    otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: true, id: mine.id, rev: 'tab-b:1' }))

    // This tab shows tab B's box, and still has the picture.
    expect(labels()).toContain('TAB B one')
    expect(openDocument().nodes[shot].imageSrc).toBe(PICTURE)
    expect(toasts.all).toEqual([])
    // Nothing of that is a change of this tab's: it writes nothing, and the facts stay as tab B wrote them.
    pause()
    expect(wholeMeta()).toEqual({ dirty: true, withoutPictures: true, id: mine.id, rev: 'tab-b:1' })
    expect(recentDiagrams()).toEqual([])

    // Its next change goes on top of tab B's: the next visit has both.
    edit('TAB A one')
    pause()
    expect(labels(autosaved()!)).toEqual(expect.arrayContaining(['TAB B one', 'TAB A one']))
    expect(autosaved()!.nodes[shot].imageSrc).toBe(PICTURE)
    expect(recentDiagrams()).toEqual([])
    expect(toasts.all).toEqual([])
  })

  it('writes nothing when the pictures left out of the stored copy are put back after a reload (the checker\'s finding)', () => {
    // An earlier visit left a diagram whose picture did not fit beside it.
    const doc = diagram('Screens')
    doc.nodes.n_shot = createNode({ id: 'n_shot', kind: 'image', layerId: doc.layers[0].id, label: 'Screenshot', x: 0, z: 300 })
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(doc, { compact: true }))
    const facts = { dirty: true, withoutPictures: true, id: doc.id, rev: 'tab-earlier:4' }
    localStorage.setItem(AUTOSAVE_META_KEY, JSON.stringify(facts))
    initPersistence()
    toasts.clear()

    // The picture arrives from where it was kept, a moment after the page has started.
    const before = openDocument()
    useDoc.getState().apply((d) => void (d.nodes.n_shot.imageSrc = PICTURE), { history: false })
    picturesBack(before, openDocument())
    pause()

    // Not a change: the slot is not written under a new revision (another tab would take that for an edit).
    expect(wholeMeta()).toEqual(facts)
    expect(autosaved()!.nodes.n_shot).not.toHaveProperty('imageSrc')
    // The next real change is written with the picture.
    edit('A box')
    pause()
    expect(autosaved()!.nodes.n_shot.imageSrc).toBe(PICTURE)
    expect(wholeMeta().withoutPictures).toBe(false)
  })

  it('keeps saying that the stored copy is without pictures when the page is left before they are back (the checker\'s finding)', () => {
    const doc = diagram('Screens')
    doc.nodes.n_shot = createNode({ id: 'n_shot', kind: 'image', layerId: doc.layers[0].id, label: 'Screenshot', x: 0, z: 300 })
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(doc, { compact: true }))
    const facts = { dirty: true, withoutPictures: true, id: doc.id, rev: 'tab-earlier:4' }
    localStorage.setItem(AUTOSAVE_META_KEY, JSON.stringify(facts))
    initPersistence()
    // Reloaded, closed or navigated away from before the pictures came back.
    leavePage()
    expect(wholeMeta()).toEqual(facts)
    // Also when something about the copy does change meanwhile (it was saved to a file).
    useDoc.getState().markSaved()
    leavePage()
    expect(wholeMeta()).toEqual({ ...facts, dirty: false })
  })

  it('tells the tab whose version was written over, when it takes the other tab\'s version over', () => {
    initPersistence()
    edit('Shared start')
    pause()
    const mine = openDocument()
    const myRevision = autosaveStamp()!.rev

    // Tab B had changes of its own when this tab wrote: it kept this tab's version as a diagram of its own,
    // wrote its own, and said so in what it wrote.
    const withoutMine = Object.fromEntries(Object.entries(mine.nodes).filter(([, node]) => node.label !== 'Shared start'))
    const theirs = withShape({ ...mine, nodes: withoutMine }, 'Only in tab B')
    otherTabWrites(AUTOSAVE_KEY, serializeDocument(theirs, { compact: true }))
    otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: mine.id, rev: 'tab-b:1', instead: [myRevision] }))

    expect(labels()).toContain('Only in tab B')
    expect(labels()).not.toContain('Shared start')
    expect(toasts.messages()).toEqual([
      'This diagram was changed in another tab at the same time, and that version is on the stage now. ' +
        'What this tab had is among that tab\'s recent diagrams as "Welcome example (other version)".',
    ])
    // Said once: what tab B writes next is a newer form of what this tab now shows.
    toasts.clear()
    otherTabWrites(AUTOSAVE_KEY, serializeDocument(withShape(theirs, 'More in tab B'), { compact: true }))
    otherTabWrites(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: mine.id, rev: 'tab-b:2', instead: [myRevision] }))
    expect(labels()).toContain('More in tab B')
    expect(toasts.all).toEqual([])
  })

  it('says how long the other version lasts when storage has no room for it, and gives nothing up for it (the checker\'s finding)', () => {
    initPersistence()
    // A diagram that can be had again is on the list.
    useDoc.getState().setDocument(diagram('Example one'))
    edit('Shared start')
    pause()
    const start = openDocument()
    expect(storedRecent().map((entry) => entry.name)).toEqual(['Welcome example'])

    edit('Only in tab A')
    otherTabSaves(withShape(start, 'Only in tab B'), 'tab-b:1')
    // No room for another diagram among the recent ones, whatever makes way.
    fillStorage((key, value) => key.startsWith(`${RECENT_KEY}.`) && value.includes('Only in tab B'))
    pause()

    expect(toasts.messages()).toEqual([
      'This diagram was also changed somewhere else: in another window or tab of this browser, or on an earlier visit. ' +
        'That version is kept until this tab is closed: File, Recent diagrams, "Example one (other version)".',
    ])
    expect(recentDiagrams()).toEqual([
      expect.objectContaining({ name: 'Example one (other version)', unsaved: true, where: 'here' }),
      expect.objectContaining({ name: 'Welcome example', where: 'stored' }),
    ])
    // The example made way for nothing, so it is back where it was.
    expect(recentlyKept('Welcome example')).not.toBeNull()
    // And the version written next says which one it does not hold.
    expect(wholeMeta().instead).toEqual(['tab-b:1'])
  })

  it('stops listening when persistence is shut down', () => {
    initPersistence()
    edit('Work')
    pause()
    const mine = openDocument()
    shutdownPersistence()
    otherTabSaves(withShape(mine, 'From tab B'), 'tab-b:1')
    expect(openDocument()).toBe(mine)
  })
})

/* ------------------------------------------------------------- nearly full */

describe('a diagram that fills most of the storage', () => {
  it('is moved to the recent diagrams, not copied, when there is no room for it twice (the review finding)', () => {
    initPersistence()
    edit('Big work')
    pause()
    const mine = openDocument()
    const size = localStorage.getItem(AUTOSAVE_KEY)!.length
    // Room for the diagram once, not twice.
    const used = () => Object.values(storageContents()).reduce((sum, value) => sum + value.length, 0)
    fillStorage((key, value) => used() - (localStorage.getItem(key)?.length ?? 0) + value.length > size + 2000)

    startNewDocument()
    expect(toasts.messages()).toEqual(['Started a new diagram. The previous one is kept: File, Reopen previous.'])
    expect(recentlyKept('Welcome example')).toEqual(mine)
    expect(recentDiagrams()).toEqual([expect.objectContaining({ id: mine.id, where: 'stored' })])

    // After a reload it is still there, and it is that diagram, not an older one.
    pause()
    leavePage()
    shutdownPersistence()
    initPersistence()
    reopenPrevious()
    expect(openDocument()).toEqual(mine)
  })

  it('a browser of the word that is not written, which holds its kept drawing\'s two keys and no other, goes on with its word when that drawing is put away with no room for it twice: every key of its local storage lies under its word', () => {
    const written = TECH.browserPrefix.written
    const browsers = TECH.browserPrefix.read.find((prefix) => prefix !== written) ?? written
    /** The key under which this browser holds a key of the app. */
    const under = (key: string): string => `${browsers}${key.slice(written.length)}`
    // A choice that is not the usual puts the browser on its word, until it is the usual again.
    localStorage.setItem(`${browsers}choice`, 'not the usual')
    initPersistence()
    edit('Big work')
    pause()
    localStorage.removeItem(`${browsers}choice`)
    const mine = openDocument()
    expect(Object.keys(storageContents()).sort()).toEqual([under(AUTOSAVE_KEY), under(AUTOSAVE_META_KEY)].sort())
    const size = storageContents()[under(AUTOSAVE_KEY)].length
    // Room for the diagram once, not twice: the storage takes half of it more.
    const used = () => Object.values(storageContents()).reduce((sum, value) => sum + value.length, 0)
    fillStorage((key, value) => used() - (localStorage.getItem(key)?.length ?? 0) + value.length > size * 1.5)

    startNewDocument()
    expect(recentDiagrams()).toEqual([expect.objectContaining({ id: mine.id, where: 'stored' })])
    // The kept copy was moved: its two keys are gone, and the drawing and the list lie under the browser's word.
    expect(Object.keys(storageContents()).sort()).toEqual([under(RECENT_KEY), under(recentKey(mine.id))].sort())
  })

  it('gives up diagrams that can be had again before settling for this tab\'s memory', () => {
    initPersistence()
    useDoc.getState().setDocument(diagram('Example one'))
    useDoc.getState().setDocument(diagram('Example two'))
    edit('Unsaved work')
    const mine = openDocument()
    expect(storedRecent().map((entry) => entry.name)).toEqual(['Example one', 'Welcome example'])
    // No room for a third kept diagram.
    fillStorage((key) => key.startsWith(`${RECENT_KEY}.`) && Object.keys(storageContents()).filter((k) => k.startsWith(`${RECENT_KEY}.`)).length >= 2)
    startNewDocument()
    expect(recentDiagrams()).toEqual([
      expect.objectContaining({ id: mine.id, unsaved: true, where: 'stored' }),
      expect.objectContaining({ name: 'Example one' }),
    ])
  })

  it('puts a diagram too large for storage even alone away as it was autosaved: without its largest pictures', () => {
    initPersistence()
    const { doc } = useDoc.getState()
    const shot = (id: string, size: number) =>
      createNode({ id, kind: 'image', layerId: doc.layers[0].id, label: id, imageSrc: `data:image/png;base64,${'A'.repeat(size)}` })
    useDoc.getState().apply((d) => {
      d.nodes.n_big = shot('n_big', 30_000)
      d.nodes.n_small = shot('n_small', 3_000)
    })
    // Nothing longer than this fits in storage, under any key: the diagram with its big picture never will.
    fillStorage((_key, value) => value.length > 12_000)
    pause()
    expect(autosaved()!.nodes.n_big).not.toHaveProperty('imageSrc')
    const mine = openDocument()
    toasts.clear()

    startNewDocument()
    // Kept in storage, not only in this tab: the copy that fitted is moved there.
    expect(toasts.messages()).toEqual(['Started a new diagram. The previous one is kept: File, Reopen previous.'])
    expect(recentDiagrams()).toEqual([expect.objectContaining({ id: mine.id, unsaved: true, where: 'stored' })])
    const kept = recentlyKept('Welcome example')!
    expect(kept.nodes.n_small.imageSrc).toBe(mine.nodes.n_small.imageSrc)
    expect(kept.nodes.n_big).not.toHaveProperty('imageSrc')
    expect(labels(kept)).toEqual(labels(mine))

    // In this tab it comes back whole: the tab still has all of it.
    reopenPrevious()
    expect(openDocument()).toEqual(mine)
    expect(toasts.matching(/pictures/)).toEqual([])

    // After a reload it comes back from storage; where the browser has nowhere to keep the big picture (as here,
    // without IndexedDB), the person is told that it is missing.
    startNewDocument()
    leavePage()
    shutdownPersistence()
    initPersistence()
    toasts.clear()
    reopenPrevious()
    expect(labels()).toEqual(labels(mine))
    expect(openDocument().nodes.n_small.imageSrc).toBe(mine.nodes.n_small.imageSrc)
    expect(openDocument().nodes.n_big).not.toHaveProperty('imageSrc')
    expect(toasts.matching(/pictures/).map((toast) => toast.message)).toEqual([
      'This diagram was too large to keep in the browser with its pictures, so they are missing. Open the file you saved to get them back.',
    ])
  })

  it('leaves out the largest pictures first, and only as many as it takes', () => {
    initPersistence()
    const { doc } = useDoc.getState()
    const picture = (id: string, size: number) =>
      createNode({ id, kind: 'image', layerId: doc.layers[0].id, label: id, imageSrc: `data:image/png;base64,${'A'.repeat(size)}` })
    const shots = [picture('n_small', 2_000), picture('n_huge', 40_000), picture('n_medium', 6_000), picture('n_large', 20_000)]
    useDoc.getState().apply((d) => {
      for (const shot of shots) d.nodes[shot.id] = shot
    })
    // Room for the diagram and the two smaller pictures, no more.
    fillStorage((key, value) => key === AUTOSAVE_KEY && value.length > 15_000)
    pause()

    const stored = autosaved()!
    expect(stored.nodes.n_small.imageSrc).toBe(shots[0].imageSrc)
    expect(stored.nodes.n_medium.imageSrc).toBe(shots[2].imageSrc)
    expect(stored.nodes.n_huge).not.toHaveProperty('imageSrc')
    expect(stored.nodes.n_large).not.toHaveProperty('imageSrc')
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: true })
    expect(useKeeping.getState().browserCopy).toBe('withoutPictures')
    expect(toasts.messages()).toEqual([
      'This diagram is too large to keep in the browser with its pictures. Save it to a file so you do not lose them.',
    ])
    // The diagram on the stage keeps them all.
    expect(openDocument().nodes.n_huge.imageSrc).toBe(shots[1].imageSrc)
  })
})

/* ------------------------------------------------------------------ status */

describe('what is published about the browser copy', () => {
  it('says kept, then full or unavailable for as long as that lasts, then kept again', () => {
    initPersistence()
    expect(useKeeping.getState()).toEqual({ browserCopy: 'kept', fileName: null, recent: [], repairs: null, setAside: false, restored: false, firstRunSample: 'welcome', nothingToBringBack: true, viewRestored: false })
    // Nothing at all can be written: the browser is not keeping anything for this site.
    const nothing = fillStorage(() => true)
    edit('No room')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('unavailable')
    nothing.mockRestore()
    // Small things can, the diagram cannot: it is too large.
    const tight = fillStorage((key, value) => key === AUTOSAVE_KEY && value.length > 200)
    edit('Still no room')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('full')
    tight.mockRestore()
    edit('Room again')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('kept')
  })

  it('says when the diagram on the stage is the person\'s own work as the browser kept it (asked by the chrome)', () => {
    // A first run: nobody has touched this.
    initPersistence()
    expect(useKeeping.getState().restored).toBe(false)
    edit('Work')
    useDoc.getState().markSaved()
    leavePage()
    shutdownPersistence()

    // After a reload it is the same diagram with no unsaved changes, and it is their work all the same.
    initPersistence()
    expect(useDoc.getState().dirty).toBe(false)
    expect(labels()).toContain('Work')
    expect(useKeeping.getState().restored).toBe(true)
    // Until another diagram takes the stage, through this module or any other part of the app.
    startNewDocument()
    expect(useKeeping.getState().restored).toBe(false)
    shutdownPersistence()
    initPersistence()
    expect(useKeeping.getState().restored).toBe(true)
    useDoc.getState().setDocument(diagram('Example one'))
    expect(useKeeping.getState().restored).toBe(false)
    shutdownPersistence()

    // An example from a link is nobody's work either.
    visit('?sample=tiny')
    initPersistence()
    expect(useKeeping.getState().restored).toBe(false)
  })

  it('names the file the diagram was saved to or opened from, until another diagram takes its place', async () => {
    initPersistence()
    await saveDocumentToFile()
    expect(useKeeping.getState().fileName).toBe('Welcome example.superglass.json')
    startNewDocument()
    expect(useKeeping.getState().fileName).toBeNull()

    const file = diskFile('Payments.superglass.json', serializeDocument(diagram('Payments')))
    installPickers({ open: file.handle, save: null })
    await openDocumentFromFile()
    expect(useKeeping.getState().fileName).toBe('Payments.superglass.json')
    useDoc.getState().setDocument(diagram('An example'))
    expect(useKeeping.getState().fileName).toBeNull()
  })

  it('still names the file after a reload, for the diagram it belongs to (asked by the chrome)', async () => {
    initPersistence()
    edit('Work')
    await saveDocumentToFile()
    expect(useKeeping.getState().fileName).toBe('Welcome example.superglass.json')
    expect(useDoc.getState().dirty).toBe(false)
    leavePage()
    shutdownPersistence()

    // The reload brings the diagram back with nothing changed since the save: it is still in that file.
    initPersistence()
    expect(labels()).toContain('Work')
    expect(useDoc.getState().dirty).toBe(false)
    expect(useKeeping.getState()).toMatchObject({ fileName: 'Welcome example.superglass.json', restored: true })

    // With changes since the save as well: the file is still the one they are not in yet.
    edit('More work')
    leavePage()
    shutdownPersistence()
    initPersistence()
    expect(useDoc.getState().dirty).toBe(true)
    expect(useKeeping.getState().fileName).toBe('Welcome example.superglass.json')

    // Another diagram takes the stage: the name goes with the one it belonged to, also across a reload.
    startNewDocument()
    expect(useKeeping.getState().fileName).toBeNull()
    edit('Other work')
    leavePage()
    shutdownPersistence()
    initPersistence()
    expect(labels()).toContain('Other work')
    expect(useKeeping.getState().fileName).toBeNull()
  })

  it('names no file for a diagram this tab did not save: another tab, an example from a link, a damaged memory', async () => {
    initPersistence()
    edit('Work')
    await saveDocumentToFile()
    leavePage()
    shutdownPersistence()
    const remembered = sessionStorage.getItem('superglass.file.v1')!
    expect(JSON.parse(remembered)).toEqual({ id: openDocument().id, name: 'Welcome example.superglass.json' })

    // Another tab opens with the same diagram (every tab shares the browser's copy), not with this tab's memory.
    sessionStorage.clear()
    initPersistence()
    expect(labels()).toContain('Work')
    expect(useKeeping.getState().fileName).toBeNull()
    shutdownPersistence()

    // What the tab remembers is about another diagram, or is not what this module wrote.
    for (const memory of [JSON.stringify({ id: 'd_other', name: 'Other.superglass.json' }), '{"id":', '"text"', JSON.stringify({ id: openDocument().id, name: 7 })]) {
      sessionStorage.setItem('superglass.file.v1', memory)
      initPersistence()
      expect(useKeeping.getState().fileName).toBeNull()
      shutdownPersistence()
    }

    // An example opened from a link is not the diagram the file was about.
    sessionStorage.setItem('superglass.file.v1', remembered)
    visit('?sample=tiny')
    initPersistence()
    expect(useKeeping.getState().fileName).toBeNull()
  })
})

/* ------------------------------------------------------------ leaving the page */

describe('asking before the page is left', () => {
  it('never asks while the browser keeps the diagram: nothing is lost by leaving', async () => {
    initPersistence()
    expect(askedOnLeaving()).toBe(false)
    edit('Work')
    expect(askedOnLeaving()).toBe(false)
    pause()
    expect(useKeeping.getState().browserCopy).toBe('kept')
    expect(askedOnLeaving()).toBe(false)
    await saveDocumentToFile()
    expect(askedOnLeaving()).toBe(false)
  })

  it('asks when the diagram has changes that are in no file and the browser cannot keep it', async () => {
    initPersistence()
    const nothing = fillStorage(() => true)
    expect(askedOnLeaving()).toBe(false)
    edit('No room')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('unavailable')
    expect(askedOnLeaving()).toBe(true)
    // In a file, it is safe to leave.
    await saveDocumentToFile()
    expect(useDoc.getState().dirty).toBe(false)
    expect(askedOnLeaving()).toBe(false)
    edit('More')
    pause()
    expect(askedOnLeaving()).toBe(true)
    // The browser keeps it again: nothing to ask about.
    nothing.mockRestore()
    edit('Room again')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('kept')
    expect(askedOnLeaving()).toBe(false)
  })

  it('asks when an example from a link has been changed, until it is saved or another diagram takes its place', async () => {
    visit('?sample=tiny')
    initPersistence()
    // Looking at an example is not work.
    expect(askedOnLeaving()).toBe(false)
    edit('Built on the example')
    expect(useKeeping.getState().browserCopy).toBe('example')
    expect(askedOnLeaving()).toBe(true)
    await saveDocumentToFile()
    expect(askedOnLeaving()).toBe(false)
    edit('More')
    expect(askedOnLeaving()).toBe(true)
    // From here on the tab keeps its work like any other (and the changed example is among the recent diagrams).
    startNewDocument()
    expect(askedOnLeaving()).toBe(false)
    edit('A diagram of my own')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('kept')
    expect(askedOnLeaving()).toBe(false)
  })

  it('asks when the browser keeps the diagram without its pictures', () => {
    initPersistence()
    addPicture()
    fillStorage((key, value) => key === AUTOSAVE_KEY && value.length > 2_000)
    pause()
    expect(useKeeping.getState().browserCopy).toBe('withoutPictures')
    expect(askedOnLeaving()).toBe(true)
  })

  it('does not ask once everything is undone back to the example as it came (the checker\'s finding)', () => {
    visit('?sample=tiny')
    initPersistence()
    const store = useDoc.getState()
    edit('Oops')
    edit('And again')
    expect(askedOnLeaving()).toBe(true)
    store.undo()
    expect(askedOnLeaving()).toBe(true)
    store.undo()
    // The store marks a step back as a change like any other; the example is exactly as it was loaded.
    expect(useDoc.getState().dirty).toBe(true)
    expect(labels()).not.toContain('Oops')
    expect(askedOnLeaving()).toBe(false)
    // A step forward again is work again.
    store.redo()
    expect(askedOnLeaving()).toBe(true)
    store.undo()
    expect(askedOnLeaving()).toBe(false)
  })

  it('goes by what the file holds once the diagram is saved: a step back from it asks, the step forward again does not', async () => {
    visit('?sample=tiny')
    initPersistence()
    const store = useDoc.getState()
    edit('In the file')
    await saveDocumentToFile()
    expect(askedOnLeaving()).toBe(false)
    // The file holds more than the stage does now, and the stage is in no file as it is.
    store.undo()
    expect(askedOnLeaving()).toBe(true)
    store.redo()
    expect(useDoc.getState().dirty).toBe(true)
    expect(askedOnLeaving()).toBe(false)
    // And the next change is work again.
    edit('Not in the file')
    expect(askedOnLeaving()).toBe(true)
  })

  it('keeps asking about a diagram that came back with changes that were never in a file, whatever is undone', () => {
    // Left unsaved by an earlier visit, in a browser that has since stopped storing anything.
    const doc = diagram('Payments')
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(doc, { compact: true }))
    localStorage.setItem(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: doc.id }))
    initPersistence()
    expect(useDoc.getState().dirty).toBe(true)
    fillStorage(() => true)
    edit('More')
    pause()
    expect(useKeeping.getState().browserCopy).toBe('unavailable')
    expect(askedOnLeaving()).toBe(true)
    // Back to the diagram as it was restored: that is still work that is in no file.
    useDoc.getState().undo()
    expect(labels()).not.toContain('More')
    expect(askedOnLeaving()).toBe(true)
  })

  it('does not ask in a scripted browser, nor once persistence has stopped', () => {
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    visit('?sample=tiny')
    initPersistence()
    edit('Scripted')
    expect(askedOnLeaving()).toBe(false)
    shutdownPersistence()

    Object.defineProperty(navigator, 'webdriver', { value: undefined, configurable: true })
    initPersistence()
    edit('By hand')
    expect(askedOnLeaving()).toBe(true)
    shutdownPersistence()
    expect(askedOnLeaving()).toBe(false)
  })
})

/* ------------------------------------------------------------------ save as */

describe('Save as', () => {
  it('asks where the file goes although the diagram has a file, and saves there from then on', async () => {
    initPersistence()
    const first = diskFile('v1.superglass.json')
    const pickers = installPickers({ save: first.handle })
    edit('Version one')
    expect(await saveDocumentToFile()).toBe('saved')

    useDoc.getState().renameDocument('Renamed diagram')
    const second = diskFile('v2.superglass.json')
    pickers.save.mockImplementation(async () => second.handle)
    expect(await saveDocumentToFile({ as: true })).toBe('saved')
    expect(pickers.save).toHaveBeenCalledTimes(2)
    // The dialog suggests the diagram's present name, not the old file's.
    expect(pickers.save.mock.calls[1][0]).toMatchObject({ suggestedName: 'Renamed diagram.superglass.json' })
    expect(first.writes).toHaveLength(1)
    expect(second.contents).toBe(serializeDocument(openDocument()))
    expect(useKeeping.getState().fileName).toBe('v2.superglass.json')

    // Plain Save now writes the new file.
    edit('Version two')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).toHaveBeenCalledTimes(2)
    expect(second.writes).toHaveLength(2)
    expect(first.writes).toHaveLength(1)
  })

  it('proposes the ending that the declaration writes, also for a diagram that lives in a file of another ending', async () => {
    initPersistence()
    const written = TECH.drawing.written
    const other = TECH.drawing.read.find((end) => end !== written) ?? written
    const first = diskFile(`v1${other}`)
    const pickers = installPickers({ save: first.handle })
    edit('Version one')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(useKeeping.getState().fileName).toBe(`v1${other}`)

    pickers.save.mockImplementation(async () => diskFile(`v2${written}`).handle)
    expect(await saveDocumentToFile({ as: true })).toBe('saved')
    expect(pickers.save.mock.calls.map(([options]) => options.suggestedName)).toEqual([`${openDocument().name}${written}`, `${openDocument().name}${written}`])
  })

  it('leaves the diagram with its file when the dialog is dismissed', async () => {
    initPersistence()
    const first = diskFile('v1.superglass.json')
    const pickers = installPickers({ save: first.handle })
    expect(await saveDocumentToFile()).toBe('saved')
    pickers.save.mockImplementation(async () => {
      throw new DOMException('The user aborted a request.', 'AbortError')
    })
    expect(await saveDocumentToFile({ as: true })).toBe('cancelled')
    pickers.save.mockClear()
    edit('More')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).not.toHaveBeenCalled()
    expect(first.writes).toHaveLength(2)
  })

  it('is a download where the browser has no dialog', async () => {
    initPersistence()
    expect(await saveDocumentToFile({ as: true })).toBe('downloaded')
    expect(downloads.map((download) => download.name)).toEqual(['Welcome example.superglass.json'])
  })
})

/* ------------------------------------------------------------------ repairs */

describe('a file that needed repairs', () => {
  function broken(): string {
    const doc = JSON.parse(serializeDocument(diagram('Payments')))
    doc.nodes.n_db.layerId = 'l_nowhere'
    doc.edges.e_gone = { id: 'e_gone', source: { nodeId: 'n_api', side: 'auto' }, target: { nodeId: 'n_gone', side: 'auto' } }
    return JSON.stringify(doc)
  }

  it('is not written back over the original by Save: the first Save asks where to write (the review finding)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    initPersistence()
    const original = broken()
    const file = diskFile('dangling.superglass.json', original)
    const copy = diskFile('dangling repaired.superglass.json')
    const pickers = installPickers({ open: file.handle, save: copy.handle })
    expect(await openDocumentFromFile()).toBe(true)
    expect(toasts.messages()).toEqual([
      'Opened “dangling.superglass.json”. 2 problems were repaired. The first: Shape "n_db": the layer "l_nowhere" does not exist; moved it to the ground layer.',
    ])
    expect(useKeeping.getState().fileName).toBe('dangling.superglass.json')

    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).toHaveBeenCalledTimes(1)
    expect(pickers.save.mock.calls[0][0]).toMatchObject({ suggestedName: 'Payments.superglass.json' })
    expect(file.contents).toBe(original)
    expect(file.writes).toEqual([])
    expect(parseDocument(copy.contents).repairs).toBe(0)
  })

  it('has its list of repairs on hand, as text to download, until another diagram takes its place', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    initPersistence()
    expect(hasRepairs()).toBe(false)
    downloadRepairs()
    expect(downloads).toEqual([])

    const file = new File([broken()], 'dangling.superglass.json', { type: 'application/json' })
    await openDocumentFromFile(file)
    expect(hasRepairs()).toBe(true)
    downloadRepairs()
    expect(downloads.map((download) => download.name)).toEqual(['Superglass repairs.txt'])
    expect(await downloads[0].text()).toBe(
      '2 problems were repaired when “dangling.superglass.json” was opened:\n\n' +
        '- Shape "n_db": the layer "l_nowhere" does not exist; moved it to the ground layer.\n' +
        '- Connector "e_gone" was removed: its target shape "n_gone" does not exist.\n',
    )

    startNewDocument()
    expect(hasRepairs()).toBe(false)
    expect(useKeeping.getState().repairs).toBeNull()
  })
})

/* ----------------------------------------------------------------- set aside */

describe('an autosaved copy that could not be opened', () => {
  it('says which file was downloaded, between marks as every sentence of one file says it', () => {
    localStorage.setItem(AUTOSAVE_KEY, '{"format":"superglass","version":1,"id":"d_x","name":"Cut off')
    initPersistence()
    toasts.clear()
    downloadSetAside()
    expect(toasts.messages()).toEqual(['Downloaded “Set-aside diagram.superglass.json”, exactly as it was kept.'])
  })

  it('can be downloaded exactly as it was found', async () => {
    const unreadable = '{"format":"superglass","version":1,"id":"d_x","name":"Cut off'
    localStorage.setItem(AUTOSAVE_KEY, unreadable)
    initPersistence()
    expect(localStorage.getItem(BACKUP_KEY)).toBe(unreadable)
    expect(hasSetAside()).toBe(true)
    expect(useKeeping.getState().setAside).toBe(true)

    downloadSetAside()
    expect(downloads.map((download) => download.name)).toEqual(['Set-aside diagram.superglass.json'])
    expect(await downloads[0].text()).toBe(unreadable)
    // Downloading is not deleting: it stays until storage needs the room.
    expect(hasSetAside()).toBe(true)
  })

  it('is tried again at the next start, so that updating Superglass does open it', () => {
    // A diagram this build can read, set aside by an earlier start that could not.
    const text = serializeDocument(diagram('From a newer build'), { compact: true })
    localStorage.setItem(BACKUP_KEY, text)
    localStorage.setItem(BACKUP_UNREAD_KEY, '1')
    initPersistence()

    expect(openDocument().name).toBe('From a newer build')
    expect(useDoc.getState().dirty).toBe(true)
    expect(toasts.messages()).toEqual(['The diagram that could not be opened before opens now.'])
    expect(hasSetAside()).toBe(false)
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull()
    // And it is autosaved like any diagram.
    pause()
    expect(autosaved()!.name).toBe('From a newer build')
  })

  it('is left alone while it still cannot be opened, and when it is only the copy of a repaired diagram', () => {
    localStorage.setItem(BACKUP_KEY, '{"format":"superglass","version":99}')
    localStorage.setItem(BACKUP_UNREAD_KEY, '1')
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(hasSetAside()).toBe(true)
    shutdownPersistence()

    // The as-found copy of a diagram that was repaired is not something to open in place of the first-run example.
    localStorage.setItem(BACKUP_KEY, serializeDocument(diagram('Before repairs'), { compact: true }))
    localStorage.removeItem(BACKUP_UNREAD_KEY)
    initPersistence()
    expect(openDocument().name).toBe('Welcome example')
    expect(hasSetAside()).toBe(false)
  })

  it('says so when it has to make way for the diagram being worked on', () => {
    localStorage.setItem(BACKUP_KEY, 'x'.repeat(5000))
    localStorage.setItem(BACKUP_UNREAD_KEY, '1')
    initPersistence()
    fillStorage(() => localStorage.getItem(BACKUP_KEY) !== null)
    edit('Needs the room')
    pause()
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull()
    expect(autosaved()).toEqual(openDocument())
    expect(hasSetAside()).toBe(false)
    expect(toasts.messages()).toEqual(['The copy that could not be opened was removed from this browser to make room for this diagram.'])
  })
})

describe('the copy of a restored diagram as it was before it was repaired', () => {
  /** A diagram as an older build might have left it: one shape on a layer that does not exist. */
  function damaged(): string {
    const loose = JSON.parse(serializeDocument(diagram('Payments'), { compact: true })) as { nodes: Record<string, { layerId: string }> }
    loose.nodes.n_db.layerId = 'l_nowhere'
    return JSON.stringify(loose)
  }

  it('can be downloaded for as long as that diagram is on the stage (the checker\'s finding)', async () => {
    const found = damaged()
    localStorage.setItem(AUTOSAVE_KEY, found)
    initPersistence()
    expect(hasRepairs()).toBe(true)
    expect(localStorage.getItem(BACKUP_KEY)).toBe(found)

    expect(setAsideKind()).toBe('asFound')
    expect(hasSetAside()).toBe(true)
    expect(useKeeping.getState().setAside).toBe(true)
    toasts.clear()
    downloadSetAside()
    expect(downloads.map((download) => download.name)).toEqual(['Diagram before repairs.superglass.json'])
    expect(await downloads[0].text()).toBe(found)
    expect(toasts.messages()).toEqual(['Downloaded “Diagram before repairs.superglass.json”: the diagram as this browser kept it, before it was repaired.'])

    // It goes with the list of repairs: once another diagram is on the stage neither is offered.
    startNewDocument()
    expect(hasRepairs()).toBe(false)
    expect(setAsideKind()).toBeNull()
    expect(hasSetAside()).toBe(false)
    expect(useKeeping.getState().setAside).toBe(false)
  })

  it('is not offered after a reload, when the diagram comes back without needing repairs', () => {
    localStorage.setItem(AUTOSAVE_KEY, damaged())
    initPersistence()
    expect(hasSetAside()).toBe(true)
    leavePage()
    shutdownPersistence()
    initPersistence()
    expect(hasRepairs()).toBe(false)
    expect(hasSetAside()).toBe(false)
  })

  it('makes way for a recent diagram that cannot be opened at all: that copy exists nowhere else', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    localStorage.setItem(AUTOSAVE_KEY, damaged())
    localStorage.setItem(recentKey('d_old'), 'half of an old diagram')
    localStorage.setItem(RECENT_KEY, JSON.stringify([{ id: 'd_old', name: 'Old one', unsaved: true, keptAt: 1, key: recentKey('d_old') }]))
    initPersistence()
    expect(setAsideKind()).toBe('asFound')
    const before = openDocument()

    reopenPrevious()
    expect(openDocument()).toBe(before)
    expect(recentDiagrams()).toEqual([])
    // One copy can wait at a time: now it is the one that could not be opened, and the menu says so.
    expect(setAsideKind()).toBe('unread')
    expect(useKeeping.getState().setAside).toBe(true)
    expect(useKeeping.getState().repairs?.asFound).toBe(false)
    // The list of what was repaired in the diagram on the stage is still there to read.
    expect(hasRepairs()).toBe(true)
    downloadSetAside()
    expect(downloads.map((download) => download.name)).toEqual(['Set-aside diagram.superglass.json'])
    expect(await downloads[0].text()).toBe('half of an old diagram')
  })
})

describe('the view after a reload', () => {
  const POSE = { position: [400, 300, 500], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
  let camera: typeof bridge.camera
  let setPose: ReturnType<typeof vi.fn>

  /** A tab that was left looking at its diagram in the given mode, from a camera of its own, with a layer picked. */
  function leftIn(mode: '2d' | '3d'): ArchDocument {
    const doc = diagram('Payments')
    localStorage.setItem(AUTOSAVE_KEY, serializeDocument(doc, { compact: true }))
    localStorage.setItem(AUTOSAVE_META_KEY, JSON.stringify({ dirty: true, withoutPictures: false, id: doc.id }))
    const projection = mode === '3d' ? 'perspective' : 'orthographic'
    const memory = { id: doc.id, mode, projection, layer: doc.layers[0].id, pinned: true, trail: [], pose: { ...POSE, projection } }
    sessionStorage.setItem(VIEW_KEY, JSON.stringify(memory))
    return doc
  }

  /** The page as it is when the app starts: the other view mode, nothing picked, a stage that takes a camera. */
  function freshPage(mode: '2d' | '3d'): void {
    useUI.setState({ viewMode: mode, pinnedLayerId: null })
    vi.stubGlobal('requestAnimationFrame', (step: () => void) => setTimeout(step, 16))
    bridge.camera = { setPose, getPose: () => null } as unknown as typeof bridge.camera
  }

  beforeEach(() => {
    camera = bridge.camera
    setPose = vi.fn(async () => undefined)
  })

  afterEach(() => {
    bridge.camera = camera
    vi.unstubAllGlobals()
  })

  it('comes back in the mode and from the camera it was left with, the picked layer picked again', () => {
    const doc = leftIn('3d')
    freshPage('2d')
    initPersistence()
    vi.advanceTimersByTime(200)
    expect(useUI.getState().viewMode).toBe('3d')
    expect(useUI.getState().pinnedLayerId).toBe(doc.layers[0].id)
    expect(setPose).toHaveBeenCalledTimes(1)
    expect(setPose.mock.calls[0][0]).toEqual({ ...POSE, projection: 'perspective' })
  })

  it.each([
    ['3d', '2d'],
    ['2d', '3d'],
  ] as const)('left in %s, an address that says ?mode=%s gets that mode and not the remembered camera (the checker\'s finding)', (left, asked) => {
    const doc = leftIn(left)
    visit(`?mode=${asked}`)
    freshPage(asked)
    const { projection } = useUI.getState()
    initPersistence()
    vi.advanceTimersByTime(200)
    // The app applies the address's mode right after this; nothing here may have gone the other way.
    expect(useUI.getState().viewMode).toBe(asked)
    expect(useUI.getState().projection).toBe(projection)
    expect(setPose).not.toHaveBeenCalled()
    // What does not depend on the mode is still put back.
    expect(useUI.getState().activeLayerId).toBe(doc.layers[0].id)
  })

  it('an address that names the mode the view was left in changes nothing about the restore', () => {
    leftIn('3d')
    visit('?mode=3d')
    freshPage('2d')
    initPersistence()
    vi.advanceTimersByTime(200)
    expect(useUI.getState().viewMode).toBe('3d')
    expect(setPose).toHaveBeenCalledTimes(1)
  })
})
