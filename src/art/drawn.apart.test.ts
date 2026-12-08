// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asTheStageShows, drawApart, drawnApart, drawnHere, hearingWhatADocumentLeavesOut, hearingWhatAPreviewLeavesOut, hearingWhatIsLeftOut, packedApart, rasterOf, REMEMBERED, SHARP_BOX } from './drawn'
import type { Hears } from './drawn'
import { MOST_SIDE } from './drawnSize'
import { ASK_MS } from './room/client'
import { standInImages } from './testing/browserImages'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from './testing/madePictures'
import { postedByThePage, ROOM_JPEG, ROOM_PNG, standInRoomCanvases, standInRooms } from './testing/standInRoom'
import type { RoomDraws, StoodInRooms } from './testing/standInRoom'

/**
 * The question of the drawers beside the stage (`drawnApart`) in a page where a room may stand. The rooms are
 * stood in for, and so are the browser's ways of making an image: `handed` lists every address that the page
 * made an image of, and stays empty where the place hands the page's own thread nothing.
 */

let stoodIn: StoodInRooms
let handed: string[]
let roomDraws: RoomDraws

beforeEach(() => {
  stoodIn = standInRooms()
  handed = standInImages()
  roomDraws = standInRoomCanvases()
  drawApart(stoodIn.lay, stoodIn.hold)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** An honest picture of its own: no two cases, and no two pictures of one case, share an address. */
const honest = (mark: string | number): string => svgAddress(`${HONEST}<!-- ${mark} -->`)
/** A drawer beside the stage asks for a picture within the box of a deck; `tell` is the hearer that its ask names, where it names one. */
const handedFor = (address: string | undefined, signal?: AbortSignal, tell?: Hears) => drawnApart(address, SHARP_BOX, signal, tell)
const asksOfRooms = () => stoodIn.rooms.flatMap((room) => room.asks)
/** Every picture that the rooms of the case were handed, in order. */
const picturesAsked = () => asksOfRooms().flatMap((ask) => ('picture' in ask ? [ask.picture] : []))

describe('a drawer beside the stage, in a page where a room stands apart', () => {
  it('is answered the pixels that the room drew at the stage’s size, the picture’s own, written out, and the page makes no image', async () => {
    const address = honest('drawn')
    const asked = handedFor(address)
    await stoodIn.draws(await stoodIn.standsApart(1))
    expect(await stoodIn.ended(asked)).toBe(ROOM_PNG)
    expect(picturesAsked()).toEqual([address])
    expect(asksOfRooms().at(-1)).toMatchObject({ width: 48, height: 24 })
    expect(handed).toEqual([])
  })

  it('is written as the door writes a kept picture: a JPEG where no pixel of the drawing is see-through, else a PNG', async () => {
    roomDraws.opaque = true
    const [onAGround, seeThrough] = [handedFor(honest('on a ground')), handedFor(honest('see-through'))]
    const room = await stoodIn.standsApart(1)
    await stoodIn.draws(room)
    expect(await stoodIn.ended(onAGround)).toBe(ROOM_JPEG)
    roomDraws.opaque = false
    await stoodIn.draws(room)
    expect(await stoodIn.ended(seeThrough)).toBe(ROOM_PNG)
  })

  it('is handed the drawing drawn down to the box that it names, never up, and each size is written once', async () => {
    const sizes: string[] = []
    standInRoomCanvases(({ width, height }) => {
      sizes.push(`${width} by ${height}`)
      return ROOM_PNG
    })
    const address = honest('drawn down')
    const first = drawnApart(address, { width: 200, height: 200 })
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 1024, height: 512 })
    await stoodIn.ended(first)
    await stoodIn.ended(drawnApart(address, { width: 200, height: 200 }))
    await stoodIn.ended(drawnApart(address, SHARP_BOX))
    await stoodIn.ended(drawnApart(address, { width: 4096, height: 4096 }))
    expect(sizes).toEqual(['200 by 100', '1024 by 512'])
    expect(picturesAsked()).toEqual([address])
  })

  it('waits for an ask of the stage that is in flight, then asks the room itself: the page draws nothing meanwhile', async () => {
    const address = honest('in flight')
    const onTheStage = rasterOf(address, () => ({ width: 24, height: 24 }))
    const room = await stoodIn.standsApart(1)
    let answered = false
    const beside = handedFor(address).finally(() => {
      answered = true
    })
    await stoodIn.clock.turn()
    expect(answered).toBe(false)
    expect(picturesAsked()).toEqual([address])
    await stoodIn.draws(room)
    expect((await stoodIn.ended(onTheStage)).ok).toBe(true)
    await stoodIn.draws(room)
    expect(await stoodIn.ended(beside)).toBe(ROOM_PNG)
    expect(handed).toEqual([])
  })

  it('is answered nothing for a picture that the room gives up while it waits, and at once when it asks again', async () => {
    const slow = honest('slow')
    const asked = handedFor(slow)
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    expect(await stoodIn.ended(asked)).toBeUndefined()
    expect(await stoodIn.ended(handedFor(slow))).toBeUndefined()
    expect(stoodIn.rooms).toHaveLength(1)
    expect(handed).toEqual([])
  })

  it('is answered from the drawing that the stage’s ask brought: no room is asked again, though a room would give the picture up at a larger size', async () => {
    const address = honest('the stage first')
    const onTheStage = rasterOf(address, asTheStageShows)
    await stoodIn.draws(await stoodIn.standsApart(1), { width: 1024, height: 512 }, 1024)
    expect((await stoodIn.ended(onTheStage)).ok).toBe(true)
    const beside = drawnApart(address, SHARP_BOX)
    // A room that is asked again draws no longer side than it did: its time passes.
    await stoodIn.clock.turn()
    stoodIn.clock.goesOn(ASK_MS)
    expect(await stoodIn.ended(beside)).toBe(ROOM_PNG)
    expect(picturesAsked()).toEqual([address])
    expect(handed).toEqual([])
  })

  it('answers the stage from the drawing that its own ask brought: the stage is handed the same canvas, and no room is asked again', async () => {
    const address = honest('a drawer first')
    const beside = handedFor(address)
    await stoodIn.draws(await stoodIn.standsApart(1))
    expect(await stoodIn.ended(beside)).toBe(ROOM_PNG)
    const first = await stoodIn.ended(rasterOf(address, asTheStageShows))
    const second = await stoodIn.ended(rasterOf(address, asTheStageShows))
    expect(first.ok && second.ok && first.raster.picture === second.raster.picture).toBe(true)
    expect(first.ok && first.raster).toMatchObject({ width: 48, height: 24, natural: { width: 48, height: 24 } })
    expect(picturesAsked()).toEqual([address])
  })

  it('is not turned against a picture that a room drew: a later ask that the room gives up is not kept, and the drawing still answers', async () => {
    const address = honest('drawn, then given up at a larger size')
    const onTheStage = rasterOf(address, asTheStageShows)
    await stoodIn.draws(await stoodIn.standsApart(1))
    await stoodIn.ended(onTheStage)
    // The door asks the same picture at a size of its own, and the room does not draw it in its time.
    const atTheDoor = rasterOf(address, () => ({ width: 2048, height: 1024 }))
    await stoodIn.standsApart(2)
    stoodIn.clock.goesOn(ASK_MS)
    expect(await stoodIn.ended(atTheDoor)).toEqual({ ok: false, why: 'too-slow' })
    expect(drawnHere(address)).toBe(address)
    expect(await stoodIn.ended(handedFor(address))).toBe(ROOM_PNG)
  })

  it('is answered nothing, and nothing is kept, where it lets its ask go: the picture is asked of a room again', async () => {
    const address = honest('let go')
    const leave = new AbortController()
    const asked = handedFor(address, leave.signal)
    await stoodIn.standsApart(1)
    leave.abort()
    expect(await stoodIn.ended(asked)).toBeUndefined()
    const again = handedFor(address)
    await stoodIn.draws(await stoodIn.standsApart(2))
    expect(await stoodIn.ended(again)).toBe(ROOM_PNG)
  })

  it('is answered a photo by its own address, and a picture that the count refuses by nothing: no room is laid', async () => {
    expect(await handedFor(PNG_ADDRESS)).toBe(PNG_ADDRESS)
    expect(await handedFor(svgAddress(Object.values(OVER_FULL)[0]))).toBeUndefined()
    expect(await handedFor(undefined)).toBeUndefined()
    expect(stoodIn.rooms).toHaveLength(0)
  })
})

