// @vitest-environment jsdom
import { inflateSync } from 'node:zlib'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawApart, hearingWhatIsLeftOut } from '../art/drawn'
import { ASK_MS } from '../art/room/client'
import { standInImages } from '../art/testing/browserImages'
import { base64Of, jpegHead } from '../art/testing/madePhotos'
import { drawingWith } from '../art/testing/drawingWith'
import { svgAddress } from '../art/testing/madePictures'
import { postedByThePage, standInRoomCanvases, standInRooms } from '../art/testing/standInRoom'
import type { StoodIn, StoodInRooms } from '../art/testing/standInRoom'
import type { ArchDocument } from '../model/types'
import { createLayer } from '../model/defaults'
import { buildPdf, CONVERTERS_PATTERN, pastTheConverter } from './pdf'
import { imagesIn, pagesThatDrawImages, timesIn } from './testing/pdfFile'
import { BLACK_PIXEL, BLACK_RECKONED_AS_A_STAND_IN, GREEN_RECKONED_AS_BLACK, NUMBER_OF_THAT_STAND_IN } from './testing/reckonedAlike'

/**
 * A PDF in a page where a room stands apart (./pdf.ts, ./pdfPixels.ts, ./flat/pictures.ts): an SVG picture that the
 * converter draws otherwise than the stage, or fails on, is in the file as the pixels that a room packed, and a
 * plain picture keeps its outlines. The rooms are stood in for: the bytes that one hands over are a case's own, and
 * nothing unpacks them. `parsed` lists every text that was parsed as SVG while a PDF was made: the drawing of each
 * page, and the own text of each picture that the converter read.
 */

let stoodIn: StoodInRooms
let parsed: string[]
/** How many rooms of the case have proved themselves apart. */
let proven: number

// The PDF's libraries are loaded once, by the clock of the machine: a case steps a clock of its own.
beforeAll(async () => {
  await buildPdf(drawingWith())
})

/** The page's images, stood in for: a stand-in of one pixel loads at once and says its size, as a browser reads it. */
function standInsLoad(): void {
  standInImages()
  const StoodInImage = Image as unknown as new () => object
  vi.stubGlobal(
    'Image',
    class extends StoodInImage {
      width = 1
      height = 1
    },
  )
}

