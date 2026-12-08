// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { behindARoom, isSvgAddress, NOT_DRAWN_BECAUSE, notAddedHere, notDrawnHere, placeOf, rasterOf, sizeOf } from './drawn'
import type { Drawn, Inside, SizeRule } from './drawn'
import { drawnSize } from './drawnSize'
import { notReadBecause } from './imageText'
import { ASK_MS, roomOf, ROOMS } from './room/client'
import { standInImages } from './testing/browserImages'
import { HONEST, OVER_FULL, PNG_ADDRESS, svgAddress } from './testing/madePictures'
import { standInPen, standInRooms } from './testing/standInRoom'

/**
 * The one place that draws an SVG picture, with the browser's ways of making an image and a canvas stood in for:
 * how often an image is made, decoded and drawn is what a browser would be asked.
 */

const PICTURE = svgAddress(HONEST)
const ANOTHER = svgAddress(`${HONEST}<!-- another -->`)
/** A drawer's rule: the picture's own size, within the size at which a picture is drawn. */
const ITS_OWN_SIZE: SizeRule = ({ width, height }) => drawnSize(width, height)
const asks = (width: number, height: number): SizeRule => () => ({ width, height })
const file = (text: string, type: string): Blob => new Blob([text], { type })

/** The pen of every canvas, and the decoding of every image, as the stand-ins count them. */
const pen = () => document.createElement('canvas').getContext('2d') as unknown as { drawImage: ReturnType<typeof vi.fn> }
const decoded = () => vi.spyOn(Image.prototype, 'decode')

