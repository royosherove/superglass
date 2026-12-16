// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerShapeTheme } from '../art/registry'
import { createDocument, createNode } from '../model/defaults'
import { bridge } from '../scene/bridge'
import { previewHeld, useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { AUTOSAVE_DELAY_MS, AUTOSAVE_MAX_HOLD_MS, AUTOSAVE_MAX_WAIT_MS } from './autosave'
import { initPersistence, shutdownPersistence } from './index'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, BACKUP_KEY, VIEW_KEY } from './storage'
import {
  autosaved,
  autosaveMeta,
  blockStorage,
  edit,
  fillStorage,
  hidePage,
  labels,
  leavePage,
  openDocument,
  recordToasts,
  showPage,
  visit,
  watchWrites,
} from './testing/app'
import { ARTWORK, saved, SMALL_ARTWORK } from './testing/documents'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

let toasts: ReturnType<typeof recordToasts>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  // What a tab remembers for itself: the diagram it has open and where it was looking.
  sessionStorage.clear()
  visit()
  toasts = recordToasts()
})

afterEach(() => {
  shutdownPersistence()
  useUI.getState().setExporting(false)
  toasts.stop()
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

/** Closes the app and opens it again, as a reload does: the store starts over and startup runs afresh. */
function reload(): void {
  leavePage()
  shutdownPersistence()
  useDoc.getState().setDocument(createDocument('Not loaded yet'))
  initPersistence()
}

describe('autosave timing', () => {
  it('writes nothing until the diagram changes', () => {
    initPersistence()
    vi.advanceTimersByTime(60_000)
    hidePage()
    leavePage()
    expect(localStorage.length).toBe(0)
  })

  it('writes the diagram about half a second after a change', () => {
    initPersistence()
    edit('Gateway')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()
    vi.advanceTimersByTime(1)
    expect(autosaved()).toEqual(openDocument())
    expect(labels(autosaved()!)).toContain('Gateway')
  })

  it('stores exactly what serializeDocument writes, compactly', () => {
    initPersistence()
    edit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const text = localStorage.getItem(AUTOSAVE_KEY)!
    expect(text).not.toMatch(/\n/)
    expect(JSON.parse(text)).toMatchObject({ format: 'superglass', version: 1, name: 'Welcome example' })
  })

  it('waits for a pause, so a burst of changes becomes one write', () => {
    initPersistence()
    const writes = watchWrites()
    for (let i = 0; i < 10; i++) {
      edit(`Shape ${i}`)
      vi.advanceTimersByTime(100)
    }
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    expect(labels(autosaved()!)).toContain('Shape 9')
    vi.advanceTimersByTime(60_000)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
  })

  it('still writes every few seconds when the changes never pause', () => {
    initPersistence()
    const writes = watchWrites()
    for (let elapsed = 0; elapsed < AUTOSAVE_MAX_WAIT_MS - 300; elapsed += 300) {
      edit()
      vi.advanceTimersByTime(300)
    }
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    edit('At five seconds')
    vi.advanceTimersByTime(300)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    expect(labels(autosaved()!)).toContain('At five seconds')
  })

  it('holds off while a drag is in progress, and writes once it ends', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Dragged')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const writes = watchWrites()

    store.begin()
    for (let x = 100; x <= 500; x += 100) {
      store.updateNode(id, { position: { x } })
      vi.advanceTimersByTime(2000)
    }
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(autosaved()!.nodes[id].position.x).toBe(40)

    store.commit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    expect(autosaved()!.nodes[id].position.x).toBe(500)
  })

  it('does not wait for ever on a drag that never ends', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Stuck')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const writes = watchWrites()

    // Begun, and (through a bug elsewhere) never committed or cancelled.
    store.begin()
    store.updateNode(id, { position: { x: 123 } })
    vi.advanceTimersByTime(AUTOSAVE_MAX_HOLD_MS - 1000)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    vi.advanceTimersByTime(1500)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    expect(autosaved()!.nodes[id].position.x).toBe(123)

    // And it keeps writing, at that slow pace, for as long as the gesture stays stuck.
    store.updateNode(id, { position: { x: 456 } })
    vi.advanceTimersByTime(AUTOSAVE_MAX_HOLD_MS + 1000)
    expect(writes(AUTOSAVE_KEY)).toBe(2)
    expect(autosaved()!.nodes[id].position.x).toBe(456)
    store.cancel()
  })

  it('keeps nothing of a preview that a drag only shows: not when the page is hidden or left, not after the longest wait, and the unsaved mark stays what it was', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Steps aside')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    store.markSaved()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const [text, meta] = [localStorage.getItem(AUTOSAVE_KEY), localStorage.getItem(AUTOSAVE_META_KEY)]
    expect(autosaveMeta()).toMatchObject({ dirty: false })

    // As a drag that shows where shapes would go: places written inside a bracket that it marks as a preview.
    store.begin()
    previewHeld(true)
    store.updateNode(id, { position: { x: 900 } })
    hidePage()
    leavePage()
    vi.advanceTimersByTime(AUTOSAVE_MAX_HOLD_MS * 3)
    expect([localStorage.getItem(AUTOSAVE_KEY), localStorage.getItem(AUTOSAVE_META_KEY)]).toEqual([text, meta])

    store.cancel()
    previewHeld(false)
    vi.advanceTimersByTime(AUTOSAVE_MAX_HOLD_MS)
    expect([localStorage.getItem(AUTOSAVE_KEY), localStorage.getItem(AUTOSAVE_META_KEY)]).toEqual([text, meta])
  })

  it('keeps what the person changed before a preview when the page is left while it stands, and the preview once its release kept it', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Steps aside')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    // Changed a moment before the drag, inside the half second that a write waits.
    edit('Just before the drag')
    store.begin()
    previewHeld(true)
    store.updateNode(id, { position: { x: 900 } })
    leavePage()
    expect(labels(autosaved()!)).toContain('Just before the drag')
    expect(autosaved()!.nodes[id].position.x).toBe(40)

    // The release lays what it makes inside the bracket and closes it.
    store.updateNode(id, { label: 'Stepped aside' })
    previewHeld(false)
    store.commit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(autosaved()!.nodes[id].position.x).toBe(900)
    expect(labels(autosaved()!)).toContain('Stepped aside')
  })

  it('a drag that moves a shape by hand is kept when the page is left in mid drag, as before', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Dragged')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    store.begin()
    store.updateNode(id, { position: { x: 900 } })
    leavePage()
    expect(autosaved()!.nodes[id].position.x).toBe(900)
    store.cancel()
  })

  it('writes nothing for a drag that was cancelled', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Dragged')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const writes = watchWrites()

    store.begin()
    store.updateNode(id, { position: { x: 900 } })
    vi.advanceTimersByTime(700)
    store.cancel()
    vi.advanceTimersByTime(10_000)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(autosaved()!.nodes[id].position.x).toBe(40)
  })

  it('writes nothing for a drag that brought everything back before it ended', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Dragged')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    const writes = watchWrites()

    store.begin()
    store.updateNode(id, { position: { x: 900 } })
    vi.advanceTimersByTime(700)
    store.updateNode(id, { position: { x: 40 } })
    store.commit()
    vi.advanceTimersByTime(10_000)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(autosaved()!.nodes[id].position.x).toBe(40)
  })

  it('holds off for as long as an export lasts, however long, and writes nothing of what the export put on (asked by export-3d)', () => {
    initPersistence()
    const store = useDoc.getState()
    const background = openDocument().settings.background
    edit('Before the recording')
    // The export starts before the half second is up: what was changed until now is written first.
    vi.advanceTimersByTime(100)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()
    useUI.getState().setExporting(true)
    expect(labels(autosaved()!)).toContain('Before the recording')
    const writes = watchWrites()

    // As a capture does it: the background it is drawn on, inside a gesture that is cancelled at the end.
    store.begin()
    store.apply(
      (draft) => {
        draft.settings.background = '#ffffff'
      },
      { history: false },
    )
    // A long recording: far longer than a drag is ever waited for.
    vi.advanceTimersByTime(AUTOSAVE_MAX_HOLD_MS * 10)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(autosaved()!.settings.background).toBe(background)

    store.cancel()
    useUI.getState().setExporting(false)
    vi.advanceTimersByTime(AUTOSAVE_MAX_WAIT_MS)
    // The document came out as it went in, so there was nothing new to write.
    expect(autosaved()!.settings.background).toBe(background)
    expect(openDocument().settings.background).toBe(background)

    // And autosave carries on as before.
    edit('After the recording')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('After the recording')
  })

  it('keeps nothing an export put on the document when the page is hidden or left in the middle of it (the checker\'s finding)', () => {
    initPersistence()
    const store = useDoc.getState()
    const { background, layerSpacing } = openDocument().settings
    // Changed a moment before the export, inside the half second autosave waits: written as the export begins.
    edit('Work')
    useUI.getState().setExporting(true)
    const writes = watchWrites()
    // As a clip that unfolds the stack on white does it: inside a gesture that is cancelled at the end.
    store.begin()
    store.apply(
      (draft) => {
        draft.settings.background = '#ffffff'
        draft.settings.layerSpacing = 12
      },
      { history: false },
    )

    // The person switches to another tab while the recording runs, and then closes this one.
    hidePage()
    leavePage()
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(labels(autosaved()!)).toContain('Work')
    expect(autosaved()!.settings).toMatchObject({ background, layerSpacing })

    // The recording ends: the document is as it went in, and the slot never held anything else.
    store.cancel()
    useUI.getState().setExporting(false)
    vi.advanceTimersByTime(AUTOSAVE_MAX_WAIT_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(autosaved()).toEqual(openDocument())
  })

  it('writes what changed during an export once it has ended, and the last chance is one again', () => {
    initPersistence()
    edit('Work')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    useUI.getState().setExporting(true)
    // Not the person (nobody can edit while an export runs): a change that reached the document some other way.
    edit('Arrived during the recording')
    hidePage()
    expect(labels(autosaved()!)).not.toContain('Arrived during the recording')

    // It waits for the export to end, hidden page or not.
    useUI.getState().setExporting(false)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('Arrived during the recording')

    showPage()
    edit('After the recording')
    hidePage()
    expect(labels(autosaved()!)).toContain('After the recording')
  })

  it('remembers the view as it was when an export began, not where a clip has turned the camera to', () => {
    const before = { position: [400, 300, 500], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
    const turned = { ...before, position: [-500, 300, 400] }
    const camera = bridge.camera
    let pose = before
    bridge.camera = { getPose: () => pose } as unknown as typeof bridge.camera
    try {
      initPersistence()
      edit('Work')
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
      const remembered = (): unknown => JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? 'null')?.pose ?? null
      expect(remembered()).toBeNull()

      useUI.getState().setExporting(true)
      expect(remembered()).toEqual(before)
      pose = turned
      hidePage()
      leavePage()
      expect(remembered()).toEqual(before)

      // With the export over, the view is remembered again as it is when the page goes.
      useUI.getState().setExporting(false)
      leavePage()
      expect(remembered()).toEqual(turned)
    } finally {
      bridge.camera = camera
    }
  })

  it('writes at once when the page is hidden', () => {
    initPersistence()
    edit('Just in time')
    hidePage()
    expect(labels(autosaved()!)).toContain('Just in time')
  })

  it('writes at once when the page is left, even in the middle of a drag', () => {
    initPersistence()
    const store = useDoc.getState()
    const id = edit('Half moved')
    store.begin()
    store.updateNode(id, { position: { x: 777 } })
    leavePage()
    expect(autosaved()!.nodes[id].position.x).toBe(777)

    // With that written there is nothing left to wait for: no timer keeps ticking while the drag goes on.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('does not write when the page merely becomes visible again', () => {
    initPersistence()
    edit()
    showPage()
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()
  })

  it('stops when persistence is shut down', () => {
    initPersistence()
    shutdownPersistence()
    edit()
    vi.advanceTimersByTime(60_000)
    leavePage()
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()
  })

  it('drops a write that was still waiting when persistence was shut down', () => {
    initPersistence()
    edit()
    shutdownPersistence()
    vi.advanceTimersByTime(60_000)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()
  })

  it('writes once per change even if startup ran twice', () => {
    initPersistence()
    initPersistence()
    const writes = watchWrites()
    edit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
  })

  it('writes a switch of shape theme once, though it restyles the shapes of every diagram', () => {
    registerShapeTheme({ id: 'toys', name: 'Toys', description: 'For tests.' }, { service: ARTWORK, database: SMALL_ARTWORK })
    initPersistence()
    const store = () => useDoc.getState()
    const layerId = store().doc.layers[0].id
    store().setShapeTheme('classic')
    const service = store().addNode({ layerId, concept: 'service', x: 0 })
    const database = store().addNode({ layerId, concept: 'database', x: 300 })
    store().addNode({ layerId, concept: 'queue', x: 600 })
    store().createSubDiagram(service)
    store().enterDiagram(service)
    const inner = store().addNode({ layerId: store().doc.layers[0].id, concept: 'service' })
    store().exitDiagram()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(autosaved()!.settings.shapeTheme).toBe('classic')
    expect(autosaved()!.nodes[service].kind).toBe('roundedBox')

    const writes = watchWrites()
    store().setShapeTheme('toys')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1)
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    vi.advanceTimersByTime(1)
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    vi.advanceTimersByTime(60_000)
    expect(writes(AUTOSAVE_KEY)).toBe(1)

    // What was written is the whole re-skinned document: the theme, and every shape the theme has artwork for.
    const stored = autosaved()!
    expect(stored).toEqual(saved(openDocument()))
    expect(stored.settings.shapeTheme).toBe('toys')
    expect(stored.nodes[service]).toMatchObject({ kind: 'art', art: 'toys/service' })
    expect(stored.nodes[database]).toMatchObject({ kind: 'art', art: 'toys/database' })
    expect(Object.values(stored.diagrams!)[0].nodes[inner]).toMatchObject({ kind: 'art', art: 'toys/service' })
    expect(stored.nodes[service].explodesTo).toBe(Object.keys(stored.diagrams!)[0])

    // It comes back from a reload as it was (which writes nothing), and switching back is one more write.
    const themed = saved(openDocument())
    reload()
    expect(openDocument()).toEqual(themed)
    expect(toasts.messages()).toEqual([])
    expect(writes(AUTOSAVE_KEY)).toBe(1)
    useDoc.getState().setShapeTheme('classic')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(writes(AUTOSAVE_KEY)).toBe(2)
    expect(autosaved()!.nodes[service].kind).toBe('roundedBox')
    expect(autosaved()!.nodes[service]).not.toHaveProperty('art')
  })

  it('keeps a shape made of its own artwork across a reload', () => {
    initPersistence()
    const { doc, addNode } = useDoc.getState()
    const id = addNode({ layerId: doc.layers[0].id, artSvg: ARTWORK, label: 'Drawn' })
    const before = openDocument()
    expect(before.nodes[id]).toMatchObject({ kind: 'art', artSvg: ARTWORK })
    reload()
    expect(openDocument()).toEqual(before)
    expect(toasts.messages()).toEqual([])
  })
})

