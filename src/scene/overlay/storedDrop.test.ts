// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { layerForNewShapes } from '../../commands/context'
import { shapeNameOf, takenWords, uploadedWithNoShape } from '../../drop/words'
import { dataUrl } from '../../files/base64'
import { FILE_LIMITS } from '../../files/limits'
import { sha256 } from '../../files/sha256'
import { entry, entryOf, factsOf, readFiles } from '../../files/table'
import { named, namedTableOf, tableOf } from '../../files/tableTestkit'
import { fileWords } from '../../files/words'
import { fileBytes } from '../../remote/files'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { takeChosenFiles } from './FileDrop'
import { addDroppedPicture, addFileShape, storePicture } from './storedDrop'

/** What the page draws of any picture in this test: jsdom draws none. A row may say what the door of pictures answers instead. */
const DRAWING = 'the picture alone'
const door = vi.hoisted(() => ({ encode: vi.fn() }))
vi.mock('../../commands/images', async (original) => ({
  ...(await original<typeof import('../../commands/images')>()),
  encode: door.encode,
}))

const PDF = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n'
const HASH = 'ab'.repeat(32)
const paper = (): File => new File([PDF], 'spec.pdf', { type: 'application/pdf' })
const notes = (): File => new File(['a note to self'], 'notes.txt', { type: 'text/plain' })
const photo = (): File => new File(['\xff\xd8\xff\xe1 Exif GPSLatitude 52.37 Make Canon'], 'holiday.png', { type: 'image/png' })
/** What the server answers for the note, and for the page's drawing of the photo. */
const NOTES_CARD = { hash: HASH, bytes: 14, type: 'text/plain', name: 'notes.txt', known: false }
const PHOTO_CARD = { hash: HASH, bytes: DRAWING.length, type: 'image/jpeg', name: 'holiday.jpg', known: false }
const doc = () => useDoc.getState().doc
const said = () => useUI.getState().toasts.map((toast) => toast.message)

/** The Superglass server as the page meets it: every request is kept, and answered as told. `meanwhile`: what happens while a request is on its way. */
function server(status: number, answer: unknown, meanwhile: () => void = () => {}): Array<{ address: string; body: unknown }> {
  const sent: Array<{ address: string; body: unknown }> = []
  vi.stubGlobal('fetch', (address: string, init: RequestInit) => {
    sent.push({ address, body: init.body })
    meanwhile()
    return Promise.resolve(new Response(JSON.stringify(answer), { status }))
  })
  useRemote.setState({ connected: true })
  return sent
}

const lockLayer = (): void => useDoc.getState().updateLayer(doc().layers[0].id, { locked: true })

/** Makes the active layer take no shapes, and answers the layer's own sentence for a shape that is added there. */
function layerTakesNoShapes(state: { locked: true } | { visible: false }): string {
  useDoc.getState().updateLayer(doc().layers[0].id, state)
  layerForNewShapes()
  const [sentence] = said()
  useUI.setState({ toasts: [] })
  return sentence
}

beforeEach(() => {
  door.encode.mockReset()
  door.encode.mockImplementation(() => Promise.resolve({ dataUrl: `data:image/jpeg;base64,${btoa(DRAWING)}`, natural: { width: 800, height: 600 } }))
  useDoc.getState().newDocument('Shop')
  useUI.setState({ activeLayerId: doc().layers[0].id, toasts: [] })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
})

