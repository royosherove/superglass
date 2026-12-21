// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { usedFiles } from '../files/refs'
import { entry, factsOf } from '../files/table'
import type { DocFile, FileTable } from '../files/table'
import { named, namedTableOf, tableOf } from '../files/tableTestkit'
import { fileWords } from '../files/words'
import { LOOKS } from '../look/palette'
import { createDocument, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { ArchDocument, NodeItem } from '../model/types'
import { parseDocument, serializeDocument } from '../model/validate'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { copySelection, duplicateSelection, pasteFromMenu, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'
import { parseFragment, retargetFragment } from './fragment'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * A shape that wears a picture (src/model/pictureFill.ts), copied in one drawing and pasted in that drawing or in
 * another: the copy carries the entry of the picture, and where it lands the picture is found by its bytes under
 * the id that the drawing gives it, or both words go and the colour stands.
 */

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const png = (name: string, ...more: number[]): DocFile => entry(name, factsOf(new Uint8Array([...PNG_HEAD, ...more])))
const moss = png('moss.png', 0x4d, 0x6f)
const slate = png('slate.png', 0x53, 0x6c)
const ledger = entry('ledger.pdf', factsOf(new TextEncoder().encode('%PDF-1.4 ledger')))
const FILL = '#2b6f4e'
const TILE = 60

/** A drawing whose shape `tile` wears the picture `f31` at 60 units a tile, over a fill of its own. */
function quarry(files: FileTable = { f31: moss }, more: Partial<NodeItem> = {}): ArchDocument {
  const source = createDocument('Quarry')
  source.files = files
  const shape = createNode({ id: 'tile', layerId: source.groundLayerId, label: 'Moss wall', style: { fill: FILL, picture: 'f31', pictureTile: TILE } })
  source.nodes.tile = { ...shape, ...more }
  return source
}

/** Copies the shape `tile` of a drawing: the page holds the copy, and the answer is the text of the clipboard. */
function copied(source: ArchDocument = quarry()): string {
  resetApp(source)
  select(['tile'])
  return copySelection()!
}

/** Opens another drawing in the page as a person does: the copy that the page holds stays. */
function open(landing: ArchDocument): void {
  useDoc.getState().setDocument(landing)
  useUI.setState({ activeLayerId: landing.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [] })
}

function landing(files?: FileTable, more: Partial<ArchDocument> = {}): ArchDocument {
  const drawing = { ...createDocument('Landing'), ...more }
  if (files) drawing.files = files
  return drawing
}

/** The text of a copy as another hand wrote it. */
function rewritten(text: string, change: (raw: { nodes: { style: Record<string, unknown> }[]; files?: Record<string, unknown> }) => void): string {
  const raw = JSON.parse(text)
  change(raw)
  return JSON.stringify(raw)
}

const copies = (): NodeItem[] => Object.values(doc().nodes).filter((shape) => shape.id !== 'tile')
/** What each copy wears where it landed: the id, the side and the fill. */
const worn = () => copies().map((shape) => [shape.style.picture, shape.style.pictureTile, shape.style.fill])
const COLOUR_ALONE = [[undefined, undefined, FILL]]
/** What the reader of a file says of pictures when the drawing is saved and read again. */
const saidOfPicturesOnReading = () => parseDocument(JSON.parse(serializeDocument(doc()))).warnings.filter((note) => /picture/i.test(note))

type Road = (text: string) => Promise<void>
const ROADS: [string, Road][] = [
  ['the text of the clipboard', async (text) => void pasteText(text)],
  ['the copy held in the page', async () => pasteFromMenu()],
]

describe.each(ROADS)('a shape that wears a picture, pasted by %s', (_road, paste) => {
  it('wears it in the drawing it was copied in, and the saved file says the two words of the copy as those of its original', async () => {
    const text = copied()
    await paste(text)
    expect(worn()).toEqual([['f31', TILE, FILL]])
    expect(doc().files).toEqual({ f31: moss })
    const saved = Object.values(JSON.parse(serializeDocument(doc())).nodes as Record<string, NodeItem>).map((shape) => JSON.stringify(shape.style))
    expect(saved).toHaveLength(2)
    expect(saved[1]).toBe(saved[0])
    expect(saved[0]).toContain(`"picture":"f31","pictureTile":${TILE}`)
  })

  it('wears the id that the same bytes have in another drawing, and adds no entry there', async () => {
    const text = copied()
    open(landing({ f7: moss, f31: slate }))
    await paste(text)
    expect(worn()).toEqual([['f7', TILE, FILL]])
    expect(doc().files).toEqual({ f7: moss, f31: slate })
  })

  it('never wears another picture that has its id in the drawing it lands in: its own comes along under a new id', async () => {
    const text = copied()
    open(landing({ f31: slate }))
    await paste(text)
    expect(doc().files).toEqual({ f31: slate, f32: moss })
    expect(worn()).toEqual([['f32', TILE, FILL]])
  })

  it('never wears a file that is no picture and has its id in the drawing it lands in', async () => {
    const text = copied()
    open(landing({ f31: ledger }))
    await paste(text)
    expect(doc().files).toEqual({ f31: ledger, f32: moss })
    expect(worn()).toEqual([['f32', TILE, FILL]])
  })

  it('stands in its colour where the table of the drawing is full, and a saved file says nothing of a picture', async () => {
    const text = copied()
    open(landing(undefined, namedTableOf(FILE_LIMITS.entries)))
    await paste(text)
    expect(worn()).toEqual(COLOUR_ALONE)
    expect(toasts()).toEqual([fileWords.pastedWithoutFiles(1)])
    expect(saidOfPicturesOnReading()).toEqual([])
  })

  it('stands in its colour where its bytes inside would pass what a drawing keeps inside itself', async () => {
    const inside = entry('moss.png', moss, { data: dataUrl('image/png', new Uint8Array([...PNG_HEAD, 0x4d, 0x6f])) })
    const text = copied(quarry({ f31: inside }))
    const brim: DocFile = { ...tableOf(1).f1, bytes: FILE_LIMITS.insideAll, data: 'data:text/plain;base64,QQ==' }
    open(landing(undefined, named({ f1: brim })))
    await paste(text)
    expect(worn()).toEqual(COLOUR_ALONE)
    expect(toasts()).toEqual([fileWords.pastedPastInside(1)])
    expect(Object.keys(doc().files!)).toEqual(['f1'])
  })

  it('is named by the table after the paste, and one Undo leaves the table and the drawing as they were', async () => {
    const text = copied()
    const before = landing({ f31: slate })
    open(before)
    await paste(text)
    expect([...usedFiles(doc())]).toEqual(['f32'])
    useDoc.getState().undo()
    expect(doc().files).toEqual({ f31: slate })
    expect(doc().nodes).toEqual({})
  })

  it('keeps the two words on a kind of shape that draws no picture', async () => {
    const text = copied(quarry({ f31: moss }, { kind: 'text' }))
    open(landing({ f9: moss }))
    await paste(text)
    expect(copies().map((shape) => [shape.kind, shape.style.picture, shape.style.pictureTile])).toEqual([['text', 'f9', TILE]])
  })

  it('keeps the two words from a drawing in another shape theme', async () => {
    const themed = quarry()
    themed.settings.shapeTheme = 'toys'
    themed.nodes.tile = { ...createNode({ id: 'tile', layerId: themed.groundLayerId, concept: 'unit-tests', theme: 'toys' }), style: { ...themed.nodes.tile.style } }
    const text = copied(themed)
    open(landing({ f9: moss }))
    await paste(text)
    expect(copies().map((shape) => [shape.style.picture, shape.style.pictureTile])).toEqual([['f9', TILE]])
  })

  it('keeps the two words from a drawing in another look', async () => {
    const looked = quarry()
    looked.settings.palette = LOOKS[0]
    const text = copied(looked)
    open(landing({ f9: moss }))
    await paste(text)
    expect(copies().map((shape) => [shape.style.picture, shape.style.pictureTile])).toEqual([['f9', TILE]])
  })

  it('wears nothing where the word of its original names a file that is no picture, and brings no entry', async () => {
    const text = copied(quarry({ f31: ledger }))
    open(landing({ f2: slate }))
    await paste(text)
    expect(worn()).toEqual(COLOUR_ALONE)
    expect(doc().files).toEqual({ f2: slate })
  })
})

describe.each(ROADS)('a shape of the diagram inside a copied shape, pasted by %s', (_road, paste) => {
  const INNER_FILL = '#7a4b2a'

  /** The quarry, whose shape `tile` opens a diagram in which the shape `slab` wears the same picture. */
  function quarryWithPit(): ArchDocument {
    const pit = newSubDiagram('Pit', 'g-pit')
    pit.nodes.slab = createNode({ id: 'slab', layerId: pit.groundLayerId, label: 'Slab', style: { fill: INNER_FILL, picture: 'f31', pictureTile: TILE } })
    return { ...quarry({ f31: moss }, { explodesTo: pit.id }), diagrams: { [pit.id]: pit } }
  }
  const slab = () => doc().diagrams!['g-pit'].nodes.slab.style

  it('stands in its colour in another drawing, whatever file has its id there, while the copied shape wears its picture', async () => {
    const text = copied(quarryWithPit())
    open(landing({ f31: slate }))
    await paste(text)
    expect(worn()).toEqual([['f32', TILE, FILL]])
    expect([slab().picture, slab().pictureTile, slab().fill]).toEqual([undefined, undefined, INNER_FILL])
    expect([...usedFiles(doc())]).toEqual(['f32'])
    expect(saidOfPicturesOnReading()).toEqual([])
  })

  it('wears its picture as before in the drawing it was copied in: the diagram that is there is not laid anew', async () => {
    const text = copied(quarryWithPit())
    await paste(text)
    expect([slab().picture, slab().pictureTile]).toEqual(['f31', TILE])
    expect(copies().map((shape) => shape.explodesTo)).toEqual(['g-pit'])
  })
})

describe('a copy of a shape that wears a picture, in the drawing it is made in', () => {
  it('Duplicate keeps both words', () => {
    resetApp(quarry())
    select(['tile'])
    expect(duplicateSelection()).toBe(true)
    expect(worn()).toEqual([['f31', TILE, FILL]])
  })

  it('the step of the store that a drag with Alt and the quick action of the panel lay their copies by keeps both words', () => {
    resetApp(quarry())
    useDoc.getState().insertFragment({ nodes: [doc().nodes.tile], edges: [] }, { fallbackLayerId: doc().groundLayerId })
    expect(worn()).toEqual([['f31', TILE, FILL]])
  })
})

/** A text made from code points, so that no mark of it stands raw in this file. */
const marks = (...points: number[]) => String.fromCodePoint(...points)
const PROTO = `${marks(95, 95)}proto${marks(95, 95)}`

describe('the text of a copy, as a stranger wrote it', () => {
  /** What the copy wears after the text, changed by `change`, is pasted into a drawing that holds the picture as `f9`. */
  function pastedAfter(change: Parameters<typeof rewritten>[1], files: FileTable = { f9: moss }, source?: ArchDocument): ReturnType<typeof worn> {
    const text = rewritten(copied(source), change)
    open(landing(files))
    pasteText(text)
    return worn()
  }

  it('stands in its colour where the card of the picture did not come, and says nothing of files', () => {
    expect(pastedAfter((raw) => void delete raw.files, { f31: slate })).toEqual(COLOUR_ALONE)
    expect(toasts()).toEqual([])
    expect(doc().files).toEqual({ f31: slate })
    expect(saidOfPicturesOnReading()).toEqual([])
  })

  it.each([
    ['a name that every object has', PROTO],
    ['the name of the maker of an object', 'constructor'],
    ['81 letters', 'f'.repeat(81)],
    ['a line break', `f31${marks(10)}`],
    ['a number', 31],
    ['an object', { id: 'f31' }],
    ['a list', ['f31']],
    ['no text at all', ''],
  ])('reads no picture from an id that is %s', (_what, id) => {
    expect(pastedAfter((raw) => void (raw.nodes[0].style.picture = id))).toEqual(COLOUR_ALONE)
    expect(Object.keys(doc().files!)).toEqual(['f9'])
  })

  it.each([
    ['4', 4],
    ['100,001', 100_001],
    ['a text', '40'],
    ['no number', null],
    ['1e308', 1e308],
    ['minus nought', -0],
  ])('keeps the picture and no side where the side is %s: nothing is clamped and 40 is not written', (_what, side) => {
    expect(pastedAfter((raw) => void (raw.nodes[0].style.pictureTile = side))).toEqual([['f9', undefined, FILL]])
  })

  it('keeps the least and the most side as they stand', () => {
    expect(pastedAfter((raw) => void (raw.nodes[0].style.pictureTile = 5))).toEqual([['f9', 5, FILL]])
    expect(pastedAfter((raw) => void (raw.nodes[0].style.pictureTile = 100_000))).toEqual([['f9', 100_000, FILL]])
  })

  it('reads no side beside no picture', () => {
    expect(pastedAfter((raw) => void delete raw.nodes[0].style.picture)).toEqual(COLOUR_ALONE)
  })

  it('wears nothing where the card says a picture and its hash is that of a file that is no picture in the drawing', () => {
    const lying = { name: 'moss.png', type: 'image/png', bytes: ledger.bytes, hash: ledger.hash }
    expect(pastedAfter((raw) => void (raw.files = { f31: lying }), { f4: ledger })).toEqual(COLOUR_ALONE)
    expect(doc().files).toEqual({ f4: ledger })
  })

  it('finds the picture by the bytes that came, whatever hash the card says beside them', () => {
    const inside = entry('moss.png', moss, { data: dataUrl('image/png', new Uint8Array([...PNG_HEAD, 0x4d, 0x6f])) })
    const worn = pastedAfter((raw) => void (raw.files = { f31: { ...inside, hash: slate.hash } }), { f2: slate, f9: moss }, quarry({ f31: inside }))
    expect(worn).toEqual([['f9', TILE, FILL]])
  })

  it('wears nothing where the id of the card is a name that every object has', () => {
    const change = (raw: Parameters<Parameters<typeof rewritten>[1]>[0]) => {
      raw.files = { toString: moss }
      raw.nodes[0].style.picture = 'toString'
    }
    expect(pastedAfter(change, { f2: slate })).toEqual(COLOUR_ALONE)
    expect(doc().files).toEqual({ f2: slate })
  })

  it('wears nothing where its card is the 2,001st of the text', () => {
    const cards = (raw: Parameters<Parameters<typeof rewritten>[1]>[0]) => {
      raw.files = { ...tableOf(FILE_LIMITS.entries), last: moss }
      raw.nodes[0].style.picture = 'last'
    }
    expect(pastedAfter(cards, { f2: slate })).toEqual(COLOUR_ALONE)
    expect(Object.values(doc().files!).filter((file) => file.hash === moss.hash)).toEqual([])
  })

  it('wears nothing where the card holds one byte more inside than a drawing keeps inside itself', () => {
    const heavy = new Uint8Array(FILE_LIMITS.insideAll + 1)
    heavy.set(PNG_HEAD)
    const card = entry('heavy.png', factsOf(heavy), { data: dataUrl('image/png', heavy) })
    expect(pastedAfter((raw) => void (raw.files = { f31: card }), { f2: slate })).toEqual(COLOUR_ALONE)
    expect(toasts()).toEqual([fileWords.pastedPastInside(1)])
    expect(doc().files).toEqual({ f2: slate })
  })

  it('is read with its two words up to the longest text that is read, and not at all past it', () => {
    const text = copied()
    const longest = 64_000_000
    const atBound = text + ' '.repeat(longest - text.length)
    expect(parseFragment(atBound)!.nodes.map((shape) => [shape.style.picture, shape.style.pictureTile])).toEqual([['f31', TILE]])
    expect(parseFragment(`${atBound} `)).toBeNull()
  })
})

describe('2,000 shapes that wear one picture, pasted into a table of 2,000 entries', () => {
  it('travel with one card, and the table of the drawing is walked once for the file that the copy carries', () => {
    const many = 2000
    const source = quarry()
    for (let at = 1; at < many; at += 1) source.nodes[`tile${at}`] = { ...source.nodes.tile, id: `tile${at}` }
    resetApp(source)
    select(Object.keys(source.nodes))
    const text = copySelection()!
    expect(Object.keys(JSON.parse(text).files)).toEqual(['f31'])

    let walks = 0
    const table = new Proxy<FileTable>({ ...tableOf(FILE_LIMITS.entries - 1), f2000: moss }, { ownKeys: (files) => ((walks += 1), Reflect.ownKeys(files)) })
    const drawing = landing(table)
    const placed = retargetFragment(parseFragment(text)!, drawing, drawing.groundLayerId)
    expect(placed.nodes).toHaveLength(many)
    expect(new Set(placed.nodes.map((shape) => `${shape.style.picture} ${shape.style.pictureTile}`))).toEqual(new Set([`f2000 ${TILE}`]))
    expect(walks).toBe(1)
  })
})
