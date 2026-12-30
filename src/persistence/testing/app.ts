import { vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { Toast } from '../../store/uiStore'
import { messageLeft } from '../replace'
import { AUTOSAVE_KEY, AUTOSAVE_META_KEY, RECENT_KEY } from '../storage'

/**
 * What the persistence tests share: a diagram to work on, a stand-in for the built-in examples, and ways to play
 * the browser (the page being left, storage filling up, the file dialogs).
 */

/* ----------------------------------------------------------------- diagrams */

/** A small diagram: two shapes and a connector. */
export function diagram(name = 'Payments'): ArchDocument {
  const doc = createDocument(name)
  const layerId = doc.layers[0].id
  const api = createNode({ id: 'n_api', layerId, kind: 'hexagon', label: 'API', x: 0, z: 0 })
  const db = createNode({ id: 'n_db', layerId, kind: 'cylinder', label: 'Orders', x: 320, z: 0 })
  doc.nodes = { [api.id]: api, [db.id]: db }
  const edge = createEdge({ id: 'e_reads', source: api.id, target: db.id, label: 'reads' })
  doc.edges = { [edge.id]: edge }
  return doc
}

/** Adds a shape to the open diagram, the way any edit would, and returns its id. */
export function edit(label = 'New shape'): string {
  const { doc, addNode } = useDoc.getState()
  return addNode({ layerId: doc.layers[0].id, label, x: 40, z: 40 })
}

export function openDocument(): ArchDocument {
  return useDoc.getState().doc
}

export function labels(doc: ArchDocument = openDocument()): string[] {
  return Object.values(doc.nodes).map((node) => node.label)
}

/* ----------------------------------------------------------------- examples */

/**
 * Stands in for `src/samples` (which is somebody else's module, and changes): two examples, 'welcome' being the
 * first-run one. The tests can make the examples unavailable or broken. Use with:
 *
 *   vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())
 */
export const fakeSamples = {
  /** 'missing': `loadSample` finds nothing. 'broken': it throws. */
  state: 'ok' as 'ok' | 'missing' | 'broken',
}

export function fakeSamplesModule() {
  return {
    FIRST_RUN_SAMPLE: 'welcome',
    SAMPLES: [
      { id: 'welcome', name: 'Welcome', description: 'The first-run example.' },
      { id: 'tiny', name: 'Tiny', description: 'Another example.' },
    ],
    loadSample: (id: string): ArchDocument | null => {
      if (fakeSamples.state === 'broken') throw new Error('the examples are broken')
      if (fakeSamples.state === 'missing') return null
      if (id === 'welcome') return diagram('Welcome example')
      if (id === 'tiny') return diagram('Tiny example')
      return null
    },
  }
}

/* ------------------------------------------------------------------- toasts */

/**
 * Records everything the person is told from now on, as it is said. Taken at the source (the store's `toast`
 * action) rather than read off the toasts on screen: the store drops a toast after a few seconds, keeps only
 * the last few, and shows a message that is still up only once however often it is said, so the screen alone
 * cannot answer "was the person told exactly once?" or "were they told again?".
 */
export function recordToasts() {
  const all: Toast[] = []
  const say = useUI.getState().toast
  let serial = 0
  useUI.setState({
    toast: (message, tone = 'info') => {
      all.push({ id: ++serial, message, tone })
      say(message, tone)
    },
  })
  /** Every message read so far has left the screen, as the screen itself says of one that goes (`messageLeft`). */
  const allLeft = (): void => all.forEach((toast) => messageLeft(toast.message))
  return {
    all,
    messages: () => all.map((toast) => toast.message),
    /** The toasts whose text matches, for counting. */
    matching: (pattern: RegExp) => all.filter((toast) => pattern.test(toast.message)),
    clear: () => {
      allLeft()
      all.length = 0
    },
    stop: () => {
      allLeft()
      useUI.setState({ toast: say })
    },
  }
}

/* ----------------------------------------------------------------- the page */

/** Sets the query string the app was "opened" with: `visit('?sample=tiny')`. */
export function visit(search = ''): void {
  window.history.replaceState(null, '', `/${search}`)
}

/** Whether the browser would put its "Leave site?" question to the person if the page were left right now. */
export function askedOnLeaving(): boolean {
  const leaving = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leaving)
  return leaving.defaultPrevented
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
}

/** The tab goes to the background (or the window is minimised). */
export function hidePage(): void {
  setVisibility('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
}

export function showPage(): void {
  setVisibility('visible')
  document.dispatchEvent(new Event('visibilitychange'))
}

/** The page is being closed, reloaded or navigated away from. */
export function leavePage(): void {
  window.dispatchEvent(new Event('pagehide'))
}

/* ------------------------------------------------------------------ storage */

/** The autosaved diagram as it is in storage right now, or null. */
export function autosaved(): ArchDocument | null {
  const text = localStorage.getItem(AUTOSAVE_KEY)
  return text === null ? null : parseDocument(text).doc
}

/** Everything in storage, key by key. */
export function storageContents(): Record<string, string> {
  const contents: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key !== null) contents[key] = localStorage.getItem(key) ?? ''
  }
  return contents
}

/**
 * What is stored about the autosaved copy that a person would care about: whether it has unsaved changes and
 * whether it lost pictures. (Which diagram it is and which tab wrote it are stored beside those: `autosaveStamp`.)
 */
export function autosaveMeta(): unknown {
  const text = localStorage.getItem(AUTOSAVE_META_KEY)
  if (text === null) return null
  const { dirty, withoutPictures } = JSON.parse(text) as Record<string, unknown>
  return { dirty, withoutPictures }
}