describe('restoring the autosaved diagram', () => {
  it('brings the diagram back after a reload, exactly as it was', () => {
    initPersistence()
    const id = edit('Survivor')
    useDoc.getState().updateNode(id, { style: { fill: '#ff6b63' }, sim: { role: 'source' } })
    useDoc.getState().renameDocument('My architecture')
    const before = openDocument()

    reload()
    expect(openDocument()).toEqual(before)
    expect(openDocument()).not.toBe(before)
    expect(useDoc.getState().past).toEqual([])
    expect(toasts.messages()).toEqual([])
  })

  it('needs no pause before the reload: leaving the page is enough', () => {
    initPersistence()
    edit('Typed a moment ago')
    reload()
    expect(labels()).toContain('Typed a moment ago')
  })

  it('keeps the unsaved-changes mark across a reload, and its absence once the diagram was saved to a file', () => {
    initPersistence()
    expect(useDoc.getState().dirty).toBe(false)
    edit()
    reload()
    expect(useDoc.getState().dirty).toBe(true)
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: false })

    useDoc.getState().markSaved()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(autosaveMeta()).toEqual({ dirty: false, withoutPictures: false })
    reload()
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('treats a stored diagram of unknown standing as unsaved', () => {
    initPersistence()
    edit()
    leavePage()
    for (const meta of [null, 'not json', '[]', '{"dirty":"yes"}']) {
      if (meta === null) localStorage.removeItem(AUTOSAVE_META_KEY)
      else localStorage.setItem(AUTOSAVE_META_KEY, meta)
      shutdownPersistence()
      initPersistence()
      expect(useDoc.getState().dirty).toBe(true)
    }
  })

  it('does not rewrite what it has just read', () => {
    initPersistence()
    edit()
    leavePage()
    shutdownPersistence()
    const writes = watchWrites()
    initPersistence()
    vi.advanceTimersByTime(60_000)
    leavePage()
    expect(writes(AUTOSAVE_KEY)).toBe(0)
    expect(writes(AUTOSAVE_META_KEY)).toBe(0)
  })
})