describe('what a room drew for a drawer beside the stage', () => {
  it('is remembered: a second ask, and the second of two that ask at once, pay no room', async () => {
    const address = honest('remembered')
    const [first, second] = [handedFor(address), handedFor(address)]
    await stoodIn.draws(await stoodIn.standsApart(1))
    expect(await stoodIn.ended(first)).toBe(ROOM_PNG)
    expect(await stoodIn.ended(second)).toBe(ROOM_PNG)
    expect(await stoodIn.ended(handedFor(address))).toBe(ROOM_PNG)
    expect(picturesAsked()).toEqual([address])
  })

  it('is let go by its bytes, what was used longest ago first: that one is asked of a room again, one that was used since is not', async () => {
    // Each drawing is of the stage's largest size, four bytes a pixel: the pixels of four are the bound to the byte.
    // A drawing weighs the address that it is kept under as well, so the bound holds three of them and not four.
    const largest = { width: MOST_SIDE, height: MOST_SIDE }
    expect(REMEMBERED.bytes / (MOST_SIDE * MOST_SIDE * 4)).toBe(4)
    const addresses = [0, 1, 2, 3].map(honest)
    const stage = (address: string) => rasterOf(address, asTheStageShows)
    const firstThree = addresses.slice(0, 3).map(stage)
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < firstThree.length; at += 1) await stoodIn.draws(room, largest)
    await stoodIn.ended(Promise.all(firstThree))
    // The first is used again, so the second is now the one that was used longest ago.
    expect((await stoodIn.ended(stage(addresses[0]))).ok).toBe(true)
    const fourth = stage(addresses[3])
    await stoodIn.draws(await stoodIn.standsApart(2), largest)
    await stoodIn.ended(fourth)
    expect(picturesAsked()).toEqual(addresses)

    expect((await stoodIn.ended(stage(addresses[0]))).ok).toBe(true)
    expect(picturesAsked()).toEqual(addresses)
    const again = stage(addresses[1])
    await stoodIn.draws(await stoodIn.standsApart(3), largest)
    expect((await stoodIn.ended(again)).ok).toBe(true)
    expect(picturesAsked()).toEqual([...addresses, addresses[1]])
  })

  it('counts the address that a drawing is kept under as the page’s memory holds it, twice its length where it holds a letter past Latin-1: four drawings that would fit by the letters of their addresses do not, and the one used longest ago is asked of a room again', async () => {
    // Three drawings of the stage's largest size and a fourth that is one row of pixels shorter leave 16,384 bytes of the bound.
    const largest = { width: MOST_SIDE, height: MOST_SIDE }
    const aRowShorter = { width: MOST_SIDE, height: MOST_SIDE - 1 }
    expect(REMEMBERED.bytes - (3 * MOST_SIDE * MOST_SIDE + MOST_SIDE * (MOST_SIDE - 1)) * 4).toBe(16_384)
    /** An honest picture written out, with an arrow in a comment of it, under an address of 3,000 characters. */
    const withAnArrow = (mark: number): string => {
      const address = `data:image/svg+xml,${encodeURIComponent(`${HONEST}<!-- wide ${mark} `)}→`
      return `${address}${'x'.repeat(3_000 - address.length - encodeURIComponent(' -->').length)}${encodeURIComponent(' -->')}`
    }
    const addresses = [0, 1, 2, 3].map(withAnArrow)
    // Counted by their letters the four addresses weigh 12,000 bytes, and all four drawings would be kept; they weigh 24,000.
    expect(addresses.map((address) => address.length)).toEqual([3_000, 3_000, 3_000, 3_000])
    const stage = (address: string) => rasterOf(address, asTheStageShows)
    const firstThree = addresses.slice(0, 3).map(stage)
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < firstThree.length; at += 1) await stoodIn.draws(room, largest)
    await stoodIn.ended(Promise.all(firstThree))
    const fourth = stage(addresses[3])
    await stoodIn.draws(await stoodIn.standsApart(2), aRowShorter)
    expect((await stoodIn.ended(fourth)).ok).toBe(true)
    expect(picturesAsked()).toEqual(addresses)

    // The first was used longest ago: it was let go for the fourth, and pays a room again.
    const again = stage(addresses[0])
    await stoodIn.laid(3)
    expect(stoodIn.rooms).toHaveLength(3)
    await stoodIn.draws(await stoodIn.standsApart(3), largest)
    expect((await stoodIn.ended(again)).ok).toBe(true)
    expect(picturesAsked()).toEqual([...addresses, addresses[0]])
  })

  it('serves a drawing of seventy small pictures: each pays its room once, and a second walk of them all asks none', async () => {
    const addresses = Array.from({ length: 70 }, (_, at) => honest(`small ${at}`))
    const asked = addresses.map((address) => handedFor(address))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(asked))
    expect(await stoodIn.ended(Promise.all(addresses.map((address) => handedFor(address))))).toEqual(addresses.map(() => ROOM_PNG))
    expect(picturesAsked()).toEqual(addresses)
  })

  it('is written for the drawers one picture at a time, though they ask together: a task that the page posts during a writing has run before the next writing', async () => {
    const happened: string[] = []
    standInRoomCanvases(() => {
      happened.push('a writing')
      postedByThePage(() => happened.push('the page'))
      return ROOM_PNG
    })
    const addresses = [0, 1, 2].map((at) => honest(`kept ${at}`))
    const onTheStage = addresses.map((address) => rasterOf(address, asTheStageShows))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(onTheStage))
    await stoodIn.ended(Promise.all(addresses.map((address) => handedFor(address))))
    expect(happened).toEqual(['a writing', 'the page', 'a writing', 'the page', 'a writing', 'the page'])
    expect(picturesAsked()).toEqual(addresses)
  })

  it('is written one picture at a time where the stage asked first and the drawers ask together before the room has answered: a task that the page posts during a writing has run before the next writing', async () => {
    const happened: string[] = []
    standInRoomCanvases(() => {
      happened.push('a writing')
      postedByThePage(() => happened.push('the page'))
      return ROOM_PNG
    })
    const addresses = [0, 1, 2].map((at) => honest(`asked while the stage waits ${at}`))
    const onTheStage = addresses.map((address) => rasterOf(address, asTheStageShows))
    const forTheDrawers = Promise.all(addresses.map((address) => handedFor(address)))
    const room = await stoodIn.standsApart(1)
    for (let at = 0; at < addresses.length; at += 1) await stoodIn.draws(room)
    await stoodIn.ended(Promise.all(onTheStage))
    expect(await stoodIn.ended(forTheDrawers)).toEqual(addresses.map(() => ROOM_PNG))
    expect(happened).toEqual(['a writing', 'the page', 'a writing', 'the page', 'a writing', 'the page'])
    expect(picturesAsked()).toEqual(addresses)
  })

  it('is written in a turn of the page of its own: a task that the page posted before the drawer asked has run before the writing', async () => {
    const happened: string[] = []
    standInRoomCanvases(() => {
      happened.push('a writing')
      return ROOM_PNG
    })
    const address = honest('kept, and a task before')
    const onTheStage = rasterOf(address, asTheStageShows)
    await stoodIn.draws(await stoodIn.standsApart(1))
    await stoodIn.ended(onTheStage)
    postedByThePage(() => happened.push('the page'))
    expect(await stoodIn.ended(handedFor(address))).toBe(ROOM_PNG)
    expect(happened).toEqual(['the page', 'a writing'])
  })

  it('is no form where the browser writes it out as no picture’s address ("data:," for a canvas that it could not make): nothing is kept of that writing, and the drawer is handed nothing', async () => {
    const writings = ['data:,', ROOM_PNG]
    standInRoomCanvases(() => writings.shift() ?? ROOM_PNG)
    const address = honest('no canvas')
    const asked = handedFor(address)
    await stoodIn.draws(await stoodIn.standsApart(1))
    expect(await stoodIn.ended(asked)).toBeUndefined()
    // The next ask finds no form of that size and writes the drawing again: no room is asked.
    expect(await stoodIn.ended(handedFor(address))).toBe(ROOM_PNG)
    expect(picturesAsked()).toEqual([address])
  })
})

