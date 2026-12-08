// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawApart } from '../art/drawn'
import { standInImages } from '../art/testing/browserImages'
import { drawingWith } from '../art/testing/drawingWith'
import { createLayer, createNode } from '../model/defaults'
import { HONEST, svgAddress } from '../art/testing/madePictures'
import { postedByThePage, standInRoomCanvases, standInRooms } from '../art/testing/standInRoom'
import type { StoodInRooms } from '../art/testing/standInRoom'
import { nestedDocument } from './flat/testDiagrams'
import { buildPdf } from './pdf'

/** A PDF whose export was let go, in a page where a room may stand apart (src/art/drawn.ts): nobody waits for its file. */

let stoodIn: StoodInRooms

beforeEach(() => {
  stoodIn = standInRooms()
  standInImages()
  standInRoomCanvases()
  drawApart(stoodIn.lay, stoodIn.hold)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a PDF whose export was let go', () => {
  it('asks no room for a picture and begins no work of the converter: it ends as an export that was let go', async () => {
    const letGo = new AbortController()
    letGo.abort()
    const converted = vi.spyOn(DOMParser.prototype, 'parseFromString')
    const made = buildPdf(drawingWith(svgAddress(`${HONEST}<!-- let go -->`)), { signal: letGo.signal })
    await expect(stoodIn.ended(made)).rejects.toMatchObject({ name: 'AbortError' })
    expect(stoodIn.rooms.flatMap((room) => room.asks).filter((ask) => 'picture' in ask)).toEqual([])
    expect(converted).not.toHaveBeenCalled()
  })

  it('converts no further page of a diagram of several pages once its export was let go: the first page alone was handed to the converter', async () => {
    const doc = drawingWith()
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    doc.layers.forEach((layer, at) => {
      const shape = createNode({ id: `shape-${at}`, layerId: layer.id, kind: 'box', label: 'Step', x: at * 200, z: 0 })
      doc.nodes[shape.id] = shape
    })
    const pages = vi.spyOn(DOMParser.prototype, 'parseFromString')
    await stoodIn.ended(buildPdf(doc))
    expect(pages.mock.calls.length).toBeGreaterThan(1)

    const letGo = new AbortController()
    pages.mockClear()
    pages.mockImplementationOnce(function (this: DOMParser, text, type) {
      letGo.abort()
      pages.mockRestore()
      return this.parseFromString(text, type)
    })
    await expect(stoodIn.ended(buildPdf(doc, { signal: letGo.signal }))).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('a PDF whose export is let go as a person lets it go: by a task of the page, while a page is converted', () => {
  /** A drawing of five pages: the whole of it, and its four layers. */
  function fivePages(): ReturnType<typeof drawingWith> {
    const doc = drawingWith()
    for (let at = 1; at < 4; at += 1) doc.layers.push(createLayer(`Upper ${at}`, at, `upper-${at}`))
    doc.layers.forEach((layer, at) => {
      const shape = createNode({ id: `shape-${at}`, layerId: layer.id, kind: 'box', label: 'Step', x: at * 200, z: 0 })
      doc.nodes[shape.id] = shape
    })
    return doc
  }

  /**
   * The PDF of a drawing, let go by a task that the case posts while the page of this number is converted: how
   * many pages were handed to the converter, and how the making ended. Page 0: nobody lets go.
   */
  async function letGoAt(doc: ReturnType<typeof drawingWith>, page: number): Promise<{ pages: number; ended: string }> {
    const letGo = new AbortController()
    const parse = DOMParser.prototype.parseFromString
    const converted = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, text, type) {
      if (converted.mock.calls.length === page) postedByThePage(() => letGo.abort())
      return parse.call(this, text, type)
    })
    const ended = await stoodIn.ended(buildPdf(doc, { signal: letGo.signal })).then(
      () => 'a file',
      (why: unknown) => (why as Error).name,
    )
    return { pages: converted.mock.calls.length, ended }
  }

  it('ends at the head of the next page where it is let go while page 1 of 5 is converted: no file is made', async () => {
    expect(await letGoAt(fivePages(), 1)).toEqual({ pages: 1, ended: 'AbortError' })
  })

  it('ends between two diagrams where it is let go while the last page of the first is converted: no page of the diagram inside is converted', async () => {
    expect(await letGoAt(nestedDocument(), 3)).toEqual({ pages: 3, ended: 'AbortError' })
  })

  it('makes no file where it is let go while its last page is converted', async () => {
    expect(await letGoAt(fivePages(), 5)).toEqual({ pages: 5, ended: 'AbortError' })
  })

  it('is made to its end where nobody lets go: every page is converted', async () => {
    expect(await letGoAt(fivePages(), 0)).toEqual({ pages: 5, ended: 'a file' })
  })
})
