// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { imageRefused } from '../../art/imageText'
import { TOO_MANY_PIXELS } from '../../commands/images'
import { FILE_LIMITS } from '../../files/limits'
import type { DocFile } from '../../files/table'
import { namedTableOf } from '../../files/tableTestkit'
import { canvasPictureWords, fileWords } from '../../files/words'
import { createDocument } from '../../model/defaults'
import { PICTURE_TILE } from '../../model/pictureFill'
import type { ArchDocument, DocSettings } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { canvasPictureFromFile, chooseCanvasPicture, removeCanvasPicture, setCanvasPictureTile } from './canvasPicture'

/** What the page draws of any picture in this test: jsdom draws none. A row may say what the door of pictures answers instead. */
const DRAWING = 'tiles as the page drew them'
const door = vi.hoisted(() => ({ encode: vi.fn() }))
vi.mock('../../commands/images', async (original) => ({
  ...(await original<typeof import('../../commands/images')>()),
  encode: door.encode,
}))

/** The canvas picture as a person's hand writes it: the width of its tiles, and the picture taken off. */

const WEAVE: DocFile = { name: 'weave.png', type: 'image/png', bytes: 12, hash: 'c4'.repeat(32) }

/** A drawing whose canvas wears the picture "weave.png", with these words more on its settings. */
function wearing(more: Partial<DocSettings> = {}): ArchDocument {
  const drawing = createDocument('Loom')
  return { ...drawing, files: { f1: WEAVE }, settings: { ...drawing.settings, backgroundPicture: 'f1', ...more } }
}

const settings = () => useDoc.getState().doc.settings
const steps = () => useDoc.getState().past.length

const doc = () => useDoc.getState().doc
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const entries = () => Object.keys(doc().files ?? {})

/** A file whose bytes say where a photo was taken, by a mark that must stand nowhere afterwards. */
const MARK = 'GPSLatitude 48.21'
const tiles = (name = 'kiln-tiles.png'): File => new File([`\x89PNG ${MARK}`], name, { type: 'image/png' })
const CARD = { hash: 'e7'.repeat(32), bytes: DRAWING.length, type: 'image/png', name: 'kiln-tiles.png', known: false }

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

/** A page with no server, where every request would be kept. */
function noServer(): unknown[] {
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (address: unknown) => {
    sent.push(address)
    return Promise.reject(new Error('no server'))
  })
  return sent
}

beforeEach(() => {
  door.encode.mockReset()
  door.encode.mockImplementation(() => Promise.resolve({ dataUrl: `data:image/png;base64,${btoa(DRAWING)}`, natural: { width: 640, height: 480 } }))
  useUI.setState({ toasts: [] })
  useDoc.getState().setDocument(wearing({ backgroundPictureTile: 64 }))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useRemote.setState({ connected: false })
})