describe('a dropped file that no shape is drawn from', () => {
  it('with no server is kept inside the drawing, and its shape names it, selected, in one undo step', async () => {
    const steps = useDoc.getState().past.length
    const id = await addFileShape(paper(), { x: 40, z: 60 })
    const node = doc().nodes[id ?? '']
    expect(node).toMatchObject({ kind: 'image', label: 'Spec', size: { width: 96, depth: 120 } })
    expect(node.imageSrc).toBeUndefined()
    const kept = entryOf(doc(), node.file)
    expect(kept).toMatchObject({ name: 'spec.pdf', type: 'application/pdf', bytes: PDF.length })
    expect(kept?.data).toMatch(/^data:application\/pdf;base64,/)
    expect(useUI.getState().selection.nodeIds).toEqual([id])
    expect(useDoc.getState().past.length).toBe(steps + 1)
    useDoc.getState().undo()
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(Object.keys(doc().files ?? {})).toEqual([])
  })

  it('where the Superglass server is, is uploaded once as it came, and its entry holds no bytes', async () => {
    const sent = server(201, { hash: HASH, bytes: PDF.length, type: 'application/pdf', name: 'spec.pdf', known: false })
    const file = paper()
    const id = await addFileShape(file, { x: 0, z: 0 })
    expect(sent).toHaveLength(1)
    expect(sent[0].address).toBe('/api/files?name=spec.pdf')
    expect(sent[0].body).toBe(file)
    const kept = entryOf(doc(), doc().nodes[id ?? ''].file)
    expect(kept).toMatchObject({ name: 'spec.pdf', type: 'application/pdf', hash: HASH })
    expect(kept?.data).toBeUndefined()
  })

  it('is one entry of the table however often it is let go: each shape names the same file', async () => {
    const first = await addFileShape(paper(), { x: 0, z: 0 })
    const second = await addFileShape(paper(), { x: 300, z: 0 })
    expect(Object.keys(doc().files ?? {})).toHaveLength(1)
    expect(doc().nodes[second ?? ''].file).toBe(doc().nodes[first ?? ''].file)
  })

  it('is not added where the store refuses it: the store\'s own sentence is said and the drawing is as it was', async () => {
    const full = fileWords.storeFull(FILE_LIMITS.store, 'page')
    server(507, { error: full })
    const before = doc()
    expect(await addFileShape(paper(), { x: 0, z: 0 })).toBeNull()
    expect(doc()).toBe(before)
    expect(said()).toEqual([full])
  })
})

describe('a dropped picture, where the Superglass server is', () => {
  it('goes to the store as the page\'s own drawing and never as the file: a photo\'s place and device stay behind, and its name ends in what its bytes are', async () => {
    const sent = server(201, PHOTO_CARD)
    const file = photo()
    const id = await addDroppedPicture(file, { x: 0, z: 0 }, false)
    expect(sent).toHaveLength(1)
    expect(sent[0].address).toBe('/api/files?name=holiday.jpg')
    expect(sent[0].body).not.toBe(file)
    expect((sent[0].body as Blob).size).toBe(DRAWING.length)
    const node = doc().nodes[id ?? '']
    expect(node).toMatchObject({ kind: 'image', label: 'Holiday' })
    expect(node.imageSrc).toBeUndefined()
    expect(entryOf(doc(), node.file)?.data).toBeUndefined()
  })
})

describe('a dropped picture that the Superglass server does not take', () => {
  it('is named by the file that was let go, not by the name under which the page’s copy was sent', async () => {
    const sent = server(500, {})
    expect(await addDroppedPicture(photo(), { x: 0, z: 0 }, false)).toBeNull()
    expect(sent.map((one) => one.address)).toEqual(['/api/files?name=holiday.jpg'])
    expect(said()).toEqual([fileWords.notSent('holiday.png')])
  })
})

describe.each([
  ['locked', { locked: true }],
  ['hidden', { visible: false }],
] as const)('where the active layer is %s and the Superglass server is there', (_, state) => {
  it('a file that no shape is drawn from is not sent: the layer says why, and the drawing is as it was', async () => {
    const sent = server(201, NOTES_CARD)
    const layerSays = layerTakesNoShapes(state)
    const before = doc()
    expect(await addFileShape(notes(), { x: 0, z: 0 })).toBeNull()
    expect(sent).toEqual([])
    expect(said()).toEqual([layerSays])
    expect(doc()).toBe(before)
  })

  it('a picture is not sent either', async () => {
    const sent = server(201, PHOTO_CARD)
    const layerSays = layerTakesNoShapes(state)
    expect(await addDroppedPicture(photo(), { x: 0, z: 0 }, false)).toBeNull()
    expect(sent).toEqual([])
    expect(said()).toEqual([layerSays])
  })
})

