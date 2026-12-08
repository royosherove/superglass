// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asTheStageShows, drawApart, drawnApart, hearingWhatADocumentLeavesOut, hearingWhatAPreviewLeavesOut, hearingWhatIsLeftOut, rasterOf } from '../art/drawn'
import { MOST_SIDE } from '../art/drawnSize'
import { ASK_MS } from '../art/room/client'
import { DRAWN, standInImages } from '../art/testing/browserImages'
import { drawingWith } from '../art/testing/drawingWith'
import { HONEST, svgAddress, TOO_MANY } from '../art/testing/madePictures'
import { postedByThePage, ROOM_PNG, standInRoomCanvases, standInRooms } from '../art/testing/standInRoom'
import { encode } from '../commands/images'
import type { StoodIn, StoodInRooms } from '../art/testing/standInRoom'
import { buildFlatDiagram } from './flat/build'
import { deckPicture, drawnPictures, PDF_HOLDS, pdfPictures, TABLE_HOLDS, TABLE_PIXELS } from './flat/pictures'
import { loadPictures } from './glb'
import { buildPdf } from './pdf'
import { renderFlatSvg, renderSvg } from './svg'
import { BLACK_PIXEL } from './testing/reckonedAlike'

/**
 * The drawers beside the stage in a page where a room may stand (src/art/drawn.ts): each asks the room first and
 * hands the browser the room's pixels. The rooms are stood in for, and so are the browser's ways of making an
 * image: `handed` lists every address that the page made an image of.
 */

let stoodIn: StoodInRooms
let handed: string[]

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

