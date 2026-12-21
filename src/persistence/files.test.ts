// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerShapeTheme } from '../art/registry'
import { DRAWIO_LIMITS } from '../drawio/limits'
import { findingsListedAgain } from '../factory/advice'
import { readFactory } from '../factory/engine'
import { TELL_BYTES } from '../drop/tell'
import { FILE_LIMITS } from '../files/limits'
import { drawio } from '../import/drawio/format'
import { anyFileOf } from '../import/firstWords'
import { FORMATS } from '../import/formats'
import type { ArchDocument } from '../model/types'
import { LIMITS, mostFileBytes, parseDocument, serializeDocument } from '../model/validate'
import { TECH } from '../name.mjs'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { bakery, savedWithOldKey } from '../testing/olderFileOfAgents'
import { boxWithALine, savedBefore, STOOD_AFTER_A_QUARTER } from '../testing/savedBefore'
import { STRANGERS_NAME_ALONE, strangersName } from '../testing/strangersName'
import { keeping } from '../ui/chrome/keeping'
import { keepingFacts } from '../ui/chrome/useKeeping'
import { barGoes, LOAD_BOUND, useConverting, waits } from './converting'
import { countsListedAgain, openDocumentFromText } from './documents'
import { openDocumentFromFile, openedFilesOf, pickFile, pickSaveLocation, saveDocumentToFile } from './files'
import type { FileSort } from './files'
import { initPersistence, openFromFile, reopenPrevious, saveToFile, shutdownPersistence, startNewDocument, useKeeping } from './index'
import { repairList } from './notify'
import { fileOf } from './openFile'
import { noteFile } from './opened'
import {
  answerFileInput,
  catchDownloads,
  diagram,
  diskFile,
  edit,
  installPickers,
  jsonFile,
  labels,
  latestKept,
  leavePage,
  openDocument,
  recordToasts,
  removePickers,
  showPage,
  storedRecent,
  visit,
} from './testing/app'
import type { Download } from './testing/app'
import { ARTWORK, SMALL_ARTWORK } from './testing/documents'

vi.mock('../samples', async () => (await import('./testing/app')).fakeSamplesModule())

/** The ending that a new file of a drawing gets, and the one that only a file that is there can have. */
const WRITTEN = TECH.drawing.written
const OTHER = TECH.drawing.read.find((end) => end !== WRITTEN) ?? WRITTEN

/** What a key of the app begins with as it is declared, and under the first other word that is read. */
const KEYS_WRITTEN = TECH.browserPrefix.written
const KEYS_OTHER = TECH.browserPrefix.read.find((prefix) => prefix !== KEYS_WRITTEN) ?? KEYS_WRITTEN
/** The technical word that such a prefix is made of. */
const wordOf = (prefix: string): string => [TECH.word, ...TECH.earlier][TECH.browserPrefix.read.indexOf(prefix)]

let toasts: ReturnType<typeof recordToasts>
let downloads: Download[]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  localStorage.clear()
  // What a tab remembers for itself: the diagram it has open and where it was looking.
  sessionStorage.clear()
  visit()
  // Every test starts as a first visit does: the "Welcome example" open, nothing stored.
  initPersistence()
  toasts = recordToasts()
  downloads = catchDownloads()
})

afterEach(() => {
  shutdownPersistence()
  toasts.stop()
  removePickers()
  Object.defineProperty(navigator, 'webdriver', { value: undefined, configurable: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
  showPage()
})

describe('saving where the browser can only download', () => {
  it('downloads <name>.superglass.json holding the whole diagram, and marks it saved', async () => {
    useDoc.getState().renameDocument('Payments platform')
    edit('Ledger')
    const doc = openDocument()
    expect(useDoc.getState().dirty).toBe(true)

    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads).toHaveLength(1)
    expect(downloads[0].name).toBe('Payments platform.superglass.json')
    const text = await downloads[0].text()
    expect(text).toBe(serializeDocument(doc))
    expect(parseDocument(text)).toEqual({ doc, warnings: [], repairs: 0, kept: [] })
    expect(useDoc.getState().dirty).toBe(false)
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Downloaded “Payments platform.superglass.json”.', tone: 'success' })])
  })

  it('proposes for a drawing that is known to live in a file the ending of that file: by the tab’s memory, then by the list of opened files', async () => {
    const doc = diagram('Checkout')
    answerFileInput(jsonFile(`Checkout${OTHER}`, serializeDocument(doc)))
    expect(await openDocumentFromFile()).toBe(true)
    // The list is told of another file of the same drawing, of the ending that is written: the tab's memory goes before it.
    noteFile(doc.id, doc.name, `Elsewhere${WRITTEN}`, false)
    edit('Ledger')
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads.map((download) => download.name)).toEqual([`Checkout${OTHER}`])

    // A new tab of the browser shows the same drawing and remembers no file: the list alone knows where it lives.
    leavePage()
    shutdownPersistence()
    sessionStorage.clear()
    initPersistence()
    expect([openDocument().id, useKeeping.getState().fileName]).toEqual([doc.id, null])
    edit('Journal')
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads.map((download) => download.name)).toEqual([`Checkout${OTHER}`, `Checkout${OTHER}`])
  })

  it('says the name of the download between marks that the name cannot close: it is made of the drawing’s name, which may be a stranger’s words', async () => {
    useDoc.getState().renameDocument('Plan. A sentence ”of its own“')
    edit('Ledger')
    await saveDocumentToFile()
    expect(toasts.messages()).toEqual(['Downloaded “Plan. A sentence ’of its own‘.superglass.json”.'])
  })

  it('names the download in the sentence of where the work is kept between marks that the name cannot close: it is made of the drawing’s own name', async () => {
    useDoc.getState().renameDocument('Plan. A sentence ”of its own“')
    edit('Ledger')
    await saveDocumentToFile()
    expect(keeping(keepingFacts()).detail).toBe('Everything in this diagram is in “Plan. A sentence ’of its own‘.superglass.json”.')
  })

  it('saves a themed diagram and its artwork, and opens the file as the same diagram', async () => {
    registerShapeTheme({ id: 'toys', name: 'Toys', description: 'For tests.' }, { service: ARTWORK })
    const store = () => useDoc.getState()
    const layerId = store().doc.layers[0].id
    store().setShapeTheme('toys')
    const themed = store().addNode({ layerId, concept: 'service' })
    const own = store().addNode({ layerId, artSvg: SMALL_ARTWORK, label: 'Drawn' })
    const doc = openDocument()
    expect(doc.nodes[themed]).toMatchObject({ kind: 'art', art: 'toys/service' })

    await saveDocumentToFile()
    const text = await downloads[0].text()
    expect(JSON.parse(text).settings.shapeTheme).toBe('toys')

    startNewDocument()
    toasts.clear()
    expect(await openDocumentFromFile(jsonFile('Themed.superglass.json', text))).toBe(true)
    expect(openDocument()).toEqual(doc)
    expect(openDocument().nodes[own].artSvg).toBe(SMALL_ARTWORK)
    // Nothing was repaired, so nothing is said beyond what opening a file always says.
    expect(toasts.messages().join(' ')).not.toMatch(/repair|problem/i)
  })

  it('gives the file a name any file system accepts', async () => {
    useDoc.getState().renameDocument('Q3/Q4: "Payments" <v2>?')
    await saveDocumentToFile()
    expect(downloads[0].name).toBe('Q3 Q4 Payments v2.superglass.json')
  })

  it('leaves no link behind in the page', async () => {
    await saveDocumentToFile()
    expect(document.querySelectorAll('a[download]')).toHaveLength(0)
  })

  it('saveToFile() does the same without anything to wait for', async () => {
    edit()
    expect(saveToFile()).toBeUndefined()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0].name).toBe('Welcome example.superglass.json')
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('saveToFile() reports a failure instead of leaving a promise to reject', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('Out of memory')
    })
    edit()
    saveToFile()
    await vi.waitFor(() => expect(toasts.all).toHaveLength(1))
    expect(toasts.all[0]).toMatchObject({ message: 'The diagram could not be saved. Out of memory.', tone: 'error' })
    expect(useDoc.getState().dirty).toBe(true)
    expect(logged).toHaveBeenCalled()
  })
})