/** What each place says of a picture that a frame did not draw, to the letter. */
/** How each is heard: an export's asks name no hearer (`hear` is then none), the preview's asks name the preview's own. */
const SAYS = {
  file: {
    hearing: <Made>(makes: (hear?: Hears) => Promise<Made>) => hearingWhatIsLeftOut(() => makes()),
    tooSlow: 'A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.',
    twoTooSlow: '2 pictures of the drawing are left out of this file: they took too long to draw. Replace them with PNGs of them.',
    notDrawn: 'A picture of the drawing is left out of this file: a browser could not draw it. Replace it with a PNG of it.',
    noFrame: 'A picture of the drawing is left out of this file: the browser was too busy to draw it. Export again.',
  },
  preview: {
    hearing: hearingWhatAPreviewLeavesOut,
    tooSlow: 'A picture of the drawing is left out of this preview: it took too long to draw. Replace it with a PNG of it.',
    twoTooSlow: '2 pictures of the drawing are left out of this preview: they took too long to draw. Replace them with PNGs of them.',
    notDrawn: 'A picture of the drawing is left out of this preview: a browser could not draw it. Replace it with a PNG of it.',
    noFrame: 'A picture of the drawing is left out of this preview: the browser was too busy to draw it.',
  },
}

describe.each([
  ['a file', SAYS.file],
  ['the export window’s preview', SAYS.preview],
])('whoever makes %s', (_, { hearing, tooSlow, twoTooSlow, notDrawn, noFrame }) => {
  it('hears of each picture that a room gives up while it waits, and says how many after it is made, in the words of its own place', async () => {
    const made = hearing((hear) => Promise.all([handedFor(honest('slow one'), undefined, hear), handedFor(honest('slow two'), undefined, hear)]))
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.standsApart(2)
    stoodIn.clock.goesOn(ASK_MS)
    expect(await stoodIn.ended(made)).toEqual({ made: [undefined, undefined], leftOut: twoTooSlow })
  })

  it('hears of a picture that a room gave up before it was asked for', async () => {
    const slow = honest('given up before')
    const first = handedFor(slow)
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.ended(first)
    expect(await hearing(async (hear) => drawnHere(slow, hear))).toEqual({ made: undefined, leftOut: tooSlow })
  })

  it('says that a browser could not draw a picture of which no form came', async () => {
    standInRoomCanvases(() => 'data:,')
    const made = hearing((hear) => handedFor(honest('no form'), undefined, hear))
    await stoodIn.draws(await stoodIn.standsApart(1))
    expect(await stoodIn.ended(made)).toEqual({ made: undefined, leftOut: notDrawn })
  })

  it('says that the browser was too busy where a page that had a frame finds none for a picture', async () => {
    const first = handedFor(honest('drawn first'))
    await stoodIn.draws(await stoodIn.standsApart(1))
    await stoodIn.ended(first)
    const made = hearing((hear) => handedFor(honest('finds no frame'), undefined, hear))
    await stoodIn.laid(2)
    await stoodIn.laterRoomsFail(1)
    expect(await stoodIn.ended(made)).toEqual({ made: undefined, leftOut: noFrame })
  })

  it('says nothing where every picture came, and nothing of an ask that its drawer let go', async () => {
    const leave = new AbortController()
    const made = hearing((hear) => Promise.all([handedFor(honest('came'), undefined, hear), handedFor(honest('let go, unheard'), leave.signal, hear)]))
    await stoodIn.draws(await stoodIn.standsApart(1))
    await stoodIn.clock.turn()
    leave.abort()
    expect(await stoodIn.ended(made)).toEqual({ made: [ROOM_PNG, undefined], leftOut: '' })
  })
})