beforeEach(() => {
  stoodIn = standInRooms()
  standInsLoad()
  standInRoomCanvases()
  drawApart(stoodIn.lay, stoodIn.hold)
  parsed = []
  proven = 0
  const parse = DOMParser.prototype.parseFromString
  vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(function (this: DOMParser, text: string, type: DOMParserSupportedType) {
    parsed.push(text)
    return parse.call(this, text, type)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** What a case writes into a picture's own text, to find that text among what was parsed. */
const OWN_TEXT = 'the own text of a picture'
const RECT = '<rect width="4" height="4" fill="#1c7ed6"/>'
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
/** A picture's text: its root names a view box unless the case says otherwise. */
const picture = (inside: string, root = 'viewBox="0 0 10 10"'): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ${root}><desc>${OWN_TEXT}</desc>${inside}</svg>`
/** A plain picture. */
const plain = (mark: string): string => svgAddress(picture(`${RECT}<!-- ${mark} -->`))
/** A picture whose root names no view box: the converter does not fit it into its place. */
const notPlain = (mark: string): string => svgAddress(picture(`${RECT}<!-- ${mark} -->`, 'width="48" height="24"'))

/** Every picture that the rooms of the case were handed, in order. */
const picturesAsked = (): string[] => stoodIn.rooms.flatMap((room) => room.asks).flatMap((ask) => ('picture' in ask ? [ask.picture] : []))

/**
 * The room that holds the picture which is the `count`th that the rooms of the case were handed: the page takes its
 * turns until then, and each room that is laid meanwhile proves itself apart. A PDF asks its pictures in one row,
 * but a PDF that is made a second time converts a drawing between two rows: a room may have been let go meanwhile.
 */
async function roomHanded(count: number): Promise<StoodIn> {
  for (let turn = 0; turn < 600 && picturesAsked().length < count; turn += 1) {
    if (stoodIn.rooms.length > proven) await stoodIn.standsApart((proven += 1))
    else await stoodIn.clock.turn()
  }
  return stoodIn.rooms[stoodIn.rooms.length - 1]
}

/** A room draws the picture that is the PDF's `at`th as pixels, for the stage's size, and then packs it with the parts that the case names. */
async function drawnAndPacked(at = 0, parts?: { colours: number; mask: number | null }, natural = { width: 48, height: 24 }): Promise<void> {
  await stoodIn.draws(await roomHanded(2 * at + 1), natural)
  await stoodIn.drawsPacked(await roomHanded(2 * at + 2), natural, parts)
}

/** The PDF of a drawing whose pictures all go in as pixels: a room draws and packs each. */
async function withPixels(doc: ArchDocument, pictures = 1): Promise<Blob> {
  const asked = buildPdf(doc)
  for (let at = 0; at < pictures; at += 1) await drawnAndPacked(at)
  return stoodIn.ended(asked)
}

/** The bytes of a PDF as a text of one letter a byte. The case's own clock is taken down first: what reads a file waits for the machine's. */
function textOf(blob: Blob): Promise<string> {
  vi.useRealTimers()
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(Buffer.from(reader.result as ArrayBuffer).toString('latin1'))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** True where the converter read the own text of a picture of the case. */
const converterReadAPicture = (): boolean => parsed.some((text) => text.startsWith('<svg') && text.includes(`<desc>${OWN_TEXT}</desc>`) && !text.includes('data-id'))

describe('a PDF, for a picture that its converter draws otherwise than the stage', () => {
  it.each([
    ['a letter past ASCII', picture(`<title>é</title>${RECT}`)],
    ['a character reference', picture(`<title>&#233;</title>${RECT}`)],
    ['a style sheet', picture(`<style>.a{fill:#e8590c}</style><rect class="a" width="4" height="4"/>`)],
    ['a text', picture('<text x="1" y="8" font-size="4">Hi</text>')],
    ['a link', picture(`<a href="https://other-place.example/">${RECT}</a>`)],
    ['a switch', picture(`<switch>${RECT}</switch>`)],
    ['a foreign object', picture(`<foreignObject width="4" height="4"></foreignObject>${RECT}`)],
    ['a mask', picture(`<mask id="m"><rect width="4" height="4" fill="#ffffff"/></mask><rect width="4" height="4" fill="#1c7ed6" mask="url(#m)"/>`)],
    ['a filter', picture(`<filter id="f"><feGaussianBlur stdDeviation="1"/></filter><rect width="4" height="4" fill="#1c7ed6" filter="url(#f)"/>`)],
    ['an image inside', picture(`<image href="${PHOTO}" width="4" height="4"/>`)],
    ['a pattern', picture(`<pattern id="p" width="2" height="2" patternUnits="userSpaceOnUse"><rect width="1" height="1" fill="#1c7ed6"/></pattern><rect width="4" height="4" fill="url(#p)"/>`)],
    ['a root that names no view box', picture(RECT, 'width="10" height="10"')],
  ])('holds an image of a picture with %s, and no outline of it: the converter reads the picture’s text nowhere', async (_, own) => {
    const address = svgAddress(own)
    const pdf = await textOf(await withPixels(drawingWith(address)))

    expect(imagesIn(pdf)).toBe(1)
    expect(converterReadAPicture()).toBe(false)
    expect(parsed.some((text) => text.includes(address))).toBe(false)
    expect(pdf).not.toContain('other-place.example')
  })

  it('holds the parts as the room handed them, the mask as the image’s own see-through part, and draws the image where the picture stood, in its own proportions', async () => {
    const asked = buildPdf(drawingWith(notPlain('the parts')))
    await drawnAndPacked(0, { colours: 1234, mask: 567 })
    const pdf = await textOf(await stoodIn.ended(asked))

    expect(pdf).toMatch(/\/Subtype \/Image\n\/Width 234\n\/Height 117\n\/ColorSpace \/DeviceRGB\n\/BitsPerComponent 8\n\/DecodeParms <<\/Predictor 1 \/Colors 3 \/BitsPerComponent 8 \/Columns 234>>\n\/SMask \d+ 0 R\n\/Length 1234\n\/Filter \/FlateDecode/)
    expect(pdf).toMatch(/\/ColorSpace \/DeviceGray\n\/BitsPerComponent 8\n\/DecodeParms <<\/Predictor 1 \/Colors 1 \/BitsPerComponent 8 \/Columns 234>>\n\/Length 567\n\/Filter \/FlateDecode/)
    expect(pdf).toContain(`stream\n${'\0'.repeat(1234)}\nendstream`)
    // The picture is twice as wide as it is high: so is the box that its image fills on the page: the image is
    // drawn as one unit a side, as a browser says the size of a stand-in, under the matrix of its box.
    const [, wide, high] = /\n(\d+\.\d*) 0\.? 0\.? (\d+\.\d*) -?[\d.]+ -?[\d.]+ cm\nq\n1\. 0 0 1\. 0\. 1\. cm\n(?:[^\n]+ cm\n)*\/I0 Do/.exec(pagesThatDrawImages(pdf)[0]) ?? []
    expect(Number(wide) / Number(high)).toBeCloseTo(2, 3)
  })

  it('has no mask for a picture without a see-through pixel', async () => {
    const asked = buildPdf(drawingWith(notPlain('no mask')))
    await drawnAndPacked(0, { colours: 900, mask: null })
    const pdf = await textOf(await stoodIn.ended(asked))
    expect([timesIn(pdf, '/Subtype /Image'), timesIn(pdf, '/SMask')]).toEqual([1, 0])
  })

  it('keeps the order of the drawing: a shape that lies over the picture is drawn after its image, and a second picture has an image of its own', async () => {
    const doc = drawingWith(notPlain('under'), notPlain('over'))
    doc.nodes['picture-2'].position = { ...doc.nodes['picture-1'].position, x: doc.nodes['picture-1'].position.x + 20 }
    const asked = buildPdf(doc)
    await drawnAndPacked(0, { colours: 1111, mask: null })
    await drawnAndPacked(1, { colours: 2222, mask: null })
    const pdf = await textOf(await stoodIn.ended(asked))

    expect(imagesIn(pdf)).toBe(2)
    expect(pdf).toContain('/Length 1111')
    expect(pdf).toContain('/Length 2222')
    const page = pagesThatDrawImages(pdf)[0]
    const [under, over] = [page.indexOf('/I0 Do'), page.indexOf('/I1 Do')]
    expect(under).toBeGreaterThan(0)
    // The second shape's slab is painted between the two images: it lies over the first picture.
    expect(page.slice(under, over)).toMatch(/\n(?:f|f\*|B|B\*)\n/)
  })

  it('holds one image of a picture that stands on two shapes and on a second page', async () => {
    const address = notPlain('twice')
    const doc = drawingWith(address, address)
    doc.layers.push(createLayer('Above', 1))
    doc.nodes['picture-2'].layerId = doc.layers[1].id
    const pdf = await textOf(await withPixels(doc))

    expect(imagesIn(pdf)).toBe(1)
    const pages = pagesThatDrawImages(pdf)
    expect(pages.length).toBeGreaterThan(1)
    expect(pages.map((page) => timesIn(page, '/I0 Do')).reduce((sum, times) => sum + times, 0)).toBeGreaterThan(2)
    expect(picturesAsked()).toEqual([address, address])
  })

  it('leaves out a picture that a room gave up, and the file’s sentence is said', async () => {
    const asked = hearingWhatIsLeftOut(() => buildPdf(drawingWith(notPlain('given up'))))
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    const { made, leftOut: said } = await stoodIn.ended(asked)

    expect(imagesIn(await textOf(made))).toBe(0)
    expect(converterReadAPicture()).toBe(false)
    expect(said).toBe('A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.')
  })
})