describe('a layer that is locked while a file is on its way to the store', () => {
  it('where the Superglass server is, says after the layer that the file was uploaded and has no shape: no upload is silent', async () => {
    const sent = server(201, NOTES_CARD, lockLayer)
    expect(await addFileShape(notes(), { x: 0, z: 0 })).toBeNull()
    expect(sent).toHaveLength(1)
    expect(said()).toEqual([expect.stringContaining('is locked'), uploadedWithNoShape('notes.txt')])
    expect(Object.keys(doc().nodes)).toEqual([])
    expect(Object.keys(doc().files ?? {})).toEqual([])
  })

  it('says of a picture that a copy of it which this page made was uploaded, by the name of the file that was let go', async () => {
    server(201, PHOTO_CARD, lockLayer)
    expect(await addDroppedPicture(photo(), { x: 0, z: 0 }, false)).toBeNull()
    expect(said()).toEqual([expect.stringContaining('is locked'), uploadedWithNoShape('holiday.png', false, 'copy')])
  })

  it('with no server the layer speaks alone: the file was kept nowhere', async () => {
    const file = notes()
    const read = file.arrayBuffer.bind(file)
    file.arrayBuffer = () => {
      lockLayer()
      return read()
    }
    expect(await addFileShape(file, { x: 0, z: 0 })).toBeNull()
    expect(said()).toEqual([expect.stringContaining('is locked')])
    expect(Object.keys(doc().files ?? {})).toEqual([])
  })
})

describe('a drawing whose table of files holds its bound of entries', () => {
  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s takes no file more: nothing is stored or sent, no card stands, and the sentence says why', async (_, connected) => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    const sent = connected ? server(201, NOTES_CARD) : []
    const before = doc()
    expect(await addFileShape(notes(), { x: 0, z: 0 })).toBeNull()
    expect(sent).toEqual([])
    expect(Object.keys(doc().files ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(doc()).toBe(before)
    expect(said()).toEqual([fileWords.tableFullNamed('notes.txt')])
  })

  it('that fills while the file is on its way to the Superglass server says the table\'s sentence, then that the file was uploaded and has no shape: nothing of a layer, which takes shapes', async () => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries - 1)))
    const sent = server(201, NOTES_CARD, () => useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries))))
    expect(await addFileShape(notes(), { x: 0, z: 0 })).toBeNull()
    expect(sent).toHaveLength(1)
    expect(said()).toEqual([fileWords.tableFullNamed('notes.txt'), uploadedWithNoShape('notes.txt', true)])
    expect(said().join(' ')).not.toContain('layer')
    expect(Object.keys(doc().nodes)).toEqual([])
  })

  it('that fills while a picture\'s copy is on its way says the table\'s sentence of the file that was let go, not of the name under which the copy is stored', async () => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries - 1)))
    server(201, PHOTO_CARD, () => useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries))))
    expect(await addDroppedPicture(photo(), { x: 0, z: 0 }, false)).toBeNull()
    expect(said()).toEqual([fileWords.tableFullNamed('holiday.png'), uploadedWithNoShape('holiday.png', true, 'copy')])
  })

  it('that has room since a card was deleted, where the layer is locked while the file is on its way to the Superglass server: the sentence says when to add the file again', async () => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries, ['f7'])))
    const sent = server(201, NOTES_CARD, lockLayer)
    expect(await addFileShape(notes(), { x: 0, z: 0 })).toBeNull()
    expect(sent).toHaveLength(1)
    expect(said()).toEqual([expect.stringContaining('is locked'), uploadedWithNoShape('notes.txt')])
  })
})