describe.each([
  ['a printed document', hearingWhatADocumentLeavesOut, 'file', ' Export again.', "the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones."],
  ['the export window’s preview', hearingWhatAPreviewLeavesOut, 'preview', '', "the drawing's pictures are too large together to show here."],
] as const)('what is said of the pictures that were left out of %s', (_, hearing, lacks, again, pastTheSum) => {
  /** What is said where a table tells its maker of these pictures, each with why, in this order. */
  const saidOf = async (...told: Parameters<Hears>[]): Promise<string> => (await hearing(async (hear) => told.forEach((one) => hear(...one)))).leftOut

  it.each([
    ['too-slow', 'it took too long to draw. Replace it with a PNG of it.', 'they took too long to draw. Replace them with PNGs of them.'],
    ['unreadable', 'a browser could not draw it. Replace it with a PNG of it.', 'a browser could not draw them. Replace them with PNGs of them.'],
    ['no-room', `the browser was too busy to draw it.${again}`, `the browser was too busy to draw them.${again}`],
    ['past-the-bound', pastTheSum, pastTheSum],
  ] as const)('names one picture, and counts several that were left out for one reason ("%s")', async (why, one, several) => {
    expect(await saidOf([why, 'one'])).toBe(`A picture of the drawing is left out of this ${lacks}: ${one}`)
    expect(await saidOf([why, 'one'], [why, 'two'], [why, 'three'])).toBe(`3 pictures of the drawing are left out of this ${lacks}: ${several}`)
  })

  it('counts a picture once, by its address, however often it is told and whatever is told of it later', async () => {
    expect(await saidOf(['too-slow', 'one'], ['too-slow', 'one'], ['past-the-bound', 'one'])).toBe(`A picture of the drawing is left out of this ${lacks}: it took too long to draw. Replace it with a PNG of it.`)
  })

  it('counts them all where they were left out for more than one reason, and says why the first of them was', async () => {
    expect(await saidOf(['past-the-bound', 'one'], ['too-slow', 'two'], ['too-slow', 'three'])).toBe(`3 pictures of the drawing are left out of this ${lacks}. The first: ${pastTheSum}`)
    expect(await saidOf(['too-slow', 'one'], ['no-room', 'two'])).toBe(`2 pictures of the drawing are left out of this ${lacks}. The first: it took too long to draw. Replace it with a PNG of it.`)
  })

  it('says nothing where nothing was left out', async () => {
    expect(await saidOf()).toBe('')
  })
})

