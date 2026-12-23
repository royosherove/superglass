// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { gradientNotDrawn, PICTURE_ROW, PICTURES_DIFFER, REMOVE_SHAPE_PICTURE, SHAPE_TILE_SIZE, showsItsColour } from '../../commands/defs/pictureFillWords'
import { entry, factsOf } from '../../files/table'
import type { DocFile } from '../../files/table'
import { fileWords } from '../../files/words'
import { createDocument, createNode } from '../../model/defaults'
import { shapeFillRun, withFillRun } from '../../model/fillRun'
import { PICTURE_TILE } from '../../model/pictureFill'
import type { ArchDocument, ID, NodeStyle, ShapeKind } from '../../model/types'
import { parseDocument, serializeDocument } from '../../model/validate'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { PictureFillRow } from './PictureFillRow'
import { ShapeColours } from './shapeBodies'

/** The row "Picture" of the Design tab: there only while a shown shape names a picture. */

const WEAVE = pngHead(48, 48)
const REED = pngHead(32, 64)
/** Two pictures whose bytes the drawing keeps inside itself, and a third as a store would keep it: its facts and no bytes. */
const FILES: Record<ID, DocFile> = {
  f1: entry('basket-weave.png', factsOf(WEAVE), { data: photoAddress(WEAVE) }),
  f2: entry('reed-mat.png', factsOf(REED), { data: photoAddress(REED) }),
  f3: entry('willow-bark.png', factsOf(pngHead(16, 16))),
}

type Words = Pick<NodeStyle, 'picture' | 'pictureTile'>

/** The shapes of the workshop by their id: the kind of each and the words of a picture on its style. */
const KINDS: Record<ID, ShapeKind> = { bench: 'box', stool: 'ellipse', tray: 'hexagon', crate: 'box', sign: 'text', yard: 'zone' }
const SEAL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle fill="#0369a1" cx="12" cy="12" r="9"/></svg>'

let host: HTMLDivElement
let root: Root
const style = (id: ID): NodeStyle => useDoc.getState().doc.nodes[id].style
const steps = () => useDoc.getState().past.length
const field = (label: string) => [...host.querySelectorAll('.k-field')].find((row) => row.querySelector('.k-field__label')?.textContent === label)
const tileField = () => host.querySelector<HTMLInputElement>(`input[aria-label="${SHAPE_TILE_SIZE}"]`)
const removeButton = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_SHAPE_PICTURE}"]`)

/** The row over the shapes of these ids, as the panel hands them: read from the drawing at every change. */
function Shown({ ids, whole }: { ids: ID[]; whole: boolean }) {
  const all = useDoc((s) => s.doc.nodes)
  const nodes = ids.map((id) => all[id])
  return whole ? <ShapeColours nodes={nodes} ids={ids} /> : <PictureFillRow nodes={nodes} ids={ids} />
}

/** Opens a workshop whose shapes wear these words, and draws the row over the shapes that are named (`whole`: all of Look's colours). */
function open(wears: Record<ID, Words>, whole = false, files: Record<ID, DocFile> = FILES): void {
  const drawing = createDocument('Workshop')
  const layerId = drawing.layers[0].id
  const ids = Object.keys(wears)
  ids.forEach((id, at) => {
    const made = id === 'seal' ? createNode({ id, layerId, x: at * 220, z: 0, label: id, artSvg: SEAL }) : createNode({ id, layerId, kind: KINDS[id], x: at * 220, z: 0, label: id })
    drawing.nodes[id] = { ...made, style: { ...made.style, ...wears[id] } }
  })
  useDoc.getState().setDocument({ ...drawing, files })
  act(() => root.render(<Shown ids={ids} whole={whole} />))
}