describe('a PDF, for a plain picture', () => {
  it('keeps its outlines, as before: the converter reads the picture’s own text, the PDF holds no image, and it is as long as where no frame stands apart', async () => {
    const address = plain('outlines')
    const asked = buildPdf(drawingWith(address))
    await stoodIn.draws(await stoodIn.standsApart(1))
    const pdf = await stoodIn.ended(asked)
    expect(imagesIn(await textOf(pdf))).toBe(0)
    expect(converterReadAPicture()).toBe(true)
    expect(picturesAsked()).toEqual([address])

    const without = standInRooms()
    drawApart(without.lay, without.hold)
    const asBefore = buildPdf(drawingWith(address))
    await without.noneStandsApart()
    expect((await without.ended(asBefore)).size).toBe(pdf.size)
  })
})

describe('a PDF whose converter fails on a drawing', () => {
  /** A picture that the rule calls plain and on which the converter fails: it copies a part that it does not hold. */
  const FAILS = svgAddress(picture('<use href="#missing"/>'))

  it('is made once more with every SVG picture as pixels: the picture that failed it is an image, and so is the plain picture beside it', async () => {
    const beside = plain('beside the one that fails')
    const asked = hearingWhatIsLeftOut(() => buildPdf(drawingWith(FAILS, beside)))
    // The first making: both are plain by the rule, and each is drawn once for the stage.
    await stoodIn.draws(await roomHanded(1))
    await stoodIn.draws(await roomHanded(2))
    // The second: each is packed.
    await stoodIn.drawsPacked(await roomHanded(3), undefined, { colours: 700, mask: null })
    await stoodIn.drawsPacked(await roomHanded(4), undefined, { colours: 800, mask: null })
    const { made, leftOut: said } = await stoodIn.ended(asked)

    const pdf = await textOf(made)
    expect(imagesIn(pdf)).toBe(2)
    expect(pdf).toContain('/Length 700')
    expect(pdf).toContain('/Length 800')
    expect(said).toBe('')
  })

  it('fails with the sentence where no frame stands apart: the second making is handed the same picture', async () => {
    const asked = buildPdf(drawingWith(FAILS)).catch((why: unknown) => why)
    await stoodIn.noneStandsApart()
    expect(await stoodIn.ended(asked)).toMatchObject({ message: 'A picture of the drawing could not be converted for the PDF. Replace it with a PNG of it.', cause: expect.any(Error) })
  })
})