describe('saving where the browser can write files in place', () => {
  it('asks where to save the first time, then writes straight back to that file', async () => {
    const file = diskFile('Welcome example.superglass.json')
    const { save } = installPickers({ save: file.handle })

    edit('First')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({ suggestedName: 'Welcome example.superglass.json' })
    expect(file.contents).toBe(serializeDocument(openDocument()))
    expect(useDoc.getState().dirty).toBe(false)

    edit('Second')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(save).toHaveBeenCalledTimes(1)
    expect(file.writes).toHaveLength(2)
    expect(labels(parseDocument(file.contents).doc)).toEqual(expect.arrayContaining(['First', 'Second']))
    expect(downloads).toEqual([])
    expect(toasts.messages()).toEqual(['Saved “Welcome example.superglass.json”.', 'Saved “Welcome example.superglass.json”.'])
  })

  it.each<[browser: string, prefix: string, held: string[]]>([
    ['a browser of the word that is not written', KEYS_OTHER, [`${KEYS_OTHER}names`]],
    ['a browser that holds no key', KEYS_WRITTEN, []],
  ])('hands the dialogs of Save and of Open the id of the word in use, a dash and the sort’s own part: in %s', async (_browser, prefix, held) => {
    localStorage.clear()
    for (const key of held) localStorage.setItem(key, 'on')
    const saved = diskFile(`Welcome example${WRITTEN}`)
    const opened = diskFile(`Payments${WRITTEN}`, serializeDocument(diagram('Payments')))
    const { save, open } = installPickers({ save: saved.handle, open: opened.handle })
    const notes: FileSort = { id: 'notes', types: [], accept: '.txt' }

    await pickSaveLocation('notes.txt', notes)
    await pickFile(notes)
    edit()
    expect(await saveDocumentToFile()).toBe('saved')
    expect(await openDocumentFromFile()).toBe(true)

    for (const dialog of [save, open]) {
      expect(dialog).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: `${wordOf(prefix)}-notes` }))
      expect(dialog).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: `${wordOf(prefix)}-diagram` }))
    }
  })

  it('does nothing at all when the dialog is dismissed', async () => {
    installPickers({ save: null })
    edit()
    expect(await saveDocumentToFile()).toBe('cancelled')
    expect(downloads).toEqual([])
    expect(toasts.all).toEqual([])
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('downloads when the dialog may not be shown', async () => {
    installPickers({ save: 'SecurityError' })
    edit()
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads).toHaveLength(1)
    expect(useDoc.getState().dirty).toBe(false)
  })

  it('downloads in a scripted browser, where the dialog rejects as if it had been dismissed', async () => {
    const { save } = installPickers({ save: null })
    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    edit()
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(save).not.toHaveBeenCalled()
    expect(downloads).toHaveLength(1)
  })

  describe('never writes a diagram into the file of another', () => {
    /** Saves the open diagram to a file of its own, then returns that file and a way to tell where the next save went. */
    async function savedToItsOwnFile() {
      const mine = diskFile('Mine.superglass.json')
      const pickers = installPickers({ save: mine.handle })
      edit('Mine')
      await saveDocumentToFile()
      const elsewhere = diskFile('Elsewhere.superglass.json')
      pickers.save.mockImplementation(async () => elsewhere.handle)
      pickers.save.mockClear()
      return { mine, saved: mine.contents, elsewhere, asked: () => pickers.save.mock.calls.length }
    }

    const replacements: Array<[how: string, replace: (saved: string) => unknown]> = [
      ['New', () => startNewDocument()],
      ['an example opened by another part of the app', () => useDoc.getState().setDocument(diagram('Example'))],
      // Same diagram id as the saved one: it is the replacement, not the id, that cuts the link to the file.
      ['a copy of the same diagram dropped on the stage', (saved) => openDocumentFromFile(jsonFile('Copy.superglass.json', saved))],
      ['the same diagram opened from pasted text', (saved) => openDocumentFromText(saved)],
      ['Reopen previous, twice, which brings the saved diagram back from the browser', () => {
        startNewDocument()
        reopenPrevious()
      }],
      // Not something the app does, and not recognisable as a replacement: the diagram id is the last line of defence.
      ['a diagram put straight into the store, past every action', () => useDoc.setState({ doc: diagram('Sneaked in'), dirty: true })],
    ]
    it.each(replacements)('after %s', async (_how, replace) => {
      const { mine, saved, elsewhere, asked } = await savedToItsOwnFile()
      await replace(saved)
      edit('Something else entirely')
      expect(await saveDocumentToFile()).toBe('saved')
      expect(asked()).toBe(1)
      expect(mine.contents).toBe(saved)
      expect(mine.writes).toHaveLength(1)
      expect(labels(parseDocument(elsewhere.contents).doc)).toContain('Something else entirely')
    })
  })

  it('downloads the diagram when its file cannot be written, and asks afresh next time', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const file = diskFile('On a full disk.superglass.json')
    const { save } = installPickers({ save: file.handle })
    await saveDocumentToFile()
    toasts.clear()

    file.failWith = 'NoModificationAllowedError'
    edit('Must not be lost')
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(downloads).toHaveLength(1)
    expect(labels(parseDocument(await downloads[0].text()).doc)).toContain('Must not be lost')
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message: '“On a full disk.superglass.json” could not be written, so the diagram was downloaded as “Welcome example.superglass.json” instead.',
        // Not a success, not a loss either.
        tone: 'info',
      }),
    ])
    expect(useDoc.getState().dirty).toBe(false)
    expect(logged).toHaveBeenCalled()

    file.failWith = null
    await saveDocumentToFile()
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('takes no for an answer when the browser asks whether the file may be changed', async () => {
    const file = diskFile('Read only.superglass.json', serializeDocument(diagram('Read only')))
    installPickers({ open: file.handle, save: null })
    await openDocumentFromFile()
    toasts.clear()

    file.failWith = 'NotAllowedError'
    edit('Changed')
    expect(await saveDocumentToFile()).toBe('cancelled')
    expect(downloads).toEqual([])
    expect(file.writes).toEqual([])
    expect(useDoc.getState().dirty).toBe(true)
    expect(toasts.all).toEqual([
      expect.objectContaining({ message: '“Read only.superglass.json” was not changed. Save again to choose where the diagram goes.', tone: 'info' }),
    ])
  })

  it('names the file in each of its three sentences by its name cut, on one line and between quotation marks, where a stranger laid marks that turn the words and break the line in a name of the greatest length', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const file = diskFile(strangersName('.superglass.json'))
    installPickers({ save: file.handle })
    edit('First')
    await saveDocumentToFile()
    file.failWith = 'NotAllowedError'
    edit('Second')
    await saveDocumentToFile()
    file.failWith = 'NoModificationAllowedError'
    await saveDocumentToFile()
    expect(toasts.messages()).toEqual([
      `Saved ${STRANGERS_NAME_ALONE}.`,
      `${STRANGERS_NAME_ALONE} was not changed. Save again to choose where the diagram goes.`,
      `${STRANGERS_NAME_ALONE} could not be written, so the diagram was downloaded as “Welcome example.superglass.json” instead.`,
    ])
  })

  it('says “the file” where nothing of the name of the file that it wrote shows', async () => {
    installPickers({ save: diskFile('\u202e\u2028').handle })
    edit('First')
    await saveDocumentToFile()
    expect(toasts.messages()).toEqual(['Saved the file.'])
  })

  it('does not call the diagram saved if it changed while the file was being written', async () => {
    const file = diskFile('Slow disk.superglass.json')
    installPickers({ save: file.handle })
    const slow = file.handle.createWritable.bind(file.handle)
    vi.spyOn(file.handle, 'createWritable').mockImplementation(async () => {
      const stream = await slow()
      // The person keeps working while the disk is busy.
      edit('Added during the save')
      return stream
    })
    edit('Before the save')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(labels(parseDocument(file.contents).doc)).not.toContain('Added during the save')
    expect(useDoc.getState().dirty).toBe(true)
  })
})