function typeTile(text: string): void {
  const input = tileField()!
  act(() => {
    input.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
}

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  useRemote.setState({ connected: false })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('the row "Picture" of the Design tab', () => {
  it('is not there while no shown shape names a picture', () => {
    open({ bench: {}, stool: {} })
    expect(host.textContent).toBe('')
    expect(host.querySelector('input, button')).toBeNull()
  })

  it('stands while one is named: the name of the file, the width of a tile and Remove', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.textContent).toContain('basket-weave.png')
    expect(tileField()?.value).toBe('64')
    expect(removeButton()?.textContent).toBe('Remove')
    expect(host.textContent).not.toContain(fileWords.notHere)
    expect(host.textContent).not.toContain(PICTURES_DIFFER)
  })

  it('stands right under the row Fill among the colours of Look', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 } }, true)
    const labels = [...host.querySelectorAll('.k-field__label')].map((label) => label.textContent)
    expect(labels.slice(labels.indexOf('Fill'), labels.indexOf('Fill') + 2)).toEqual(['Fill', PICTURE_ROW])
  })

  it('shows the usual width where the file says none, and writes none by showing it', () => {
    open({ bench: { picture: 'f1' } })
    expect(tileField()?.value).toBe(String(PICTURE_TILE.usual))
    expect(Object.keys(style('bench'))).not.toContain('pictureTile')
  })

  it('Remove takes both words off every shown shape in one step, and the row goes', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 }, stool: { picture: 'f2' }, tray: {}, sign: { picture: 'f1', pictureTile: 20 } })
    const before = steps()
    act(() => removeButton()!.click())
    for (const id of ['bench', 'stool', 'tray', 'sign']) {
      expect(Object.keys(style(id))).not.toEqual(expect.arrayContaining(['picture']))
      expect(Object.keys(style(id))).not.toEqual(expect.arrayContaining(['pictureTile']))
    }
    expect(steps()).toBe(before + 1)
    expect(host.textContent).toBe('')
  })

  it('a width typed is written in one step on the shapes that name a picture, and on no other', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 }, stool: { picture: 'f1', pictureTile: 64 }, tray: {} })
    const before = steps()
    typeTile('60')
    expect(style('bench').pictureTile).toBe(60)
    expect(style('stool').pictureTile).toBe(60)
    expect(style('bench').picture).toBe('f1')
    expect(Object.keys(style('tray'))).not.toEqual(expect.arrayContaining(['picture']))
    expect(Object.keys(style('tray'))).not.toEqual(expect.arrayContaining(['pictureTile']))
    expect(steps()).toBe(before + 1)
  })

  it.each([
    ['4', PICTURE_TILE.least],
    ['100001', PICTURE_TILE.most],
  ])('a width typed as %s is written as %d: nothing out of the bounds', (typed, written) => {
    open({ bench: { picture: 'f1', pictureTile: 64 } })
    typeTile(typed)
    expect(style('bench').pictureTile).toBe(written)
  })

  it('says Mixed in the place of the name over two pictures, and keeps the one width that they share', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 }, stool: { picture: 'f2', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.textContent).toContain(PICTURES_DIFFER)
    expect(field(PICTURE_ROW)?.textContent).not.toContain('basket-weave.png')
    expect(tileField()?.value).toBe('64')
  })

  it('says Mixed in the field of the width over two widths of one picture, and still names the picture', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 }, stool: { picture: 'f1', pictureTile: 90 } })
    expect(field(PICTURE_ROW)?.textContent).toContain('basket-weave.png')
    expect(tileField()?.value).toBe('')
    expect(tileField()?.placeholder).toBe(PICTURES_DIFFER)
  })

  it('says Mixed in the place of the name over one shape with a picture and one without', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 }, tray: {} })
    expect(field(PICTURE_ROW)?.textContent).toContain(PICTURES_DIFFER)
    expect(tileField()?.value).toBe('64')
  })

  it('says that the file is not here where the drawing keeps no bytes of it and there is no store, and still offers Remove', () => {
    open({ bench: { picture: 'f3' } })
    expect(field(PICTURE_ROW)?.textContent).toContain('willow-bark.png')
    expect(field(PICTURE_ROW)?.textContent).toContain(fileWords.notHere)
    expect(removeButton()).not.toBeNull()
  })

  it('says so too where the word names no picture of the table', () => {
    open({ bench: { picture: 'f9' } })
    expect(field(PICTURE_ROW)?.textContent).toContain(fileWords.notHere)
    expect(removeButton()).not.toBeNull()
  })

  it('on a shape whose kind draws no picture: one sentence that it shows its colour, with Remove and no width', () => {
    open({ seal: { picture: 'f1', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.textContent).toContain('basket-weave.png')
    expect(field(PICTURE_ROW)?.textContent).toContain(showsItsColour(1, 1))
    expect(tileField()).toBeNull()
    const before = steps()
    act(() => removeButton()!.click())
    expect(Object.keys(style('seal'))).not.toEqual(expect.arrayContaining(['picture']))
    expect(steps()).toBe(before + 1)
  })

  it('over a plain shape and one whose kind draws none: the sentence says that one of the two shows its colour, and the width stands', () => {
    open({ bench: { picture: 'f1', pictureTile: 64 }, sign: { picture: 'f1', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.textContent).toContain(showsItsColour(1, 2))
    expect(showsItsColour(1, 2)).not.toBe(showsItsColour(1, 1))
    expect(tileField()?.value).toBe('64')
  })

  it('over a zone, which draws the picture on its floor: the name, the width and Remove, and no sentence about a colour', () => {
    open({ yard: { picture: 'f1', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.textContent).toContain('basket-weave.png')
    expect(field(PICTURE_ROW)?.querySelector('.k-field__hint')).toBeNull()
    expect(tileField()?.value).toBe('64')
    const before = steps()
    typeTile('80')
    expect(style('yard')).toMatchObject({ picture: 'f1', pictureTile: 80 })
    expect(steps()).toBe(before + 1)
    act(() => removeButton()!.click())
    expect(Object.keys(style('yard'))).not.toEqual(expect.arrayContaining(['picture']))
  })

  it('over a zone and a plain shape: no sentence about a colour, and a width typed is written on both in one step', () => {
    open({ yard: { picture: 'f1', pictureTile: 64 }, bench: { picture: 'f1', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.querySelector('.k-field__hint')).toBeNull()
    const before = steps()
    typeTile('70')
    expect(style('yard').pictureTile).toBe(70)
    expect(style('bench').pictureTile).toBe(70)
    expect(steps()).toBe(before + 1)
  })

  it('over a zone and a shape whose kind draws none: the sentence counts that shape alone, and the width stands', () => {
    open({ yard: { picture: 'f1', pictureTile: 64 }, seal: { picture: 'f1', pictureTile: 64 } })
    expect(field(PICTURE_ROW)?.querySelector('.k-field__hint')?.textContent).toBe(showsItsColour(1, 2))
    expect(tileField()?.value).toBe('64')
  })

  it('a name with curly marks stands in the chip with single ones: it cannot close the place between the marks', () => {
    const [open1, close1, single1, single2] = [0x201c, 0x201d, 0x2018, 0x2019].map((mark) => String.fromCodePoint(mark))
    open({ bench: { picture: 'f1' } }, false, { f1: { ...FILES.f1, name: `osier${close1}${open1}rod.png` } })
    expect(host.querySelector('.k-namechip')?.textContent).toBe(`osier${single2}${single1}rod.png`)
  })
})

/**
 * The drawing "Pottery": a court (a zone) and a kiln (a box), each with a gradient, a shelf (a box) of one colour
 * and a stamp (an icon shape) with a gradient. One picture of its table keeps its bytes, one keeps none.
 */
const GLAZE: Record<ID, DocFile> = {
  g1: entry('crackle-glaze.png', factsOf(pngHead(40, 24)), { data: photoAddress(pngHead(40, 24)) }),
  g2: entry('salt-glaze.png', factsOf(pngHead(24, 40))),
}
const STAMP = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect fill="#7c5cbf" x="4" y="4" width="16" height="16"/></svg>'
const RUN = { from: '#1f6f8b', to: '#f2c14e' }

function pottery(wears: Record<ID, Words>): ArchDocument {
  const drawing = createDocument('Pottery')
  const layerId = drawing.layers[0].id
  const made = (id: ID, at: number) => {
    if (id === 'stamp') return createNode({ id, layerId, x: at * 260, z: 0, label: id, artSvg: STAMP })
    return createNode({ id, layerId, kind: id === 'court' ? 'zone' : 'box', x: at * 260, z: 0, label: id })
  }
  Object.keys(wears).forEach((id, at) => {
    const shape = made(id, at)
    drawing.nodes[id] = { ...shape, style: { ...(id === 'shelf' ? shape.style : withFillRun(shape.style, RUN)), ...wears[id] } }
  })
  return { ...drawing, files: GLAZE }
}

/** Opens a pottery whose shapes wear these words, and draws the row over all of its shapes. */
function openPottery(wears: Record<ID, Words>, drawing = pottery(wears)): void {
  useDoc.getState().setDocument(drawing)
  act(() => root.render(<Shown ids={Object.keys(wears)} whole={false} />))
}

const hint = () => field(PICTURE_ROW)?.querySelector('.k-field__hint')?.textContent

describe('the row "Picture" over a shape or a zone that has a picture and a gradient', () => {
  it('words the sentence for one shape and for several, each of at most 60 letters with no full stop at its end', () => {
    const wordings = [gradientNotDrawn(1), gradientNotDrawn(2), gradientNotDrawn(7)]
    expect(new Set(wordings).size).toBe(2)
    for (const one of wordings) {
      expect(one.length, one).toBeLessThanOrEqual(60)
      expect(one).toMatch(/gradient/)
      expect(one.endsWith('.')).toBe(false)
    }
  })

  it.each([
    ['a zone', 'court'],
    ['a box', 'kiln'],
  ])('over %s with both: says in one sentence that the gradient is not drawn', (_, id) => {
    openPottery({ [id]: { picture: 'g1', pictureTile: 50 } })
    expect(shapeFillRun(useDoc.getState().doc.nodes[id])).toBeDefined()
    expect(hint()).toBe(gradientNotDrawn(1))
  })

  it('says it beside File not here where the picture is of the table and its bytes are in no store: neither is drawn', () => {
    openPottery({ court: { picture: 'g2' } })
    expect(hint()).toBe(`${fileWords.notHere}. ${gradientNotDrawn(1)}`)
  })

  it('does not say it where the word names no picture of the table: the stage draws the gradient then', () => {
    openPottery({ court: { picture: 'g7' } })
    expect(hint()).toBe(fileWords.notHere)
  })

  it('does not say it over a picture with no gradient', () => {
    openPottery({ shelf: { picture: 'g1' } })
    expect(field(PICTURE_ROW)?.textContent).toContain('crackle-glaze.png')
    expect(hint()).toBeUndefined()
  })

  it('over an icon shape with both: the sentence of its kind, and not this one', () => {
    openPottery({ stamp: { picture: 'g1' } })
    expect(hint()).toBe(showsItsColour(1, 1))
  })

  it('over a shape whose word names no entry, an icon shape and a zone with both: three sentences, each once', () => {
    openPottery({ kiln: { picture: 'g7' }, stamp: { picture: 'g1' }, court: { picture: 'g1' } })
    expect(hint()).toBe([fileWords.notHere, showsItsColour(1, 3), gradientNotDrawn(3)].join('. '))
  })

  it.each<[string, Record<ID, Words>, boolean]>([
    ['a zone with a picture and a gradient', { court: { picture: 'g1', pictureTile: 50 } }, true],
    ['a zone whose picture the table does not hold', { court: { picture: 'g7', pictureTile: 50 } }, false],
    ['a zone with a picture beside an icon shape', { court: { picture: 'g1', pictureTile: 50 }, stamp: {} }, true],
  ])('the file of a drawing with %s opens as its reader hands it, and showing the row writes nothing: 0 steps and the same bytes', (_, wears, rowStands) => {
    // The reader takes a word off that names no picture of the table, as it did: the row then has nothing to show.
    const read = parseDocument(serializeDocument(pottery(wears))).doc
    const opened = serializeDocument(read)
    openPottery(wears, read)
    expect(field(PICTURE_ROW) !== undefined).toBe(rowStands)
    expect(steps()).toBe(0)
    expect(serializeDocument(useDoc.getState().doc)).toBe(opened)
  })
})