/** A picture of a size of its own whose root names no view box: the rule sends it to pixels. */
const sized = (mark: string): string => svgAddress(`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000"><!-- ${mark} --></svg>`)

/** How many bytes a room packs a picture into: its colours, and its see-through part where it has one. */
type PacksTo = (picture: string, pixels: number) => { colours: number; mask: number | null }

/** Noise in every pixel packs to nothing shorter than it is: three bytes of colour a pixel and one of the see-through part. */
const asNoise = (pixels: number): { colours: number; mask: number } => ({ colours: pixels * 3, mask: pixels })

/**
 * Answers every ask of the rooms as it comes, until `waited` has ended: a room draws each picture at 1,000 by 1,000
 * pixels for the stage, and packs it for the size that it is asked into as many bytes as `packsTo` says.
 */
async function answering<Waited>(waited: Promise<Waited>, packsTo: PacksTo): Promise<Waited> {
  let over = false
  const ends = (): void => {
    over = true
  }
  waited.then(ends, ends)
  let answered = 0
  for (let turn = 0; turn < 40_000 && !over; turn += 1) {
    const asks = picturesAsked()
    if (stoodIn.rooms.length > proven) await stoodIn.standsApart((proven += 1))
    else if (asks.length === answered) await stoodIn.clock.turn()
    else {
      answered = asks.length
      const room = stoodIn.rooms[stoodIn.rooms.length - 1]
      await stoodIn.answers(room, { width: 1000, height: 1000 })
      const { width, height, packed } = room.asks[room.asks.length - 1] as unknown as { width: number; height: number; packed?: true }
      if (packed) {
        const { colours, mask } = packsTo(asks[asks.length - 1], width * height)
        await stoodIn.answers(room, { width, height, colours: new ArrayBuffer(colours), mask: mask === null ? null : new ArrayBuffer(mask) })
      } else await stoodIn.answers(room, { width, height, pixels: new ArrayBuffer(width * height * 4) })
    }
  }
  return waited
}

