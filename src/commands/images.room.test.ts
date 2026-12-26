// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { behindARoom, placeOf } from '../art/drawn'
import type { Place } from '../art/drawn'
// What a drop and a paste load when a picture first comes in: loaded here, so that no case waits for a file of the app.
import '../art/importSvg'
import { ASK_MS, roomOf, ROOMS } from '../art/room/client'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { HONEST, svgAddress } from '../art/testing/madePictures'
import { standInPen, standInRooms } from '../art/testing/standInRoom'
import type { StoodInRooms } from '../art/testing/standInRoom'
import { shapesNamed } from '../api/testing/large'
import { createDocument } from '../model/defaults'
import { holdsNoMore } from '../model/held'
import { LIMITS } from '../model/validate'
import { takeChosenFiles } from '../scene/overlay/FileDrop'
import '../scene/overlay/storedDrop'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { pasteText } from './clipboard'
import { addImageFromFile, footprintOfPicture } from './images'

/**
 * The door of a picture file in a page where a room may stand (src/art/room): an SVG picture is asked of the room
 * before the page's own thread makes an image of it. The room is stood in for, and so are the browser's ways of
 * making an image: `handed` lists every address that the page made an image of.
 */

const place = vi.hoisted(() => ({ asked: null as Place | null, onThePage: null as Place['rasterOf'] | null }))

vi.mock('../art/drawn', async (original) => {
  const real = await original<typeof import('../art/drawn')>()
  // The place of the realm, in which no room is switched on, is the page's own thread behind the room of the case.
  place.onThePage = real.rasterOf
  return { ...real, rasterOf: ((...ask) => place.asked!.rasterOf(...ask)) as Place['rasterOf'], sizeOf: ((...ask) => place.asked!.sizeOf(...ask)) as Place['sizeOf'] }
})

let handed: string[] = []
let stoodIn: StoodInRooms

