// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hearingWhatIsLeftOut } from '../art/drawn'
import { ADDRESS_FORMS, addressIn, shownForm } from '../art/testing/addressForms'
import { avifHead, avifOf, base64Of, blankEveryFour, iconHead, jpegHead, photoAddress, photoOfBytes } from '../art/testing/madePhotos'
import { NOT_WRITTEN_FORMS } from '../art/testing/notWrittenForms'
import { FILE_LIMITS } from '../files/limits'
import { createDocument, createLayer, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { quickestOf } from '../testing/time'
import { shownPicture } from './flat/solid'
import { buildPdf, CONVERTERS_PATTERN, HELD_BY_THE_LIBRARY, LOADED, tellWhatAPdfLeavesOut } from './pdf'

/**
 * What the PDF's converter loads. It reads the text of an SVG picture of the drawing and loads each image that the
 * text names; it is told to load from a data address alone (`drawDiagram` of ./pdf.ts), so an address of another
 * place that stands in a picture's text is asked of nobody. The ways in which a page asks for an address are stood
 * in for: `asked` lists every address that was asked for.
 *
 * And what it reads as an SVG picture. It reads every type that begins "svg" as one, and a head that its own pattern
 * does not read it asks for again and types by the address's last dot; the app tells as an SVG picture, and counts,
 * the type "image/svg+xml" alone. So it is told to load a type that begins "svg" only as "svg+xml", and a head only
 * as it reads one: a text under any other head is left out of the PDF.
 *
 * And what it reads out of a body. It reads a body by its own rule and fails on one that it cannot decode; so it is
 * told to load a body only where every reader reads the same bytes out of it, and the flat drawing writes any other
 * address that a browser draws anew, as the app writes one. So what a PDF holds of a picture is what the whole
 * Chromium drew of it, and no form of an address makes a PDF fail.
 *
 * And what it reads at all. It reads each address by a pattern of its own, which the engine gives up on a long
 * address: so it is told to load an address only where that pattern reads it, and a picture of a shape that is
 * past the pattern stands on no page, and whoever makes the file is told. So no length of an address makes a PDF
 * fail either.
 */

/** Two photos of a few pixels that differ: a PDF keeps each as an image of its own. */
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8Dwn4GBgYGJAQoAHxcCAk+Uzr4AAAAASUVORK5CYII='
const OTHER_PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
/** An address of another place. */
const OUTSIDE = 'https://other-place.example/mark.png'
/** A plain picture: a square and a triangle. */
const PLAIN =
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1000" height="1000" viewBox="0 0 1000 1000"><rect x="100" y="100" width="800" height="800" fill="#1c7ed6"/><path d="M0 0L500 900L1000 0Z" fill="#e8590c"/></svg>'

const picture = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="40" height="40" viewBox="0 0 40 40">${inside}</svg>`
const addressOf = (text: string, type = 'svg+xml'): string => `data:image/${type};base64,${btoa(text)}`
const image = (address: string, by = 'href'): string => `<image ${by}="${address}" width="4" height="4"/>`

/** A drawing of image shapes, one for each address. */
function drawingWith(...addresses: string[]): ArchDocument {
  const doc = createDocument('Pictures')
  addresses.forEach((imageSrc, at) => {
    const shape = createNode({ id: `picture-${at + 1}`, layerId: doc.layers[0].id, kind: 'image', label: 'Mark', imageSrc, x: at * 200, z: 0, size: { width: 120, depth: 80, height: 4 } })
    doc.nodes[shape.id] = shape
  })
  return doc
}

function textOf(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new TextDecoder('latin1').decode(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** How many pictures a PDF keeps as images: its image objects, less those that are the see-through part of another. */
async function imagesIn(pdf: Blob): Promise<number> {
  const text = await textOf(pdf)
  const times = (word: string): number => text.split(word).length - 1
  return times('/Subtype /Image') - times('/SMask')
}

/** How large the PDF of a drawing is whose one picture stands under this address. */
const sizeOf = async (address: string): Promise<number> => (await buildPdf(drawingWith(address))).size
/** How large it is where the converter does not load the picture: the drawing without its picture. */
const sizeWithoutIt = (): Promise<number> => sizeOf(OUTSIDE)
/**
 * No outline of the picture is in the PDF. It is the drawing without its picture, or a few bytes less: where the app
 * itself holds such an address hidden, the flat drawing writes no image for it at all.
 */
async function holdsNoOutline(address: string): Promise<void> {
  const size = await sizeOf(address)
  const without = await sizeWithoutIt()
  expect(size).toBeLessThanOrEqual(without)
  expect(size).toBeGreaterThan(without - 8)
}

let asked: string[]

beforeEach(() => {
  asked = []
  class AskedFor {
    onerror: ((why: unknown) => void) | null = null
    open(_how: string, address: string): void {
      asked.push(address)
    }
    send(): void {
      queueMicrotask(() => this.onerror?.(new Error('nothing answers in a case')))
    }
  }
  vi.stubGlobal('XMLHttpRequest', AskedFor)
  vi.stubGlobal('fetch', (address: unknown) => {
    asked.push(String(address))
    return Promise.reject(new Error('nothing answers in a case'))
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the converter of a PDF, for the images that the text of a picture names', () => {
  it.each([
    ['by href', image(OUTSIDE)],
    ['by xlink:href', image(OUTSIDE, 'xlink:href')],
    ['one picture deeper', image(addressOf(picture(image(OUTSIDE))))],
  ])('asks for no address of another place (%s): the PDF is made, with the photo that the picture carries beside it', async (_, outside) => {
    const pdf = await buildPdf(drawingWith(addressOf(picture(`${image(PHOTO)}${outside}`))))
    expect(asked).toEqual([])
    expect(await imagesIn(pdf)).toBe(1)
  })

  it('loads the pictures of an honest drawing as before: a photo on a shape and a photo inside an SVG picture are in the PDF', async () => {
    const pdf = await buildPdf(drawingWith(PHOTO, addressOf(picture(image(OTHER_PHOTO)))))
    expect(asked).toEqual([])
    expect(await imagesIn(pdf)).toBe(2)
  })

  it.each([
    ['blanks before it', ` \n${OTHER_PHOTO}`, 2],
    ['capital letters in it', OTHER_PHOTO.replace('data:image/png', 'DATA:IMAGE/PNG'), 1],
    ['a tab inside its first word', OTHER_PHOTO.replace('data:', 'da\tta:'), 1],
  ])('takes a data address with blanks before it, and no other form that a browser reads as one (%s): the image of a form that it does not take is left out, and the PDF is made', async (_, form, images) => {
    const pdf = await buildPdf(drawingWith(addressOf(picture(`${image(PHOTO)}${image(form)}`))))
    expect(asked).toEqual([])
    expect(await imagesIn(pdf)).toBe(images)
  })
})

describe('the converter of a PDF, for what it reads as an SVG picture', () => {
  /** The plain picture under the head of an address: in base64 where the head says so, else written out. */
  const plainUnder = (head: string): string => `data:${head}${head.endsWith(';base64,') ? btoa(PLAIN) : encodeURIComponent(PLAIN)}`

  // The converter asks for an address whose head its own pattern does not read: it is handed none, so in every row
  // here no address of a drawing's pictures is asked for while the PDF is made.
  afterEach(() => {
    expect(asked).toEqual([])
  })

  it.each(['image/svg+xml;base64,', 'image/svg+xml,', 'image/svg+xml;charset=utf-8,', 'image/svg+xml;charset=utf-8;base64,'])(
    'reads a picture under the type that the app tells as an SVG picture (%s): its outlines are in the PDF as before',
    async (head) => {
      const pdf = await buildPdf(drawingWith(plainUnder(head)))
      expect(pdf.size).toBeGreaterThan(await sizeWithoutIt())
      expect(await imagesIn(pdf)).toBe(0)
    },
  )

  it.each(['image/SVG+XML;base64,', 'image/svg+XML;base64,', 'image/svg+xml ;base64,', 'image/svg+xml;utf8,'])(
    'keeps the outlines of a picture whose type the app tells as an SVG picture under a head that the app does not write (%s): the flat drawing writes its address as the app writes one, and the PDF is the one of that picture under the app’s own head',
    async (head) => {
      const pdf = await buildPdf(drawingWith(plainUnder(head)))
      expect(pdf.size).toBe(await sizeOf(plainUnder('image/svg+xml;base64,')))
      expect(await imagesIn(pdf)).toBe(0)
    },
  )

  it.each([
    'image/svg;base64,',
    'image/svgz;base64,',
    'image/svg-xml;base64,',
    'image/svg+xml+zz;base64,',
    'image/svg+xmlx;base64,',
    'image/png;x.svg;base64,',
    'image/png;a=b;c=.svg;base64,',
  ])('reads the same text under no other head (%s): the PDF holds no outline of the picture', async (head) => {
    await holdsNoOutline(plainUnder(head))
  })

  it('makes the PDF of a nest of 600 groups typed "image/svg", and it holds no picture', async () => {
    const nest = picture(`${'<g>'.repeat(600)}<rect width="9" height="9"/>${'</g>'.repeat(600)}`)
    await holdsNoOutline(addressOf(nest, 'svg'))
  })

  it.each(['png', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'x-icon', 'tiff', 'x-svg'])('loads a photo under a type that does not begin "svg" (image/%s) as before: it is in the PDF', async (type) => {
    expect(await imagesIn(await buildPdf(drawingWith(PHOTO.replace('image/png', `image/${type}`))))).toBe(1)
  })
})

describe('the converter of a PDF, for a type that begins "svg"', () => {
  it.each(['image/svg', 'image/svgz', 'image/svg+xmlx'])('is told to load no text under a type that begins so and is not an SVG picture’s (%s)', (type) => {
    expect(LOADED.test(`data:${type};base64,${btoa(PLAIN)}`)).toBe(false)
  })

  it('is told to load an SVG picture and a photo', () => {
    expect(LOADED.test(addressOf(PLAIN))).toBe(true)
    expect(LOADED.test(PHOTO)).toBe(true)
  })
})

describe('what a PDF holds of a picture is what the whole Chromium drew of it', () => {
  /** How large the PDF is; nothing where it is not made. */
  const sizeOrNone = (address: string): Promise<number> => sizeOf(address).catch(() => Number.NaN)
  /** A PDF differs by fewer bytes than this where it holds no outline of a picture: its converter was handed no image, or one of which it drew nothing. */
  const NOTHING_DRAWN = 8

  it('holds the outlines of every form of an address that Chromium drew, and no outline of a form that it did not draw: the table of forms', async () => {
    const without = await sizeWithoutIt()
    const against: string[] = []
    for (const form of ADDRESS_FORMS) {
      const size = await sizeOrNone(addressIn(form, PLAIN))
      const held = size - without
      if (form.drawn ? !(held >= NOTHING_DRAWN) : !(Math.abs(held) < NOTHING_DRAWN)) against.push(shownForm(form))
    }
    expect(against).toEqual([])
    expect(asked).toEqual([])
  })

  /** The photo's bytes in base64, without the mark at its end. */
  const LETTERS = PHOTO.slice(PHOTO.indexOf(',') + 1).replace(/=+$/, '')
  /** Base64 of a length that no reader decodes. */
  const UNDECODED = ['AAAAA', 'AA=', `${LETTERS}AA`]
  /** The photo's bytes written out by percent escapes. */
  const WRITTEN_OUT = [...atob(`${LETTERS}=`)].map((byte) => `%${byte.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')

  it.each(['DATA:IMAGE/PNG;BASE64,', 'data:image/png;a=b;c=d;base64,', 'data:image/png;x;base64,', 'data:image/png;base64;base64,'])(
    'holds a photo under a head that a browser reads and the app does not write (%s): the flat drawing writes its address anew',
    async (head) => {
      expect(await imagesIn(await buildPdf(drawingWith(`${head}${LETTERS}=`)))).toBe(1)
    },
  )

  it.each([
    ['on a shape', (broken: string): string => broken],
    ['inside an SVG picture', (broken: string): string => addressOf(picture(image(broken)))],
  ])('holds a photo whose base64 is broken into lines (%s)', async (_, holding) => {
    const lines = LETTERS.replace(/.{20}/g, '$& ')
    expect(await imagesIn(await buildPdf(drawingWith(holding(`data:image/png;base64,${lines}=`))))).toBe(1)
  })

  it.each(UNDECODED)('is made of a drawing with a photo whose base64 no reader decodes (%s), and holds no such photo', async (body) => {
    expect(await imagesIn(await buildPdf(drawingWith(PHOTO, `data:image/png;base64,${body}`)))).toBe(1)
  })

  it.each([
    ['a photo whose base64 no reader decodes', `data:image/png;base64,${LETTERS}AA`],
    ['a photo written out by percent escapes', `data:image/png,${WRITTEN_OUT}`],
    ['an SVG picture written out with a "%" that begins no escape', `data:image/svg+xml,${encodeURIComponent(picture('<rect width="9" height="9"/>')).replace('40', '100%')}`],
    ['an SVG picture written out with an escape that is no UTF-8', `data:image/svg+xml,${encodeURIComponent(picture('<desc>'))}%FF${encodeURIComponent('</desc>')}`],
  ])('is made of a drawing whose SVG picture holds %s, and holds none of it', async (_, inner) => {
    const pdf = await buildPdf(drawingWith(addressOf(picture(`${image(PHOTO)}${image(inner)}`))))
    expect(await imagesIn(pdf)).toBe(1)
    expect(asked).toEqual([])
  })
})