describe('a PDF that is made once more says of its pictures what is so of the file that it hands on', () => {
  /** A picture that the rule calls plain and on which the converter fails: it copies a part that it does not hold. */
  const FAILS = svgAddress(picture('<use href="#missing"/>'))
  const plains = Array.from({ length: 4 }, (_, at) => plain(`plain ${at}`))
  /** A drawing of so many pictures of noise, four plain pictures and the one that fails the converter, each in a place of 2,100 units. */
  function inLargePlaces(noise: readonly string[]): ArchDocument {
    const doc = drawingWith(...noise, ...plains, FAILS)
    for (const node of Object.values(doc.nodes)) node.size = { ...node.size, width: 2100, depth: 2100 }
    return doc
  }
  const noiseOf = (pictures: number): string[] => Array.from({ length: pictures }, (_, at) => sized(`noise ${at}`))

  it('says nothing where the first making left a picture out past the packed bytes and the second holds all ten: each is drawn down further there', async () => {
    const noise = noiseOf(5)
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(inLargePlaces(noise), { tell: hear }))
    const { made, leftOut: said } = await answering(asked, (text, pixels) => (noise.includes(text) ? asNoise(pixels) : { colours: 3000, mask: null }))

    expect(imagesIn(await textOf(made))).toBe(10)
    expect(said).toBe('')
  }, 240_000)

  it('says once, with its true reason, the one picture that the second making leaves out: the first making left out three', async () => {
    const noise = noiseOf(7)
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(inLargePlaces(noise), { tell: hear }))
    const { made, leftOut: said } = await answering(asked, (text, pixels) => (noise.includes(text) ? asNoise(pixels) : { colours: 3000, mask: null }))

    expect(imagesIn(await textOf(made))).toBe(11)
    expect(said).toBe("A picture of the drawing is left out of this file: the drawing's pictures are too large together for it. Use fewer SVG pictures, or smaller ones.")
  }, 240_000)

  it('says nothing of a picture whose packing a room handed over out of form in the first making and in form in the second', async () => {
    const outOfFormOnce = notPlain('out of form once')
    let packings = 0
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(outOfFormOnce, FAILS), { tell: hear }))
    const { made, leftOut: said } = await answering(asked, (text, pixels) => ({ colours: text === outOfFormOnce && (packings += 1) === 1 ? pixels * 4 : 700, mask: null }))

    expect(imagesIn(await textOf(made))).toBe(2)
    expect(said).toBe('')
  })

  it('tells the export that makes it, and no export that is made beside it', async () => {
    let endsBeside = (): void => undefined
    const beside = hearingWhatIsLeftOut(() => new Promise<void>((ends) => (endsBeside = ends)))
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(notPlain('given up')), { tell: hear }))
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    const { leftOut: saidOfThePdf } = await stoodIn.ended(asked)
    endsBeside()

    expect(saidOfThePdf).toBe('A picture of the drawing is left out of this file: it took too long to draw. Replace it with a PNG of it.')
    expect((await beside).leftOut).toBe('')
  })
})