describe('a file whose bytes the drawing keeps inside already, let go again where the Superglass server is', () => {
  const NOTE = 'a note to self'
  /** The note is kept inside the drawing, as with no server; then a server is there that would take any file. */
  async function keptInsideThenAServer(): Promise<{ first: string | null; sent: ReturnType<typeof server> }> {
    const first = await addFileShape(notes(), { x: 0, z: 0 })
    return { first, sent: server(201, NOTES_CARD) }
  }

  it('is not sent: its shape names the entry that the drawing holds, whose bytes stay inside', async () => {
    const { first, sent } = await keptInsideThenAServer()
    const second = await addFileShape(notes(), { x: 300, z: 0 })
    expect(sent).toEqual([])
    expect(doc().nodes[second ?? ''].file).toBe(doc().nodes[first ?? ''].file)
    expect(Object.keys(doc().files ?? {})).toHaveLength(1)
    expect(entryOf(doc(), doc().nodes[second ?? ''].file)?.data).toBeDefined()
  })

  it('is not sent under another name either: its bytes are what the drawing is asked', async () => {
    const { first, sent } = await keptInsideThenAServer()
    const second = await addFileShape(new File([NOTE], 'a second copy.txt', { type: 'text/plain' }), { x: 300, z: 0 })
    expect(sent).toEqual([])
    expect(doc().nodes[second ?? ''].file).toBe(doc().nodes[first ?? ''].file)
  })

  it('a file of the same count of bytes and other bytes is uploaded as ever', async () => {
    const { sent } = await keptInsideThenAServer()
    const other = new File(['another note!!'], 'other.txt', { type: 'text/plain' })
    expect(other.size).toBe(NOTE.length)
    await addFileShape(other, { x: 300, z: 0 })
    expect(sent.map((one) => one.body)).toEqual([other])
  })

  it('no byte is read of a file whose count of bytes no entry inside has: it is uploaded as ever', async () => {
    const { sent } = await keptInsideThenAServer()
    const file = paper()
    const read = vi.spyOn(file, 'arrayBuffer')
    await addFileShape(file, { x: 300, z: 0 })
    expect(read).not.toHaveBeenCalled()
    expect(sent.map((one) => one.body)).toEqual([file])
  })

  it('with no server nothing is asked of the drawing before the door: at a full table whose every entry a shape names the file that it keeps inside is refused with the table\'s sentence, as any file is there', async () => {
    const kept = entry('notes.txt', factsOf(new TextEncoder().encode(NOTE)), { data: `data:text/plain;base64,${btoa(NOTE)}` })
    useDoc.getState().apply((draft) => void Object.assign(draft, named({ ...tableOf(FILE_LIMITS.entries), f1: kept })))
    expect(await addFileShape(notes(), { x: 0, z: 0 })).toBeNull()
    expect(said()).toEqual([fileWords.tableFullNamed('notes.txt')])
  })

  it('a file whose entry keeps no bytes inside is sent as ever, and its shape names that entry: the same bytes stored again make a file that is not here whole again', async () => {
    const facts = factsOf(new TextEncoder().encode(NOTE))
    useDoc.getState().apply((draft) => void (draft.files = { f1: entry('notes.txt', facts) }))
    const sent = server(201, { ...NOTES_CARD, hash: facts.hash, known: true })
    const id = await addFileShape(notes(), { x: 0, z: 0 })
    expect(sent).toHaveLength(1)
    expect(doc().nodes[id ?? ''].file).toBe('f1')
  })

  it('a picture whose copy the drawing keeps inside is not sent either', async () => {
    const copy = entry('holiday.jpg', { ...factsOf(new TextEncoder().encode(DRAWING)), type: 'image/jpeg' }, { data: `data:image/jpeg;base64,${btoa(DRAWING)}` })
    useDoc.getState().apply((draft) => void (draft.files = { f1: copy }))
    const sent = server(201, PHOTO_CARD)
    const id = await addDroppedPicture(photo(), { x: 0, z: 0 }, false)
    expect(sent).toEqual([])
    expect(doc().nodes[id ?? ''].file).toBe('f1')
  })

  it.each([
    ['whose every entry a shape names', true],
    ['that holds entries which no shape names', false],
  ])('at a full table %s it is not sent either, and its shape names the entry that is there: an entry that is answered needs no room', async (_, everyNamed) => {
    const kept = entry('notes.txt', factsOf(new TextEncoder().encode(NOTE)), { data: `data:text/plain;base64,${btoa(NOTE)}` })
    const table = { ...tableOf(FILE_LIMITS.entries), f1: kept }
    useDoc.getState().apply((draft) => void Object.assign(draft, everyNamed ? named(table) : { files: table }))
    const sent = server(201, NOTES_CARD)
    const id = await addFileShape(notes(), { x: 0, z: 0 })
    expect(sent).toEqual([])
    expect(entryOf(doc(), doc().nodes[id ?? ''].file)).toMatchObject({ hash: kept.hash, data: kept.data })
  })
})