/** A canvas of a size, as what draws answers one. */
const canvasOf = (width: number, height: number): HTMLCanvasElement => Object.assign(document.createElement('canvas'), { width, height })
/** What draws, stood in for: it answers what the case says of a picture of 24 by 24 and keeps what it was asked. */
function standInFor(answer: (asked: { width: number; height: number }) => Drawn): { inside: Inside; asked: Array<{ width: number; height: number }> } {
  const asked: Array<{ width: number; height: number }> = []
  const inside: Inside = async (_, size) => {
    asked.push(size({ width: 24, height: 24 }))
    return answer(asked[asked.length - 1])
  }
  return { inside, asked }
}
const honestly = ({ width, height }: { width: number; height: number }): Drawn => ({ ok: true, raster: { picture: canvasOf(width, height), width, height, natural: { width: 24, height: 24 } } })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('an address that a browser reads as an SVG picture', () => {
  it.each([
    ['written in base64', PICTURE, true],
    ['written as text', 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E', true],
    ['whose type is in capital letters, after a blank, with a character set', ' DATA:IMAGE/SVG+XML;charset=utf-8,<svg xmlns="http://www.w3.org/2000/svg"/>', true],
    ['of a PNG', PNG_ADDRESS, false],
    ['of a page elsewhere, whatever its name ends in', 'https://example.com/mark.svg', false],
    ['of nothing', '', false],
  ])('is told as the count tells it: one %s', (_, address, svg) => {
    expect(isSvgAddress(address)).toBe(svg)
  })
})

describe('the count goes first', () => {
  it.each(['too-many', 'too-deep', 'declares'] as const)('a picture that breaks the bound "%s" is answered with the bound, and no image is made of its address', async (bound) => {
    const made = standInImages()
    expect(await rasterOf(svgAddress(OVER_FULL[bound]), ITS_OWN_SIZE)).toEqual({ ok: false, why: bound })
    expect(await sizeOf(svgAddress(OVER_FULL[bound]))).toBe(bound)
    expect(made).toEqual([])
  })

  it('a file that breaks a bound is answered with the bound, and no address is made for it', async () => {
    const made = standInImages()
    expect(await rasterOf(file(OVER_FULL['too-deep'], 'image/svg+xml'), ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-deep' })
    expect(made).toEqual([])
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it.each([
    ['the address of a photo', PNG_ADDRESS],
    ['a file of another type', file(HONEST, 'image/png')],
  ])('%s is not drawn here: the place draws SVG pictures alone', async (_, source) => {
    const made = standInImages()
    expect(await rasterOf(source, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'unreadable' })
    expect(made).toEqual([])
  })
})

describe('an honest picture', () => {
  it('is made an image of once, decoded once and drawn once', async () => {
    const made = standInImages({ width: 24, height: 24 })
    const decode = decoded()
    const drawn = await rasterOf(PICTURE, ITS_OWN_SIZE)
    expect(made).toEqual([PICTURE])
    expect(decode).toHaveBeenCalledTimes(1)
    expect(pen().drawImage.mock.calls).toEqual([[expect.any(Image), 0, 0, 24, 24]])
    expect(drawn).toEqual({ ok: true, raster: { picture: expect.any(HTMLCanvasElement), width: 24, height: 24, natural: { width: 24, height: 24 } } })
  })

  it.each([
    ['24 by 24 is drawn 24 by 24', 24, 24, ITS_OWN_SIZE, 24, 24],
    ['20,000 by 10,000 is drawn 4,096 by 2,048', 20_000, 10_000, ITS_OWN_SIZE, 4096, 2048],
    ['any size, under a rule that asks 5,000 by 2,500, is drawn 4,096 by 2,048', 24, 24, asks(5000, 2500), 4096, 2048],
    ['any size, under a rule that asks parts of a pixel, is drawn in whole pixels', 24, 24, asks(10.4, 20.6), 10, 21],
  ])('that says %s', async (_, width, height, rule, drawnWidth, drawnHeight) => {
    standInImages({ width, height })
    const drawn = await rasterOf(PICTURE, rule)
    const canvas = drawn.ok ? drawn.raster.picture : null
    expect({ width: canvas?.width, height: canvas?.height }).toEqual({ width: drawnWidth, height: drawnHeight })
    expect(pen().drawImage.mock.calls).toEqual([[expect.any(Image), 0, 0, drawnWidth, drawnHeight]])
    expect(drawn).toMatchObject({ ok: true, raster: { width: drawnWidth, height: drawnHeight, natural: { width, height } } })
  })

  it('of a file is drawn from an address that is made for it and given back', async () => {
    const made = standInImages({ width: 24, height: 24 })
    expect(await rasterOf(file(HONEST, 'image/svg+xml'), ITS_OWN_SIZE)).toMatchObject({ ok: true, raster: { width: 24, height: 24 } })
    expect(made).toEqual(['blob:made-1'])
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:made-1')
  })

  it('says its own size where that alone is asked: an image is made once, and nothing is decoded or drawn', async () => {
    const made = standInImages({ width: 300, height: 150 })
    const decode = decoded()
    expect(await sizeOf(PICTURE)).toEqual({ width: 300, height: 150 })
    expect(made).toEqual([PICTURE])
    expect(decode).not.toHaveBeenCalled()
    expect(pen().drawImage).not.toHaveBeenCalled()
  })
})

describe('a picture that a browser does not draw', () => {
  it('is unreadable where its decoding fails, and nothing is drawn', async () => {
    standInImages()
    decoded().mockRejectedValue(new Error('not decoded'))
    expect(await rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'unreadable' })
    expect(pen().drawImage).not.toHaveBeenCalled()
  })

  it('is unreadable where the browser reads no picture out of its address', async () => {
    standInImages()
    vi.stubGlobal(
      'Image',
      class {
        onerror: (() => void) | null = null
        set src(_: string) {
          queueMicrotask(() => this.onerror?.())
        }
      },
    )
    expect(await rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'unreadable' })
  })

  it('has failed where the page has no pen for a canvas', async () => {
    standInImages()
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null)
    expect(await rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'failed' })
  })
})

describe('one picture at a time', () => {
  it('two asks are drawn one after the other: the second begins when the first has its answer', async () => {
    const steps: string[] = []
    const ends: Array<() => void> = []
    const { rasterOf: ask } = placeOf(async (source) => {
      const name = source === PICTURE ? 'a' : 'b'
      steps.push(`${name} begins`)
      await new Promise<void>((end) => ends.push(end))
      steps.push(`${name} ends`)
      return honestly({ width: 24, height: 24 })
    })
    const both = Promise.all([ask(PICTURE, ITS_OWN_SIZE), ask(ANOTHER, ITS_OWN_SIZE)])
    await vi.waitFor(() => expect(ends).toHaveLength(1))
    expect(steps).toEqual(['a begins'])
    ends[0]()
    await vi.waitFor(() => expect(ends).toHaveLength(2))
    ends[1]()
    await both
    expect(steps).toEqual(['a begins', 'a ends', 'b begins', 'b ends'])
  })

  it('an ask that is let go before its turn draws nothing: no image is made of its address', async () => {
    const made = standInImages()
    const leaving = new AbortController()
    const asked = rasterOf(PICTURE, ITS_OWN_SIZE, leaving.signal)
    leaving.abort()
    expect(await asked).toEqual({ ok: false, why: 'failed' })
    expect(made).toEqual([])
    expect(pen().drawImage).not.toHaveBeenCalled()
  })

  it('an ask that is let go while its picture is decoded draws nothing', async () => {
    standInImages()
    const leaving = new AbortController()
    decoded().mockImplementation(async () => leaving.abort())
    expect(await rasterOf(PICTURE, ITS_OWN_SIZE, leaving.signal)).toEqual({ ok: false, why: 'failed' })
    expect(pen().drawImage).not.toHaveBeenCalled()
  })

  it('an ask that is let go while its picture is read gives its turn to the next', async () => {
    // No stand-in: this page reads no picture out of an address, so the first ask would wait for ever.
    const leaving = new AbortController()
    const first = rasterOf(PICTURE, ITS_OWN_SIZE, leaving.signal)
    const next = rasterOf(ANOTHER, ITS_OWN_SIZE)
    await new Promise((turn) => setTimeout(turn))
    standInImages({ width: 24, height: 24 })
    leaving.abort()
    expect(await first).toEqual({ ok: false, why: 'failed' })
    expect(await next).toMatchObject({ ok: true })
  })
})

describe('what draws is believed nothing', () => {
  it('an answer of the size that was asked reaches the drawer as it is', async () => {
    const { inside, asked } = standInFor(honestly)
    const drawn = await placeOf(inside).rasterOf(PICTURE, ITS_OWN_SIZE)
    expect(drawn).toEqual(honestly({ width: 24, height: 24 }))
    expect(asked).toEqual([{ width: 24, height: 24 }])
  })

  it('is asked for no side over the longest side, whatever the drawer asks', async () => {
    const { inside, asked } = standInFor(honestly)
    await placeOf(inside).rasterOf(PICTURE, asks(5000, 5000))
    expect(asked).toEqual([{ width: 4096, height: 4096 }])
  })

  it.each([
    ['a canvas of another size than was asked', (): Drawn => honestly({ width: 48, height: 48 })],
    ['a size that the canvas does not have', (): Drawn => ({ ok: true, raster: { picture: canvasOf(48, 48), width: 24, height: 24, natural: { width: 24, height: 24 } } })],
    ['a picture whose own size is no whole number', (): Drawn => ({ ok: true, raster: { picture: canvasOf(24, 24), width: 24, height: 24, natural: { width: 24.5, height: 24 } } })],
    ['something that is no canvas', (): Drawn => ({ ok: true, raster: { picture: document.createElement('img') as unknown as HTMLCanvasElement, width: 24, height: 24, natural: { width: 24, height: 24 } } })],
    ['nothing of the form', (): Drawn => ({ ok: true }) as unknown as Drawn],
  ])('an answer with %s has failed', async (_, answer) => {
    expect(await placeOf(standInFor(answer).inside).rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'failed' })
  })

  it('has failed where it throws, and the next ask is still answered', async () => {
    const answers: Array<() => Drawn> = [
      () => {
        throw new Error('broken')
      },
      () => honestly({ width: 24, height: 24 }),
    ]
    const { rasterOf: ask } = placeOf(async () => answers.shift()!())
    expect(await ask(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'failed' })
    expect(await ask(PICTURE, ITS_OWN_SIZE)).toMatchObject({ ok: true })
  })

  it.each(['too-slow', 'no-room', 'unreadable'] as const)('its word "%s" reaches the drawer', async (why) => {
    const place = placeOf(async () => ({ ok: false, why }))
    expect(await place.rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why })
    expect(await place.sizeOf(PICTURE)).toBe(why)
  })
})