describe('a PDF, of a picture whose address its converter cannot read for its length', () => {
  /** This engine gives the converter's pattern up on an address of nine million letters; the rows ask the pattern itself, and stand aside on an engine that reads one. */
  const LETTERS = 9_000_000
  const PAST = pastTheConverter(`data:image/jpeg;base64,${'A'.repeat(LETTERS)}`)

  it.runIf(PAST)('takes a plain SVG picture as pixels all the same: its image is in the PDF, the converter reads nothing of it, and nothing is said', async () => {
    const long = plain('a'.repeat((LETTERS / 4) * 3))
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(long), { tell: hear }))
    await drawnAndPacked()
    const { made, leftOut: said } = await stoodIn.ended(asked)

    expect(imagesIn(await textOf(made))).toBe(1)
    expect(converterReadAPicture()).toBe(false)
    expect(said).toBe('')
  })

  it.runIf(PAST)('leaves a plain SVG picture out where no frame stands apart: the converter reads nothing of it, and it is said as too large for a PDF', async () => {
    const long = plain('b'.repeat((LETTERS / 4) * 3))
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(long), { tell: hear }))
    await stoodIn.noneStandsApart()
    const { made, leftOut: said } = await stoodIn.ended(asked)

    expect(imagesIn(await textOf(made))).toBe(0)
    expect(converterReadAPicture()).toBe(false)
    expect(said).toMatch(/^A picture of the drawing is left out of this file: it is too large for a PDF \([\d.]+ MB\)\. Replace it with a smaller copy\.$/)
  })

  it.runIf(PAST)('asks no made text of a plain SVG picture that a room gives up while the PDF is made, and tells of it once: its own table told of the picture, and the gathering passes it over', async () => {
    const long = plain('c'.repeat((LETTERS / 4) * 3))
    const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
    const told: string[] = []
    const asked = buildPdf(drawingWith(long), { tell: (why) => told.push(why) })
    await stoodIn.standsApart(1)
    stoodIn.clock.goesOn(ASK_MS)
    await stoodIn.ended(asked)

    expect(told).toEqual(['too-slow'])
    expect(asks.mock.calls.filter(([text]) => text.startsWith('data:,'))).toEqual([])
  })

  it.runIf(PAST)('writes the address of a picture that is too large for it into no page: no text that the converter is handed is as long as that address', async () => {
    const asked = buildPdf(drawingWith(plain('c'.repeat((LETTERS / 4) * 3))))
    await stoodIn.noneStandsApart()
    await stoodIn.ended(asked)

    expect(Math.max(...parsed.map((text) => text.length))).toBeLessThan(LETTERS)
  })

  /** Photos that no other case made, so that the pattern is asked of each: the black pixel with one byte of its own behind its end. */
  function photosMarked(...marks: number[]): string[] {
    const png = Buffer.from(BLACK_PIXEL.slice(BLACK_PIXEL.indexOf(',') + 1), 'base64')
    return marks.map((mark) => `data:image/png;base64,${Buffer.concat([png, Buffer.from([mark])]).toString('base64')}`)
  }

  it('asks the converter’s pattern of each address in a turn of the page of its own: a message task stands before each asking, so the page stands still for one address at the most', async () => {
    const photos = photosMarked(1, 2, 3)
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
    const ask = CONVERTERS_PATTERN.exec
    vi.spyOn(CONVERTERS_PATTERN, 'exec').mockImplementation(function (this: RegExp, address: string) {
      happened.push('an asking')
      return ask.call(this, address)
    })
    await stoodIn.ended(buildPdf(drawingWith(...photos)))

    expect(happened.join(', ')).toMatch(/a turn, an asking, a turn, an asking, a turn, an asking/)
  })

  it('hears a Cancel between two addresses of that gathering: let go by a task of the page as the pattern is asked of the first of three, the pattern is asked of no second and no PDF is made', async () => {
    const letGo = new AbortController()
    const ask = CONVERTERS_PATTERN.exec
    const asked = vi.spyOn(CONVERTERS_PATTERN, 'exec').mockImplementation(function (this: RegExp, address: string) {
      postedByThePage(() => letGo.abort())
      return ask.call(this, address)
    })

    await expect(stoodIn.ended(buildPdf(drawingWith(...photosMarked(4, 5, 6)), { signal: letGo.signal }))).rejects.toMatchObject({ name: 'AbortError' })
    expect(asked).toHaveBeenCalledTimes(1)
  })

  /** The base64 of a photo of so many letters: the head of a JPEG of 64 by 64 pixels, and letters behind it. */
  function photoBody(letters: number): string {
    const begins = base64Of(jpegHead(64, 64, [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]))
    return `${begins}${'A'.repeat(letters - begins.length)}`
  }

  it.runIf(PAST).each([
    ['capital letters in its head', LETTERS, (body: string) => `DATA:IMAGE/JPEG;BASE64,${body}`],
    ['one more word in its head', LETTERS, (body: string) => `data:image/jpeg;charset=utf-8;base64,${body}`],
    ['a body broken into lines', LETTERS, (body: string) => `data:image/jpeg;base64,${body.replace(/.{76}/g, '$&\n')}`],
    ['capital letters in its head, and more than 8 MB', 12_000_000, (body: string) => `DATA:IMAGE/JPEG;BASE64,${body}`],
  ])('leaves out a photo whose address is written in an unusual way and is too long for the converter, and says that it is too large for a PDF: %s', async (_, letters, written) => {
    const asked = hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(written(photoBody(letters))), { tell: hear }))
    const { made, leftOut: said } = await stoodIn.ended(asked)

    expect(imagesIn(await textOf(made))).toBe(0)
    expect(said).toMatch(/^A picture of the drawing is left out of this file: it is too large for a PDF(?: \([\d.]+ MB\))?\. Replace it with a smaller copy\.$/)
  })

  it.runIf(PAST)('says a photo that is too large for it once, though the PDF is made twice: the second making’s word alone is told on', async () => {
    const photo = `data:image/jpeg;base64,${photoBody(LETTERS)}`
    const told: string[] = []
    const asked = hearingWhatIsLeftOut((hear) =>
      buildPdf(drawingWith(photo, svgAddress(picture('<use href="#missing"/>'))), {
        tell: (why, address) => {
          told.push(why)
          hear(why, address)
        },
      }),
    )
    // The first making: the picture that fails the converter is drawn once for the stage. The second: it is packed.
    await stoodIn.draws(await roomHanded(1))
    await stoodIn.drawsPacked(await roomHanded(2))
    const { made, leftOut: said } = await stoodIn.ended(asked)

    expect(imagesIn(await textOf(made))).toBe(1)
    expect(told).toEqual(['too-large'])
    expect(said).toMatch(/^A picture of the drawing is left out of this file: it is too large for a PDF \([\d.]+ MB\)\. Replace it with a smaller copy\.$/)
  })
})