describe('a drawing that came with an entry of more bytes inside than a drawing lays inside itself, on the drop\'s whole road where a server is', () => {
  const SIZE = FILE_LIMITS.inside + 10
  const mine = new Uint8Array(SIZE).fill(0x41)
  const report = (): File => new File([mine], 'report.pdf', { type: 'application/pdf' })
  /** The sentence of that one file, by where its shape's entry is kept. */
  const added = (kept: 'server' | 'drawing'): string => takenWords([{ file: 'report.pdf', shape: shapeNameOf('report.pdf'), as: 'file', kept }])
  const fileOfShape = (): string => Object.values(doc().nodes).find((node) => node.file !== undefined)?.file ?? ''

  /**
   * The drawing keeps the entry as its reader kept it, where the entry's file said this hash of these bytes. Then a server
   * is there that keeps what it is sent under the hash of those bytes, answers their card and gives them back by that hash.
   */
  function cameWith(inside: Uint8Array, hash: string): Map<string, Uint8Array> {
    const came = readFiles({ f1: { name: 'report.pdf', bytes: SIZE, hash, data: dataUrl('application/octet-stream', inside) } }, () => undefined)
    useDoc.getState().apply((draft) => void (draft.files = came))
    const kept = new Map<string, Uint8Array>()
    vi.stubGlobal('fetch', async (address: string, init: RequestInit) => {
      if (init.method !== 'POST') {
        const bytes = kept.get(address.slice(address.lastIndexOf('/') + 1))
        return bytes ? new Response(bytes as Uint8Array<ArrayBuffer>) : new Response('', { status: 404 })
      }
      const bytes = new Uint8Array(await (init.body as Blob).arrayBuffer())
      kept.set(sha256(bytes), bytes)
      return new Response(JSON.stringify({ hash: sha256(bytes), bytes: bytes.length, type: 'application/octet-stream', name: 'report.pdf', known: false }), { status: 201 })
    })
    useRemote.setState({ connected: true })
    return kept
  }

  it('whose file said the hash of a file that it does not hold: that file is sent and is an entry of its own, its sentence says that it was uploaded, and what its shape gives are the bytes that were let go', async () => {
    const kept = cameWith(new Uint8Array(SIZE).fill(0x5a), sha256(mine))
    await takeChosenFiles([report()])
    expect([...kept.keys()]).toEqual([sha256(mine)])
    expect(said()).toEqual([added('server')])
    expect(fileOfShape()).not.toBe('f1')
    expect(sha256((await fileBytes(doc(), fileOfShape())) ?? new Uint8Array())).toBe(sha256(mine))
  })

  it('that holds the very bytes of the file: it is not sent, its shape names that entry, and its sentence says that the drawing keeps it', async () => {
    const kept = cameWith(mine, sha256(mine))
    await takeChosenFiles([report()])
    expect(kept.size).toBe(0)
    expect(said()).toEqual([added('drawing')])
    expect(fileOfShape()).toBe('f1')
  })
})

