// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { photoAddress, pngHead } from '../../art/testing/madePhotos'
import { entry, factsOf } from '../../files/table'
import type { DocFile } from '../../files/table'
import { fileWords } from '../../files/words'
import { createDocument } from '../../model/defaults'
import { PICTURE_TILE } from '../../model/pictureFill'
import type { DocSettings } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { CANVAS_PICTURE, CanvasPictureRow, REMOVE_CANVAS_PICTURE, TILE_SIZE } from './CanvasPictureRow'

/** The row "Canvas picture" of the Design tab: there only while the drawing names a picture for its canvas. */

const BYTES = pngHead(48, 48)
/** A picture whose bytes the drawing keeps inside itself. */
const INSIDE: DocFile = entry('loom-weave.png', factsOf(BYTES), { data: photoAddress(BYTES) })
/** The same picture as a store would keep it: the drawing has its facts and no bytes. */
const AWAY: DocFile = entry('loom-weave.png', factsOf(BYTES))

let host: HTMLDivElement
let root: Root
const settings = () => useDoc.getState().doc.settings
const steps = () => useDoc.getState().past.length
const tileField = () => host.querySelector<HTMLInputElement>(`input[aria-label="${TILE_SIZE}"]`)
const removeButton = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${REMOVE_CANVAS_PICTURE}"]`)

/** Opens a drawing whose table holds `file` as f1, with these words on its settings, and draws the row. */
function open(file: DocFile | undefined, words: Partial<DocSettings>): void {
  const drawing = createDocument('Loom')
  useDoc.getState().setDocument({ ...drawing, ...(file && { files: { f1: file } }), settings: { ...drawing.settings, ...words } })
  act(() => root.render(<CanvasPictureRow />))
}

function typeTile(text: string): void {
  const field = tileField()!
  act(() => {
    field.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  act(() => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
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

describe('the row "Canvas picture" of the Design tab', () => {
  it('is not there while the drawing names no picture for its canvas', () => {
    open(INSIDE, {})
    expect(host.textContent).toBe('')
    expect(host.querySelector('input, button')).toBeNull()
  })

  it('stands while one is named: the name of the file, the width of a tile and Remove', () => {
    open(INSIDE, { backgroundPicture: 'f1', backgroundPictureTile: 64 })
    expect(host.textContent).toContain(CANVAS_PICTURE)
    expect(host.textContent).toContain('loom-weave.png')
    expect(host.textContent).toContain(TILE_SIZE)
    expect(tileField()?.value).toBe('64')
    expect(removeButton()?.textContent).toBe('Remove')
    expect(host.textContent).not.toContain(fileWords.notHere)
  })

  it('shows the usual width where the file says none, and writes none by showing it', () => {
    open(INSIDE, { backgroundPicture: 'f1' })
    expect(tileField()?.value).toBe(String(PICTURE_TILE.usual))
    expect(Object.keys(settings())).not.toContain('backgroundPictureTile')
  })

  it('a width typed is written in one step', () => {
    open(INSIDE, { backgroundPicture: 'f1', backgroundPictureTile: 64 })
    const before = steps()
    typeTile('90')
    expect(settings().backgroundPictureTile).toBe(90)
    expect(steps()).toBe(before + 1)
  })

  it.each([
    ['4', PICTURE_TILE.least],
    ['100001', PICTURE_TILE.most],
  ])('a width typed as %s is written as %d: nothing out of the bounds', (typed, written) => {
    open(INSIDE, { backgroundPicture: 'f1', backgroundPictureTile: 64 })
    typeTile(typed)
    expect(settings().backgroundPictureTile).toBe(written)
  })

  it('Remove takes both words off in one step, and the row goes', () => {
    open(INSIDE, { backgroundPicture: 'f1', backgroundPictureTile: 64 })
    const before = steps()
    act(() => removeButton()!.click())
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['backgroundPicture']))
    expect(Object.keys(settings())).not.toEqual(expect.arrayContaining(['backgroundPictureTile']))
    expect(steps()).toBe(before + 1)
    expect(host.textContent).toBe('')
  })

  it('says that the file is not here where the drawing keeps no bytes of it and there is no store, and still offers Remove', () => {
    open(AWAY, { backgroundPicture: 'f1' })
    expect(host.textContent).toContain('loom-weave.png')
    expect(host.textContent).toContain(fileWords.notHere)
    expect(removeButton()).not.toBeNull()
  })

  it('says so too where the word names no picture of the table', () => {
    open(undefined, { backgroundPicture: 'f9' })
    expect(host.textContent).toContain(fileWords.notHere)
    expect(removeButton()).not.toBeNull()
  })
})