/** Every PDF of the case draws this number for its stand-ins: the one that a photo of the case holds or is named as, as if a stranger had guessed it. */
function everyPdfDraws(number: number): void {
  vi.spyOn(crypto, 'getRandomValues').mockImplementation((numbers) => {
    new Uint32Array((numbers as Uint32Array).buffer)[0] = number
    return numbers
  })
}

/** The images that the first page of a PDF draws, in the order of the drawing, each with the place of its shape on the page: the first matrix of the shape's own block. */
const drawnOnThePage = (pdf: string): { image: string; at: string }[] =>
  [...pagesThatDrawImages(pdf)[0].matchAll(/\nQ\nq\n([^\n]+ cm)\n(?:[^\n]+\n)*?\/(I\d+) Do/g)].map(([, at, image]) => ({ image, at }))

describe('a PDF, beside a photo of one pixel that a stranger wrote beforehand with the very bytes of a stand-in', () => {
  /** A PNG of one black pixel, 70 bytes: to the byte the stand-in whose number is 255. */
  const WRITTEN_BEFOREHAND = BLACK_PIXEL

  /** What a PDF holds of the photo and of two pictures of the rule beside it. */
  function holds(pdf: string): { images: number; ofOnePixel: number; drawn: string[]; places: number } {
    const drawn = drawnOnThePage(pdf)
    return { images: imagesIn(pdf), ofOnePixel: timesIn(pdf, '/Subtype /Image\n/Width 1\n/Height 1\n'), drawn: drawn.map(({ image }) => image).sort(), places: new Set(drawn.map(({ at }) => at)).size }
  }
  /** The photo's own image of one pixel, and each picture's image drawn once, each in a place of its own. */
  const EACH_ITS_OWN = { images: 3, ofOnePixel: 1, drawn: ['I0', 'I1', 'I2'], places: 3 }

  /** The same photo with its bytes written out, an escape for each: a browser draws it, and a flat drawing writes its address anew in base64. */
  const WRITTEN_OUT = `data:image/png,${[...Buffer.from(WRITTEN_BEFOREHAND.slice(WRITTEN_BEFOREHAND.indexOf(',') + 1), 'base64')].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')}`

  it.each([
    ['in base64', WRITTEN_BEFOREHAND],
    ['written out, as a flat drawing writes it anew', WRITTEN_OUT],
  ])('keeps the photo’s own pixel and draws each picture’s image once and in its own place, the first time and made again: the photo’s number is passed over, the photo %s', async (_, photo) => {
    everyPdfDraws(255)
    const doc = drawingWith(photo, notPlain('first'), notPlain('second'))
    const asked = buildPdf(doc)
    await drawnAndPacked(0, { colours: 1111, mask: null })
    await drawnAndPacked(1, { colours: 2222, mask: null })
    const first = await stoodIn.ended(asked)
    const again = await stoodIn.ended(buildPdf(doc))

    expect(holds(await textOf(first))).toEqual(EACH_ITS_OWN)
    expect(holds(await textOf(again))).toEqual(EACH_ITS_OWN)
  })

  it('keeps the photo’s own pixel whatever number the PDF draws: no draw makes a stand-in of the photo’s bytes', async () => {
    const doc = drawingWith(notPlain('first'), WRITTEN_BEFOREHAND, notPlain('second'))
    const asked = buildPdf(doc)
    await drawnAndPacked(0, { colours: 1111, mask: null })
    await drawnAndPacked(1, { colours: 2222, mask: null })

    expect(holds(await textOf(await stoodIn.ended(asked)))).toEqual(EACH_ITS_OWN)
  })

  it('answers no stand-in of a PDF that is made beside it, though both drew the same number: each holds its own picture’s parts alone', async () => {
    everyPdfDraws(255)
    const [ofTheOne, ofTheOther] = [notPlain('of the one'), notPlain('of the other')]
    const both = Promise.all([buildPdf(drawingWith(ofTheOne)), buildPdf(drawingWith(ofTheOther))])
    const [one, other] = await answering(both, (text) => ({ colours: text === ofTheOne ? 1111 : 2222, mask: null }))

    const [theOne, theOther] = [await textOf(one), await textOf(other)]
    expect([timesIn(theOne, '/Length 1111'), timesIn(theOne, '/Length 2222')]).toEqual([1, 0])
    expect([timesIn(theOther, '/Length 1111'), timesIn(theOther, '/Length 2222')]).toEqual([0, 1])
  })
})