/** Which diagram the autosave slot holds and which write of which tab put it there. */
export function autosaveStamp(): { id?: string; rev?: string } | null {
  const text = localStorage.getItem(AUTOSAVE_META_KEY)
  if (text === null) return null
  const { id, rev } = JSON.parse(text) as { id?: string; rev?: string }
  return { id, rev }
}

/** The recent diagrams as storage lists them, most recent first. */
export function storedRecent(): Array<{ id: string; name: string; unsaved: boolean; key: string }> {
  return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
}

/** The most recent of the recent diagrams as it is in storage: the one "Reopen previous" brings back. Null when none. */
export function latestKept(): ArchDocument | null {
  const [entry] = storedRecent()
  const text = entry ? localStorage.getItem(entry.key) : null
  return text === null ? null : parseDocument(text).doc
}

/** A recent diagram as it is in storage, by name, or null when storage holds none by that name. */
export function recentlyKept(name: string): ArchDocument | null {
  const entry = storedRecent().find((candidate) => candidate.name === name)
  const text = entry ? localStorage.getItem(entry.key) : null
  return text === null ? null : parseDocument(text).doc
}

/**
 * Another tab writes to storage: the value is put there and this page is told, the way a browser tells every
 * tab but the one that wrote.
 */
export function otherTabWrites(key: string, value: string | null): void {
  const oldValue = localStorage.getItem(key)
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
  window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage }))
}

/**
 * Makes storage refuse writes the way a browser does when the site's quota is all but used up.
 * `refuses` decides which writes fail; the others go through. By default nothing longer than a few characters
 * fits, which is what a full store looks like from the inside.
 */
export function fillStorage(refuses: (key: string, value: string) => boolean = (_key, value) => value.length > 64) {
  const write = Storage.prototype.setItem
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (refuses(key, value)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    write.call(this, key, value)
  })
}

/** Makes every use of storage fail the way it does when the browser blocks storage for the site. */
export function blockStorage(): void {
  const blocked = () => {
    throw new DOMException('The operation is insecure.', 'SecurityError')
  }
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked)
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked)
}

/** How many times each key has been written since `watchWrites()` was called. */
export function watchWrites() {
  const spy = vi.spyOn(Storage.prototype, 'setItem')
  return (key: string) => spy.mock.calls.filter(([written]) => written === key).length
}

/* -------------------------------------------------------------------- files */

export function jsonFile(name: string, text: string): File {
  return new File([text], name, { type: 'application/json' })
}

export interface Download {
  name: string
  text: () => Promise<string>
}

/** Catches downloads (a click on a link with a `download` name) instead of letting jsdom try to navigate. */
export function catchDownloads(): Download[] {
  const blobs = new Map<string, Blob>()
  const downloads: Download[] = []
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    const url = `blob:arch3d-test/${blobs.size + 1}`
    blobs.set(url, blob as Blob)
    return url
  })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    const blob = blobs.get(this.href)
    if (!blob) throw new Error(`A link was clicked that is not a download: ${this.href}`)
    downloads.push({ name: this.download, text: () => blob.text() })
  })
  return downloads
}

/** A file on "disk" behind a File System Access handle: readable, and writable unless told otherwise. */
export function diskFile(name: string, contents = '') {
  const file = {
    name,
    contents,
    /** Every version written to the file, oldest first. */
    writes: [] as string[],
    /** Set to make the next write fail with a DOMException of this name ('NotAllowedError', 'AbortError', …). */
    failWith: null as string | null,
    handle: null as unknown as FileSystemFileHandle,
  }
  file.handle = {
    kind: 'file',
    name,
    getFile: async () => jsonFile(name, file.contents),
    createWritable: async () => {
      if (file.failWith) throw new DOMException('The write was not allowed.', file.failWith)
      let pending = ''
      return {
        write: async (data: string) => {
          pending += data
        },
        // As on a real disk, the file only changes when the stream is closed.
        close: async () => {
          file.contents = pending
          file.writes.push(pending)
        },
        abort: async () => undefined,
      }
    },
  } as unknown as FileSystemFileHandle
  return file
}

type Pickers = {
  showSaveFilePicker?: (options: { suggestedName?: string }) => Promise<FileSystemFileHandle>
  showOpenFilePicker?: () => Promise<FileSystemFileHandle[]>
}

/**
 * Gives the window the File System Access dialogs, as Chrome and Edge have them. Each answers with the handle
 * given, or rejects the way the real one does when the dialog is dismissed (null) or may not be shown (an error name).
 */
export function installPickers(answers: { save?: FileSystemFileHandle | null | string; open?: FileSystemFileHandle | null | string }) {
  const answer = async (value: FileSystemFileHandle | null | string | undefined): Promise<FileSystemFileHandle> => {
    if (value === null || value === undefined) throw new DOMException('The user aborted a request.', 'AbortError')
    if (typeof value === 'string') throw new DOMException('Not now.', value)
    return value
  }
  const host = window as unknown as Pickers
  const save = vi.fn(async (_options: { suggestedName?: string }) => answer(answers.save))
  const open = vi.fn(async () => [await answer(answers.open)])
  host.showSaveFilePicker = save
  host.showOpenFilePicker = open
  return { save, open }
}

export function removePickers(): void {
  const host = window as unknown as Pickers
  delete host.showSaveFilePicker
  delete host.showOpenFilePicker
}

/** Answers the next file input the app opens: with the file, or by dismissing the dialog (null). */
export function answerFileInput(file: File | null) {
  return vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    if (this.type !== 'file') return
    if (file === null) {
      this.dispatchEvent(new Event('cancel'))
      return
    }
    Object.defineProperty(this, 'files', { value: [file], configurable: true })
    this.dispatchEvent(new Event('change'))
  })
}
