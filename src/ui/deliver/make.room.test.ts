// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { asTheStageShows, drawApart, hearingWhatAPreviewLeavesOut, rasterOf } from '../../art/drawn'
import { ASK_MS } from '../../art/room/client'
import { standInImages } from '../../art/testing/browserImages'
import { drawingWith } from '../../art/testing/drawingWith'
import { anExportUnderWay } from '../../art/testing/exportUnderWay'
import { HONEST, svgAddress } from '../../art/testing/madePictures'
import { NOT_WRITTEN, NOT_WRITTEN_FORMS } from '../../art/testing/notWrittenForms'
import { ROOM_PNG, standInRoomCanvases, standInRooms } from '../../art/testing/standInRoom'
import type { StoodInRooms } from '../../art/testing/standInRoom'
import { drawnPictures } from '../../export/flat/pictures'
import { createNode } from '../../model/defaults'
import { newSubDiagram } from '../../model/diagrams'
import { useUI } from '../../store/uiStore'
import { makeDocument } from './make'

/** The design document, which a page of this browser prints, in a page where a room stands apart (src/art/drawn.ts). */

let stoodIn: StoodInRooms
let handed: string[]

// What a document loads when its first picture is asked for: loaded here, so that no case waits for a file of the app.
beforeAll(async () => {
  const { loadSvgFonts } = await import('../../export/svg')
  await loadSvgFonts()
})