describe('a picture whose address is too long for the converter of a PDF', () => {
  const JPEG = 'data:image/jpeg;base64,'
  /** How a photo of megabytes begins: the first bytes of a JPEG, which say its size (52 letters of base64). */
  const BEGINS = base64Of(jpegHead(64, 64, [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]))
  /** The body of a photo in base64, of this many letters. */
  const bodyOf = (letters: number): string => `${BEGINS}${'A'.repeat(letters - BEGINS.length)}`
  /** The longest address that the count takes of a picture (src/art/imageText.ts): none longer reaches an export. */
  const LONGEST = 25_166_848

  /** True where the converter's pattern reads an address under the app's own head of a JPEG whose body has this many letters. */
  function reads(letters: number): boolean {
    try {
      `${JPEG}${'A'.repeat(letters)}`.match(CONVERTERS_PATTERN)
      return true
    } catch {
      return false
    }
  }

  /** The most letters of a body that the pattern reads on this engine, which is asked: the number is the engine's. Null where it reads the longest address. */
  function mostLettersRead(): number | null {
    if (reads(LONGEST)) return null
    let read = 1_000
    let past = LONGEST
    while (past - read > 1) {
      const middle = Math.floor((read + past) / 2)
      if (reads(middle)) read = middle
      else past = middle
    }
    return read
  }
  const MOST = mostLettersRead()
  /** A length of base64 decodes unless one letter is left over: the nearest such length at or below, and above. */
  const atOrBelow = (letters: number): number => (letters % 4 === 1 ? letters - 1 : letters)
  const above = (letters: number): number => ((letters + 1) % 4 === 1 ? letters + 2 : letters + 1)

  /** The PDF of a drawing of these pictures: how many images it holds, and which of the pictures its maker told as too large, in that order. */
  async function madeOf(...addresses: string[]): Promise<{ images: number; told: number[] }> {
    const told: number[] = []
    const pdf = await buildPdf(drawingWith(...addresses), { tell: (why, address) => why === 'too-large' && told.push(addresses.indexOf(address)) })
    return { images: await imagesIn(pdf), told }
  }

  it('is the pattern of the converter that the app loads, to the letter', () => {
    const converter = readFileSync(createRequire(import.meta.url).resolve('svg2pdf.js/dist/svg2pdf.es.min.js'), 'utf8')
    expect(converter.includes(`=${String(CONVERTERS_PATTERN)}`)).toBe(true)
  })

  it('holds a photo at the last length that the converter’s pattern reads, as before: nothing is told', async () => {
    expect(await madeOf(`${JPEG}${bodyOf(atOrBelow(MOST ?? LONGEST - JPEG.length))}`)).toEqual({ images: 1, told: [] })
  })

  it.runIf(MOST !== null)('is made without the photo that is one letter longer, and its maker is told of that photo', async () => {
    const past = above(MOST as number)
    expect(LOADED.test(`${JPEG}${bodyOf(atOrBelow(MOST as number))}`)).toBe(true)
    expect(LOADED.test(`${JPEG}${bodyOf(past)}`)).toBe(false)
    expect(await madeOf(`${JPEG}${bodyOf(past)}`)).toEqual({ images: 0, told: [0] })
  })

  it.runIf(MOST !== null && MOST < 9_000_000).each([JPEG, 'DATA:IMAGE/JPEG;BASE64,', 'data:image/jpeg;a=b;c=d;base64,'])(
    'is made of a drawing with a photo of 9,000,000 letters under the head %s: it holds the other photo alone, and its maker is told of the long one once, though two shapes show it',
    async (head) => {
      const long = `${head}${bodyOf(9_000_000)}`
      expect(await madeOf(PHOTO, long, long)).toEqual({ images: 1, told: [1] })
      expect(asked).toEqual([])
    },
  )

  it.runIf(MOST !== null && MOST < 9_000_000).each([
    ['its base64 broken into lines of 76', (photo: string): string => photo.replace(/(.{76})/g, '$1\n')],
    ['its base64 broken into lines, under a head of two parameters', (photo: string): string => photo.replace(';base64,', ';a=b;c=d;base64,').replace(/(.{76})/g, '$1\n')],
  ])(
    'is made without a photo of more bytes than a picture may have for which the flat drawing writes no image (%s), and its maker is told of it once: an address of that length is too long for the converter whatever it holds',
    async (_, written) => {
      const large = written(photoAddress(photoOfBytes(FILE_LIMITS.pictureBytes + 1)))
      expect(shownPicture(large, null)).toBeNull()
      const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
      const made = await madeOf(PHOTO, large, large)
      const longTextsAsked = asks.mock.calls.map(([text]) => text).filter((text) => text.length >= large.length)
      vi.restoreAllMocks()

      expect(made).toEqual({ images: 1, told: [1] })
      // One made text, asked once: the plainest address with a body as long as the photo's address, and never that address itself.
      expect(longTextsAsked.map((text) => text === `data:,${'A'.repeat(large.length)}`)).toEqual([true])
    },
  )

  it.runIf(MOST !== null && MOST < 9_000_000)('is told as too large before a PDF is made, as the making tells it, and the making that follows asks the converter’s pattern of that photo no more', async () => {
    const long = `${JPEG}${bodyOf(9_000_004)}`
    const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
    const told: string[] = []
    await tellWhatAPdfLeavesOut(drawingWith(PHOTO, long), {}, (why, address) => address === long && told.push(why))
    const made = await madeOf(PHOTO, long)
    const askedOfIt = asks.mock.calls.filter(([address]) => address === long).length
    vi.restoreAllMocks()

    expect(told).toEqual(['too-large'])
    expect(made).toEqual({ images: 1, told: [1] })
    expect(askedOfIt).toBe(1)
  })

  it('asks the pattern of the plainest address as long as the longest that reaches it within a second: that is how an address which the flat drawing does not write is reckoned', () => {
    const plainest = `data:,${'A'.repeat(LONGEST)}`
    const asked = quickestOf(3, () => {
      try {
        plainest.match(CONVERTERS_PATTERN)
      } catch {
        // The engine gave the pattern up: that is the answer, and it came in time.
      }
    })
    expect(asked).toBeLessThan(1_000)
  })

  it('asks the converter’s pattern once for an address, however many pages of the PDF show it', async () => {
    const photo = `${JPEG}${bodyOf(4_000)}`
    const doc = drawingWith(photo)
    doc.layers.push(createLayer('Upper', 1, 'upper'))
    const above = createNode({ id: 'picture-above', layerId: 'upper', kind: 'image', label: 'Mark', imageSrc: photo, x: 200, z: 0, size: { width: 120, depth: 80, height: 4 } })
    doc.nodes[above.id] = above
    const asks = vi.spyOn(CONVERTERS_PATTERN, 'exec')
    const pages = vi.spyOn(DOMParser.prototype, 'parseFromString')
    const pdf = await buildPdf(doc)
    expect(pages.mock.calls.filter(([text]) => text.includes(photo)).length).toBeGreaterThan(2)
    expect(asks.mock.calls.filter(([address]) => address === photo)).toHaveLength(1)
    expect(await imagesIn(pdf)).toBe(1)
    vi.restoreAllMocks()
  })
})