describe('opening a file', () => {
  it('opens the given file and says which', async () => {
    const payments = diagram('Payments')
    await openFromFile(jsonFile('Payments.superglass.json', serializeDocument(payments)))
    expect(openDocument()).toEqual(payments)
    expect(useDoc.getState().dirty).toBe(false)
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Opened “Payments.superglass.json”.', tone: 'success' })])
  })

  it('a drawing saved while the sides of an end turned with its shape opens with its lines where they stood, with nothing to save and nothing to undo', async () => {
    await openFromFile(jsonFile('Before.superglass.json', savedBefore(boxWithALine(90))))
    expect(openDocument().edges.line.source).toEqual(STOOD_AFTER_A_QUARTER)
    expect(useDoc.getState().dirty).toBe(false)
    expect(useDoc.getState().past).toEqual([])
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Opened “Before.superglass.json”.', tone: 'success' })])
  })

  it('a file whose factory part carries the key of an older copy of the app opens with its name alone, with nothing to save and nothing to undo, and is saved without the key', async () => {
    const stored = serializeDocument({ ...diagram('Timber yard'), factory: { scenarios: [], kinds: [], office: { from: 7, to: 15, weekends: false }, kept: [] } })
    const older = stored.replace('"factory": {', '"factory": {\n    "picture": true,')
    expect(older).toContain('"picture": true')
    await openFromFile(jsonFile('Timber yard.superglass.json', older))
    expect(toasts.messages()).toEqual(['Opened “Timber yard.superglass.json”.'])
    expect([useDoc.getState().dirty, useDoc.getState().past]).toEqual([false, []])
    expect(await saveDocumentToFile()).toBe('downloaded')
    expect(await downloads[downloads.length - 1].text()).toBe(stored)
  })

  describe('a drawing of agents at work that an older copy of the app saved with that key', () => {
    const FILE = 'Bakery line.superglass.json'
    const NAME_ALONE = 'Opened “Bakery line.superglass.json”.'
    /** The count of the window, which says how often it was asked. */
    const asked = vi.fn((doc: ArchDocument) => findingsListedAgain(doc, readFactory(doc)))
    const { appMode } = useUI.getState()

    beforeEach(() => {
      asked.mockClear()
      countsListedAgain(asked)
      useUI.setState({ appMode: 'factory' })
    })
    afterEach(() => useUI.setState({ appMode }))

    /** Nothing to save and nothing to undo. */
    const untouched = (): unknown[] => [useDoc.getState().dirty, useDoc.getState().past]

    it('says once, after its name, how many findings about running it are listed again, asks for the count once, and is saved without the key', async () => {
      const three = bakery('three')
      await openFromFile(jsonFile(FILE, savedWithOldKey(three, true)))
      expect(toasts.all).toEqual([expect.objectContaining({ message: `${NAME_ALONE} 3 findings about running this drawing are listed again.`, tone: 'info' })])
      expect(asked).toHaveBeenCalledTimes(1)
      expect(untouched()).toEqual([false, []])
      expect(await saveDocumentToFile()).toBe('downloaded')
      expect(await downloads[downloads.length - 1].text()).toBe(serializeDocument(three))
    })

    it('says it of one finding in the singular', async () => {
      await openFromFile(jsonFile(FILE, savedWithOldKey(bakery('one'), true)))
      expect(toasts.messages()).toEqual([`${NAME_ALONE} 1 finding about running this drawing is listed again.`])
      expect(untouched()).toEqual([false, []])
    })

    it.each([
      ['without the key', (doc: ArchDocument) => serializeDocument(doc)],
      ['with the key as false', (doc: ArchDocument) => savedWithOldKey(doc, false)],
      ['with the key as the text true', (doc: ArchDocument) => savedWithOldKey(doc, 'true')],
      ['with the key as the number 1', (doc: ArchDocument) => savedWithOldKey(doc, 1)],
    ])('%s opens with its name alone and the count is not asked for', async (_how, written) => {
      await openFromFile(jsonFile(FILE, written(bakery('three'))))
      expect(toasts.all).toEqual([expect.objectContaining({ message: NAME_ALONE, tone: 'success' })])
      expect(asked).toHaveBeenCalledTimes(0)
      expect(untouched()).toEqual([false, []])
    })

    it('opens with its name alone where the same shapes say nothing of how work runs, and the count is not asked for', async () => {
      await openFromFile(jsonFile(FILE, savedWithOldKey(bakery('plain'), true)))
      expect(toasts.messages()).toEqual([NAME_ALONE])
      expect(asked).toHaveBeenCalledTimes(0)
    })

    it('says it of a pasted text as of a file', () => {
      openDocumentFromText(savedWithOldKey(bakery('three'), true))
      expect(toasts.messages()).toEqual(['Opened "Bakery line". 3 findings about running this drawing are listed again.'])
      expect(asked).toHaveBeenCalledTimes(1)
    })

    it('opens with its name alone in Basic, which lists no findings, and the count is not asked for', async () => {
      useUI.setState({ appMode: 'basic' })
      await openFromFile(jsonFile(FILE, savedWithOldKey(bakery('three'), true)))
      expect(toasts.messages()).toEqual([NAME_ALONE])
      expect(asked).toHaveBeenCalledTimes(0)
    })

    it('opens with its name alone where the count cannot be made, and the drawing stands', async () => {
      countsListedAgain(() => {
        throw new Error('no count')
      })
      await openFromFile(jsonFile(FILE, savedWithOldKey(bakery('three'), true)))
      expect(toasts.messages()).toEqual([NAME_ALONE])
      expect(Object.keys(openDocument().nodes)).toEqual(['mixer', 'oven', 'taster'])
      expect(untouched()).toEqual([false, []])
    })
  })

  it('reads a file saved by Windows tools: a byte-order mark and CRLF line ends', async () => {
    const text = `\ufeff${serializeDocument(diagram('From Windows')).replace(/\n/g, '\r\n')}`
    await openFromFile(jsonFile('From Windows.superglass.json', text))
    expect(openDocument().name).toBe('From Windows')
    expect(toasts.messages()).toEqual(['Opened “From Windows.superglass.json”.'])
  })

  it('repairs what it can, says how much, and treats the result as changed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const broken = JSON.parse(serializeDocument(diagram('Payments')))
    broken.nodes.n_api.kind = 'starburst'
    broken.nodes.n_db.layerId = 'l_nowhere'
    await openFromFile(jsonFile('Payments.superglass.json', JSON.stringify(broken)))
    expect(openDocument().nodes.n_api.kind).toBe('roundedBox')
    expect(openDocument().nodes.n_db.layerId).toBe(openDocument().groundLayerId)
    expect(toasts.all).toEqual([
      expect.objectContaining({
        message:
          'Opened “Payments.superglass.json”. 2 problems were repaired. The first: Shape "n_api": "kind" was "starburst", which is not allowed; used "roundedBox".',
        tone: 'info',
      }),
    ])
    expect(useDoc.getState().dirty).toBe(true)
  })

  it('says so when image shapes in the file have no picture, and drops a picture that is not an embedded image', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const doc = JSON.parse(serializeDocument(diagram('Screens')))
    const image = { ...doc.nodes.n_api, kind: 'image' }
    doc.nodes.n_bare = { ...image, id: 'n_bare' }
    doc.nodes.n_ok = { ...image, id: 'n_ok', imageSrc: 'data:image/png;base64,iVBORw0KGgo=' }
    await openFromFile(jsonFile('Screens.superglass.json', JSON.stringify(doc)))
    expect(toasts.all).toEqual([expect.objectContaining({ message: 'Opened “Screens.superglass.json”. 1 image shape in it has no picture.', tone: 'info' })])

    doc.nodes.n_remote = { ...image, id: 'n_remote', imageSrc: 'https://example.com/shot.png' }
    toasts.clear()
    await openFromFile(jsonFile('Screens.superglass.json', JSON.stringify(doc)))
    expect(toasts.messages()).toEqual([
      'Opened “Screens.superglass.json”. 1 problem was repaired: Shape "n_remote": "imageSrc" was not an embedded picture (a base64 "data:image/…" URL); ignored. ' +
        '2 image shapes in it have no picture.',
    ])
  })

  describe('a draw.io file', () => {
    const cell = (attributes: string, geometry: string): string => `<mxCell ${attributes}><mxGeometry ${geometry} as="geometry"/></mxCell>`
    const box = (id: string, label: string, x: number): string => cell(`id="${id}" value="${label}" style="rounded=1;html=1;" vertex="1" parent="1"`, `x="${x}" y="40" width="120" height="60"`)
    const arrow = (id: string, ends: string): string => cell(`id="${id}" edge="1" parent="1" ${ends}`, 'relative="1"')
    const drawn = (...cells: string[]): string => `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`
    const PLAN = drawn(box('a', 'Orders', 40), box('b', 'Billing', 240), arrow('c', 'source="a" target="b"'), arrow('d', 'source="a"'))
    const drawioFile = (name: string, text: string): File => new File([text], name, { type: '' })
    const OPENED = "Opened “plan.drawio” as a new diagram. Left out: 1 connector that ends on no shape. The draw.io file stays as it is."
    const STILL = '“plan.drawio” is still being converted, so nothing else was opened or added. Try again when it is done.'

    /** The waits of the bar, handed in: each is counted and answers at once, and the time stands still. */
    let asked: string[]
    /** The bound of the loading of the reader passes when a row says so: it never passes by itself. */
    let boundPasses: () => void
    /** The reader's part of the page is loaded only once the row lets it come. */
    function readerHeld(): () => void {
      let comes: () => void = () => undefined
      const held = new Promise<void>((resolve) => (comes = resolve))
      vi.doMock('../drawio', async () => {
        await held
        return vi.importActual('../drawio')
      })
      return comes
    }
    /** Every promise that was ready has run. */
    const settled = async (): Promise<void> => {
      for (let turn = 0; turn < 10; turn++) await Promise.resolve()
    }

    beforeEach(() => {
      // No file is being read, whatever the row before left under way.
      barGoes()
      asked = []
      vi.spyOn(waits, 'frame').mockImplementation(async () => void asked.push('frame'))
      boundPasses = () => undefined
      vi.spyOn(waits, 'rest').mockImplementation((ms) => {
        asked.push(`rest ${ms} over ${openDocument().name}`)
        return ms === LOAD_BOUND ? new Promise((resolve) => (boundPasses = resolve)) : Promise.resolve()
      })
      vi.spyOn(waits, 'now').mockReturnValue(0)
    })

    it('shows a bar from the moment that the file is taken to the last report: the file with no per cent, how far it is read with the shapes and connectors so far, then that the diagram is being drawn; the diagram is shown before the bar is asked to stay, and then the bar goes', async () => {
      const before = openDocument().name
      const seen: Array<{ label: string; value: number | null; over: string }> = []
      const stop = useConverting.subscribe(({ bar }, was) => bar && bar !== was.bar && seen.push({ ...bar, over: openDocument().name }))
      expect(await openDocumentFromFile(drawioFile('plan.drawio', PLAN))).toBe(true)
      stop()
      // Before anything of the file is read: its name, and activity with no per cent.
      expect(seen.slice(0, 2)).toEqual([
        { label: 'Converting “plan.drawio”', value: null, over: before },
        { label: 'Converting “plan.drawio”', value: 0, over: before },
      ])
      expect(seen.at(-1)).toEqual({ label: 'Drawing the diagram of “plan.drawio”', value: null, over: before })
      const read = seen.slice(1, -1)
      expect(read.at(-1)!.label).toBe('Converting “plan.drawio”: 2 shapes, 2 connectors')
      expect(read.every(({ value }, at) => value !== null && value < 1 && (at === 0 || value >= read[at - 1].value!))).toBe(true)
      expect(read.length).toBeGreaterThan(10)
      // The bound of the reader's loading, one frame for each report and one of the diagram, which stood when the bar was asked to stay.
      await settled()
      expect(asked).toEqual([`rest ${LOAD_BOUND} over ${before}`, ...seen.slice(1).map(() => 'frame'), 'frame', 'rest 600 over plan'])
      expect(useConverting.getState()).toEqual({ bar: null, said: '', busy: null })
      expect(toasts.messages()).toEqual([OPENED])
    })

    it('ends the bar at once and asks it to stay for nothing where the file is refused, and shows the file alone, with no report, for a file that is refused unread', async () => {
      const before = openDocument().name
      expect(await openDocumentFromFile(drawioFile('plan.drawio', PLAN.slice(0, -20)))).toBe(false)
      expect(useConverting.getState().bar).toBeNull()
      await settled()
      expect(asked.length).toBeGreaterThan(1)
      expect(asked.slice(1).every((wait) => wait === 'frame')).toBe(true)

      asked = []
      const shown = vi.fn()
      const stop = useConverting.subscribe(({ bar }) => bar && shown(bar))
      const large = drawioFile('big.drawio', PLAN)
      Object.defineProperty(large, 'size', { value: FILE_LIMITS.file + 1 })
      expect(await openDocumentFromFile(large)).toBe(false)
      stop()
      expect([shown.mock.calls, asked]).toEqual([[[{ label: 'Converting “big.drawio”', value: null }]], [`rest ${LOAD_BOUND} over ${before}`]])
      expect(useConverting.getState()).toEqual({ bar: null, said: '', busy: null })
    })

    it('draws the bar from the moment that other files are refused: before the part that reads draw.io files is loaded and before the bytes of the file are asked', async () => {
      const comes = readerHeld()
      const before = openDocument()
      const file = drawioFile('plan.drawio', PLAN)
      const bytes = vi.spyOn(file, 'arrayBuffer')
      try {
        const first = openDocumentFromFile(file)
        await vi.waitFor(() => expect(useConverting.getState().busy).toBe('plan.drawio'))
        await settled()
        expect(useConverting.getState()).toEqual({ bar: { label: 'Converting “plan.drawio”', value: null }, said: 'Converting “plan.drawio”', busy: 'plan.drawio' })
        expect(bytes).not.toHaveBeenCalled()
        expect(await openDocumentFromFile(drawioFile('second.drawio', PLAN))).toBe(false)
        expect(toasts.messages()).toEqual([STILL])
        expect(openDocument()).toBe(before)
        comes()
        expect(await first).toBe(true)
      } finally {
        comes()
        vi.doUnmock('../drawio')
      }
      expect(openDocument().name).toBe('plan')
      await settled()
      expect(useConverting.getState()).toEqual({ bar: null, said: '', busy: null })
    })

    it('waits for the part that reads draw.io files no longer than its bound: past it the file is told what a file is told whose reader cannot be loaded, the bar goes, and the next file is taken', async () => {
      const comes = readerHeld()
      edit('Mine')
      const before = openDocument()
      try {
        const first = openDocumentFromFile(drawioFile('plan.drawio', PLAN))
        await vi.waitFor(() => expect(asked).toEqual([`rest ${LOAD_BOUND} over ${before.name}`]))
        expect(useConverting.getState()).toMatchObject({ bar: { label: 'Converting “plan.drawio”', value: null }, busy: 'plan.drawio' })
        boundPasses()
        expect(await first).toBe(false)
      } finally {
        comes()
        vi.doUnmock('../drawio')
      }
      expect(toasts.all).toEqual([expect.objectContaining({ message: '“plan.drawio” was not opened, because the part of Superglass that reads draw.io files could not be loaded: try again, or reload the page.', tone: 'error' })])
      expect(useConverting.getState()).toEqual({ bar: null, said: '', busy: null })
      expect([openDocument(), useDoc.getState().dirty]).toEqual([before, true])
      toasts.clear()
      expect(await openDocumentFromFile(drawioFile('second.drawio', PLAN))).toBe(true)
      expect(openDocument().name).toBe('second')
    })

    it('opens nothing else while a file is read and says so in one sentence, and the drawing in front stays as it was until the diagram of the file stands', async () => {
      const before = openDocument()
      let drawn: () => void = () => undefined
      vi.mocked(waits.frame).mockImplementationOnce(() => new Promise((resolve) => (drawn = resolve)))
      const first = openDocumentFromFile(drawioFile('plan.drawio', PLAN))
      await vi.waitFor(() => expect(useConverting.getState().busy).toBe('plan.drawio'))
      expect(await openDocumentFromFile(jsonFile(`Payments${WRITTEN}`, serializeDocument(diagram('Payments'))))).toBe(false)
      expect(await openDocumentFromFile(drawioFile('second.drawio', PLAN))).toBe(false)
      // One sentence for each opening that was asked.
      expect(toasts.all).toEqual([expect.objectContaining({ message: STILL, tone: 'info' }), expect.objectContaining({ message: STILL, tone: 'info' })])
      expect(openDocument()).toBe(before)
      drawn()
      expect(await first).toBe(true)
      expect(openDocument().name).toBe('plan')
    })

    it('reads one of two files that come in one moment, and tells the other that the first is still being converted', async () => {
      const both = await Promise.all([openDocumentFromFile(drawioFile('plan.drawio', PLAN)), openDocumentFromFile(drawioFile('second.drawio', PLAN))])
      expect([both, openDocument().name, toasts.messages()]).toEqual([[true, false], 'plan', [STILL, OPENED]])
    })

    it('takes the next file while the bar is only shown longer, and that bar goes at once', async () => {
      vi.mocked(waits.rest).mockImplementation(() => new Promise(() => undefined))
      expect(await openDocumentFromFile(drawioFile('plan.drawio', PLAN))).toBe(true)
      await settled()
      expect(useConverting.getState()).toMatchObject({ bar: { label: 'Drawing the diagram of “plan.drawio”' }, busy: null })
      expect(await openDocumentFromFile(jsonFile(`Payments${WRITTEN}`, serializeDocument(diagram('Payments'))))).toBe(true)
      expect(useConverting.getState().bar).toBeNull()
      expect(await openDocumentFromFile(drawioFile('second.drawio', PLAN))).toBe(true)
      expect(openDocument().name).toBe('second')
      expect(toasts.messages().join(' ')).not.toContain('still being converted')
    })

    it('opens the diagram and leaves no bar where the frames of the page fail, and no failure is left for nobody to hear', async () => {
      const unheard = vi.fn()
      process.on('unhandledRejection', unheard)
      try {
        vi.mocked(waits.frame).mockImplementation(() => Promise.reject(new Error('no frame')))
        expect(await openDocumentFromFile(drawioFile('plan.drawio', PLAN))).toBe(true)
        // A failure that nobody heard is told a turn after the promises have run.
        await new Promise((resolve) => setImmediate(resolve))
      } finally {
        process.off('unhandledRejection', unheard)
      }
      expect(unheard).not.toHaveBeenCalled()
      expect([openDocument().name, useConverting.getState(), toasts.messages()]).toEqual(['plan', { bar: null, said: '', busy: null }, [OPENED]])
      expect(await openDocumentFromFile(drawioFile('second.drawio', PLAN))).toBe(true)
    })

    it('opens as a new diagram named as the file, with unsaved changes and no file of its own, and says what was left out', async () => {
      await openFromFile(drawioFile('plan.drawio', PLAN))
      const doc = openDocument()
      expect([doc.name, labels(doc), Object.keys(doc.edges).length]).toEqual(['plan', ['Orders', 'Billing'], 1])
      expect(useDoc.getState().dirty).toBe(true)
      expect(fileOf(doc.id)).toBeNull()
      expect(toasts.all).toEqual([expect.objectContaining({ message: OPENED, tone: 'info' })])
      // Nothing writes the draw.io file: the first Save asks where, and proposes the diagram's name with the ending of a diagram.
      const saved = diskFile(`plan${WRITTEN}`)
      const { save } = installPickers({ save: saved.handle })
      expect(await saveDocumentToFile()).toBe('saved')
      expect(save.mock.calls[0][0]).toMatchObject({ suggestedName: `plan${WRITTEN}` })
    })

    it('says that nothing was left out as good news, and where the diagram that had unsaved changes is kept as the opening of a diagram says it', async () => {
      edit('Mine')
      await openFromFile(jsonFile(`Payments${WRITTEN}`, serializeDocument(diagram('Payments'))))
      const kept = toasts.messages()[0].replace(`Opened “Payments${WRITTEN}”.`, '')
      expect(kept).toMatch(/^ The diagram you were working on is kept/)
      toasts.clear()
      edit('Mine too')
      await openFromFile(drawioFile('plan.drawio', drawn(box('a', 'Orders', 40))))
      expect(toasts.all).toEqual([expect.objectContaining({ message: `Opened “plan.drawio” as a new diagram. The draw.io file stays as it is.${kept}`, tone: 'success' })])
    })

    it('opens a file named as a diagram by its bytes, and does not keep the handle that came with it', async () => {
      const disk = diskFile('plan.json', PLAN)
      installPickers({ open: disk.handle })
      expect(await openDocumentFromFile()).toBe(true)
      expect(openDocument().name).toBe('plan')
      expect(fileOf(openDocument().id)).toBeNull()
      expect(toasts.messages()).toEqual([OPENED.replace('plan.drawio', 'plan.json')])
      const { save } = installPickers({ save: diskFile(`plan${WRITTEN}`).handle })
      expect(await saveDocumentToFile()).toBe('saved')
      expect(save).toHaveBeenCalledTimes(1)
      expect(disk.writes).toEqual([])
    })

    it.each<[what: string, text: string, message: string]>([
      ['whose compressed page is damaged', '<mxfile><diagram>7VhNc5swEP01HN0BBMQ+Jk7aHtqZzOTQ9KjAGjQViJHl2M6vrwQSIMCJ</diagram></mxfile>', '“plan.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.'],
      ['with nothing drawn on its first page', drawn(), '“plan.drawio” has nothing drawn on it that Superglass can open, so nothing was opened.'],
      ['that ends early', PLAN.slice(0, -20), '“plan.drawio” is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.'],
    ])('refuses one %s in one sentence, and leaves the open diagram untouched', async (_what, text, message) => {
      edit('Mine')
      const before = openDocument()
      expect(await openDocumentFromFile(drawioFile('plan.drawio', text))).toBe(false)
      expect(openDocument()).toBe(before)
      expect(useDoc.getState().dirty).toBe(true)
      expect(toasts.all).toEqual([expect.objectContaining({ message, tone: 'error' })])
    })

    it('opens a file of as many shapes and connectors as are opened, and refuses one with a shape more in one sentence that names the most', async () => {
      const most = DRAWIO_LIMITS.ofEach
      const figure = (n: number): string => n.toLocaleString('en-US')
      const boxes = Array.from({ length: most + 1 }, (_, at) => box(`s${at}`, `S${at}`, at))
      const arrows = Array.from({ length: most }, (_, at) => arrow(`e${at}`, `source="s${at}" target="s${(at + 1) % most}"`))
      expect(await openDocumentFromFile(drawioFile('big.drawio', drawn(...boxes.slice(0, most), ...arrows)))).toBe(true)
      const doc = openDocument()
      expect([Object.keys(doc.nodes).length, Object.keys(doc.edges).length]).toEqual([most, most])
      toasts.clear()
      expect(await openDocumentFromFile(drawioFile('big.drawio', drawn(...boxes, ...arrows)))).toBe(false)
      expect(openDocument()).toBe(doc)
      expect(toasts.all).toEqual([
        expect.objectContaining({ message: `“big.drawio” holds ${figure(most + 1)} shapes, groups and extra layers together, and ${figure(most)} is the most that is opened, so nothing was opened.`, tone: 'error' }),
      ])
    })

    it('says one sentence of its own where the part that reads draw.io files cannot be loaded, leaves the open diagram untouched, and opens the same file once it loads', async () => {
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const browsersReason = 'Failed to fetch dynamically imported module: http://127.0.0.1:4317/assets/drawio-D1at2I9w.js'
      vi.doMock('../drawio', () => {
        throw new TypeError(browsersReason)
      })
      edit('Mine')
      const before = openDocument()
      const file = drawioFile(strangersName('.drawio'), PLAN)
      const [head, bytes] = [vi.spyOn(file, 'slice'), vi.spyOn(file, 'arrayBuffer')]
      try {
        expect(await openDocumentFromFile(file)).toBe(false)
      } finally {
        vi.doUnmock('../drawio')
      }
      expect(openDocument()).toBe(before)
      expect(useDoc.getState().dirty).toBe(true)
      expect(fileOf(before.id)).toBeNull()
      expect(toasts.all).toEqual([expect.objectContaining({ message: `${STRANGERS_NAME_ALONE} was not opened, because the part of Superglass that reads draw.io files could not be loaded: try again, or reload the page.`, tone: 'error' })])
      expect(toasts.messages().join(' ')).not.toMatch(/fetch|module|http|assets/i)
      // Of the file the first bytes alone were read; the reason of the browser is kept for the console.
      expect([head.mock.calls, bytes.mock.calls]).toEqual([[[0, TELL_BYTES]], []])
      expect(warned).toHaveBeenCalledTimes(1)
      toasts.clear()
      expect(await openDocumentFromFile(drawioFile('plan.drawio', PLAN))).toBe(true)
      expect(toasts.messages()).toEqual([expect.stringContaining('Opened “plan.drawio” as a new diagram')])
    })

    it('asks the size of a file once its first bytes have told it, and reads no byte more of one that is too large', async () => {
      const large = drawioFile('big.drawio', PLAN)
      Object.defineProperty(large, 'size', { value: FILE_LIMITS.file + 1 })
      const [head, bytes, text] = [vi.spyOn(large, 'slice'), vi.spyOn(large, 'arrayBuffer'), vi.spyOn(large, 'text')]
      expect(await openDocumentFromFile(large)).toBe(false)
      expect(head.mock.calls).toEqual([[0, TELL_BYTES]])
      expect([bytes.mock.calls, text.mock.calls]).toEqual([[], []])
      expect(toasts.messages()).toEqual(['“big.drawio” is too large to open as a diagram (over 32 MB), so nothing was opened.'])
    })

    it('tells a file that its first bytes take for a draw.io file and that is none what it tells any file that is no diagram', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      expect(await openDocumentFromFile(drawioFile('notes.xml', `<mxfile${String.fromCodePoint(0xa0)}>`))).toBe(false)
      expect(toasts.messages()).toEqual([`“notes.xml” is not a Superglass diagram. ${OPEN_INSTEAD}`])
    })

    it('opens a diagram of Superglass as before: the same diagram, the same message, the same file kept, its text read once after its first bytes', async () => {
      const payments = diagram('Payments')
      const disk = diskFile(`Payments${WRITTEN}`, serializeDocument(payments))
      const file = await disk.handle.getFile()
      const [head, bytes, text] = [vi.spyOn(file, 'slice'), vi.spyOn(file, 'arrayBuffer'), vi.spyOn(file, 'text')]
      installPickers({ open: { ...disk.handle, getFile: async () => file } as FileSystemFileHandle })
      expect(await openDocumentFromFile()).toBe(true)
      expect(openDocument()).toEqual(payments)
      expect(useDoc.getState().dirty).toBe(false)
      expect(fileOf(payments.id)).not.toBeNull()
      expect(toasts.all).toEqual([expect.objectContaining({ message: `Opened “Payments${WRITTEN}”.`, tone: 'success' })])
      expect([head.mock.calls, bytes.mock.calls.length, text.mock.calls.length]).toEqual([[[0, TELL_BYTES]], 0, 1])
      expect(head.mock.invocationCallOrder[0]).toBeLessThan(text.mock.invocationCallOrder[0])
    })
  })

  it('asks Open for one kind of file, a diagram or a file of a format of the list, and Save for a diagram alone, under one ending', async () => {
    const { save, open } = installPickers({ save: diskFile(`Welcome example${WRITTEN}`).handle, open: diskFile(`Payments${WRITTEN}`, serializeDocument(diagram('Payments'))).handle })
    edit()
    expect(await saveDocumentToFile()).toBe('saved')
    expect(await openDocumentFromFile()).toBe(true)
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ types: [{ description: 'Superglass diagram', accept: { 'application/json': ['.json'] } }] }))
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ types: openedFilesOf(FORMATS).types }))
    expect(openedFilesOf([drawio]).types).toEqual([{ description: 'Diagrams (Superglass, draw.io)', accept: { 'application/json': ['.json'], 'application/xml': ['.drawio', '.dio', '.xml'] } }])
  })

  /** The advice of a file that is no diagram: the endings of a diagram, and a file of any format of the app's list. */
  const OPEN_INSTEAD = `Open a file saved from Superglass (its name ends in ${TECH.drawing.read.join(' or ')}), or ${anyFileOf(FORMATS)}.`
  const half = (): string => {
    const text = serializeDocument(diagram('Cut short'))
    return text.slice(0, Math.floor(text.length / 2))
  }

  it.each<[what: string, name: string, text: string | (() => string), message: string | RegExp]>([
    ['a text file', 'notes.txt', 'just some text', `“notes.txt” is not a Superglass diagram. ${OPEN_INSTEAD}`],
    ['other JSON', 'package.json', '{"name":"superglass","version":"0.1.0"}', `“package.json” is not a Superglass diagram. ${OPEN_INSTEAD}`],
    ['JSON that is a list', 'list.json', '[1, 2, 3]', `“list.json” is not a Superglass diagram. ${OPEN_INSTEAD}`],
    [
      'a picture',
      'holiday.png',
      '\u0089PNG\r\n\u001a\n',
      '“holiday.png” is a picture, not a Superglass diagram. To add it to the diagram, drop it on the stage or use Insert, Image.',
    ],
    [
      'an SVG picture',
      'logo.SVG',
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
      '“logo.SVG” is a picture, not a Superglass diagram. To add it to the diagram, drop it on the stage or use Insert, Image.',
    ],
    ['an empty file', 'notes.txt', '', `“notes.txt” is empty, so there is no diagram in it. ${OPEN_INSTEAD}`],
    ['an empty diagram file', 'empty.superglass.json', '', '“empty.superglass.json” is empty, so there is no diagram in it. Try another copy of it.'],
    ['an empty diagram file under the ending that is not written', `empty${OTHER}`, '', `“empty${OTHER}” is empty, so there is no diagram in it. Try another copy of it.`],
    [
      'a diagram cut in half',
      'Checkout.superglass.json',
      half,
      '“Checkout.superglass.json” is a Superglass diagram, but the file is damaged or incomplete. Try another copy of it.',
    ],
    [
      'a diagram cut short under another name',
      'backup.json',
      () => `\ufeff${half()}`,
      '“backup.json” is a Superglass diagram, but the file is damaged or incomplete. Try another copy of it.',
    ],
    ['something else under a diagram\'s name', 'Renamed.superglass.json', '{"hello":"world"}', '“Renamed.superglass.json” is not a Superglass diagram. Try another copy of it.'],
    ['something else under the name of a second copy of a diagram', 'package.arch3d copy 2.json', '{"hello":"world"}', '“package.arch3d copy 2.json” is not a Superglass diagram. Try another copy of it.'],
    ['a newer diagram', 'future.superglass.json', '{"format":"superglass","version":4}', /^Could not open “future\.superglass\.json”\. This diagram was saved by a newer version of Superglass .* Update Superglass to open it\.$/],
  ])('refuses %s in plain words that say what to do, and leaves the open diagram untouched', async (_what, name, text, message) => {
    const logged = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    edit('Unsaved work')
    const before = useDoc.getState()
    // Resolves: the failure is reported to the person, not thrown at the caller.
    await expect(openFromFile(jsonFile(name, typeof text === 'string' ? text : text()))).resolves.toBeUndefined()
    expect(useDoc.getState().doc).toBe(before.doc)
    expect(useDoc.getState().past).toBe(before.past)
    expect(useDoc.getState().dirty).toBe(true)
    expect(storedRecent()).toEqual([])
    expect(toasts.all).toHaveLength(1)
    expect(toasts.all[0].tone).toBe('error')
    if (typeof message === 'string') expect(toasts.all[0].message).toBe(message)
    else expect(toasts.all[0].message).toMatch(message)
    // Nothing of the parser's own words, and nothing quoted from the file, reaches the person…
    expect(toasts.all[0].message).not.toMatch(/JSON|marker|token|position \d|PNG\r|just some text/)
    // …they are in the console for whoever wants them (a newer diagram's message is plain already, and is shown).
    if (typeof message === 'string') {
      expect(logged).toHaveBeenCalledTimes(1)
      expect(logged.mock.calls[0][0]).toMatch(new RegExp(`^Superglass could not open ${name.replace(/\./g, '\\.')}: This is not a Superglass diagram: `))
    } else {
      expect(logged).not.toHaveBeenCalled()
    }
  })

  it('names a picture by its type as well as by its name, and cuts a very long file name', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await openFromFile(new File(['\u0089PNG'], 'holiday', { type: 'image/png' }))
    expect(toasts.messages()).toEqual([
      '“holiday” is a picture, not a Superglass diagram. To add it to the diagram, drop it on the stage or use Insert, Image.',
    ])
    toasts.clear()
    await openFromFile(jsonFile(`${'x'.repeat(300)}.txt`, 'nothing to see'))
    expect(toasts.messages()).toEqual([`“${'x'.repeat(79)}…” is not a Superglass diagram. ${OPEN_INSTEAD}`])
  })

  it('says a file’s name on one line and without the marks that turn the direction of the words after it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await openFromFile(jsonFile(`invoice\u202egpj.exe\u202c\u2028${'a'.repeat(300)}.txt`, 'nothing to see'))
    expect(toasts.messages()).toEqual([`“invoicegpj.exe ${'a'.repeat(64)}…” is not a Superglass diagram. ${OPEN_INSTEAD}`])
  })

  it('says the file of a drawing that is opened by its name cut, on one line and between quotation marks, where a stranger laid marks that turn the words and break the line in a name of the greatest length', async () => {
    await openFromFile(jsonFile(strangersName('.superglass.json'), serializeDocument(diagram('Payments'))))
    expect(toasts.messages()).toEqual([`Opened ${STRANGERS_NAME_ALONE}.`])
  })

  it('names the file in the list of repairs as the sentence of the opened drawing names it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const broken = JSON.parse(serializeDocument(diagram('Payments')))
    broken.nodes.n_api.kind = 'starburst'
    await openFromFile(jsonFile(strangersName('.superglass.json'), JSON.stringify(broken)))
    expect(repairList().split('\n')[0]).toBe(`1 problem was repaired when ${STRANGERS_NAME_ALONE} was opened:`)
  })

  it('says “the file” of a drawing that is opened where nothing of its file’s name shows', async () => {
    await openFromFile(jsonFile('\u202e\u2028', serializeDocument(diagram('Payments'))))
    expect(toasts.messages()).toEqual(['Opened the file.'])
  })

  it('refuses a file too large to be a diagram without reading it', async () => {
    const huge = jsonFile('huge.json', '{}')
    Object.defineProperty(huge, 'size', { value: mostFileBytes(LIMITS.text) + 1 })
    const read = vi.spyOn(huge, 'text')
    expect(await openDocumentFromFile(huge)).toBe(false)
    expect(read).not.toHaveBeenCalled()
    expect(toasts.messages()).toEqual(['Could not open “huge.json”. This is too large to be a Superglass diagram.'])
  })

  it('reports a file that cannot be read', async () => {
    const unreadable = jsonFile('locked.superglass.json', '{}')
    vi.spyOn(unreadable, 'text').mockRejectedValue(new DOMException('The file could not be read', 'NotReadableError'))
    expect(await openDocumentFromFile(unreadable)).toBe(false)
    expect(toasts.messages()).toEqual(['Could not open “locked.superglass.json”. The file could not be read.'])
  })

  it('with no file given, lets the person pick one through a file input', async () => {
    const click = answerFileInput(jsonFile('Picked.superglass.json', serializeDocument(diagram('Picked'))))
    expect(await openDocumentFromFile()).toBe(true)
    expect(click).toHaveBeenCalledTimes(1)
    const input = click.mock.contexts[0] as HTMLInputElement
    expect(input.accept).toBe(openedFilesOf(FORMATS).accept)
    expect(openedFilesOf([drawio]).accept).toBe(['.json', ...TECH.drawing.read, 'application/json', '.drawio', '.dio', '.xml'].join(','))
    expect(openDocument().name).toBe('Picked')
    // The input was only there for the dialog.
    expect(document.querySelectorAll('input[type=file]')).toHaveLength(0)
  })

  it('does nothing when the file dialog is dismissed', async () => {
    answerFileInput(null)
    const before = openDocument()
    expect(await openDocumentFromFile()).toBe(false)
    expect(openDocument()).toBe(before)
    expect(toasts.all).toEqual([])
    expect(document.querySelectorAll('input[type=file]')).toHaveLength(0)
  })

  it('gives up at once when the browser would not show a dialog: not in answer to a click or a key', async () => {
    Object.defineProperty(navigator, 'userActivation', { value: { isActive: false }, configurable: true })
    try {
      installPickers({ open: 'NotAllowedError' })
      const click = answerFileInput(jsonFile('Never offered.superglass.json', serializeDocument(diagram('Never'))))
      expect(await openDocumentFromFile()).toBe(false)
      expect(click).not.toHaveBeenCalled()
      expect(document.querySelectorAll('input[type=file]')).toHaveLength(0)
      expect(toasts.all).toEqual([])
    } finally {
      Object.defineProperty(navigator, 'userActivation', { value: undefined, configurable: true })
    }
  })

  it('saves a file opened through the system dialog back to where it came from', async () => {
    const file = diskFile('Payments.superglass.json', serializeDocument(diagram('Payments')))
    const pickers = installPickers({ open: file.handle, save: null })
    expect(await openDocumentFromFile()).toBe(true)
    expect(pickers.open).toHaveBeenCalledTimes(1)
    expect(openDocument().name).toBe('Payments')

    edit('Fraud check')
    expect(await saveDocumentToFile()).toBe('saved')
    expect(pickers.save).not.toHaveBeenCalled()
    expect(labels(parseDocument(file.contents).doc)).toContain('Fraud check')
    expect(downloads).toEqual([])
  })

  it('does nothing when the system dialog is dismissed', async () => {
    installPickers({ open: null })
    const click = answerFileInput(null)
    expect(await openDocumentFromFile()).toBe(false)
    expect(click).not.toHaveBeenCalled()
    expect(toasts.all).toEqual([])
  })

  it('falls back to the file input when the system dialog may not be shown, or in a scripted browser', async () => {
    const pickers = installPickers({ open: 'SecurityError' })
    const click = answerFileInput(jsonFile('Picked.superglass.json', serializeDocument(diagram('Picked'))))
    expect(await openDocumentFromFile()).toBe(true)
    expect(click).toHaveBeenCalledTimes(1)

    Object.defineProperty(navigator, 'webdriver', { value: true, configurable: true })
    expect(await openDocumentFromFile()).toBe(true)
    expect(pickers.open).toHaveBeenCalledTimes(1)
    expect(click).toHaveBeenCalledTimes(2)
  })

  it('keeps the diagram it replaces', async () => {
    edit('Unsaved work')
    const mine = openDocument()
    await openFromFile(jsonFile('Payments.superglass.json', serializeDocument(diagram('Payments'))))
    expect(latestKept()).toEqual(mine)
    expect(toasts.messages()).toEqual([
      'Opened “Payments.superglass.json”. The diagram you were working on is kept: File, Reopen previous.',
    ])
  })
})