describe('when the browser will not store the diagram', () => {
  const TOO_LARGE = 'This diagram is too large to keep in the browser. Save it to a file so you do not lose your work.'

  it('says so once, however many changes follow', () => {
    initPersistence()
    fillStorage()
    for (let i = 0; i < 8; i++) {
      edit()
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    }
    hidePage()
    leavePage()
    expect(toasts.all).toEqual([expect.objectContaining({ message: TOO_LARGE, tone: 'error' })])
  })

  it('carries on when there is room again, and says so anew the next time there is not', () => {
    initPersistence()
    const full = fillStorage()
    edit('Did not fit')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(localStorage.getItem(AUTOSAVE_KEY)).toBeNull()

    full.mockRestore()
    edit('Fits again')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toEqual(expect.arrayContaining(['Did not fit', 'Fits again']))
    expect(toasts.matching(/too large/)).toHaveLength(1)

    fillStorage()
    edit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    edit()
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(toasts.matching(/too large/)).toHaveLength(2)
  })

  it('keeps the last version that fitted rather than nothing', () => {
    initPersistence()
    edit('Fitted')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    fillStorage()
    edit('Did not fit')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('Fitted')
    expect(labels(autosaved()!)).not.toContain('Did not fit')
  })

  it('stores the diagram without its pictures when that is what fits, and says what was left out', () => {
    initPersistence()
    const picture = `data:image/png;base64,${'A'.repeat(40_000)}`
    const { doc } = useDoc.getState()
    const image = createNode({ id: 'n_shot', kind: 'image', layerId: doc.layers[0].id, label: 'Screenshot', imageSrc: picture })
    useDoc.getState().apply((d) => {
      d.nodes[image.id] = image
    })
    fillStorage((_key, value) => value.length > 20_000)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)

    const stored = autosaved()!
    expect(stored.nodes.n_shot).toEqual({ ...image, imageSrc: undefined })
    expect(stored.nodes.n_shot).not.toHaveProperty('imageSrc')
    expect({ ...stored, nodes: { ...stored.nodes, n_shot: image } }).toEqual(openDocument())
    // The diagram on the stage keeps its picture.
    expect(openDocument().nodes.n_shot.imageSrc).toBe(picture)
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: true })
    expect(toasts.messages()).toEqual([
      'This diagram is too large to keep in the browser with its pictures. Save it to a file so you do not lose them.',
    ])

    // More edits: still stored, still without pictures, and no second toast.
    edit('After the picture')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(labels(autosaved()!)).toContain('After the picture')
    expect(toasts.all).toHaveLength(1)
  })

  it('explains the missing pictures when such a diagram is restored', () => {
    initPersistence()
    const { doc } = useDoc.getState()
    const image = createNode({ id: 'n_shot', kind: 'image', layerId: doc.layers[0].id, imageSrc: `data:image/png;base64,${'A'.repeat(40_000)}` })
    useDoc.getState().apply((d) => {
      d.nodes[image.id] = image
    })
    const full = fillStorage((_key, value) => value.length > 20_000)
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    full.mockRestore()
    toasts.clear()

    reload()
    expect(openDocument().nodes.n_shot.kind).toBe('image')
    expect(openDocument().nodes.n_shot).not.toHaveProperty('imageSrc')
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message:
          'This diagram was too large to keep in the browser with its pictures, so they are missing. ' +
          'Open the file you saved to get them back.',
        tone: 'error',
      }),
    ])

    // From here on what is stored is the whole of the diagram again, and the next visit has nothing to explain.
    edit()
    toasts.clear()
    reload()
    expect(autosaveMeta()).toEqual({ dirty: true, withoutPictures: false })
    expect(toasts.all).toEqual([])
  })

  it('gives up the set-aside copy of an old autosave before giving up anything of the diagram', () => {
    localStorage.setItem(BACKUP_KEY, 'x'.repeat(5000))
    initPersistence()
    // No room for the diagram for as long as the old copy is there.
    fillStorage(() => localStorage.getItem(BACKUP_KEY) !== null)
    edit('Needs the room')
    vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    expect(localStorage.getItem(BACKUP_KEY)).toBeNull()
    expect(autosaved()).toEqual(openDocument())
    expect(toasts.all).toEqual([])
  })

  it('does not call the diagram too large when the store takes nothing at all', () => {
    initPersistence()
    // A quota of nothing, as some private modes have: even a single character is refused.
    fillStorage(() => true)
    for (let i = 0; i < 3; i++) {
      edit()
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    }
    expect(toasts.messages()).toEqual([
      'This browser is not letting Superglass keep your work between visits. Save it to a file so you do not lose it.',
    ])
    expect(localStorage.length).toBe(0)
  })

  it('says so when the browser stores nothing at all for this site', () => {
    initPersistence()
    blockStorage()
    for (let i = 0; i < 3; i++) {
      edit()
      vi.advanceTimersByTime(AUTOSAVE_DELAY_MS)
    }
    leavePage()
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message: 'This browser is not letting Superglass keep your work between visits. Save it to a file so you do not lose it.',
        tone: 'error',
      }),
    ])
  })
})