describe('storePicture: the door of a picture that a person gives, before a shape or the canvas names it', () => {
  /** A page with no server, where every request would be kept. */
  function noServer(): unknown[] {
    const sent: unknown[] = []
    vi.stubGlobal('fetch', (address: unknown) => {
      sent.push(address)
      return Promise.reject(new Error('no server'))
    })
    return sent
  }

  it('with no server keeps the page\'s own drawing inside the entry that it answers, at the side that the door of pictures keeps, and never a byte of the file', async () => {
    const sent = noServer()
    const before = doc()
    const file = photo()
    const stored = await storePicture(file, false)
    expect(door.encode.mock.calls).toEqual([[file, false, undefined]])
    expect(stored?.entry).toMatchObject({ name: 'holiday.jpg', bytes: DRAWING.length })
    expect(atob(stored?.entry.data?.split(',')[1] ?? '')).toBe(DRAWING)
    expect(stored?.natural).toEqual({ width: 800, height: 600 })
    expect(sent).toEqual([])
    expect(doc()).toBe(before)
  })

  it('with no server refuses a drawing of more bytes than a drawing keeps inside itself, in the sentence of the store', async () => {
    const sent = noServer()
    door.encode.mockResolvedValue({ dataUrl: `data:image/png;base64,${btoa('p'.repeat(FILE_LIMITS.inside + 1))}`, natural: { width: 1600, height: 1600 } })
    expect(await storePicture(photo(), false)).toBeNull()
    expect(said()).toEqual([fileWords.tooLargeInside('holiday.png', FILE_LIMITS.inside + 1)])
    expect(sent).toEqual([])
  })

  it('where the Superglass server is, sends the drawing within the bounds of the store and answers an entry without bytes; no layer is asked', async () => {
    const sent = server(201, PHOTO_CARD)
    lockLayer()
    const file = photo()
    const stored = await storePicture(file, false)
    expect(door.encode.mock.calls).toEqual([[file, false, FILE_LIMITS.pictureSide]])
    expect(sent.map((one) => one.address)).toEqual(['/api/files?name=holiday.jpg'])
    expect((sent[0].body as Blob).size).toBe(DRAWING.length)
    expect(stored?.entry.data).toBeUndefined()
    expect(said()).toEqual([])
  })

  it('where the Superglass server is, does not send a drawing that the open drawing keeps inside already: that entry is answered', async () => {
    const copy = entry('holiday.jpg', { ...factsOf(new TextEncoder().encode(DRAWING)), type: 'image/jpeg' }, { data: `data:image/jpeg;base64,${btoa(DRAWING)}` })
    useDoc.getState().apply((draft) => void (draft.files = { f1: copy }))
    const sent = server(201, PHOTO_CARD)
    expect((await storePicture(photo(), false))?.entry).toEqual(copy)
    expect(sent).toEqual([])
  })

  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s a full table says so by the name of the file that was given, before anything is stored or sent', async (_, connected) => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    const sent = connected ? server(201, PHOTO_CARD) : noServer()
    const before = doc()
    expect(await storePicture(photo(), false)).toBeNull()
    expect(sent).toEqual([])
    expect(doc()).toBe(before)
    expect(said()).toEqual([fileWords.tableFullNamed('holiday.png')])
  })

  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s hands on the error of the door of pictures where the page draws none: nothing is stored, sent or said here', async (_, connected) => {
    const sent = connected ? server(201, PHOTO_CARD) : noServer()
    const why = new Error('The picture could not be decoded')
    door.encode.mockRejectedValue(why)
    await expect(storePicture(photo(), false)).rejects.toBe(why)
    expect(sent).toEqual([])
    expect(said()).toEqual([])
  })

  it('says the sentence of a server that takes no more files this minute, and answers nothing', async () => {
    const sent = server(429, { error: fileWords.tooMany })
    expect(await storePicture(photo(), false)).toBeNull()
    expect(sent).toHaveLength(1)
    expect(said()).toEqual([fileWords.tooMany])
  })

  it('tells the drop of a refusal that many of its files share, and then says nothing itself', async () => {
    server(429, { error: fileWords.tooMany })
    const refused = vi.fn(() => true)
    expect(await storePicture(photo(), false, { refused })).toBeNull()
    expect(refused).toHaveBeenCalledWith(expect.objectContaining({ ok: false, why: 'too-many' }))
    expect(said()).toEqual([])
  })
})

describe('a dropped picture that the page cannot draw, where the Superglass server is', () => {
  it('goes the road that keeps a picture inside its shape, which says why it was not added: nothing is sent', async () => {
    const sent = server(201, PHOTO_CARD)
    door.encode.mockRejectedValue(new Error('The picture could not be decoded'))
    // That road reads the file itself, which jsdom cannot: a file that says another kind is turned away at its first step.
    const page = new File(['<p>'], 'holiday.png', { type: 'text/html' })
    expect(await addDroppedPicture(page, { x: 0, z: 0 }, false)).toBeNull()
    expect(sent).toEqual([])
    expect(said()).toEqual(['That file is not a picture. Images such as PNG, JPEG, SVG or WebP can be added.'])
  })
})