/** A drawer that takes packed pixels (a PDF) asks for a picture within the box of its place; `tell` is the hearer that its ask names. */
const packedFor = (address: string, within = { width: 200, height: 200 }, signal?: AbortSignal, tell?: Hears) => packedApart(address, within, signal, tell)

describe('a picture that is too large for a PDF', () => {
  it('is said with what else the file leaves out, in one saying, an address once: the count’s own sentence stands behind the hearing’s', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => {
      for (const address of ['data:first', 'data:second', 'data:first']) hear('too-large', address)
      hear('too-slow', 'data:third')
    })
    expect(leftOut).toBe(`${SAYS.file.tooSlow} 2 pictures of the drawing are left out of this file: each is too large for a PDF. Replace each with a smaller copy.`)
  })

  it('is said alone where a drawer was handed every other picture', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => hear('too-large', 'data:first'))
    expect(leftOut).toBe('A picture of the drawing is left out of this file: it is too large for a PDF. Replace it with a smaller copy.')
  })
})

describe('a picture that a PDF cannot hold as it is stored', () => {
  const ONE = 'A picture of the drawing is left out of this file: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.'

  it('is said in the count’s own sentence, an address once', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => {
      for (const address of ['data:first', 'data:first']) hear('not-taken', address)
    })
    expect(leftOut).toBe(ONE)
  })

  it('is said with a preview, as a picture that is too large is, of the PDF that will be made: the preview itself shows both', async () => {
    const { leftOut } = await hearingWhatAPreviewLeavesOut(async (hear) => {
      hear('too-large', 'data:first')
      hear('not-taken', 'data:second')
    })
    expect(leftOut).toBe(
      'A picture of the drawing will not be in the PDF: it is too large for a PDF. Replace it with a smaller copy. A picture of the drawing will not be in the PDF: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.',
    )
  })

  it('is said behind what else the file leaves out, each reason in its own sentence with its own number of pictures', async () => {
    const { leftOut } = await hearingWhatIsLeftOut(async (hear) => {
      hear('not-taken', 'data:first')
      hear('too-large', 'data:second')
      hear('not-taken', 'data:third')
      hear('too-slow', 'data:fourth')
    })
    expect(leftOut).toBe(
      `${SAYS.file.tooSlow} A picture of the drawing is left out of this file: it is too large for a PDF. Replace it with a smaller copy. 2 pictures of the drawing are left out of this file: a PDF cannot hold them as they are stored. Replace each with a PNG or a JPEG of it.`,
    )
  })
})