beforeEach(() => {
  stoodIn = standInRooms()
  standInPen()
  handed = standInImages()
  // One pen for every canvas: it takes the bytes that a room hands over, and draws and reads as the browser's stand-in does.
  const pen = { putImageData: vi.fn(), drawImage: vi.fn(), fillRect: vi.fn(), getImageData: () => ({ data: new Uint8ClampedArray([0, 0, 0, 255]) }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D)
  place.asked = placeOf(behindARoom(roomOf(stoodIn.lay, stoodIn.hold).ask, (source, size, signal) => place.onThePage!(source, size, signal)))
  const doc = createDocument('Test')
  useDoc.setState({ doc })
  useUI.setState({ activeLayerId: doc.layers[0].id, selection: { nodeIds: [], edgeIds: [] }, toasts: [], tool: 'select' })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const svgFile = (text: string, name: string) => new File([text], name, { type: 'image/svg+xml' })
const said = () => useUI.getState().toasts.map((toast) => toast.message)
const shapes = () => Object.values(useDoc.getState().doc.nodes)
/** Every picture that the rooms of the case were handed. */
const handedToRooms = () => stoodIn.rooms.flatMap((room) => room.asks).flatMap((ask) => ('picture' in ask ? [ask.picture] : []))

/** An SVG picture that has no shape to build from: a paste and a drop add it as a flat picture, through the door. */
const WORDS_ALONE = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"><text x="2" y="16"><tspan>Hello</tspan></text></svg>'

const TOO_SLOW = (name: string) => `“${name}” was not read: it took too long to draw. Save a simpler copy of it from a drawing tool, or save it as a PNG.`

/** The first room proves itself apart and never answers for the picture, whose clock passes. */
async function theRoomGivesItUp(): Promise<void> {
  await stoodIn.laid(1)
  await stoodIn.holdsTogether(stoodIn.rooms[0])
  stoodIn.clock.goesOn(ASK_MS)
}

describe('an SVG file at the door, in a page where a room stands apart', () => {
  it('is not added to a drawing that holds as many shapes as its file may: nothing is handed back, nothing is selected and the drawing says why', async () => {
    const full = shapesNamed(LIMITS.nodes, 'a')
    useDoc.setState({ doc: full })
    useUI.setState({ activeLayerId: full.layers[0].id })
    const adding = addImageFromFile(svgFile(HONEST, 'logo.svg'))
    await stoodIn.laid(1)
    await stoodIn.holdsTogether(stoodIn.rooms[0])
    await stoodIn.answers(stoodIn.rooms[0], { width: 48, height: 24 })
    await stoodIn.answers(stoodIn.rooms[0], { width: 1024, height: 512, pixels: new ArrayBuffer(1024 * 512 * 4) })

    expect(await stoodIn.ended(adding)).toBeNull()

    expect(shapes()).toHaveLength(LIMITS.nodes)
    expect(useUI.getState().selection.nodeIds).toEqual([])
    expect(said()).toEqual([holdsNoMore({ of: 'shapes', limit: LIMITS.nodes })])
  })

  it('is drawn by the room and added as before: the shape takes its size from the room’s answer, and the page makes no image of the file', async () => {
    const adding = addImageFromFile(svgFile(HONEST, 'logo.svg'))
    await stoodIn.laid(1)
    await stoodIn.holdsTogether(stoodIn.rooms[0])
    await stoodIn.answers(stoodIn.rooms[0], { width: 48, height: 24 })
    // The door's own rule of size: a vector picture is drawn 1,024 px on its longer side, or more.
    expect(stoodIn.rooms[0].asks.at(-1)).toMatchObject({ width: 1024, height: 512 })
    await stoodIn.answers(stoodIn.rooms[0], { width: 1024, height: 512, pixels: new ArrayBuffer(1024 * 512 * 4) })
    const id = await stoodIn.ended(adding)
    expect(shapes()).toMatchObject([{ id, kind: 'image', imageSrc: DRAWN, label: 'Logo', size: { width: 48, depth: 24 } }])
    expect(handedToRooms()).toEqual([svgAddress(HONEST)])
    expect(handed).toEqual([])
    expect(said()).toEqual([])
  })

  it('is not added where the room gives it up: the door says why and how the picture still comes in, and the page makes no image of it', async () => {
    const adding = addImageFromFile(svgFile(HONEST, 'slow.svg'))
    await theRoomGivesItUp()
    expect(await stoodIn.ended(adding)).toBeNull()
    expect(said()).toEqual([TOO_SLOW('slow.svg')])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is refused at once when it is inserted a second time after a room gave it up: no room is laid for it', async () => {
    const adding = addImageFromFile(svgFile(HONEST, 'slow.svg'))
    await theRoomGivesItUp()
    await stoodIn.ended(adding)

    expect(await stoodIn.ended(addImageFromFile(svgFile(HONEST, 'again.svg')))).toBeNull()
    expect(said()).toEqual([TOO_SLOW('slow.svg'), TOO_SLOW('again.svg')])
    expect(stoodIn.rooms).toHaveLength(1)
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is not added where a page that had a room finds none for it: the door says to add it again', async () => {
    const slow = addImageFromFile(svgFile(HONEST, 'slow.svg'))
    await theRoomGivesItUp()
    await stoodIn.ended(slow)
    useUI.setState({ toasts: [] })

    const adding = addImageFromFile(svgFile(`${HONEST}<!-- another -->`, 'logo.svg'))
    await stoodIn.laid(2)
    await stoodIn.laterRoomsFail(1)
    expect(await stoodIn.ended(adding)).toBeNull()
    expect(said()).toEqual(['“logo.svg” was not added: the browser was too busy to draw it. Add it again in a moment.'])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is measured by the room where it is dropped: the page makes no image of the file for its size', async () => {
    const measured = footprintOfPicture(svgFile(HONEST, 'logo.svg'))
    await stoodIn.laid(1)
    await stoodIn.holdsTogether(stoodIn.rooms[0])
    await stoodIn.answers(stoodIn.rooms[0], { width: 640, height: 160 })
    expect(await stoodIn.ended(measured)).toEqual({ width: 320, depth: 80 })
    expect(handed).toEqual([])
  })

  it('that is pasted and has no shape to build from goes the same way: the room gives it up, and it is not added', async () => {
    expect(pasteText('', svgFile(WORDS_ALONE, 'words.svg'))).toBe(true)
    await theRoomGivesItUp()
    await stoodIn.ended(new Promise<void>((heard) => useUI.subscribe((ui) => ui.toasts.length > 0 && heard())))
    expect(said()).toEqual([TOO_SLOW('words.svg')])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })

  it('that is dropped and has no shape to build from goes the same way: the room gives it up, and it is not added', async () => {
    const taking = takeChosenFiles([svgFile(WORDS_ALONE, 'words.svg')])
    await theRoomGivesItUp()
    await stoodIn.ended(taking)
    expect(said()).toEqual([TOO_SLOW('words.svg')])
    expect(shapes()).toEqual([])
    expect(handed).toEqual([])
  })
})

describe('an SVG file at the door, in a page where no room proved itself apart', () => {
  it(`is drawn by the page’s own thread as before, once ${ROOMS} rooms have failed their proofs: one image of the file, and the shape is added`, async () => {
    const adding = addImageFromFile(svgFile(HONEST, 'logo.svg'))
    await stoodIn.laid(1)
    for (let room = 0; room < ROOMS; room += 1) await stoodIn.holdsOnThePage(stoodIn.rooms[room])
    const id = await stoodIn.ended(adding)
    expect(shapes()).toMatchObject([{ id, kind: 'image', imageSrc: DRAWN, label: 'Logo', size: { width: 300, depth: 150 } }])
    expect(handedToRooms()).toEqual([])
    expect(handed).toEqual(['blob:made-1'])
    expect(said()).toEqual([])
  })
})
