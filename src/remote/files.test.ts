// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { sha256 } from '../files/sha256'
import { addEntry, entry, factsOf } from '../files/table'
import { named, namedTableOf } from '../files/tableTestkit'
import { fileWords } from '../files/words'
import { createDocument } from '../model/defaults'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { bytesOfLength, fileBytes, keepCarriedFiles, storeFile, withPicturesInHand } from './files'
import { useRemote } from './status'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const MB = 1024 * 1024

/** A fetch that answers what the store would, and keeps what it was asked. */
function serverAnswers(status: number, body: unknown) {
  const asks: { address: string; method: string }[] = []
  vi.stubGlobal('fetch', async (address: string, init?: RequestInit) => {
    asks.push({ address, method: init?.method ?? 'GET' })
    return body instanceof Uint8Array ? new Response(body as Uint8Array<ArrayBuffer>, { status }) : new Response(JSON.stringify(body), { status })
  })
  return asks
}

beforeEach(() => {
  useDoc.setState({ doc: createDocument('Files') })
  useRemote.setState({ connected: false })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('storeFile where no server is: the bytes go inside the entry', () => {
  it('keeps a file of 1 MB inside its entry, with its true type, size and hash', async () => {
    const bytes = new Uint8Array(MB).fill(65)
    const stored = await storeFile(new Blob([bytes]), 'notes.txt')
    expect(stored).toEqual({ ok: true, known: false, entry: { name: 'notes.txt', type: 'text/plain', bytes: MB, hash: sha256(bytes), data: dataUrl('text/plain', bytes) } })
  })

  it('refuses a file of 3 MB with the sentence that names the bound and the way out', async () => {
    const stored = await storeFile(new Blob([new Uint8Array(3 * MB)]), 'dir/spec.pdf')
    expect(stored).toEqual({ ok: false, error: fileWords.tooLargeInside('spec.pdf', 3 * MB) })
  })

  it('refuses a new file when the drawing already keeps 16 MB inside itself, and takes one it already has', async () => {
    const doc = createDocument('Full')
    const held = entry('held.png', factsOf(PNG), { data: dataUrl('image/png', PNG) })
    Object.assign(doc, named(addEntry(addEntry(undefined, held)!.files, entry('large.bin', { type: 'application/octet-stream', bytes: FILE_LIMITS.insideAll, hash: 'ab'.repeat(32) }, { data: 'data:application/octet-stream;base64,' }))!.files))
    useDoc.setState({ doc })
    expect(await storeFile(new Blob([new Uint8Array([1, 2, 3])]), 'new.bin')).toEqual({ ok: false, error: fileWords.insideFullNamed('new.bin'), why: 'inside-full' })
    expect(await storeFile(new Blob([new Uint8Array([1, 2, 3])]), 'part.stl.solid', 'part.stl')).toEqual({ ok: false, error: fileWords.insideFullNamed('part.stl'), why: 'inside-full' })
    expect(await storeFile(new Blob([PNG]), 'held again.png')).toMatchObject({ ok: true, known: true })
  })
})

describe('storeFile where the drawing’s table holds its bound of entries: one more would be lost when the drawing is read again', () => {
  const keeps = (entries: number): void => useDoc.setState({ doc: { ...createDocument('Many'), ...namedTableOf(entries) } })
  const note = (): Blob => new Blob(['a note to self'])

  it('refuses a file before anything is stored, with the sentence that says the number and what to do', async () => {
    keeps(FILE_LIMITS.entries)
    expect(await storeFile(note(), 'notes.txt')).toEqual({ ok: false, error: fileWords.tableFullNamed('notes.txt'), why: 'table-full' })
  })

  it('sends nothing where a server is', async () => {
    keeps(FILE_LIMITS.entries)
    useRemote.setState({ connected: true })
    const asks = serverAnswers(201, { hash: 'ab'.repeat(32), bytes: 14, type: 'text/plain', name: 'notes.txt', known: false })
    expect(await storeFile(note(), 'notes.txt')).toEqual({ ok: false, error: fileWords.tableFullNamed('notes.txt'), why: 'table-full' })
    expect(asks).toEqual([])
  })

  it('names in its refusal the file that was dropped, where what is stored is something that the page made of it under a name of its own', async () => {
    keeps(FILE_LIMITS.entries)
    expect(await storeFile(note(), 'part.stl.solid', 'part.stl')).toEqual({ ok: false, error: fileWords.tableFullNamed('part.stl'), why: 'table-full' })
    useRemote.setState({ connected: true })
    keeps(0)
    vi.stubGlobal('fetch', () => Promise.reject(new Error('The server is away')))
    expect(await storeFile(note(), 'swatch.jpg', 'swatch.bmp')).toEqual({ ok: false, error: fileWords.notSent('swatch.bmp') })
  })

  it('refuses a file where the table can number no further entry, before anything is stored or sent', async () => {
    useDoc.setState({ doc: { ...createDocument('Numbered to the last'), files: { f999999999: entry('read.txt', factsOf(PNG)) } } })
    useRemote.setState({ connected: true })
    const asks = serverAnswers(201, { hash: 'ab'.repeat(32), bytes: 14, type: 'text/plain', name: 'notes.txt', known: false })
    expect(await storeFile(note(), 'notes.txt')).toEqual({ ok: false, error: fileWords.tableFullNamed('notes.txt'), why: 'table-full' })
    expect(asks).toEqual([])
  })

  it('takes a file while one entry is free', async () => {
    keeps(FILE_LIMITS.entries - 1)
    expect(await storeFile(note(), 'notes.txt')).toMatchObject({ ok: true, known: false })
  })

  it('a paste leaves out the file that the table cannot take and says how many did not come along; one it holds is found with no word', () => {
    keeps(FILE_LIMITS.entries)
    useUI.setState({ toasts: [] })
    const before = useDoc.getState().doc
    keepCarriedFiles({ f1: before.files!.f7 })
    expect(useUI.getState().toasts).toEqual([])
    keepCarriedFiles({ f1: entry('held.png', factsOf(PNG)), f2: before.files!.f7 })
    expect(useDoc.getState().doc).toBe(before)
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([fileWords.pastedWithoutFiles(1)])
  })
})

describe('a paste of cards whose files are inside their entries', () => {
  /** A card whose file of so many megabytes is inside its entry: its bytes are claimed here and never read. */
  const inside = (megabytes: number, at: number) =>
    entry(`part-${at}.bin`, { type: 'application/octet-stream', bytes: megabytes * MB, hash: at.toString(16).padStart(64, '0') }, { data: 'data:application/octet-stream;base64,' })
  const saidNow = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

  beforeEach(() => useUI.setState({ toasts: [] }))

  it('asks the sum that a drawing keeps inside, as a drop does: of three cards of 6 MB two come whole, and the paste’s own sentence counts the third', () => {
    keepCarriedFiles({ f1: inside(6, 1), f2: inside(6, 2), f3: inside(6, 3) })
    expect(useDoc.getState().doc.files).toEqual({ f1: inside(6, 1), f2: inside(6, 2) })
    expect(saidNow()).toEqual([fileWords.pastedPastInside(1)])
  })

  it('takes a small card after a large one that did not come along: each is asked of what the drawing keeps by then', () => {
    keepCarriedFiles({ f1: inside(10, 1), f2: inside(10, 2), f3: inside(2, 3) })
    expect(useDoc.getState().doc.files).toEqual({ f1: inside(10, 1), f2: inside(2, 3) })
    expect(saidNow()).toEqual([fileWords.pastedPastInside(1)])
  })

  it('takes a card whose file the drawing keeps already, and one whose file is in the store of a server, where the drawing keeps 16 MB: nothing is said', () => {
    const { files } = addEntry(undefined, inside(16, 1))!
    useDoc.setState({ doc: { ...createDocument('Full inside'), files } })
    const stored = entry('film.bin', { type: 'application/octet-stream', bytes: 30 * MB, hash: 'cd'.repeat(32) })
    keepCarriedFiles({ f4: inside(16, 1), f5: stored })
    expect(useDoc.getState().doc.files).toEqual({ f1: inside(16, 1), f2: stored })
    expect(saidNow()).toEqual([])
  })

  it('says each reason with its own count where the table fills as well', () => {
    useDoc.setState({ doc: { ...createDocument('Nearly full'), ...namedTableOf(FILE_LIMITS.entries - 2) } })
    keepCarriedFiles({ f1: inside(10, 2001), f2: inside(10, 2002), f3: inside(1, 2003), f4: inside(1, 2004) })
    expect(Object.keys(useDoc.getState().doc.files ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(saidNow()).toEqual([fileWords.pastedWithoutFiles(1), fileWords.pastedPastInside(1)])
  })
})

describe('storeFile where a server is: the file goes to the workspace’s store, once', () => {
  beforeEach(() => useRemote.setState({ connected: true }))

  it('sends the bytes as the body with the name, and answers an entry with no bytes inside', async () => {
    const card = { hash: sha256(PNG), bytes: PNG.length, type: 'image/png', name: 'photo.png', known: false }
    const asks = serverAnswers(201, card)
    const stored = await storeFile(new Blob([PNG]), 'photo.png')
    expect(asks).toEqual([{ address: '/api/files?name=photo.png', method: 'POST' }])
    expect(stored).toEqual({ ok: true, known: false, entry: { name: 'photo.png', type: 'image/png', bytes: PNG.length, hash: card.hash } })
  })

  it('says the server’s own sentence when the server refuses', async () => {
    serverAnswers(413, { error: fileWords.tooLarge('big.glb', 41 * MB) })
    expect(await storeFile(new Blob([PNG]), 'big.glb')).toEqual({ ok: false, error: fileWords.tooLarge('big.glb', 41 * MB) })
  })

  it('says with the server’s own sentence that the reason is the server’s bound of a minute where it answers so: a reason that many files of one drop share', async () => {
    serverAnswers(429, { error: fileWords.tooMany })
    expect(await storeFile(new Blob([PNG]), 'photo.png')).toEqual({ ok: false, error: fileWords.tooMany, why: 'too-many' })
  })

  it('says the file was not added when the answer is no card', async () => {
    serverAnswers(201, { hash: '../../etc/passwd', bytes: 3, type: 'image/png', name: 'x', known: false })
    expect(await storeFile(new Blob([PNG]), 'photo.png')).toEqual({ ok: false, error: fileWords.notSent('photo.png') })
  })
})

describe('fileBytes', () => {
  const withFile = (data?: string) => {
    const doc = createDocument('Bytes')
    doc.files = { f1: entry('photo.png', factsOf(PNG), { data }) }
    return doc
  }

  it('reads the bytes inside an entry and asks no server', async () => {
    useRemote.setState({ connected: true })
    const asks = serverAnswers(500, {})
    expect(await fileBytes(withFile(dataUrl('image/png', PNG)), 'f1')).toEqual(PNG)
    expect(asks).toEqual([])
  })

  it('fetches the bytes of an entry with none inside from the store, by its hash', async () => {
    useRemote.setState({ connected: true })
    const asks = serverAnswers(200, PNG)
    expect(await fileBytes(withFile(), 'f1')).toEqual(PNG)
    expect(asks).toEqual([{ address: `/api/files/${sha256(PNG)}`, method: 'GET' }])
  })

  it('answers nothing for a file that is not here: the store has it not, there is no server, or the table has no such id', async () => {
    useRemote.setState({ connected: true })
    serverAnswers(404, { error: 'gone' })
    expect(await fileBytes(withFile(), 'f1')).toBeNull()
    useRemote.setState({ connected: false })
    expect(await fileBytes(withFile(), 'f1')).toBeNull()
    expect(await fileBytes(withFile(), 'f9')).toBeNull()
  })
})

describe('bytesOfLength: the bytes of a stored file that must be of one length', () => {
  const FORM = new Uint8Array(50).fill(3)

  /** A store that answers these bytes and says this length of them, or none. */
  function storeSays(length: string | null): void {
    vi.stubGlobal('fetch', async () => new Response(FORM as Uint8Array<ArrayBuffer>, { status: 200, headers: length === null ? {} : { 'Content-Length': length } }))
    useRemote.setState({ connected: true })
  }

  it('takes the bytes where the store says the length that was asked for', async () => {
    storeSays('50')
    expect(await bytesOfLength('ab'.repeat(32), 50)).toEqual(FORM)
  })

  it('takes nothing of a file that the store says is of another length', async () => {
    storeSays('51')
    expect(await bytesOfLength('ab'.repeat(32), 50)).toBe('other')
  })

  it('is not here, rather than of another length, where the store says no length: the file may be whole behind something that packs its answer', async () => {
    storeSays(null)
    expect(await bytesOfLength('ab'.repeat(32), 50)).toBeNull()
  })
})

describe('the browser’s count of picture shapes without a picture', () => {
  it('does not count a picture shape that names a file of the table, and still counts one that names nothing', async () => {
    const { withoutPicture } = await import('../persistence/pictures')
    const { createNode } = await import('../model/defaults')
    const doc = createDocument('Count')
    doc.files = { f1: entry('photo.png', factsOf(PNG)) }
    const stored = createNode({ kind: 'image', layerId: doc.groundLayerId })
    const bare = createNode({ kind: 'image', layerId: doc.groundLayerId })
    doc.nodes[stored.id] = { ...stored, file: 'f1' }
    expect(withoutPicture(doc)).toBe(0)
    doc.nodes[bare.id] = bare
    expect(withoutPicture(doc)).toBe(1)
  })
})

describe('withPicturesInHand: the document a page’s export is made from', () => {
  const withStored = () => {
    const doc = createDocument('Export')
    doc.files = { f1: entry('photo.png', factsOf(PNG)) }
    return doc
  }

  it('fetches a stored picture a shape names and hands it on inside the copy', async () => {
    const { createNode } = await import('../model/defaults')
    useRemote.setState({ connected: true })
    serverAnswers(200, PNG)
    const doc = withStored()
    const shape = createNode({ kind: 'image', layerId: doc.groundLayerId })
    doc.nodes[shape.id] = { ...shape, file: 'f1' }
    const copy = await withPicturesInHand(doc, 'svg')
    expect(copy.nodes[shape.id].imageSrc).toBe(dataUrl('image/png', PNG))
    expect(doc.nodes[shape.id].imageSrc).toBeUndefined()
  })

  it('hands JSON and Markdown the document as it is', async () => {
    const doc = withStored()
    expect(await withPicturesInHand(doc, 'json')).toBe(doc)
    expect(await withPicturesInHand(doc, 'md')).toBe(doc)
  })
})

describe('the autosave’s places of pictures (src/persistence/pictures.ts)', () => {
  it('finds in a document of today, with no table, exactly its shapes’ and its explanations’ places, none of which wants anything', async () => {
    const { pictureHomes } = await import('../persistence/pictures')
    const { createNode } = await import('../model/defaults')
    const doc = createDocument('Today')
    const held = createNode({ kind: 'image', layerId: doc.groundLayerId, imageSrc: 'data:image/png;base64,iVBORw0KGgo=' })
    const bare = createNode({ kind: 'image', layerId: doc.groundLayerId })
    doc.nodes[held.id] = held
    doc.nodes[bare.id] = bare
    doc.explanations = { x1: { id: 'x1', blocks: [{ block: 'picture', src: 'data:image/png;base64,iVBORw0KGgo=', alt: 'A' }] } } as never
    const homes = [...pictureHomes(doc)]
    expect(homes.map((home) => [home.key, home.empty, home.wants])).toEqual([
      [`\n${held.id}`, false, undefined],
      [`\n${bare.id}`, true, undefined],
      ['\nx1\n1 of 1\nA', false, undefined],
    ])
  })

  it('finds the place of a file’s bytes inside a document after them, by the file’s hash', async () => {
    const { pictureHomes } = await import('../persistence/pictures')
    const doc = createDocument('Inside')
    doc.files = { f1: entry('photo.png', factsOf(PNG), { data: dataUrl('image/png', PNG) }) }
    expect([...pictureHomes(doc)].map((home) => [home.key, home.picture, home.empty, home.wants])).toEqual([[`\nfile\n${sha256(PNG)}`, dataUrl('image/png', PNG), false, false]])
  })
})

describe('a full table in which a deleted card left an entry that nothing names', () => {
  const AFTER = `f${FILE_LIMITS.entries + 1}`
  /** A drawing whose table of so many entries has every entry named inside it, but for these. */
  const keeps = (entries: number, unnamed: readonly string[]): void => useDoc.setState({ doc: { ...createDocument('Many'), ...namedTableOf(entries, unnamed) } })
  const note = (): Blob => new Blob(['a note to self'])
  const card = (at: number) => entry(`card-${at}.txt`, { type: 'text/plain', bytes: 1, hash: at.toString(16).padStart(64, 'c') })
  const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
  const table = () => useDoc.getState().doc.files ?? {}

  beforeEach(() => useUI.setState({ toasts: [] }))

  it('takes a file: inside its entry with no server, and sent once where a server is', async () => {
    keeps(FILE_LIMITS.entries, ['f7'])
    expect(await storeFile(note(), 'notes.txt')).toMatchObject({ ok: true, known: false })
    useRemote.setState({ connected: true })
    const asks = serverAnswers(201, { hash: 'ab'.repeat(32), bytes: 14, type: 'text/plain', name: 'notes.txt', known: false })
    expect(await storeFile(note(), 'notes.txt')).toMatchObject({ ok: true, known: false })
    expect(asks).toHaveLength(1)
  })

  it('takes a file where the one entry that nothing names is the one that the table made last', async () => {
    keeps(FILE_LIMITS.entries, [`f${FILE_LIMITS.entries}`])
    expect(await storeFile(note(), 'notes.txt')).toMatchObject({ ok: true, known: false })
  })

  it('reckons what the drawing names once for the files of one drop, where the table stays full: three files, each refused, one reading of the drawing', async () => {
    const named = namedTableOf(FILE_LIMITS.entries)
    const [[id, inside]] = Object.entries(named.diagrams)
    let read = 0
    const watched = {
      ...inside,
      get nodes() {
        read += 1
        return inside.nodes
      },
    }
    useDoc.setState({ doc: { ...createDocument('Many'), files: named.files, diagrams: { [id]: watched } } })
    read = 0
    for (const name of ['first.txt', 'second.txt', 'third.txt']) expect(await storeFile(note(), name)).toMatchObject({ ok: false, why: 'table-full' })
    expect(read).toBe(1)
  })

  it('a paste lays its file in the room that the deleted card left, in one step and with no word: one Undo lays the entry back', () => {
    keeps(FILE_LIMITS.entries, ['f7'])
    const before = useDoc.getState().doc
    keepCarriedFiles({ f1: card(1) })
    expect(said()).toEqual([])
    expect(table().f7).toBeUndefined()
    expect(table()[AFTER]).toEqual(card(1))
    expect(Object.keys(table())).toHaveLength(FILE_LIMITS.entries)
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(before)
  })

  it('a paste of several files that fills the table on its way lands in the room too: three files at one free place, where nothing names two entries', () => {
    keeps(FILE_LIMITS.entries - 1, ['f7', 'f8'])
    keepCarriedFiles({ f1: card(1), f2: card(2), f3: card(3) })
    expect(said()).toEqual([])
    expect([table().f7, table().f8]).toEqual([undefined, undefined])
    expect(Object.values(table()).filter((file) => file.name.startsWith('card-'))).toHaveLength(3)
    expect(Object.keys(table())).toHaveLength(FILE_LIMITS.entries)
  })

  it('a paste says how many files did not come along where the room does not hold them all: of three, one, where one place is free and nothing names one entry', () => {
    keeps(FILE_LIMITS.entries - 1, ['f7'])
    keepCarriedFiles({ f1: card(1), f2: card(2), f3: card(3) })
    expect(said()).toEqual([fileWords.pastedWithoutFiles(1)])
    expect(Object.values(table()).filter((file) => file.name.startsWith('card-'))).toHaveLength(2)
  })

  it('a paste whose files the full table holds lets nothing go: the entry that nothing names stays', () => {
    keeps(FILE_LIMITS.entries, ['f7'])
    const before = useDoc.getState().doc
    keepCarriedFiles({ f1: before.files!.f7, f2: before.files!.f9 })
    expect(useDoc.getState().doc).toBe(before)
    expect(said()).toEqual([])
  })

  it('a paste that would add no file with room made either lets nothing go: its card is past the bytes that the drawing keeps inside, the drawing is the very drawing, and the table’s sentence counts the card', () => {
    const { files, diagrams } = namedTableOf(FILE_LIMITS.entries, ['f7'])
    const heavy = { ...files.f9, bytes: FILE_LIMITS.insideAll, data: 'data:text/plain;base64,' }
    useDoc.setState({ doc: { ...createDocument('Many and heavy'), diagrams, files: { ...files, f9: heavy } } })
    const before = useDoc.getState().doc
    keepCarriedFiles({ f1: { ...card(1), data: 'data:text/plain;base64,' } })
    expect(useDoc.getState().doc).toBe(before)
    expect(said()).toEqual([fileWords.pastedWithoutFiles(1)])
  })

  it('a paste finds the file that the table holds where the room would take no file more of the copy: the card that came before it in the copy is the one that did not come along, and nothing is let go', () => {
    keeps(FILE_LIMITS.entries, ['f7'])
    const before = useDoc.getState().doc
    keepCarriedFiles({ f1: card(1), f2: before.files!.f7 })
    expect(useDoc.getState().doc).toBe(before)
    expect(said()).toEqual([fileWords.pastedWithoutFiles(1)])
  })

  it('a paste finds the file that the table holds whichever place it has in the copy: after two new files, where nothing names two entries, it is found, and the second new file is the one that did not come along', () => {
    keeps(FILE_LIMITS.entries, ['f7', 'f9'])
    const held = table().f7
    keepCarriedFiles({ f1: card(1), f2: card(2), f3: held })
    expect(said()).toEqual([fileWords.pastedWithoutFiles(1)])
    expect(Object.values(table())).toContainEqual(held)
    expect(Object.values(table()).filter((file) => file.name.startsWith('card-'))).toEqual([card(1)])
    expect(Object.keys(table())).toHaveLength(FILE_LIMITS.entries)
  })
})

describe('a drawing that keeps all it may inside itself, where a deleted card left bytes that nothing names', () => {
  /** A card whose file of so many megabytes is inside its entry: its bytes are claimed here and never read. */
  const inside = (megabytes: number, at: number) =>
    entry(`part-${at}.bin`, { type: 'application/octet-stream', bytes: megabytes * MB, hash: at.toString(16).padStart(64, '0') }, { data: 'data:application/octet-stream;base64,' })
  /** A drawing that keeps a card of 10 MB and one of 6 MB inside: every entry named inside it, but for these. */
  const keeps = (unnamed: readonly string[]): void => useDoc.setState({ doc: { ...createDocument('Inside'), ...named({ f1: inside(10, 1), f2: inside(6, 2) }, unnamed) } })
  const said = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
  const table = () => useDoc.getState().doc.files ?? {}

  beforeEach(() => useUI.setState({ toasts: [] }))

  it('with no server takes a file where the deleted card\'s bytes make room, and refuses it with the sentence of the bound where every entry is named', async () => {
    keeps(['f1'])
    expect(await storeFile(new Blob([new Uint8Array(MB)]), 'notes.txt')).toMatchObject({ ok: true, known: false })
    keeps([])
    expect(await storeFile(new Blob([new Uint8Array(MB)]), 'notes.txt')).toEqual({ ok: false, error: fileWords.insideFullNamed('notes.txt'), why: 'inside-full' })
  })

  it('a paste lays a card of 10 MB in the room of the deleted card of 10 MB, in one step and with no word: one Undo lays the entry back with its bytes', () => {
    keeps(['f1'])
    const before = useDoc.getState().doc
    keepCarriedFiles({ f5: inside(10, 5) })
    expect(said()).toEqual([])
    expect(table()).toEqual({ f2: inside(6, 2), f3: inside(10, 5) })
    useDoc.getState().undo()
    expect(useDoc.getState().doc).toBe(before)
    expect(table().f1).toEqual(inside(10, 1))
  })

  it('a paste says how many files did not come along by their bytes where the room does not hold them: of two cards of 10 MB, one', () => {
    keeps(['f1'])
    keepCarriedFiles({ f5: inside(10, 5), f6: inside(10, 6) })
    expect(said()).toEqual([fileWords.pastedPastInside(1)])
    expect(table()).toEqual({ f2: inside(6, 2), f3: inside(10, 5) })
  })

  it('lets nothing go where the bytes fit: a paste of 2 MB beside the deleted card\'s 10 MB keeps its entry', () => {
    useDoc.setState({ doc: { ...createDocument('Inside'), ...named({ f1: inside(10, 1) }, ['f1']) } })
    keepCarriedFiles({ f5: inside(2, 5) })
    expect(table()).toEqual({ f1: inside(10, 1), f2: inside(2, 5) })
  })

  it('a paste whose card the room of the deleted card’s bytes would not hold either lets nothing go: the drawing is the very drawing, and the sentence counts the card', () => {
    keeps(['f1'])
    const before = useDoc.getState().doc
    keepCarriedFiles({ f5: inside(12, 5) })
    expect(useDoc.getState().doc).toBe(before)
    expect(said()).toEqual([fileWords.pastedPastInside(1)])
  })

  it('a paste finds the card that the drawing keeps whichever place it has in the copy: after two new cards of 3 MB, where nothing names two cards of 3 MB, it is found, and the second new card is the one that did not come along', () => {
    useDoc.setState({ doc: { ...createDocument('Inside'), ...named({ f1: inside(10, 1), f2: inside(3, 2), f3: inside(3, 3) }, ['f2', 'f3']) } })
    keepCarriedFiles({ f5: inside(3, 5), f6: inside(3, 6), f7: inside(3, 2) })
    expect(said()).toEqual([fileWords.pastedPastInside(1)])
    expect(table()).toEqual({ f1: inside(10, 1), f4: inside(3, 2), f5: inside(3, 5) })
  })

  it('a paste leaves no file more out for the card that the drawing keeps: where the room holds either that card of 5 MB or the two new cards of 1 MB before it in the copy, the two come along and the kept card is the one that did not', () => {
    useDoc.setState({ doc: { ...createDocument('Inside'), ...named({ f1: inside(11, 1), f2: inside(5, 2) }, ['f2']) } })
    keepCarriedFiles({ f5: inside(1, 5), f6: inside(1, 6), f7: inside(5, 2) })
    expect(said()).toEqual([fileWords.pastedPastInside(1)])
    expect(table()).toEqual({ f1: inside(11, 1), f3: inside(1, 5), f4: inside(1, 6) })
  })

  it('gives no id a second time after such a paste: the deleted card’s entry, the newest of the table, stays, and the file that takes its room next is numbered above it', () => {
    keeps(['f2'])
    keepCarriedFiles({ f5: inside(12, 5) })
    keepCarriedFiles({ f6: inside(6, 6) })
    expect(table()).toEqual({ f1: inside(10, 1), f3: inside(6, 6) })
  })
})