describe('a drawer that takes a picture’s pixels packed, in a page where a room stands apart', () => {
  it('is answered the parts that the room packed of the picture, drawn at its own proportions fitted to the box, up as well as down: the one drawing first, then one ask more, and the page makes no image and writes nothing', async () => {
    const address = honest('packed')
    const asked = packedFor(address)
    const room = await stoodIn.standsApart(1)
    await stoodIn.draws(room)
    await stoodIn.drawsPacked(room)

    expect(await stoodIn.ended(asked)).toEqual({ width: 200, height: 100, natural: { width: 48, height: 24 }, colours: expect.any(ArrayBuffer), mask: expect.any(ArrayBuffer) })
    expect(picturesAsked()).toEqual([address, address])
    expect(asksOfRooms().at(-1)).toEqual({ n: expect.any(Number), width: 200, height: 100, packed: true })
    expect(handed).toEqual([])
    expect(HTMLCanvasElement.prototype.toDataURL).not.toHaveBeenCalled()
  })

  it('is answered each size once: the parts are kept with the drawing, a second ask of the size pays no room, and another size is packed anew', async () => {
    const address = honest('packed once')
    const first = packedFor(address)
    const room = await stoodIn.standsApart(1)
    await stoodIn.draws(room)
    await stoodIn.drawsPacked(room)
    const packed = await stoodIn.ended(first)

    expect(await stoodIn.ended(packedFor(address))).toBe(packed)
    expect(picturesAsked()).toEqual([address, address])
    const smaller = packedFor(address, { width: 100, height: 100 })
    await stoodIn.drawsPacked(await stoodIn.standsApart(2))
    expect(await stoodIn.ended(smaller)).toMatchObject({ width: 100, height: 50 })
    expect(picturesAsked()).toEqual([address, address, address])
  })

  it('weighs the parts with the drawing that they are kept with: two pictures of the largest size hold the bound with their parts, so the first is let go and is asked of a room again', async () => {
    // A pixel is four bytes of the drawing, three of its packed colours at the most and one of its mask: eight.
    const largest = { width: MOST_SIDE, height: MOST_SIDE }
    const full = { colours: MOST_SIDE * MOST_SIDE * 3, mask: MOST_SIDE * MOST_SIDE }
    expect(REMEMBERED.bytes / (MOST_SIDE * MOST_SIDE * 8)).toBe(2)
    const [one, two] = [honest('heavy 1'), honest('heavy 2')]
    for (const [at, address] of [one, two].entries()) {
      const asked = packedFor(address, largest)
      const room = await stoodIn.standsApart(at + 1)
      await stoodIn.draws(room, largest)
      await stoodIn.drawsPacked(room, largest, full)
      await stoodIn.ended(asked)
    }
    expect(picturesAsked()).toEqual([one, one, two, two])

    await stoodIn.ended(packedFor(two, largest))
    expect(picturesAsked()).toHaveLength(4)
    const again = packedFor(one, largest)
    const room = await stoodIn.standsApart(3)
    await stoodIn.draws(room, largest)
    await stoodIn.drawsPacked(room, largest, full)
    await stoodIn.ended(again)
    expect(picturesAsked()).toEqual([one, one, two, two, one, one])
  })

  it('is answered nothing for a picture that a room gave up, and its hearer is told why: nothing is posted for it', async () => {
    const slow = honest('given up, then asked packed')
    const asked = handedFor(slow)
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.ended(asked)

    const told: string[] = []
    expect(await stoodIn.ended(packedFor(slow, undefined, undefined, (why) => told.push(why)))).toBeUndefined()
    expect(told).toEqual(['too-slow'])
    expect(stoodIn.rooms).toHaveLength(1)
  })

  it('is answered nothing where the room does not pack the picture in its time, and its hearer is told: the picture, which a room drew, is not kept as given up', async () => {
    const address = honest('not packed in time')
    const told: string[] = []
    const asked = packedFor(address, undefined, undefined, (why) => told.push(why))
    await stoodIn.draws(await stoodIn.standsApart(1))
    stoodIn.clock.goesOn(ASK_MS)

    expect(await stoodIn.ended(asked)).toBeUndefined()
    expect(told).toEqual(['too-slow'])
    expect(drawnHere(address)).toBe(address)
  })

  it('asks nothing once its signal was let go: no room is laid, and nobody is told', async () => {
    const leaving = new AbortController()
    leaving.abort()
    const told: string[] = []
    expect(await stoodIn.ended(packedFor(honest('let go'), undefined, leaving.signal, (why) => told.push(why)))).toBeUndefined()
    expect(stoodIn.rooms).toEqual([])
    expect(told).toEqual([])
  })

  it('is answered nothing for a photo and for a picture that the count refuses: no room is laid', async () => {
    expect(await packedFor(PNG_ADDRESS)).toBeUndefined()
    expect(await packedFor(svgAddress(Object.values(OVER_FULL)[0]))).toBeUndefined()
    expect(stoodIn.rooms).toEqual([])
  })
})

describe('a drawer beside the stage, in a page where no frame proves itself apart', () => {
  it('is answered the picture’s own address, as before there was a room, and the place makes no image of it', async () => {
    const address = honest('no frame apart')
    const asked = handedFor(address)
    await stoodIn.noneStandsApart()
    expect(await stoodIn.ended(asked)).toBe(address)
    expect(picturesAsked()).toEqual([])
    expect(handed).toEqual([])
  })

  it('is answered that no frame stands apart where it asks for a picture’s pixels packed: no picture was handed over', async () => {
    const asked = packedFor(honest('no frame apart, packed'))
    await stoodIn.noneStandsApart()
    expect(await stoodIn.ended(asked)).toBe('not-apart')
    expect(picturesAsked()).toEqual([])
    expect(handed).toEqual([])
  })
})