describe('a PDF, of pictures that its library reckons alike: the library names an image by 32 bits of its bytes, the document by its address', () => {
  /** The colours of the photos of one pixel that a PDF holds, in the file's order: the three bytes of each, unpacked. */
  const coloursOfOnePixel = (pdf: string): number[][] =>
    [...pdf.matchAll(/\/Width 1\n\/Height 1\n\/ColorSpace \/DeviceRGB\n[^]*?stream\n([^]*?)\nendstream/g)].map(([, packed]) => [...inflateSync(Buffer.from(packed, 'latin1'))].slice(-3))

  it('holds two photos as two images, each drawn in its own place: the green pixel is in the file', async () => {
    const pdf = await textOf(await stoodIn.ended(buildPdf(drawingWith(BLACK_PIXEL, GREEN_RECKONED_AS_BLACK))))

    expect(coloursOfOnePixel(pdf)).toEqual([
      [0, 0, 0],
      [47, 158, 68],
    ])
    const drawn = drawnOnThePage(pdf)
    expect(drawn.map(({ image }) => image)).toEqual(['I0', 'I1'])
    expect(new Set(drawn.map(({ at }) => at)).size).toBe(2)
  })

  it('holds a photo that the library names as a stand-in of the PDF as itself, and the picture’s image in its own place', async () => {
    everyPdfDraws(NUMBER_OF_THAT_STAND_IN)
    const asked = buildPdf(drawingWith(BLACK_RECKONED_AS_A_STAND_IN, notPlain('beside the photo')))
    await drawnAndPacked(0, { colours: 1111, mask: null })
    const pdf = await textOf(await stoodIn.ended(asked))

    expect(coloursOfOnePixel(pdf)).toEqual([[0, 0, 0]])
    expect(timesIn(pdf, '/Length 1111')).toBe(1)
    const drawn = drawnOnThePage(pdf)
    expect(drawn.map(({ image }) => image)).toEqual(['I0', 'I1'])
    expect(new Set(drawn.map(({ at }) => at)).size).toBe(2)
  })

  it('holds one image of a photo that stands on three shapes and on three pages, and draws it each time', async () => {
    const doc = drawingWith(PHOTO, PHOTO, PHOTO)
    doc.layers.push(createLayer('Above', 1), createLayer('Top', 2))
    doc.nodes['picture-2'].layerId = doc.layers[1].id
    doc.nodes['picture-3'].layerId = doc.layers[2].id
    const pdf = await textOf(await stoodIn.ended(buildPdf(doc)))

    expect(imagesIn(pdf)).toBe(1)
    const pages = pagesThatDrawImages(pdf)
    expect(pages.map((page) => timesIn(page, '/I0 Do'))).toEqual([3, 1, 1, 1])
  })
})