beforeEach(() => {
  stoodIn = standInRooms()
  handed = standInImages()
  standInRoomCanvases()
  drawApart(stoodIn.lay, stoodIn.hold)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the pictures of a design document', () => {
  it('hold the room’s pixels in the place of an SVG picture: the page that prints it is handed no text of the picture', async () => {
    const asked = makeDocument(drawingWith(svgAddress(`${HONEST}<!-- printed -->`)), { made: '2026-12-06T21:00:00.000Z' })
    await stoodIn.draws(await stoodIn.standsApart(1))
    const { html } = await stoodIn.ended(asked)
    expect(html).toContain(ROOM_PNG)
    expect(html).not.toContain('data:image/svg+xml')
    expect(handed).toEqual([])
  })

  it('leave out a picture that the room gives up while the document is made, and the page says so once, after it is made', async () => {
    useUI.setState({ toasts: [] })
    const asked = makeDocument(drawingWith(svgAddress(`${HONEST}<!-- printed, slow -->`)), { made: '2026-12-06T21:00:00.000Z' })
    await stoodIn.standsApart(1)
    expect(useUI.getState().toasts).toEqual([])
    stoodIn.clock.goesOn(ASK_MS)
    const { html } = await stoodIn.ended(asked)
    expect(html).not.toContain('<image')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.'])
  })

  it('leave out a picture that a room gave up before the document was made, and the page says so once, after it is made', async () => {
    useUI.setState({ toasts: [] })
    const slow = svgAddress(`${HONEST}<!-- printed, given up before -->`)
    const onTheStage = rasterOf(slow, asTheStageShows)
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.ended(onTheStage)
    const { html } = await stoodIn.ended(makeDocument(drawingWith(slow), { made: '2026-12-06T21:00:00.000Z' }))
    expect(html).not.toContain('<image')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.'])
  })

  it('leave out a picture for which the flat drawing writes no image (a small photo with a tab in its head), and the page says so once, after the document is made', async () => {
    useUI.setState({ toasts: [] })
    const [, notWritten] = NOT_WRITTEN_FORMS[2]
    const { html } = await stoodIn.ended(makeDocument(drawingWith(notWritten), { made: '2026-12-06T21:00:00.000Z' }))
    expect(html).not.toContain('<image')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([NOT_WRITTEN.file])
  })

  it('tell of a picture that the room gives up to the document alone: an export that is made meanwhile hears nothing, and the page says the document’s sentence once', async () => {
    useUI.setState({ toasts: [] })
    const file = anExportUnderWay()
    const asked = makeDocument(drawingWith(svgAddress(`${HONEST}<!-- printed beside an export, slow -->`)), { made: '2026-12-06T21:00:00.000Z' })
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.ended(asked)
    expect(await file.made()).toBe('')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.'])
  })

  it('are written into one table for the whole document: a picture that the sum leaves out of the drawing of the whole is left out of the drawing of its layer too', async () => {
    // Each picture is written as 3,000,000 characters that say which it is: two fit the table of 8,000,000, the third does not.
    let writings = 0
    standInRoomCanvases(() => `data:image/png;base64,${(writings += 1)}${'A'.repeat(3_000_000)}`)
    const doc = drawingWith(...['one', 'two', 'three'].map((mark) => svgAddress(`${HONEST}<!-- printed, long ${mark} -->`)))
    // A second layer, so that the document draws each layer under its own heading: the third picture stands alone on it.
    const above = { ...doc.layers[0], id: 'above', name: 'Above' }
    doc.layers.push(above)
    doc.nodes['picture-3'].layerId = above.id
    const asked = makeDocument(doc, { made: '2026-12-06T21:00:00.000Z' })
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < 3; at += 1) await stoodIn.draws(room)
    const { html } = await stoodIn.ended(asked)
    expect(writings).toBe(3)
    expect(html).toContain('data:image/png;base64,1A')
    expect(html).toContain('data:image/png;base64,2A')
    expect(html).not.toContain('data:image/png;base64,3A')
  })

  it('have one table though the document shows two drawings: pictures that fit each drawing apart, and not the document together, leave the last of them out', async () => {
    let writings = 0
    standInRoomCanvases(() => `data:image/png;base64,${(writings += 1)}${'A'.repeat(3_000_000)}`)
    const doc = drawingWith(...['one', 'two'].map((mark) => svgAddress(`${HONEST}<!-- printed, outside ${mark} -->`)))
    // A diagram inside a shape, with a picture of its own: the document draws it under its own heading.
    const inside = newSubDiagram('Inside', 'g_inside')
    const within = createNode({ id: 'picture-inside', layerId: inside.layers[0].id, kind: 'image', label: 'Logo', imageSrc: svgAddress(`${HONEST}<!-- printed, inside -->`), x: 0, z: 0, size: { width: 120, depth: 80, height: 4 } })
    inside.nodes[within.id] = within
    doc.diagrams = { [inside.id]: inside }
    const holder = createNode({ id: 'holder', layerId: doc.layers[0].id, label: 'Holder', x: 600, z: 0 })
    doc.nodes[holder.id] = { ...holder, explodesTo: inside.id }
    const asked = makeDocument(doc, { made: '2026-12-06T21:00:00.000Z' })
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < 3; at += 1) await stoodIn.draws(room)
    const { html } = await stoodIn.ended(asked)
    expect(writings).toBe(3)
    expect(html).toContain('data:image/png;base64,1A')
    expect(html).toContain('data:image/png;base64,2A')
    expect(html).not.toContain('data:image/png;base64,3A')
  })

  it('tell of a picture past the sum of their table to the document alone: a preview that is drawn meanwhile holds its picture and hears nothing', async () => {
    useUI.setState({ toasts: [] })
    standInRoomCanvases(() => `data:image/png;base64,${'A'.repeat(3_000_000)}`)
    const doc = drawingWith(...['one', 'two', 'three'].map((mark) => svgAddress(`${HONEST}<!-- printed beside a preview ${mark} -->`)))
    const previewed = drawingWith(svgAddress(`${HONEST}<!-- previewed beside a document -->`))
    const asked = makeDocument(doc, { made: '2026-12-06T21:00:00.000Z' })
    const preview = hearingWhatAPreviewLeavesOut((hear) => drawnPictures([previewed], hear))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < 4; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(asked)
    const { made: table, leftOut } = await stoodIn.ended(preview)
    expect(table.size).toBe(1)
    expect(leftOut).toBe('')
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(["A picture of the drawing is left out of this file: the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones."])
  })
})