describe('behind a room', () => {
  /** The page's own thread, stood in for: it draws whatever it is asked, and keeps what it was asked. */
  function pageThread(): { page: Inside; asked: Array<string | Blob> } {
    const asked: Array<string | Blob> = []
    const page: Inside = async (source, size) => {
      asked.push(source)
      return honestly(size({ width: 24, height: 24 }))
    }
    return { page, asked }
  }

  /** The place around a room that the case speaks for, with the page's own thread behind it. */
  function placeBehindARoom() {
    const stoodIn = standInRooms()
    const put = standInPen()
    const { page, asked } = pageThread()
    return { ...stoodIn, put, onThePage: asked, place: placeOf(behindARoom(roomOf(stoodIn.lay, stoodIn.hold).ask, page)) }
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it('a picture is drawn by a room that proved itself apart: the page’s own thread is not asked', async () => {
    const { place, rooms, clock, holdsTogether, answers, onThePage, put } = placeBehindARoom()
    const drawn = place.rasterOf(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[0])
    await answers(rooms[0], { width: 24, height: 24 })
    await answers(rooms[0], { width: 24, height: 24, pixels: new ArrayBuffer(24 * 24 * 4) })
    expect(await drawn).toEqual({ ok: true, raster: { picture: expect.any(HTMLCanvasElement), width: 24, height: 24, natural: { width: 24, height: 24 } } })
    expect(put).toHaveBeenCalledTimes(1)
    expect(onThePage).toEqual([])
  })

  it(`where ${ROOMS} rooms failed their proofs none is handed the picture, and the page’s own thread is asked once`, async () => {
    const { place, rooms, clock, holdsOnThePage, onThePage } = placeBehindARoom()
    const drawn = place.rasterOf(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    for (let room = 0; room < ROOMS; room += 1) await holdsOnThePage(rooms[room])
    expect(await drawn).toMatchObject({ ok: true })
    expect(rooms.flatMap((room) => room.asks).filter((word) => 'picture' in word)).toEqual([])
    expect(onThePage).toEqual([PICTURE])
  })

  it('a picture that was too slow for the room is never handed to the page’s own thread, however often it is asked', async () => {
    const { place, rooms, holdsTogether, clock, onThePage } = placeBehindARoom()
    const drawn = place.rasterOf(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    expect(await drawn).toEqual({ ok: false, why: 'too-slow' })
    expect(await place.rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-slow' })
    expect(await place.sizeOf(PICTURE)).toBe('too-slow')
    expect(onThePage).toEqual([])
  })

  it('a picture whose room answered out of form has failed, and is not handed to the page’s own thread', async () => {
    const { place, rooms, clock, holdsTogether, answers, onThePage } = placeBehindARoom()
    const drawn = place.rasterOf(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[0])
    await answers(rooms[0], { width: 24, height: 24 })
    await answers(rooms[0], { width: 24, height: 24, pixels: new ArrayBuffer(8) })
    expect(await drawn).toEqual({ ok: false, why: 'failed' })
    expect(onThePage).toEqual([])
  })

  it('once a room has proved itself, later rooms that fail their proofs send no picture to the page’s own thread: the picture is not drawn, and a new room answers the next', async () => {
    const { place, rooms, clock, holdsTogether, laterRoomsFail, answers, onThePage } = placeBehindARoom()
    const slow = place.rasterOf(PICTURE, ITS_OWN_SIZE)
    await clock.turn()
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    await slow

    const next = place.rasterOf(ANOTHER, ITS_OWN_SIZE)
    await clock.turn()
    await laterRoomsFail(1)
    expect(await next).toEqual({ ok: false, why: 'no-room' })

    const third = place.sizeOf(ANOTHER)
    await clock.turn()
    await holdsTogether(rooms[ROOMS + 1])
    await answers(rooms[ROOMS + 1], { width: 24, height: 24 })
    expect(await third).toEqual({ width: 24, height: 24 })
    expect(onThePage).toEqual([])
  })

  it('a file is asked of the room as the address that holds its bytes: the page’s own thread is not asked', async () => {
    const { place, rooms, laid, holdsTogether, answers, onThePage } = placeBehindARoom()
    const drawn = place.rasterOf(file(HONEST, 'image/svg+xml;charset=utf-8'), ITS_OWN_SIZE)
    await laid(1)
    await holdsTogether(rooms[0])
    expect(rooms[0].asks.at(-1)).toMatchObject({ picture: PICTURE })
    await answers(rooms[0], { width: 24, height: 24 })
    await answers(rooms[0], { width: 24, height: 24, pixels: new ArrayBuffer(24 * 24 * 4) })
    expect(await drawn).toMatchObject({ ok: true, raster: { width: 24, height: 24 } })
    expect(onThePage).toEqual([])
  })

  it('a file that was too slow for the room is answered at once when it is asked again, under its address too: no room is laid', async () => {
    const { place, rooms, laid, holdsTogether, clock, ended, onThePage } = placeBehindARoom()
    const drawn = place.rasterOf(file(HONEST, 'image/svg+xml'), ITS_OWN_SIZE)
    await laid(1)
    await holdsTogether(rooms[0])
    clock.goesOn(ASK_MS)
    expect(await drawn).toEqual({ ok: false, why: 'too-slow' })
    expect(await ended(place.sizeOf(file(HONEST, 'image/svg+xml')))).toBe('too-slow')
    expect(await place.rasterOf(PICTURE, ITS_OWN_SIZE)).toEqual({ ok: false, why: 'too-slow' })
    expect(rooms).toHaveLength(1)
    expect(onThePage).toEqual([])
  })

  it('a file goes to the page’s own thread, as it came, only where no room proved itself apart', async () => {
    const { place, rooms, laid, holdsOnThePage, ended, onThePage } = placeBehindARoom()
    const picture = file(HONEST, 'image/svg+xml')
    const drawn = place.rasterOf(picture, ITS_OWN_SIZE)
    await laid(1)
    for (let room = 0; room < ROOMS; room += 1) await holdsOnThePage(rooms[room])
    expect(await ended(drawn)).toMatchObject({ ok: true })
    expect(rooms.flatMap((room) => room.asks).filter((word) => 'picture' in word)).toEqual([])
    expect(onThePage).toEqual([picture])
  })

  it('where no page switched the room on, the page’s own thread draws and no frame is laid', async () => {
    const made = standInImages({ width: 24, height: 24 })
    expect(await rasterOf(PICTURE, ITS_OWN_SIZE)).toMatchObject({ ok: true })
    expect(made).toEqual([PICTURE])
    expect(document.querySelectorAll('iframe')).toHaveLength(0)
  })
})

describe('what the place says of a picture of a drawing that it did not draw for a reason of its own', () => {
  it('names a PNG as the way out of a picture that took too long', () => {
    expect(notDrawnHere('too-slow')).toBe('A picture of the drawing is not drawn: it took too long to draw. Replace it with a PNG of it.')
  })

  it('sends a person to load the page again for a picture that found no room', () => {
    expect(notDrawnHere('no-room')).toBe('A picture of the drawing is not drawn: the browser was too busy to draw it. Load the page again to see it.')
  })
})

describe('what the place says of a picture that was to be added and that it did not draw for a reason of its own', () => {
  it('names a simpler copy and a PNG as the ways in of a picture that took too long', () => {
    expect(notAddedHere('“chart.svg”', 'too-slow')).toBe('“chart.svg” was not read: it took too long to draw. Save a simpler copy of it from a drawing tool, or save it as a PNG.')
  })

  it('sends a person to add a picture again that found no room: nothing is wrong with the picture', () => {
    expect(notAddedHere('That picture', 'no-room')).toBe('That picture was not added: the browser was too busy to draw it. Add it again in a moment.')
  })
})

describe('what the place says of a picture that it did not draw', () => {
  it('ends the sentence of a picture that was not read', () => {
    expect(notReadBecause('That picture', NOT_DRAWN_BECAUSE['too-slow'])).toBe('That picture was not read: it took too long to draw. Save a simpler copy of it from a drawing tool, or save it as a PNG.')
    expect(notReadBecause('That picture', NOT_DRAWN_BECAUSE.unreadable)).toBe('That picture was not read: a browser could not draw it. Save a simpler copy of it from a drawing tool, or save it as a PNG.')
  })
})