describe('a picture that a PDF cannot hold as it is stored', () => {
  /** An address with a line break behind the first letters of its body: a browser reads the same picture out of it. */
  function broken(address: string): string {
    const at = address.indexOf(',') + 9
    return `${address.slice(0, at)}\n${address.slice(at)}`
  }

  /** The PDF of the small photo and of this picture beside it: how many images it holds, and what its maker is told of this picture. */
  async function besideThePhoto(address: string): Promise<{ images: number; told: string[] }> {
    const told: string[] = []
    const pdf = await buildPdf(drawingWith(PHOTO, address), { tell: (why, picture) => picture === address && told.push(why) })
    return { images: await imagesIn(pdf), told }
  }

  it.each([
    ['a small photo with letters behind its base64 and a line break in it', 'writes no image', `${broken(OTHER_PHOTO)}#x`],
    ['a small photo with letters behind its base64', 'writes it as it came', `${OTHER_PHOTO}#x`],
    ['an icon file with a line break in its body', 'writes no image', broken(photoAddress(iconHead(), 'image/x-icon'))],
    ['an address of another place with an ampersand', 'writes no image', `${OUTSIDE}?a=1&b=2`],
    ['an address of another place', 'writes it as it came', OUTSIDE],
  ])('is made without %s (the flat drawing %s) and with the photo beside it, and its maker is told once that the picture is not taken', async (_, flat, address) => {
    expect(shownPicture(address, null)).toBe(flat === 'writes no image' ? null : address)
    expect(await besideThePhoto(address)).toEqual({ images: 1, told: ['not-taken'] })
    expect(asked).toEqual([])
  })

  it('is made without an AVIF whose first bytes say no size, with a line break in its body or without, and its export says once that its size cannot be read', async () => {
    const unsized = photoAddress(avifHead(), 'image/avif')
    for (const address of [unsized, broken(unsized)]) {
      // The flat drawing asks for the picture without a hearer, so whoever makes the export hears of it.
      const { made, leftOut } = await hearingWhatIsLeftOut(() => buildPdf(drawingWith(PHOTO, address)))
      expect([await imagesIn(made), leftOut]).toEqual([1, 'A picture of the drawing is left out of this file: its size cannot be read. Save it again in a picture program.'])
    }
    expect(asked).toEqual([])
  })

  /** What a PDF's file says of one picture that it cannot hold as the picture is stored. */
  const NOT_HELD = 'A picture of the drawing is left out of this file: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.'

  it.each(NOT_WRITTEN_FORMS.slice(2))('says %s, for which the flat drawing writes no image, once and in a PDF’s own words, though two shapes show it: the writer of its pages tells nothing of the picture', async (_, address) => {
    const { leftOut } = await hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(PHOTO, address, address), { tell: hear }))
    expect(leftOut).toBe(NOT_HELD)
  })

  it('is made without a photo of more bytes than a picture may have under a head of two parameters, its base64 clean: a drawing’s file brings such a one, the flat drawing writes it as it came, and its maker is told once that the picture is not taken', async () => {
    const large = photoAddress(photoOfBytes(FILE_LIMITS.pictureBytes + 1)).replace(';base64,', ';a=b;c=d;base64,')
    expect(shownPicture(large, null)).toBe(large)
    expect(await besideThePhoto(large)).toEqual({ images: 1, told: ['not-taken'] })
    expect(asked).toEqual([])
  })

  it('tells a photo that the library holds by the library’s own table of first bytes, to the letter, for each kind that the library has a way with', () => {
    // The readable copy that the package ships beside the one that the app loads.
    const library = readFileSync(createRequire(import.meta.url).resolve('jspdf/dist/jspdf.es.js'), 'utf8')
    const from = library.indexOf('var imageFileTypeHeaders = {') + 'var imageFileTypeHeaders = '.length
    const table = runInNewContext(`(${library.slice(from, library.indexOf('};', from) + 1)})`) as Record<string, Array<Array<number | undefined>>>
    const hasAWayWith = (kind: string): boolean => new RegExp(`\\.process${kind.toUpperCase()} = `).test(library)
    const held = Object.fromEntries(Object.entries(table).filter(([kind]) => hasAWayWith(kind)))
    expect(Object.keys(table)).toEqual(['PNG', 'TIFF', 'JPEG', 'JPEG2000', 'GIF87a', 'GIF89a', 'WEBP', 'BMP'])
    expect(HELD_BY_THE_LIBRARY).toEqual(held)
  })

  /** A real icon file: the directory of one picture, and the other photo's PNG as that picture. */
  function iconFile(): Uint8Array {
    const png = Uint8Array.from(atob(OTHER_PHOTO.slice(OTHER_PHOTO.indexOf(',') + 1)), (byte) => byte.charCodeAt(0))
    return Uint8Array.from([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 32, 0, png.length, 0, 0, 0, 22, 0, 0, 0, ...png])
  }

  it.each([
    ['a real icon file', photoAddress(iconFile(), 'image/x-icon')],
    ['an AVIF, by its head', photoAddress(avifOf(640, 480), 'image/avif')],
    ['a TIFF, by its head', photoAddress(Uint8Array.from([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 0]), 'image/tiff')],
    ['a JPEG that begins with a colour profile, by its head', photoAddress(jpegHead(64, 64, [0xff, 0xe2, 0, 4, 0, 0]), 'image/jpeg')],
  ])('is made without %s as the app writes one, a kind that the PDF’s library does not hold: both patterns read the address, and its maker is told once that the picture is not taken', async (_, address) => {
    expect(shownPicture(address, null)).toBe(address)
    expect(LOADED.test(address)).toBe(true)
    expect(await besideThePhoto(address)).toEqual({ images: 1, told: ['not-taken'] })
  })

  /** The first ten bytes of an icon file as base64: fourteen letters, before the two marks that they owe. */
  const TEN_BYTES = base64Of(iconFile().slice(0, 10)).slice(0, 14)

  it.each([
    ['a real icon file with a blank behind every four letters', blankEveryFour(photoAddress(iconFile(), 'image/x-icon'))],
    ['a photo of zeros with a blank behind every four letters', blankEveryFour(photoAddress(new Uint8Array(18)))],
    ['ten bytes of an icon file as fourteen letters, a blank and two marks', `data:image/x-icon;base64,${TEN_BYTES} ==`],
    ['ten bytes of an icon file as fourteen letters, a mark, a blank and a mark', `data:image/x-icon;base64,${TEN_BYTES}= =`],
  ])('is made without %s, which the flat drawing writes as it came: its file says that the picture is left out, and the same is told before a PDF is made', async (_, address) => {
    expect(shownPicture(address, null)).toBe(address)
    const { made, leftOut } = await hearingWhatIsLeftOut((hear) => buildPdf(drawingWith(PHOTO, address), { tell: hear }))
    expect({ images: await imagesIn(made), leftOut }).toEqual({ images: 1, leftOut: NOT_HELD })
    const told: string[] = []
    await tellWhatAPdfLeavesOut(drawingWith(PHOTO, address), {}, (why) => told.push(why))
    expect(told).toEqual(['not-taken'])
  })

  it.each(Object.entries(HELD_BY_THE_LIBRARY).flatMap(([kind, beginnings]) => beginnings.map((beginning, at) => [`${kind}, beginning ${at + 1}`, beginning] as const)))(
    'is told nothing, before a PDF is made, of bytes that begin as a kind of the library’s table (%s) and say no size, with a blank behind every four letters as without one: the first letters are read past the blanks',
    async (_, beginning) => {
      const plain = photoAddress(Uint8Array.from([...beginning.map((byte) => byte ?? 0), ...new Uint8Array(12)]))
      for (const address of [plain, blankEveryFour(plain)]) {
        expect(shownPicture(address, null)).toBe(address)
        const told: string[] = []
        await tellWhatAPdfLeavesOut(drawingWith(address), {}, (why) => told.push(why))
        expect(told).toEqual([])
      }
    },
  )

  it.each([3, 7, 11, 15])('is made without an icon file with %i blanks among the first sixteen characters of its body: its maker is told once that the picture is not taken', async (blanks) => {
    const plain = photoAddress(iconFile(), 'image/x-icon')
    const behindItsFirstLetter = plain.indexOf(',') + 2
    const address = `${plain.slice(0, behindItsFirstLetter)}${' '.repeat(blanks)}${plain.slice(behindItsFirstLetter)}`
    expect(shownPicture(address, null)).toBe(address)
    expect(await besideThePhoto(address)).toEqual({ images: 1, told: ['not-taken'] })
  })

  it.each([
    ['a PNG', OTHER_PHOTO],
    ['a JPEG that begins as "JFIF", by its head', photoAddress(jpegHead(64, 64, [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), 'image/jpeg')],
  ])('holds %s, a kind that the library holds, as before: nothing is told of it', async (_, address) => {
    expect(await besideThePhoto(address)).toEqual({ images: 2, told: [] })
  })

  /** A real BMP of one red pixel: its file header, its 40 bytes of sizes, and the pixel in a row of four bytes. */
  const BMP = Uint8Array.from([0x42, 0x4d, 58, 0, 0, 0, 0, 0, 0, 0, 54, 0, 0, 0, 40, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 24, 0, 0, 0, 0, 0, 4, 0, 0, 0, 0x13, 0x0b, 0, 0, 0x13, 0x0b, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0])

  it.each([
    ['a GIF', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'],
    ['a BMP', photoAddress(BMP, 'image/bmp')],
    ['a WebP', 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='],
  ])('holds %s of real bytes, a kind that the library has a way with: it is an image of the PDF beside the photo, and nothing is told of it', async (_, address) => {
    expect(shownPicture(address, null)).toBe(address)
    expect(await besideThePhoto(address)).toEqual({ images: 2, told: [] })
    expect(asked).toEqual([])
  })

  it('is told before a PDF is made, as the making tells it, of the photos of the open diagram’s image shapes: nothing of a photo that a PDF holds, and nothing of an SVG picture, which the rooms speak for', async () => {
    const pictures = [PHOTO, `${OTHER_PHOTO}#x`, OUTSIDE, broken(OTHER_PHOTO), addressOf(PLAIN)]
    const told: Array<[string, number]> = []
    await tellWhatAPdfLeavesOut(drawingWith(...pictures), {}, (why, address) => told.push([why, pictures.indexOf(address)]))
    expect(told).toEqual([
      ['not-taken', 1],
      ['not-taken', 2],
    ])
    expect(asked).toEqual([])
  })

  it('is told again of the same drawing without a turn of the page and without a reading: what was told is kept by the drawing itself with its shown shapes, so another drawing of the same photos, and other shown shapes, are asked anew', async () => {
    const pictures = [PHOTO, `${OTHER_PHOTO}#x`, OUTSIDE]
    let turns = 0
    const Channel = MessageChannel
    vi.stubGlobal(
      'MessageChannel',
      class extends Channel {
        constructor() {
          super()
          turns += 1
        }
      },
    )
    const reads = vi.spyOn(LOADED, 'exec')
    /** One ask: what is told, by each picture's place in the drawing, the turns of the page that it took and the times that the PDF's pattern read. */
    async function askedOf(doc: ArchDocument, shown: { shownNodeIds?: readonly string[] } = {}): Promise<{ told: Array<[string, number]>; turns: number; reads: number }> {
      turns = 0
      reads.mockClear()
      const told: Array<[string, number]> = []
      await tellWhatAPdfLeavesOut(doc, shown, (why, address) => told.push([why, pictures.indexOf(address)]))
      return { told, turns, reads: reads.mock.calls.length }
    }
    const doc = drawingWith(...pictures)
    const first = await askedOf(doc)
    const again = await askedOf(doc)
    const ofAnother = await askedOf(drawingWith(...pictures))
    const onlyTheSecond = { shownNodeIds: ['picture-2'] }
    const ofOtherShapes = await askedOf(doc, onlyTheSecond)
    const ofThoseAgain = await askedOf(doc, onlyTheSecond)
    vi.restoreAllMocks()

    const BOTH: Array<[string, number]> = [
      ['not-taken', 1],
      ['not-taken', 2],
    ]
    expect(first).toMatchObject({ told: BOTH, turns: 3 })
    expect(first.reads).toBeGreaterThan(0)
    expect(again).toEqual({ told: BOTH, turns: 0, reads: 0 })
    expect(ofAnother).toMatchObject({ told: BOTH, turns: 3 })
    expect(ofOtherShapes).toMatchObject({ told: [['not-taken', 1]], turns: 1 })
    expect(ofThoseAgain).toEqual({ told: [['not-taken', 1]], turns: 0, reads: 0 })
  })

  it('asks the PDF’s pattern nothing of an SVG picture before a PDF is made, and tells nothing of it: the rooms that draw it speak for what a PDF holds of one', async () => {
    const reads = vi.spyOn(LOADED, 'exec')
    const told: string[] = []
    await tellWhatAPdfLeavesOut(drawingWith(addressOf(PLAIN), PHOTO), {}, (why) => told.push(why))
    const asked = [...new Set(reads.mock.calls.map(([address]) => address))]
    vi.restoreAllMocks()
    expect({ told, asked }).toEqual({ told: [], asked: [PHOTO] })
  })

  it('holds a small photo whose base64 is broken into lines, as before: the flat drawing writes it anew, and nothing is told of it', async () => {
    expect(await besideThePhoto(broken(OTHER_PHOTO))).toEqual({ images: 2, told: [] })
  })

  it('holds a small photo whose address has a blank behind every four letters, as before: the flat drawing writes it anew, and nothing is told of it', async () => {
    const address = blankEveryFour(OTHER_PHOTO)
    expect(shownPicture(address, null)).toBe(OTHER_PHOTO)
    expect(await besideThePhoto(address)).toEqual({ images: 2, told: [] })
  })

  it('tells nothing of a figure of parts of which no picture is made: its key is no address, and the shape stands as its base', async () => {
    const doc = drawingWith(PHOTO)
    const figure = createNode({ id: 'figure', layerId: doc.layers[0].id, kind: 'art', label: 'Figure', x: 200, z: 0, size: { width: 120, depth: 80, height: 40 } })
    doc.nodes[figure.id] = { ...figure, parts: { superglass: 'shape/1', parts: [] } }
    const told: string[] = []
    const pdf = await buildPdf(doc, { tell: (why) => told.push(why) })
    expect({ images: await imagesIn(pdf), told }).toEqual({ images: 1, told: [] })
  })
})

describe('a PDF whose converter fails on a picture', () => {
  it('says a sentence (a picture whose `use` names a part that it does not hold), and keeps the first cause', async () => {
    const failure: unknown = await buildPdf(drawingWith(addressOf(picture('<use href="#missing"/>')))).catch((why: unknown) => why)
    expect(failure).toMatchObject({ message: 'A picture of the drawing could not be converted for the PDF. Replace it with a PNG of it.', cause: expect.any(Error) })
  })
})