describe('canvasPictureFromFile: a picture file becomes the picture of the canvas', () => {
  beforeEach(() => useDoc.getState().setDocument(createDocument('Kiln')))

  it('with no server lays one entry and the two words in ONE step, and one Undo takes all of it back', async () => {
    const sent = noServer()
    const before = doc()
    expect(await canvasPictureFromFile(tiles())).toBe(true)
    const [id] = entries()
    expect(entries()).toHaveLength(1)
    expect(settings()).toMatchObject({ backgroundPicture: id, backgroundPictureTile: PICTURE_TILE.usual })
    expect(steps()).toBe(1)
    expect(sent).toEqual([])
    expect(said()).toEqual([])
    useDoc.getState().undo()
    expect(doc()).toBe(before)
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['backgroundPicture', 'backgroundPictureTile']))
  })

  it('with no server keeps the page\'s own drawing inside the drawing and never a byte of the file: its mark stands in no entry', async () => {
    noServer()
    await canvasPictureFromFile(tiles())
    const [stored] = Object.values(doc().files ?? {})
    expect(atob(stored.data?.split(',')[1] ?? '')).toBe(DRAWING)
    expect(JSON.stringify(doc())).not.toContain(btoa(MARK).slice(0, 12))
    expect(serializeDocument(doc())).not.toContain(MARK)
  })

  it('the same bytes chosen twice are one entry under one id, and the second choice makes no step', async () => {
    noServer()
    await canvasPictureFromFile(tiles())
    const [first] = entries()
    await canvasPictureFromFile(tiles('kiln-tiles-again.png'))
    expect(entries()).toEqual([first])
    expect(settings().backgroundPicture).toBe(first)
    expect(steps()).toBe(1)
  })

  it('a picture chosen in place of another keeps the width of a tile that stood', async () => {
    noServer()
    useDoc.getState().setDocument(wearing({ backgroundPictureTile: 64 }))
    await canvasPictureFromFile(tiles())
    expect(settings().backgroundPicture).not.toBe('f1')
    expect(settings().backgroundPictureTile).toBe(64)
  })

  it('where the Superglass server is, sends the page\'s drawing once and lays an entry without bytes: the mark of the file is in no request', async () => {
    const sent = server(201, CARD)
    expect(await canvasPictureFromFile(tiles())).toBe(true)
    expect(sent).toHaveLength(1)
    expect(await (sent[0].body as Blob).text()).toBe(DRAWING)
    const [id] = entries()
    expect(doc().files?.[id].data).toBeUndefined()
    expect(settings().backgroundPicture).toBe(id)
    expect(steps()).toBe(1)
  })

  it('with no server a drawing of more bytes than a drawing keeps inside says the sentence of the store, and nothing is laid', async () => {
    noServer()
    door.encode.mockResolvedValue({ dataUrl: `data:image/png;base64,${btoa('p'.repeat(FILE_LIMITS.inside + 1))}`, natural: { width: 1600, height: 1600 } })
    const before = doc()
    expect(await canvasPictureFromFile(tiles())).toBe(false)
    expect(said()).toEqual([fileWords.tooLargeInside('kiln-tiles.png', FILE_LIMITS.inside + 1)])
    expect(doc()).toBe(before)
  })

  it.each([
    ['with no server', false],
    ['where the Superglass server is', true],
  ])('%s a full table says so before anything is stored or sent, and nothing is laid', async (_, connected) => {
    useDoc.getState().apply((draft) => void Object.assign(draft, namedTableOf(FILE_LIMITS.entries)))
    const sent = connected ? server(201, CARD) : noServer()
    const before = doc()
    expect(await canvasPictureFromFile(tiles())).toBe(false)
    expect(sent).toEqual([])
    expect(said()).toEqual([fileWords.tableFullNamed('kiln-tiles.png')])
    expect(doc()).toBe(before)
  })

  it.each([
    ['of more pixels than are drawn here', imageRefused(TOO_MANY_PIXELS), 'That picture is too large to add here'],
    ['whose bytes are no picture', new Error('The picture could not be decoded'), 'That picture could not be read. Try saving it as a PNG or JPEG first.'],
  ])('a file %s is said in the sentence of the door of pictures: no entry, no word, no request', async (_, why, sentence) => {
    const sent = server(201, CARD)
    door.encode.mockRejectedValue(why)
    const before = doc()
    expect(await canvasPictureFromFile(tiles())).toBe(false)
    expect(said()).toHaveLength(1)
    expect(said()[0]).toContain(sentence)
    expect(sent).toEqual([])
    expect(doc()).toBe(before)
  })

  it('a drawing file that holds a script is stored as the page drew it: the words of the script stand in no entry and in no request', async () => {
    const sent = server(201, CARD)
    // "<svg xmlns=… onload=…><script>…</script></svg>", written by the numbers of its marks.
    const lt = String.fromCharCode(60)
    const gt = String.fromCharCode(62)
    const scripted = `${lt}svg xmlns="http://www.w3.org/2000/svg" onload="kilnOpened()"${gt}${lt}script${gt}kilnOpened()${lt}/script${gt}${lt}/svg${gt}`
    expect(await canvasPictureFromFile(new File([scripted], 'kiln-plan.svg', { type: 'image/svg+xml' }))).toBe(true)
    expect(await (sent[0].body as Blob).text()).toBe(DRAWING)
    expect(JSON.stringify(doc())).not.toContain('kilnOpened')
    expect(sent.map((one) => one.address).join(' ')).not.toContain('kilnOpened')
  })

  it('a server that takes no more files this minute says so, and nothing is laid', async () => {
    server(429, { error: fileWords.tooMany })
    const before = doc()
    expect(await canvasPictureFromFile(tiles())).toBe(false)
    expect(said()).toEqual([fileWords.tooMany])
    expect(doc()).toBe(before)
  })

  it('lays nothing in a drawing that did not ask: where another took the stage while the file was on its way, one sentence says so', async () => {
    let other: ArchDocument | undefined
    server(201, CARD, () => {
      useDoc.getState().setDocument(createDocument('Another'))
      other = doc()
    })
    expect(await canvasPictureFromFile(tiles())).toBe(false)
    expect(doc()).toBe(other)
    expect(entries()).toEqual([])
    expect(said()).toEqual([canvasPictureWords.otherDrawing('kiln-tiles.png')])
  })
})