const SVG_ADDRESS = 'data:image/svg+xml'
/** The hearer of a table whose maker's sentence a case does not read. */
const unheard = (): void => {}
/** A picture that says its own size, as the flat drawing reads it from the text. */
const sized = (width: number, height: number, mark: string): string => svgAddress(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><!-- ${mark} --></svg>`)
/** An honest picture of its own: no two cases share an address. */
const honest = (mark: string): string => svgAddress(`${HONEST}<!-- ${mark} -->`)
/** Every picture that the rooms of the case were handed, in order. */
const picturesAsked = () => stoodIn.rooms.flatMap((room) => room.asks).flatMap((ask) => ('picture' in ask ? [ask.picture] : []))
/** The first room proves itself apart and draws the picture that it is handed. */
const theRoomDraws = async (): Promise<void> => stoodIn.draws(await stoodIn.standsApart(1))
/** The first room proves itself apart and never answers for its picture, whose clock passes. */
async function theRoomGivesItUp(): Promise<void> {
  await stoodIn.standsApart(1)
  stoodIn.clock.goesOn(ASK_MS)
}

describe('the picture of an image shape in a deck', () => {
  it('is the room’s pixels where a room stands apart: the page makes no image of the picture’s own text', async () => {
    const address = honest('deck')
    const asked = deckPicture(address)
    await theRoomDraws()
    expect(await stoodIn.ended(asked)).toBe(ROOM_PNG)
    expect(picturesAsked()).toEqual([address])
    expect(handed).toEqual([])
  })

  it('is left out where the room gives the picture up while the deck waits', async () => {
    const asked = deckPicture(honest('deck, slow'))
    await theRoomGivesItUp()
    expect(await stoodIn.ended(asked)).toBeNull()
    expect(handed).toEqual([])
  })

  it('is drawn by the page, as before, where no frame stands apart', async () => {
    const address = honest('deck, no frame')
    const asked = deckPicture(address)
    await stoodIn.noneStandsApart()
    expect(await stoodIn.ended(asked)).toBe(DRAWN)
    expect(handed).toEqual([address])
  })
})

describe('the pictures that a 3D file decodes, and that its exporter’s canvas is handed', () => {
  it('say nothing of a given-up picture that the file was never to hold: one on a hidden layer, and one that is not among the shown shapes', async () => {
    const [fine, slow] = ['drawn', 'given up'].map((mark) => honest(`3D, never to hold, ${mark}`))
    const givenUp = drawnApart(slow, { width: 1600, height: 1600 })
    await theRoomGivesItUp()
    await stoodIn.ended(givenUp)
    const doc = drawingWith(fine, slow)
    const hidden = { ...doc.layers[0], id: 'hidden', name: 'Hidden', visible: false }
    doc.layers.push(hidden)
    doc.nodes['picture-2'].layerId = hidden.id
    const ofTheVisible = hearingWhatIsLeftOut(() => loadPictures(doc))
    await stoodIn.draws(await stoodIn.standsApart(2))
    expect((await stoodIn.ended(ofTheVisible)).leftOut).toBe('')
    doc.nodes['picture-2'].layerId = doc.layers[0].id
    expect((await stoodIn.ended(hearingWhatIsLeftOut(() => loadPictures(doc, ['picture-1'])))).leftOut).toBe('')
  })

  it('are the room’s pixels where a room stands apart: the page makes an image of them, and none of the picture’s own text', async () => {
    const address = honest('3D')
    const asked = loadPictures(drawingWith(address))
    await theRoomDraws()
    expect([...(await stoodIn.ended(asked)).keys()]).toEqual([address])
    expect(handed).toEqual([ROOM_PNG])
  })

  it('leave out a picture that the room gives up while the file waits', async () => {
    const asked = loadPictures(drawingWith(honest('3D, slow')))
    await theRoomGivesItUp()
    expect((await stoodIn.ended(asked)).size).toBe(0)
    expect(handed).toEqual([])
  })

  it('are read one after the other: no image of a written picture is begun before the one before it has loaded', async () => {
    let open = 0
    let most = 0
    // An image that loads in a turn of the page of its own, as a browser's does, and counts how many are under way.
    class LoadsInATurn {
      onload: (() => void) | null = null
      naturalWidth = 300
      naturalHeight = 150
      set src(_address: string) {
        open += 1
        most = Math.max(most, open)
        postedByThePage(() => {
          open -= 1
          this.onload?.()
        })
      }
      decode(): Promise<void> {
        return Promise.resolve()
      }
    }
    vi.stubGlobal('Image', LoadsInATurn)
    const addresses = ['one', 'two', 'three'].map((mark) => honest(`3D, read ${mark}`))
    const onTheStage = addresses.map((address) => rasterOf(address, asTheStageShows))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(onTheStage))
    expect((await stoodIn.ended(loadPictures(drawingWith(...addresses)))).size).toBe(3)
    expect(most).toBe(1)
  })

  it('are written one at a time before the page reads any: a task that the page posts during each writing has run while no image is made yet', async () => {
    const seen: number[] = []
    standInRoomCanvases(() => {
      postedByThePage(() => seen.push(handed.length))
      return ROOM_PNG
    })
    const addresses = ['one', 'two', 'three'].map((mark) => honest(`3D, kept ${mark}`))
    const onTheStage = addresses.map((address) => rasterOf(address, asTheStageShows))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(onTheStage))
    expect((await stoodIn.ended(loadPictures(drawingWith(...addresses)))).size).toBe(3)
    expect(seen).toEqual([0, 0, 0])
    expect(handed).toEqual([ROOM_PNG, ROOM_PNG, ROOM_PNG])
  })

  it('are decoded by the page from the picture’s own text, as before, where no frame stands apart', async () => {
    const address = honest('3D, no frame')
    const asked = loadPictures(drawingWith(address))
    await stoodIn.noneStandsApart()
    expect([...(await stoodIn.ended(asked)).keys()]).toEqual([address])
    expect(handed).toEqual([address])
  })
})

describe('the SVG text that the page itself shows (the export window’s preview, a printed page)', () => {
  it('holds the room’s pixels in the picture’s place where a room stands apart; the file that is written out keeps the picture as it came', async () => {
    const address = honest('text')
    const doc = drawingWith(address)
    const asked = drawnPictures([doc], unheard)
    await theRoomDraws()
    const { svg } = renderSvg(doc, { drawnPictures: await stoodIn.ended(asked) })
    expect(svg).toContain(ROOM_PNG)
    expect(svg).not.toContain(SVG_ADDRESS)
    expect(renderSvg(doc).svg).toContain(address)
    expect(handed).toEqual([])
  })

  it('holds nothing of a picture that the room gives up while the text waits', async () => {
    const doc = drawingWith(honest('text, slow'))
    const asked = drawnPictures([doc], unheard)
    await theRoomGivesItUp()
    const { svg } = renderSvg(doc, { drawnPictures: await stoodIn.ended(asked) })
    expect(svg).not.toContain('<image')
    expect(svg).not.toContain(SVG_ADDRESS)
  })

  it('holds nothing of a picture whose ask was let go: the room’s word was not kept, and the page is still handed none of its text', async () => {
    const doc = drawingWith(honest('text, let go'))
    const leave = new AbortController()
    const asked = drawnPictures([doc], unheard, leave.signal)
    await stoodIn.standsApart(1)
    leave.abort()
    const { svg } = renderSvg(doc, { drawnPictures: await stoodIn.ended(asked) })
    expect(svg).not.toContain('<image')
    expect(svg).not.toContain(SVG_ADDRESS)
  })

  it('holds the picture as it came, as before, where no frame stands apart', async () => {
    const address = honest('text, no frame')
    const doc = drawingWith(address)
    const asked = drawnPictures([doc], unheard)
    await stoodIn.noneStandsApart()
    const table = await stoodIn.ended(asked)
    expect(table.size).toBe(0)
    expect(renderSvg(doc, { drawnPictures: table }).svg).toContain(address)
  })
})

describe('the plain pictures of a PDF, whose converter reads a picture’s own text and writes its outlines', () => {
  /** The pictures that the PDF's table leaves out of the drawings, by their addresses. */
  const leftOutOf = async (flats: Parameters<typeof pdfPictures>[0], tell: Parameters<typeof pdfPictures>[1] = unheard, signal?: AbortSignal): Promise<string[]> =>
    [...(await pdfPictures(flats, tell, signal)).shown].flatMap(([address, shown]) => (shown === null ? [address] : []))
  /** Every size at which a room's canvas was written out, in order: none for a PDF. */
  function writings(): string[] {
    const sizes: string[] = []
    standInRoomCanvases(({ width, height }) => {
      sizes.push(`${width} by ${height}`)
      return ROOM_PNG
    })
    return sizes
  }
  /** The SVG text that the converter is handed for a drawing, with the pictures left out that the PDF leaves out. */
  const convertedFrom = (flat: ReturnType<typeof buildFlatDiagram>, leftOut: readonly string[]): string => renderFlatSvg(flat, { artPictures: new Map(leftOut.map((address) => [address, null])) }).svg

  it('go to the converter as they came once a room drew them: the PDF’s table has no entry for them, and nothing is written of a room’s drawing for it', async () => {
    const written = writings()
    const address = honest('PDF')
    const flat = buildFlatDiagram(drawingWith(address))
    const asked = hearingWhatIsLeftOut((hear) => leftOutOf([flat], hear))
    await theRoomDraws()
    const { made: leftOut, leftOut: said } = await stoodIn.ended(asked)
    expect(leftOut).toEqual([])
    expect(convertedFrom(flat, leftOut)).toContain(address)
    expect(convertedFrom(flat, leftOut)).not.toContain('data:image/png')
    expect(written).toEqual([])
    expect(picturesAsked()).toEqual([address])
    expect(said).toBe('')
  })

  it('leave out a picture that a room gave up, as the stage shows none: whoever makes the file hears why', async () => {
    const address = honest('PDF, slow')
    const flat = buildFlatDiagram(drawingWith(address))
    const asked = hearingWhatIsLeftOut((hear) => leftOutOf([flat], hear))
    await theRoomGivesItUp()
    const { made: leftOut, leftOut: said } = await stoodIn.ended(asked)
    expect(leftOut).toEqual([address])
    expect(convertedFrom(flat, leftOut)).not.toContain('<image')
    expect(said).toBe('A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.')
  })

  it('are asked of the room one after the other: the second is handed to a room once the first has its answer', async () => {
    const addresses = ['one', 'two'].map((mark) => honest(`PDF, in a row ${mark}`))
    const asked = leftOutOf([buildFlatDiagram(drawingWith(...addresses))])
    const room = await stoodIn.standsApart(1)
    expect(picturesAsked()).toEqual([addresses[0]])
    await stoodIn.draws(room)
    expect(picturesAsked()).toEqual(addresses)
    await stoodIn.draws(room)
    expect(await stoodIn.ended(asked)).toEqual([])
  })

  it('are asked of no further room once their export was let go: a picture that no room was asked for is left out', async () => {
    const addresses = ['one', 'two'].map((mark) => honest(`PDF, let go ${mark}`))
    const letGo = new AbortController()
    const asked = leftOutOf([buildFlatDiagram(drawingWith(...addresses))], unheard, letGo.signal)
    const room = await stoodIn.standsApart(1)
    letGo.abort()
    await stoodIn.draws(room)
    expect(await stoodIn.ended(asked)).toEqual([addresses[1]])
    expect(picturesAsked()).toEqual([addresses[0]])
  })

  it('are asked once by the PDF’s own maker before any room drew them: where the room gives one up, the PDF has the bytes of the drawing without it and the file’s sentence is said', async () => {
    const withoutIt = (await buildPdf(drawingWith(svgAddress(TOO_MANY)))).size
    const address = honest('PDF, its maker')
    const asked = hearingWhatIsLeftOut(() => buildPdf(drawingWith(address)))
    await theRoomGivesItUp()
    const { made: pdf, leftOut: said } = await stoodIn.ended(asked)
    expect(picturesAsked()).toEqual([address])
    expect(pdf.size).toBe(withoutIt)
    expect(said).toBe('A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.')
  })

  it('go to the converter as they came, as before, where no frame stands apart', async () => {
    const address = honest('PDF, no frame')
    const flat = buildFlatDiagram(drawingWith(address))
    const asked = leftOutOf([flat])
    await stoodIn.noneStandsApart()
    const leftOut = await stoodIn.ended(asked)
    expect(leftOut).toEqual([])
    expect(convertedFrom(flat, leftOut)).toContain(address)
    expect(handed).toEqual([])
  })
})

describe('the pictures of a PDF that its converter draws otherwise than the stage', () => {
  /** A picture that says its own size, twice as wide as high, and names no view box: no plain picture. */
  const notPlain = (mark: string): string => sized(48, 24, mark)
  /**
   * A room draws the picture that is the table's `at`th as pixels, then packs it for the PDF. The page takes its
   * turns first until the room was handed that picture.
   */
  async function drawsAndPacks(room: StoodIn, at = 0, natural = { width: 48, height: 24 }, parts?: { colours: number; mask: number | null }): Promise<void> {
    for (let turn = 0; turn < 300 && picturesAsked().length <= 2 * at; turn += 1) await stoodIn.clock.turn()
    await stoodIn.draws(room, natural)
    await stoodIn.drawsPacked(room, natural, parts)
  }
  /** A drawing of so many pictures of 1,000 pixels a side, each in a shape of 2,100 units: a table names 1,200 by 1,200 pixels for each. */
  function inLargePlaces(count: number, mark: string): ReturnType<typeof buildFlatDiagram> {
    const doc = drawingWith(...Array.from({ length: count }, (_, at) => sized(1000, 1000, `${mark} ${at}`)))
    for (const node of Object.values(doc.nodes)) node.size = { ...node.size, width: 2100, depth: 2100 }
    return buildFlatDiagram(doc)
  }
  const LARGE = { width: 1000, height: 1000 }

  it('go in as the pixels that a room packed, each behind a stand-in of its own: one picture on two shapes has one, they are packed at twice their place, and the page writes nothing of them', async () => {
    const [one, two] = [notPlain('pixels 1'), notPlain('pixels 2')]
    const asked = pdfPictures([buildFlatDiagram(drawingWith(one, two, one))], unheard)
    const room = await stoodIn.standsApart(1)
    await drawsAndPacks(room)
    await drawsAndPacks(room, 1)
    const { shown, pixels } = await stoodIn.ended(asked)

    expect([...shown.keys()]).toEqual([one, two])
    const standIns = [...shown.values()] as string[]
    expect(standIns[0]).toMatch(/^data:image\/png;base64,/)
    expect(standIns[1]).not.toBe(standIns[0])
    expect([...pixels.keys()]).toEqual(standIns)
    // A shape is 120 by 80 units and the picture stands 117 by 58.5 on its slab: packed at 234 by 117.
    expect([...pixels.values()].map(({ width, height }) => `${width} by ${height}`)).toEqual(['234 by 117', '234 by 117'])
    expect(picturesAsked()).toEqual([one, one, two, two])
    expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled()
  })

  it('are all in where they ask for more pixels together than a PDF holds, each drawn down alike: thirty pictures in large places are packed at 600 by 600', async () => {
    const asked = pdfPictures([inLargePlaces(30, 'thirty')], unheard)
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < 30; at += 1) await drawsAndPacks(room, at, LARGE)
    const { shown, pixels } = await stoodIn.ended(asked)

    expect(new Set(shown.values()).size).toBe(30)
    expect([...pixels.values()].map(({ width, height }) => `${width} by ${height}`)).toEqual(Array(30).fill('600 by 600'))
  })

  it('are left out, and said in the words of a file, from the one that takes the packed bytes of a PDF past their bound: the pictures before it are in', async () => {
    // Five pictures of 1,200 by 1,200 pixels whose parts pack to nothing shorter than they are: four are under the bound.
    const full = { colours: 1200 * 1200 * 3, mask: 1200 * 1200 }
    expect(Math.floor(PDF_HOLDS / (full.colours + full.mask))).toBe(4)
    const flat = inLargePlaces(5, 'past the bytes')
    const asked = hearingWhatIsLeftOut((hear) => pdfPictures([flat], hear))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < 5; at += 1) await drawsAndPacks(room, at, LARGE, full)
    const { made, leftOut: said } = await stoodIn.ended(asked)

    const inOrder = flat.layers.flatMap((layer) => layer.shapes).map(({ image }) => made.shown.get(image?.href ?? ''))
    expect(inOrder.map((shown) => shown !== null)).toEqual([true, true, true, true, false])
    expect(made.pixels.size).toBe(4)
    expect(said).toBe("A picture of the drawing is left out of this file: the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones.")
  })

  it('are left out where a room gives one up, as the stage shows none: whoever makes the file hears why', async () => {
    const address = notPlain('given up')
    const asked = hearingWhatIsLeftOut((hear) => pdfPictures([buildFlatDiagram(drawingWith(address))], hear))
    await theRoomGivesItUp()
    const { made, leftOut: said } = await stoodIn.ended(asked)

    expect([...made.shown]).toEqual([[address, null]])
    expect(made.pixels.size).toBe(0)
    expect(said).toBe('A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.')
  })

  it('are asked of no further room once their export was let go: the picture whose packing was let go and the one that no room was asked for are left out', async () => {
    const addresses = ['one', 'two'].map((mark) => notPlain(`let go ${mark}`))
    const letGo = new AbortController()
    const asked = pdfPictures([buildFlatDiagram(drawingWith(...addresses))], unheard, letGo.signal)
    // The first is drawn for the stage, and is with the room to be packed when the export is let go.
    await stoodIn.draws(await stoodIn.standsApart(1))
    letGo.abort()
    const { shown, pixels } = await stoodIn.ended(asked)
    expect(addresses.map((address) => shown.get(address))).toEqual([null, null])
    expect(pixels.size).toBe(0)
    expect(picturesAsked()).toEqual([addresses[0], addresses[0]])
  })

  it('are every SVG picture of the drawings where the table is asked so: a plain picture goes in as pixels too', async () => {
    const address = honest('plain, as pixels')
    const asked = pdfPictures([buildFlatDiagram(drawingWith(address))], unheard, undefined, () => true)
    await drawsAndPacks(await stoodIn.standsApart(1))
    const { shown, pixels } = await stoodIn.ended(asked)
    expect(pixels.get(shown.get(address) as string)).toBeDefined()
  })

  it('are read by the rule one in a turn of the page: a message task stands before each reading, so the page stands still for one picture’s text at the most', async () => {
    // The flat drawing reads each picture's text for its size: the case listens from the table on.
    const flat = buildFlatDiagram(drawingWith(notPlain('read in turn 1'), notPlain('read in turn 2'), notPlain('read in turn 3')))
    const happened: string[] = []
    const Channel = MessageChannel
    vi.stubGlobal(
      'MessageChannel',
      class extends Channel {
        constructor() {
          super()
          happened.push('a turn')
        }
      },
    )
    const decode = TextDecoder.prototype.decode
    vi.spyOn(TextDecoder.prototype, 'decode').mockImplementation(function (this: TextDecoder, ...bytes: Parameters<typeof decode>) {
      const text = decode.apply(this, bytes)
      if (text.includes('read in turn')) happened.push('a reading')
      return text
    })
    const asked = pdfPictures([flat], unheard)
    await stoodIn.noneStandsApart()
    await stoodIn.ended(asked)

    expect(happened.join(', ')).toMatch(/^a turn, a reading, a turn, a reading, a turn, a reading/)
  })

  it('read each photo of the drawings for the stand-ins in a turn of the page: a message task stands before each photo’s reading, so the page stands still for one photo’s address at the most', async () => {
    // Two photos of 200 bytes under capitals, which no other case made: a flat drawing writes the address of each anew, in base64, and no stand-in is as long.
    const BYTES = 200
    const png = Buffer.from(BLACK_PIXEL.slice(BLACK_PIXEL.indexOf(',') + 1), 'base64')
    const photos = [1, 2].map((mark) => `data:IMAGE/PNG;base64,${Buffer.concat([png, Buffer.alloc(BYTES - png.length, mark)]).toString('base64')}`)
    // The flat drawing is built before the case listens, as in the row above.
    const flat = buildFlatDiagram(drawingWith(notPlain('beside two photos'), ...photos))
    const happened: string[] = []
    const Channel = MessageChannel
    vi.stubGlobal(
      'MessageChannel',
      class extends Channel {
        constructor() {
          super()
          happened.push('a turn')
        }
      },
    )
    const write = btoa
    vi.stubGlobal('btoa', (binary: string): string => {
      if (binary.length === BYTES) happened.push('a reading')
      return write(binary)
    })
    const asked = pdfPictures([flat], unheard)
    await drawsAndPacks(await stoodIn.standsApart(1))
    const { pixels } = await stoodIn.ended(asked)

    expect(pixels.size).toBe(1)
    expect(happened.join(', ')).toMatch(/a turn, a reading, a turn, a reading$/)
  })

  it('go to the converter as they came, as before, where no frame stands apart: the table is empty, and the page makes no image', async () => {
    const asked = pdfPictures([buildFlatDiagram(drawingWith(notPlain('no frame')))], unheard)
    await stoodIn.noneStandsApart()
    const { shown, pixels } = await stoodIn.ended(asked)
    expect([shown.size, pixels.size]).toEqual([0, 0])
    expect(handed).toEqual([])
  })
})

describe('a picture that the stage shows', () => {
  /** The stage's room draws the picture at its own size, 1,024 by 512, and no room draws a longer side of it in its time. */
  async function theStageShows(address: string): Promise<void> {
    const onTheStage = rasterOf(address, asTheStageShows)
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 1024, height: 512 }, 1024)
    await stoodIn.ended(onTheStage)
  }

  it('is in the deck, the 3D file and the table of a text, though a room would give it up at a larger size: no room is asked again', async () => {
    const address = honest('the stage shows it')
    const doc = drawingWith(address)
    await theStageShows(address)
    const made = hearingWhatIsLeftOut(() => Promise.all([deckPicture(address), loadPictures(doc), hearingWhatADocumentLeavesOut((hear) => drawnPictures([doc], hear))]))
    await stoodIn.clock.turn()
    stoodIn.clock.goesOn(ASK_MS)
    const { made: [deck, model, ofTheTable], leftOut } = await stoodIn.ended(made)
    expect(deck).toBe(ROOM_PNG)
    expect([...model.keys()]).toEqual([address])
    expect(ofTheTable.made.get(address)).toBe(ROOM_PNG)
    expect([leftOut, ofTheTable.leftOut]).toEqual(['', ''])
    expect(picturesAsked()).toEqual([address])
  })

  it('leaves the door open to its file after an export: no room gave the picture up, and the door’s own ask is drawn', async () => {
    const text = `${HONEST}<!-- at the door after a deck -->`
    await theStageShows(svgAddress(text))
    const deck = deckPicture(svgAddress(text))
    await stoodIn.clock.turn()
    stoodIn.clock.goesOn(ASK_MS)
    expect(await stoodIn.ended(deck)).toBe(ROOM_PNG)
    const atTheDoor = encode(new File([text], 'noise.svg', { type: 'image/svg+xml' }))
    await stoodIn.draws(await stoodIn.standsApart(2), { width: 1024, height: 512 })
    expect((await stoodIn.ended(atTheDoor)).natural).toEqual({ width: 1024, height: 512 })
  })
})

describe('the size at which a drawer is handed a picture', () => {
  /** Every size at which a room's canvas was written out, in order. */
  function writtenSizes(): string[] {
    const sizes: string[] = []
    standInRoomCanvases(({ width, height }) => {
      sizes.push(`${width} by ${height}`)
      return ROOM_PNG
    })
    return sizes
  }

  it('is twice the place of the picture for a text, and 1,600 pixels at the most for a deck and a 3D file: the drawing is drawn down, never up', async () => {
    const sizes = writtenSizes()
    const address = sized(4096, 2048, 'sizes')
    const doc = drawingWith(address)
    const asked = Promise.all([drawnPictures([doc], unheard), deckPicture(address), loadPictures(doc)])
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 4096, height: 2048 })
    await stoodIn.ended(asked)
    // The shape is 120 by 80 units and the picture twice as wide as it is high: it stands 117 by 58.5 on the top of
    // its slab, so a text takes it at 234 by 117; the deck and the 3D file one writing of 1,600 by 800.
    expect(sizes).toEqual(['234 by 117', '1600 by 800'])
    expect(picturesAsked()).toEqual([address])
  })
})

describe('the box that a table names for a picture', () => {
  /** A drawing of one picture, which says the size `says`, in a shape of so many units, and every size at which a room's canvas was written out for it. */
  function inAPlaceOf(width: number, depth: number, says = { width: 4096, height: 4096 }): { doc: ReturnType<typeof drawingWith>; sizes: string[] } {
    const doc = drawingWith(sized(says.width, says.height, `a place of ${width} by ${depth}`))
    doc.nodes['picture-1'].size = { ...doc.nodes['picture-1'].size, width, depth }
    const sizes: string[] = []
    standInRoomCanvases(({ width: wide, height: high }) => {
      sizes.push(`${wide} by ${high}`)
      return ROOM_PNG
    })
    return { doc, sizes }
  }

  it('is twice the place where the picture fills it, drawn down in proportion to 1,600 pixels a side and to the pixels of one worst writing: a drawing of 4,096 pixels in a shape of 2,100 units is written 1,200 by 1,200 for a text', async () => {
    const { doc, sizes } = inAPlaceOf(2100, 2100)
    const asked = drawnPictures([doc], unheard)
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 4096, height: 4096 })
    await stoodIn.ended(asked)
    expect(sizes).toEqual(['1200 by 1200'])
    expect(1200 * 1200).toBe(TABLE_PIXELS)
  })

  it('keeps the proportions of a wide place: 1,600 by 800 where the place is twice as wide as it is deep', async () => {
    const { doc, sizes } = inAPlaceOf(2100, 1050, { width: 4096, height: 2048 })
    const asked = drawnPictures([doc], unheard)
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 4096, height: 2048 })
    await stoodIn.ended(asked)
    expect(sizes).toEqual(['1600 by 800'])
  })

  it('keeps the proportions of a tall place: 800 by 1,600 where the place is twice as deep as it is wide', async () => {
    const { doc, sizes } = inAPlaceOf(1050, 2100, { width: 2048, height: 4096 })
    const asked = drawnPictures([doc], unheard)
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 2048, height: 4096 })
    await stoodIn.ended(asked)
    expect(sizes).toEqual(['800 by 1600'])
  })

  it.each([
    ['a square picture on a shape of 3,000 by 300 units stands 297 by 297 on the top of its slab and is written twice that', 3000, 300, '594 by 594'],
    ['on a shape of 100,000 by 10 units it stands 7 by 7 and is written twice that', 100_000, 10, '14 by 14'],
  ])('is twice the box that the picture itself takes in its place, as the flat drawing fits it, and not twice the place: %s', async (_, width, depth, written) => {
    const { doc, sizes } = inAPlaceOf(width, depth)
    const asked = drawnPictures([doc], unheard)
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 4096, height: 4096 })
    await stoodIn.ended(asked)
    expect(sizes).toEqual([written])
    // The table's box is the box in which the flat drawing draws that picture in that place, doubled.
    const drawnIn = buildFlatDiagram(doc).layers.flatMap((layer) => layer.shapes).find((shape) => shape.image)?.image ?? { width: 0, height: 0 }
    expect(written).toBe(`${Math.round(drawnIn.width * 2)} by ${Math.round(drawnIn.height * 2)}`)
  })
})

describe('the table of one text that the page shows', () => {
  /** A room's canvas writes itself out as so many characters, as a picture of noise in every pixel does. */
  const longWritings = (characters: number): void => void standInRoomCanvases(() => `data:image/png;base64,${'A'.repeat(characters)}`)
  /** What each place says of a picture that the sum of its table left out, to the letter. */
  const PAST_THE_SUM = {
    file: "A picture of the drawing is left out of this file: the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones.",
    preview: "A picture of the drawing is left out of this preview: the drawing's pictures are too large together to show here.",
  }

  it('holds a picture whose writing is long while the sum stays under its bound', async () => {
    longWritings(3_000_000)
    const doc = drawingWith(honest('noise'))
    const asked = hearingWhatADocumentLeavesOut((hear) => drawnPictures([doc], hear))
    await theRoomDraws()
    const { made, leftOut } = await stoodIn.ended(asked)
    const { svg } = renderSvg(doc, { drawnPictures: made })
    expect(svg.length).toBeGreaterThan(3_000_000)
    expect(svg.length).toBeLessThan(TABLE_HOLDS)
    expect(leftOut).toBe('')
  })

  it.each([
    ['a printed document', hearingWhatADocumentLeavesOut, PAST_THE_SUM.file],
    ['the export window’s preview', hearingWhatAPreviewLeavesOut, PAST_THE_SUM.preview],
  ])('leaves out the picture that would take the sum past its bound: a plain slab stands for it, and whoever makes %s says so once, in the words of that place', async (_, hearing, says) => {
    longWritings(3_000_000)
    const addresses = ['one', 'two', 'three'].map((mark) => honest(`noise ${mark}`))
    const doc = drawingWith(...addresses)
    const asked = hearing((hear) => drawnPictures([doc], hear))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    const { made: table, leftOut } = await stoodIn.ended(asked)
    expect(addresses.map((address) => table.get(address)?.length ?? null)).toEqual([3_000_022, 3_000_022, null])
    const { svg } = renderSvg(doc, { drawnPictures: table })
    expect(svg.split('<image').length - 1).toBe(2)
    expect(svg.length).toBeLessThan(TABLE_HOLDS)
    expect(leftOut).toBe(says)
  })

  it('writes little more than it holds: once a picture did not fit, one in a large place is left out without being written, and one in a small place still comes in', async () => {
    const written: string[] = []
    standInRoomCanvases(({ width, height }) => {
      written.push(`${width} by ${height}`)
      return `data:image/png;base64,${'A'.repeat(width > 1000 ? 5_000_000 : 1000)}`
    })
    const addresses = ['large one', 'large two', 'large three', 'small'].map((mark) => honest(`full ${mark}`))
    const doc = drawingWith(...addresses)
    for (const id of ['picture-1', 'picture-2', 'picture-3']) doc.nodes[id].size = { ...doc.nodes[id].size, width: 2100, depth: 2100 }
    const asked = hearingWhatADocumentLeavesOut((hear) => drawnPictures([doc], hear))
    const room = await stoodIn.standsApart(1)
    // The third picture is asked of no room: the first two filled the table, and the worst writing of its box does not fit what is left.
    for (const natural of [4096, 4096, 48]) await stoodIn.draws(room, { width: natural, height: natural })
    const { made: table, leftOut } = await stoodIn.ended(asked)
    expect(addresses.map((address) => table.get(address)?.length ?? null)).toEqual([5_000_022, null, null, 1022])
    expect(written).toEqual(['1200 by 1200', '1200 by 1200', '48 by 48'])
    expect(picturesAsked()).toEqual([addresses[0], addresses[1], addresses[3]])
    expect(leftOut).toBe("2 pictures of the drawing are left out of this file: the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones.")
  })
})

describe('a table and what is made beside it', () => {
  it('tells its own maker alone of a picture past its sum: a 3D file that is asked while the preview’s table is past its sum holds every picture and hears nothing, and the preview hears its own', async () => {
    standInRoomCanvases(() => `data:image/png;base64,${'A'.repeat(3_000_000)}`)
    const addresses = ['one', 'two', 'three'].map((mark) => honest(`a sum beside a file ${mark}`))
    const doc = drawingWith(...addresses)
    const preview = hearingWhatAPreviewLeavesOut((hear) => drawnPictures([doc], hear))
    const file = hearingWhatIsLeftOut(() => loadPictures(doc))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    const [ofThePreview, ofTheFile] = await stoodIn.ended(Promise.all([preview, file]))
    expect(addresses.map((address) => ofThePreview.made.get(address)?.length ?? null)).toEqual([3_000_022, 3_000_022, null])
    expect(ofThePreview.leftOut).toBe("A picture of the drawing is left out of this preview: the drawing's pictures are too large together to show here.")
    expect(ofTheFile.made.size).toBe(3)
    expect(ofTheFile.leftOut).toBe('')
  })

  it('tells its own maker alone of a picture for whose ask no frame stood: a 3D file whose later ask of the same picture is drawn holds it and says nothing, and the preview says its own sentence', async () => {
    // The page had a frame once, and remembers nothing of this picture.
    const first = rasterOf(honest('drawn before the two'), asTheStageShows)
    await theRoomDraws()
    await stoodIn.ended(first)
    const address = honest('no frame for the preview')
    const doc = drawingWith(address)
    const preview = hearingWhatAPreviewLeavesOut((hear) => drawnPictures([doc], hear))
    const file = hearingWhatIsLeftOut(() => loadPictures(doc))
    // Three rooms fail their proofs for the preview's ask (the second, third and fourth laid); the fifth draws for the file's.
    await stoodIn.laid(2)
    await stoodIn.laterRoomsFail(1)
    await stoodIn.draws(await stoodIn.standsApart(5))
    const [ofThePreview, ofTheFile] = await stoodIn.ended(Promise.all([preview, file]))
    expect(ofThePreview.made.get(address)).toBeNull()
    expect(ofThePreview.leftOut).toBe('A picture of the drawing is left out of this preview: the browser was too busy to draw it.')
    expect(ofTheFile.made.size).toBe(1)
    expect(ofTheFile.leftOut).toBe('')
  })

  it('tells its own maker alone of a picture that a room drew before and did not draw in time for its ask: the 3D file, for whose ask a room draws it, holds it and says nothing', async () => {
    // Four drawings of the stage's largest size fill what the page remembers: the picture that was drawn before them is let go.
    const address = honest('too slow for the preview')
    const others = ['one', 'two', 'three', 'four'].map((mark) => honest(`fills the memory ${mark}`))
    const onTheStage = [address, ...others].map((one) => rasterOf(one, asTheStageShows))
    const room = await stoodIn.standsApart(1)
    await stoodIn.draws(room)
    for (let at = 0; at < others.length; at += 1) await stoodIn.draws(room, { width: MOST_SIDE, height: MOST_SIDE })
    await stoodIn.ended(Promise.all(onTheStage))
    const doc = drawingWith(address)
    const preview = hearingWhatAPreviewLeavesOut((hear) => drawnPictures([doc], hear))
    const file = hearingWhatIsLeftOut(() => loadPictures(doc))
    await stoodIn.standsApart(2)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.draws(await stoodIn.standsApart(3))
    const [ofThePreview, ofTheFile] = await stoodIn.ended(Promise.all([preview, file]))
    expect(ofThePreview.made.get(address)).toBeNull()
    expect(ofThePreview.leftOut).toBe('A picture of the drawing is left out of this preview: it took too long to draw. Replace it with a PNG of it.')
    expect(ofTheFile.made.size).toBe(1)
    expect(ofTheFile.leftOut).toBe('')
  })

  it('is told nothing of an export’s ask: a 3D file for whose ask no frame stood says its own sentence, and a preview of the same picture, which the next frame draws, holds it and says nothing', async () => {
    const first = rasterOf(honest('drawn before the file'), asTheStageShows)
    await theRoomDraws()
    await stoodIn.ended(first)
    const address = honest('no frame for the file')
    const doc = drawingWith(address)
    const file = hearingWhatIsLeftOut(() => loadPictures(doc))
    const preview = hearingWhatAPreviewLeavesOut((hear) => drawnPictures([doc], hear))
    await stoodIn.laid(2)
    await stoodIn.laterRoomsFail(1)
    await stoodIn.draws(await stoodIn.standsApart(5))
    const [ofTheFile, ofThePreview] = await stoodIn.ended(Promise.all([file, preview]))
    expect(ofTheFile.made.size).toBe(0)
    expect(ofTheFile.leftOut).toBe('A picture of the drawing is left out of this file: the browser was too busy to draw it. Export again.')
    expect(ofThePreview.made.get(address)).toBe(ROOM_PNG)
    expect(ofThePreview.leftOut).toBe('')
  })

  it('writes no more once it is wanted no longer: after its ask was let go, the drawings that follow are not written for it', async () => {
    // The window closes while the table writes its first picture.
    const leave = new AbortController()
    let writings = 0
    standInRoomCanvases(() => {
      writings += 1
      leave.abort()
      return ROOM_PNG
    })
    const addresses = ['one', 'two', 'three'].map((mark) => honest(`a table let go ${mark}`))
    const onTheStage = addresses.map((address) => rasterOf(address, asTheStageShows))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(onTheStage))
    await stoodIn.ended(drawnPictures([drawingWith(...addresses)], unheard, leave.signal))
    expect(writings).toBe(1)
  })
})

describe('the address of an SVG picture in a flat text', () => {
  const TEXT = `${HONEST}<!-- under a head -->`
  /** The picture under the head of an address: in base64 where the head says so, else written out. */
  const under = (head: string): string => `data:${head}${head.endsWith(';base64,') ? btoa(TEXT) : encodeURIComponent(TEXT)}`
  /** The SVG file that is written out, the text that a PDF's converter is handed, and a preview's text where no frame stands apart. */
  async function flatTexts(address: string): Promise<string[]> {
    const doc = drawingWith(address)
    const table = drawnPictures([doc], unheard)
    await stoodIn.noneStandsApart()
    return [renderSvg(doc).svg, renderFlatSvg(buildFlatDiagram(doc), { artPictures: new Map() }).svg, renderSvg(doc, { drawnPictures: await stoodIn.ended(table) }).svg]
  }

  it.each(['image/svg+xml;base64,', 'image/svg+xml,', 'image/svg+xml;charset=utf-8,', 'image/svg+xml;charset=utf-8;base64,'])(
    'stands to the byte under a head that the app writes (%s): in an SVG file, for a PDF and in a preview',
    async (head) => {
      for (const text of await flatTexts(under(head))) expect(text).toContain(`href="${under(head)}"`)
    },
  )

  it.each(['image/SVG+XML;base64,', 'image/svg+xml ;base64,', 'image/svg+xml;utf8,'])(
    'is written anew under the app’s own head, from the bytes that the count reads, where the app tells an SVG picture under another (%s): in an SVG file, for a PDF and in a preview',
    async (head) => {
      for (const text of await flatTexts(under(head))) expect(text).toContain(`href="data:image/svg+xml;base64,${btoa(TEXT)}"`)
    },
  )
})

describe('what a room drew for one drawer', () => {
  it('serves the next: a second deck, a 3D file and a preview of the same drawing ask no room', async () => {
    const address = honest('one drawing, four drawers')
    const doc = drawingWith(address)
    const first = deckPicture(address)
    await theRoomDraws()
    expect(await stoodIn.ended(first)).toBe(ROOM_PNG)
    expect(await stoodIn.ended(deckPicture(address))).toBe(ROOM_PNG)
    expect((await stoodIn.ended(loadPictures(doc))).size).toBe(1)
    expect((await stoodIn.ended(drawnPictures([doc], unheard))).get(address)).toBe(ROOM_PNG)
    expect(picturesAsked()).toEqual([address])
  })
})