describe('chooseCanvasPicture: the file chooser of the command', () => {
  /** The chooser that the page opened, in place of the one of the system. */
  function opened(): () => HTMLInputElement | undefined {
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {})
    return () => click.mock.contexts[0] as HTMLInputElement | undefined
  }

  /** Gives the chooser these files, as a person who chose them. */
  function give(chooser: HTMLInputElement, files: File[]): void {
    Object.defineProperty(chooser, 'files', { value: files })
    chooser.dispatchEvent(new Event('change'))
  }

  beforeEach(() => useDoc.getState().setDocument(createDocument('Kiln')))

  it('opens a chooser of pictures that takes ONE file, and lays the file that is chosen', async () => {
    noServer()
    const chooser = opened()
    const chosen = chooseCanvasPicture()
    expect(chooser()).toMatchObject({ type: 'file', accept: 'image/*', multiple: false })
    give(chooser()!, [tiles()])
    await chosen
    expect(entries()).toHaveLength(1)
    expect(settings().backgroundPicture).toBe(entries()[0])
  })

  it('lays nothing where the chooser is closed with no file', async () => {
    const chooser = opened()
    const chosen = chooseCanvasPicture()
    chooser()!.dispatchEvent(new Event('cancel'))
    await chosen
    expect(steps()).toBe(0)
    expect(said()).toEqual([])
  })
})

describe('setCanvasPictureTile: the width of a tile of the canvas picture', () => {
  it('writes a width within its bounds in one step that Undo takes back', () => {
    const before = steps()
    setCanvasPictureTile(120)
    expect(settings().backgroundPictureTile).toBe(120)
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(settings().backgroundPictureTile).toBe(64)
  })

  it.each([PICTURE_TILE.least - 1, PICTURE_TILE.most + 1])('writes nothing at %d: the width that stood stays and no step is made', (width) => {
    const before = steps()
    setCanvasPictureTile(width)
    expect(settings().backgroundPictureTile).toBe(64)
    expect(steps()).toBe(before)
  })

  it('writes nothing while the drawing names no picture', () => {
    useDoc.getState().setDocument(createDocument('Bare'))
    setCanvasPictureTile(120)
    expect(Object.keys(settings())).not.toContain('backgroundPictureTile')
  })
})

describe('removeCanvasPicture', () => {
  it('leaves neither word as a key, in one step that Undo takes back whole', () => {
    const before = steps()
    removeCanvasPicture()
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['backgroundPicture']))
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['backgroundPictureTile']))
    expect(steps()).toBe(before + 1)
    useDoc.getState().undo()
    expect(settings()).toMatchObject({ backgroundPicture: 'f1', backgroundPictureTile: 64 })
  })

  it('leaves a drawing that is read again, as it is written, with no warning', () => {
    removeCanvasPicture()
    const read = parseDocument(JSON.parse(serializeDocument(useDoc.getState().doc)))
    expect(read.warnings).toEqual([])
    expect(Object.keys(read.doc.settings)).not.toContain('backgroundPicture')
  })

  it('makes no step where the drawing names no picture', () => {
    useDoc.getState().setDocument(createDocument('Bare'))
    const before = steps()
    removeCanvasPicture()
    expect(steps()).toBe(before)
  })
})
