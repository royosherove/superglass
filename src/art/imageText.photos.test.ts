import { beforeEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../api/ops'
import { createDocument } from '../model/defaults'
import { isEmbeddedImage } from '../model/validate'
import { boundsBrokenIn, brokenAddress, brokenBySize, brokenBytes, drawnAddress, isSvgAddress, notDrawnSays, notRead, PIXELS_A_PAINT, refusedBound, imageRefused } from './imageText'
import { MOST_PIXELS_OF_A_SHAPE } from './drawnSize'
import { PHOTO_DRAWN_AGAIN } from './paintCount'
import { drawingWith } from './testing/drawingWith'
import { HEAD_LETTERS } from './photoSize'
import { unitsLookedAt } from './testing/lookedAt'
import { HONEST, svgAddress, TOO_MANY } from './testing/madePictures'
import { avifHead, avifOf, base64Of, gifFrameAfter, gifHead, HUGE_PHOTO, iconHead, jpegComment, jpegHead, LARGE_PHOTO, PHOTO_HEADS, photoAddress, pngHead } from './testing/madePhotos'
import { brokenBound } from './textCount'

/**
 * A photo costs what it says: a browser decodes it whole to draw it at any size. So the size that the first
 * bytes of its address say is asked before a browser is handed it, as an SVG picture's text is counted.
 */

vi.mock('./textCount', async (original) => {
  const real = await original<typeof import('./textCount')>()
  return { ...real, brokenBound: vi.fn(real.brokenBound) }
})

const counted = vi.mocked(brokenBound)

beforeEach(() => {
  counted.mockClear()
})

describe('the bound that the photo of an address breaks', () => {
  it.each(PHOTO_HEADS)('is its pixels for %s that says 12,000 by 12,000, and none for one of 10,000 by 10,000', (_, head) => {
    expect(brokenAddress(photoAddress(head(12_000, 12_000)))).toBe('too-many-pixels')
    expect(brokenAddress(photoAddress(head(10_000, 10_000)))).toBeNull()
  })

  it('is none at 120,000,000 pixels and its pixels one row beyond', () => {
    expect(brokenAddress(photoAddress(pngHead(12_000, 10_000)))).toBeNull()
    expect(brokenAddress(photoAddress(pngHead(12_000, 10_001)))).toBe('too-many-pixels')
  })

  it('is told by the bytes, whatever type the address names: a JPEG under the name of a PNG, a PNG under no name of a picture', () => {
    expect(brokenAddress(photoAddress(jpegHead(12_000, 12_000), 'image/png'))).toBe('too-many-pixels')
    expect(brokenAddress(photoAddress(pngHead(12_000, 12_000), 'application/octet-stream'))).toBe('too-many-pixels')
  })

  it('is asked of the address as a browser reads it: blanks before it, capital letters, a break in its body, a "%" for a byte', () => {
    const body = base64Of(pngHead(12_000, 12_000))
    expect(brokenAddress(`  DATA:image/png; BASE64,${body.slice(0, 11)}\n${body.slice(11)}`)).toBe('too-many-pixels')
    expect(brokenAddress(`data:image/png,%89PNG%0D%0A%1A%0A%00%00%00%0DIHDR%00%00%2E%E0%00%00%2E%E0%08%06%00%00%00`)).toBe('too-many-pixels')
  })

  it('is asked behind a broken word "base64" both ways: written out, as the browser that keeps the break reads it, and as base64', () => {
    expect(brokenAddress('data:image/png;ba\tse64,%89PNG%0D%0A%1A%0A%00%00%00%0DIHDR%00%00%2E%E0%00%00%2E%E0%08%06%00%00%00')).toBe('too-many-pixels')
    expect(brokenAddress(`data:image/png;base64\n,${base64Of(pngHead(12_000, 12_000))}`)).toBe('too-many-pixels')
  })

  it('is asked behind a scheme that a browser reads as "data:": a control character before it, a tab among its letters', () => {
    expect(brokenAddress(`\u0001da\tta:image/png;base64,${base64Of(pngHead(12_000, 12_000))}`)).toBe('too-many-pixels')
  })

  it('is none where the bytes tell no size: a head cut short, bytes of no photo, an address that is no data: one', () => {
    expect(brokenAddress(photoAddress(pngHead(12_000, 12_000).subarray(0, 20)))).toBeNull()
    expect(brokenAddress(`data:image/jpeg;base64,${btoa(TOO_MANY)}`)).toBeNull()
    expect(brokenAddress('blob:http://127.0.0.1/5f0c')).toBeNull()
    expect(brokenAddress('data:image/png;base64')).toBeNull()
  })

  it.each(PHOTO_HEADS)('looks at some hundreds of letters of an address of ten megabytes for %s, not at millions', (_, head) => {
    const whole = new Uint8Array(Math.ceil(head(12_000, 12_000).length / 3) * 3)
    whole.set(head(12_000, 12_000))
    const address = `${photoAddress(whole)}${'A'.repeat(13_333_332)}`
    expect(unitsLookedAt(() => expect(brokenAddress(address)).toBe('too-many-pixels'))).toBeLessThan(1_000)
  })

  it('leaves the kept verdicts of SVG pictures where they are: forty photos asked between two asks of one SVG picture, whose text is counted once', () => {
    const picture = svgAddress(`${HONEST}<!-- kept -->`)
    expect(brokenAddress(picture)).toBeNull()
    for (let side = 1; side <= 40; side += 1) expect(brokenAddress(photoAddress(pngHead(12_000 + side, 12_000)))).toBe('too-many-pixels')
    expect(brokenAddress(picture)).toBeNull()
    expect(counted).toHaveBeenCalledTimes(1)
  })
})

describe('pictures of two kinds that are not drawn', () => {
  it.each([
    ['a photo and an SVG picture', ['too-many-pixels', 'too-many'], 'Replace each photo with a smaller copy. Replace each other picture with a PNG of it.', 'it may unpack to more than 120 million pixels'],
    ['an SVG picture and a photo, whichever comes first', ['paints-too-much', 'too-many-pixels'], 'Replace each photo with a smaller copy. Replace each other picture with a PNG of it.', 'it asks a browser for more drawing than 50,000 copies of a shape'],
    ['a photo and a picture whose encoding is not read', ['too-many-pixels', 'encoding'], 'Replace each photo with a smaller copy. Replace each other picture with a PNG of it.', 'it may unpack to more than 120 million pixels'],
    ['an SVG picture and one whose encoding is not read: a PNG comes in for both', ['hidden', 'encoding'], 'Replace each with a PNG of it.', 'it is written in a way that hides what it draws'],
    ['the three kinds together', ['encoding', 'too-many-pixels', 'too-deep'], 'Replace each photo with a smaller copy. Replace each other picture with a PNG of it.', 'it names an encoding that is not read here'],
  ] as const)('are said by their number and the first one’s reason, with what is true of each: %s', (_, bounds, toDo, first) => {
    expect(notDrawnSays(bounds, 'of the drawing')).toBe(`${bounds.length} pictures of the drawing are not drawn. The first: ${first}. ${toDo}`)
  })
})

describe('a photo inside an SVG picture', () => {
  const svg = (inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${inside}</svg>`
  const broken = (inside: string) => brokenBytes(new TextEncoder().encode(svg(inside)))
  /** The address of a photo that says this size in its first bytes: a head alone, which is all that the count reads. */
  const sized = (width: number, height = width, type = 'image/png'): string => photoAddress(pngHead(width, height), type)
  const images = (count: number, address: string): string => `<image href="${address}"/>`.repeat(count)
  /** So many photos of about one size, each a pixel less high than the one before it: each is another photo. */
  const photos = (count: number, width: number, height = width): string => Array.from({ length: count }, (_, at) => images(1, sized(width, height - at))).join('')

  it.each([
    [1, null],
    [2, 'photos-inside'],
    [3, 'photos-inside'],
    [9, 'photos-inside'],
    [27, 'photos-inside'],
  ] as const)('weighs by its pixels, one copy of a shape for every 1,000: %i photos of 6,000 a side', (count, verdict) => {
    expect(PIXELS_A_PAINT).toBe(1_000)
    expect(broken(photos(count, 6_000))).toBe(verdict)
  })

  it.each([
    ['under the type of a PNG', sized(18_000)],
    ['under the type of a JPEG', sized(18_000, 18_000, 'image/jpeg')],
    ['under the type of bytes without a kind', sized(18_000, 18_000, 'application/octet-stream')],
    ['under the type of a font', sized(18_000, 18_000, 'font/woff2')],
    ['under no type at all', sized(18_000).replace('image/png', '')],
    ['under a word without a slash', sized(18_000, 18_000, 'photo')],
  ])('refuses the picture for its photos where the first bytes of one say more pixels than a page draws, whatever its address names: %s', (_, address) => {
    expect(broken(`<image href="${address}"/>`)).toBe('photos-inside')
  })

  it('refuses the picture for a photo by the largest frame that its first bytes say: a file of boxes of 64 a side behind whose header a frame may say 16,384 a side', () => {
    const inBits = (spareBits: number): string => photoAddress(avifOf(64, 64, undefined, [], { coded: { width: 64, height: 64, full: true, spareBits } }), 'image/avif')
    expect(broken(`<image href="${inBits(8)}"/>`)).toBe('photos-inside')
    expect(broken(`<image href="${inBits(0)}"/>`)).toBeNull()
  })

  it.each([
    ['through a step of a filter', `<filter id="f"><feImage href="${sized(18_000)}"/></filter><rect filter="url(#f)"/>`],
    ['by a prefixed address', `<image xlink:href="${sized(18_000)}"/>`],
    ['in the style of a shape', `<rect style="mask:url(${sized(18_000)})"/>`],
    ['in a rule of a style sheet', `<style>.a{background:url(${sized(18_000)})}</style><rect class="a"/>`],
    ['in a rule of a style sheet, under the type of a font', `<style>.a{background:url(${sized(18_000, 18_000, 'font/woff2')})}</style><rect class="a"/>`],
    ['in the list of pictures of a box of HTML', `<foreignObject><img xmlns="http://www.w3.org/1999/xhtml" srcset="${sized(18_000)} 1x"/></foreignObject>`],
    ['in a picture inside the picture', `<image href="${svgAddress(svg(`<image href="${sized(18_000)}"/>`))}"/>`],
  ])('is asked wherever a browser may paint it: %s', (_, inside) => {
    expect(broken(inside)).toBe('photos-inside')
  })

  it('is weighed in a picture inside the picture on the one count: two of 4,500 a side pass there, and a third beside the picture does not', () => {
    const inside = svgAddress(svg(images(2, sized(4_500))))
    expect(broken(`<image href="${inside}"/>`)).toBeNull()
    expect(broken(`<image href="${inside}"/>${images(1, sized(4_500))}`)).toBe('photos-inside')
  })

  it.each([
    ['in an image', `<image href="${photoAddress(Uint8Array.from([1, 2, 3, 4]))}"/>`],
    ['in the style of a shape', `<rect style="mask:url(${photoAddress(Uint8Array.from([1, 2, 3, 4]))})"/>`],
    ['in an image, as plain text without a type', '<image href="data:,x"/>'],
  ])('hides what the picture costs where its bytes say no size and a browser paints a picture of the address or nothing: %s', (_, inside) => {
    expect(broken(inside)).toBe('hidden')
  })

  it.each([
    ['a font that a hand-drawn diagram carries in its style sheet', `<style>@font-face{font-family:hand;src:url(${photoAddress(Uint8Array.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0]), 'font/woff2')}) format("woff2")}</style><text font-family="hand">a</text>`],
    ['a label that says "data:" and a comma', '<g id="Data: sales, 2024" aria-label="The data: Q1, Q2"><rect/></g>'],
    ['a GIF whose bytes end before a frame, by its screen of 1 by 1', `<image href="${photoAddress(gifHead(1, 1), 'image/gif')}"/>`],
    ['ten screenshots of 1,920 by 1,080', photos(10, 1_920, 1_080)],
    ['one photo of a phone, 12 million pixels', images(1, sized(4_000, 3_000, 'image/jpeg'))],
    ['a logo of 64 a side that 300 shapes copy', `<defs><image id="logo" width="64" height="64" href="${sized(64)}"/></defs>${'<use href="#logo"/>'.repeat(300)}`],
    ['four photos of a phone, 48 million pixels together', photos(4, 4_000, 3_000)],
  ])('is taken: %s', (_, inside) => {
    expect(broken(inside)).toBeNull()
  })

  /** A box of HTML inside the picture, as a capture of a page holds it. */
  const html = (inside: string): string => `<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">${inside}</div></foreignObject>`
  /** An address with a blank after its comma: a browser reads through it. */
  const blank = (address: string): string => address.replace(',', ', ')
  /** An address with a blank inside its base64, and one whose base64 is wrapped over lines as an editor writes them. */
  const parted = (address: string): string => `${address.slice(0, 40)} ${address.slice(40)}`
  const wrapped = (address: string): string => `${address.slice(0, 40)}\n      ${address.slice(40)}`

  it.each([
    ['the picture of an image of HTML, a blank after the comma', html(`<img src="${blank(sized(18_000))}"/>`)],
    ['the picture of an image of HTML, a blank inside', html(`<img src="${parted(sized(18_000))}"/>`)],
    ['the picture of an image of HTML, wrapped over lines', html(`<img src="${wrapped(sized(18_000))}"/>`)],
    ['a quoted address of a style sheet, a blank after the comma', `<style>.a{background:url("${blank(sized(18_000))}")}</style>${html('<div class="a"/>')}`],
    ['a quoted address of a style sheet, a blank inside', `<style>.a{background:url('${parted(sized(18_000))}')}</style>${html('<div class="a"/>')}`],
    ['a quoted address of a style, a blank after the comma', html(`<div style="background:url('${blank(sized(18_000))}')"/>`)],
    ['a quoted address of a style, a blank inside', html(`<div style="background:url('${parted(sized(18_000))}')"/>`)],
    ['a quoted address of a style, wrapped over lines', html(`<div style="background:url('${wrapped(sized(18_000))}')"/>`)],
    ['an embedded thing of HTML, a blank after the comma', html(`<object data="${blank(sized(18_000))}"/>`)],
    ['the poster of a film, a blank after the comma', html(`<video poster="${blank(sized(18_000))}"/>`)],
    ['a background of HTML, a blank after the comma', html(`<table><tr><td background="${blank(sized(18_000))}"/></tr></table>`)],
    ['the address that an animation writes, a blank after the comma', `<image><set attributeName="href" to="${blank(sized(18_000))}"/></image>`],
    ['a quoted address of a mask, a blank after the comma', `<rect mask="url('${blank(sized(18_000))}')"/>`],
  ])('is asked through the blanks of its address, as a browser reads through them: %s', (_, inside) => {
    expect(broken(inside)).toBe('photos-inside')
  })

  it('is asked through a blank whatever it says: the picture is refused for its photos with 27 of 6,000 a side, and with one of 60,000 a side', () => {
    expect(broken(html(`<img src="${blank(sized(6_000))}"/>`.repeat(27)))).toBe('photos-inside')
    expect(broken(html(`<img src="${blank(sized(60_000))}"/>`))).toBe('photos-inside')
    const rules = Array.from({ length: 27 }, (_, at) => `.a${at}{background:url("${blank(sized(6_000, 6_000 - at))}")}`).join('')
    expect(broken(`<style>${rules}</style>`)).toBe('photos-inside')
  })

  it('is asked of each address of a list, which a blank ends: two of 4,500 a side pass, and with three the picture is refused for its photos', () => {
    const list = (count: number): string => html(`<img srcset="${Array.from({ length: count }, (_, at) => `${sized(4_500, 4_500 - at)} ${at + 1}x`).join(', ')}"/>`)
    expect(broken(list(2))).toBeNull()
    expect(broken(list(3))).toBe('photos-inside')
  })

  /** Photos of kinds whose first bytes say no size, and bytes that are cut before one. */
  const NO_SIZE: [string, () => string][] = [
    ['an AVIF', () => photoAddress(avifHead(), 'image/avif')],
    ['an icon file', () => photoAddress(iconHead(), 'image/x-icon')],
    ['a JPEG after 4,001 fill bytes', () => photoAddress(jpegHead(60_000, 60_000, new Array<number>(4_001).fill(0xff)), 'image/jpeg')],
  ]
  /** Where a browser paints a picture of an address or nothing, beside an `href` and a style. */
  const PAINTS: [string, (address: string) => string][] = [
    ['the picture of an image of HTML', (address) => html(`<img src="${address}"/>`)],
    ['an image button of HTML', (address) => html(`<input type="image" src="${address}"/>`)],
    ['an embedded thing of HTML, by its source', (address) => html(`<embed src="${address}"/>`)],
    ['an embedded thing of HTML, by its data', (address) => html(`<object data="${address}"/>`)],
    ['a list of pictures of HTML', (address) => html(`<img srcset="${address} 1x"/>`)],
    ['a source of a picture of HTML', (address) => html(`<picture><source srcset="${address}"/><img/></picture>`)],
    ['the poster of a film', (address) => html(`<video poster="${address}"/>`)],
    ['the background of a cell of HTML', (address) => html(`<table><tr><td background="${address}"/></tr></table>`)],
    ['a background in a rule of a style sheet', (address) => `<style>.a{background-image:url(${address})}</style>${html('<div class="a"/>')}`],
    ['what a rule of a style sheet writes before a box', (address) => `<style>.a::before{content:url("${address}")}</style>${html('<div class="a"/>')}`],
    ['the address that an animation writes', (address) => `<image><set attributeName="href" to="${address}"/></image>`],
    ['the values of an animation', (address) => `<image><animate attributeName="href" values="${address}" dur="1s"/></image>`],
    ['a mask', (address) => `<rect mask="url(${address})"/>`],
  ]

  it.each(PAINTS.flatMap(([place, inside]) => NO_SIZE.map(([kind, address]): [string, string, string] => [place, kind, inside(address())])))(
    'hides what the picture costs in %s that holds %s: a browser paints it, and its first bytes say no size',
    (_place, _kind, inside) => {
      expect(broken(inside)).toBe('hidden')
    },
  )

  it('hides what the picture costs where the picture of an image of HTML is a JPEG whose frame stands after a megabyte', () => {
    const comments = Array.from({ length: 17 }, () => jpegComment(65_533)).flat()
    expect(broken(html(`<img src="${photoAddress(jpegHead(60_000, 60_000, comments), 'image/jpeg')}"/>`))).toBe('hidden')
  })

  it.each([
    ['in a quoted address of a style', (address: string) => html(`<div style="background:url('${address}')"/>`)],
    ['in a quoted address of a style sheet', (address: string) => `<style>.a{background:url("${address}")}</style>${html('<div class="a"/>')}`],
  ])('hides what the picture costs where an escape makes a blank inside the base64 of a GIF, which a browser reads through to its frame: %s', (_, inside) => {
    const frame = [0x2c, 0, 0, 0, 0, ...[18_000, 18_000].flatMap((side) => [side & 0xff, side >> 8]), 0]
    const address = photoAddress(Uint8Array.from([...gifHead(1, 1), ...frame]), 'image/gif')
    expect(broken(inside(`${address.slice(0, 38)}\\20 ${address.slice(38)}`))).toBe('hidden')
  })

  it('hides what the picture costs where a style sheet names bytes that begin as a font begins and are a row of boxes, as an AVIF is', () => {
    expect(broken(`<style>.a{background:url(${photoAddress(avifHead(0x10000), 'font/ttf')})}</style>${html('<div class="a"/>')}`)).toBe('hidden')
  })

  it.each([
    ['a font in the WOFF form', [0x77, 0x4f, 0x46, 0x46, 0, 1, 0, 0]],
    ['a TrueType font', [0, 1, 0, 0, 0, 0x0c, 0, 0x80]],
    ['an OpenType font', [0x4f, 0x54, 0x54, 0x4f, 0, 0x0c, 0, 0x80]],
  ])('takes a picture whose style sheet carries %s, told by its first bytes whatever its address names', (_, bytes) => {
    const font = photoAddress(Uint8Array.from(bytes), 'application/octet-stream')
    expect(broken(`<style>@font-face{font-family:hand;src:url("${font}") format("woff"),url(${font})}</style><text font-family="hand">a</text>`)).toBeNull()
  })

  it.each([
    ['the words of a comment in its style sheet', '<style>/* the data: sales, costs */ .a{fill:red}</style><rect class="a"/>'],
    ['a rule of its style sheet for whatever holds an address', '<style>image[href^="data:"], .a{opacity:0.5}</style><rect class="a"/>'],
    ['a photo whose address is wrapped over lines, as an editor writes it', `<image href="${wrapped(sized(1_920, 1_080))}"/>`],
    ['a list of two screenshots for two sizes of a screen', html(`<img srcset="${sized(1_920, 1_080)} 1x, ${sized(3_840, 2_160)} 2x"/>`)],
  ])('is taken as before: %s', (_, inside) => {
    expect(broken(inside)).toBeNull()
  })

  /** A GIF whose screen says 1 by 1 and whose frame of 4,500 a side stands after so many blocks. */
  const framed = (blocks: number): string => photoAddress(gifFrameAfter(blocks, 4_500), 'image/gif')

  it('weighs a GIF by its frame where the frame is larger than the screen says: two of 4,500 a side pass, and a third does not', () => {
    expect(broken(`${images(1, framed(0))}${images(1, framed(1))}`)).toBeNull()
    expect(broken([3_999, 3_998, 3_997].map((blocks) => images(1, framed(blocks))).join(''))).toBe('photos-inside')
  })

  it.each([
    ['in an image', (address: string) => `<image href="${address}"/>`],
    ['in the style of a box', (address: string) => html(`<div style="background:url(${address})"/>`)],
    ['in the picture of an image of HTML', (address: string) => html(`<img src="${address}"/>`)],
    ['in a rule of a style sheet', (address: string) => `<style>.a{background:url(${address})}</style>${html('<div class="a"/>')}`],
    ['27 times in images', (address: string) => images(27, address)],
  ])('hides what the picture costs where the frame of a GIF stands after more blocks than are stepped over: %s', (_, inside) => {
    expect(broken(inside(framed(4_000)))).toBe('hidden')
  })

  /** The address of a GIF whose screen says 1 by 1 and whose frame of 6,000 a side stands behind so many blanks inside its base64. */
  const behindBlanks = (blanks: number): string => {
    const address = photoAddress(gifFrameAfter(0, 6_000), 'image/gif')
    // The 24 letters after the comma hold the screen: the frame stands behind the blanks.
    const at = address.indexOf(',') + 25
    return `${address.slice(0, at)}${' '.repeat(blanks)}${address.slice(at)}`
  }

  it('hides what the picture costs where the frame of a GIF stands behind as many blanks as the head has letters: a browser reads through them to the frame', () => {
    expect(broken(images(1, behindBlanks(HEAD_LETTERS)))).toBe('hidden')
  })

  it('weighs such a GIF by its frame as before where it holds no blank, and where it holds a few: one of 6,000 a side passes, and a second does not', () => {
    expect(broken(images(1, behindBlanks(0)))).toBeNull()
    expect(broken(images(2, behindBlanks(0)))).toBe('photos-inside')
    expect(broken(images(1, behindBlanks(76)))).toBeNull()
    expect(broken(images(2, behindBlanks(76)))).toBe('photos-inside')
  })

  it('leaves a GIF that a shape holds, whose frame stands behind blanks to the bound, to the size that a browser reads out of it', () => {
    expect(brokenAddress(behindBlanks(HEAD_LETTERS))).toBeNull()
  })

  it('leaves a GIF that a shape holds, whose frame stands after more blocks than are stepped over, to the size that a browser reads out of it', () => {
    expect(brokenAddress(framed(4_000))).toBeNull()
    expect(brokenBySize(framed(4_000), { width: 6_000, height: 6_000 })).toBeNull()
    expect(brokenBySize(framed(4_000), { width: 12_000, height: 12_000 })).toBe('too-many-pixels')
  })

  it('takes an animated GIF of forty frames of 1,500 a side as before, weighed by its first frame', () => {
    const frame = [0x21, 0xf9, 4, 0, 2, 0, 0, 0, 0x2c, 0, 0, 0, 0, 0xdc, 0x05, 0xdc, 0x05, 0, 2, 2, 0x4c, 0x01, 0]
    /** The GIF, which plays so many times: each number of times is another photo. */
    const gif = (times: number): string => {
      const plays = [0x21, 0xff, 11, ...Array.from('NETSCAPE2.0', (letter) => letter.charCodeAt(0)), 3, 1, times, 0, 0]
      return photoAddress(Uint8Array.from([...gifHead(1_500, 1_500), ...plays, ...new Array<number[]>(40).fill(frame).flat(), 0x3b]), 'image/gif')
    }
    const gifs = (count: number): string => Array.from({ length: count }, (_, times) => images(1, gif(times))).join('')
    expect(broken(gifs(1))).toBeNull()
    expect(broken(gifs(21))).toBeNull()
    expect(broken(gifs(23))).toBe('photos-inside')
  })

  it('says that the picture paints too much, not that its photos do, where the photos alone are within what a picture may paint', () => {
    expect(broken(`${images(2, sized(4_000))}${'<rect/>'.repeat(20_000)}`)).toBe('paints-too-much')
    expect(broken(`<pattern id="tile">${images(1, sized(1_000))}</pattern>${'<rect fill="url(#tile)"/>'.repeat(120)}`)).toBe('paints-too-much')
  })

  it('says of a picture that is refused for its photos what is true of an SVG picture: where it was to be added, at an open and in an export', () => {
    expect(notRead('“poster.svg”', 'photos-inside')).toBe('“poster.svg” was not read: the photos inside it have more pixels than a page draws. Save a simpler copy of it from a drawing tool, or save it as a PNG.')
    expect(notDrawnSays(['photos-inside'], 'in it')).toBe('1 picture in it is not drawn: the photos inside it have more pixels than a page draws. Replace it with a PNG of it.')
    expect(notDrawnSays(['photos-inside'], 'of the drawing')).toBe('1 picture of the drawing is not drawn: the photos inside it have more pixels than a page draws. Replace it with a PNG of it.')
    expect(notDrawnSays(['photos-inside', 'too-many-pixels'], 'in it')).toBe('2 pictures in it are not drawn. The first: the photos inside it have more pixels than a page draws. Replace each photo with a smaller copy. Replace each other picture with a PNG of it.')
    expect(refusedBound(imageRefused('photos-inside'))).toBe('photos-inside')
  })

  it('refuses five photos of a phone for its photos, 60 million pixels together: more than a page that draws each at its own size holds lightly', () => {
    expect(broken(photos(5, 4_000, 3_000))).toBe('photos-inside')
  })

  it('weighs the photo of a rule of a style sheet once, on the sheet: two of 4,500 a side pass in two rules, and a third does not', () => {
    const rules = (count: number): string => `<style>${Array.from({ length: count }, (_, at) => `.a${at}{background:url(${sized(4_500, 4_500 - at)})}`).join('')}</style>`
    expect(broken(rules(2))).toBeNull()
    expect(broken(rules(3))).toBe('photos-inside')
  })

  /**
   * A browser decodes a photo once and holds it once, however often a picture draws it. So a photo that an
   * `href` names weighs its pixels on the picture, twice where the picture draws it more than once, and each
   * drawing weighs what its element weighs.
   */
  describe('that the picture draws more than once', () => {
    /** One photo of this size a side among the picture's definitions, and each of these copies of it. */
    const copied = (side: number, copies: string[]): string => `<defs><image id="photo" width="${side}" height="${side}" href="${sized(side)}"/></defs>${copies.join('')}`
    const plain = (count: number): string[] => new Array<string>(count).fill('<use href="#photo"/>')
    /** A tile map of 300 tiles of one tileset of 512 a side: each tile a view of its own, which says this of how it is fitted. */
    const tileMap = (fitted = ''): string => copied(512, Array.from({ length: 300 }, (_, at) => `<svg x="${(at % 20) * 32}" y="${Math.floor(at / 20) * 32}" width="32" height="32" viewBox="${(at % 16) * 32} 0 32 32"${fitted}><use href="#photo"/></svg>`))
    /** 49 clones of one bitmap of 1,024 a side, which says this of how it is fitted. */
    const clones = (fitted = ''): string => `<image id="bitmap" width="80" height="80"${fitted} href="${sized(1_024)}"/>${Array.from({ length: 49 }, (_, at) => `<use href="#bitmap" x="${(at % 7) * 90}" y="${Math.floor(at / 7) * 90}"/>`).join('')}`
    /** One photo of 4,900 a side under one address in so many images, each in a box of its own shape, with what each says of itself and holds. */
    const boxes = (count: number, says: string, holds = ''): string => Array.from({ length: count }, (_, at) => `<image href="${sized(4_900)}" width="4900" height="${2_450 - 40 * at}"${says}>${holds}</image>`).join('')

    it('weighs its pixels twice, for a copy as for its address named again: 26 million pixels pass alone, and not with a second drawing', () => {
      expect(PHOTO_DRAWN_AGAIN).toBe(2)
      expect(broken(images(1, sized(5_100)))).toBeNull()
      expect(broken(copied(5_100, plain(1)))).toBe('paints-too-much')
      expect(broken(images(2, sized(5_100)))).toBe('photos-inside')
    })

    it.each([
      ['one photo of 4,000 a side that 2,187 shapes copy', copied(4_000, plain(2_187))],
      ['one photo of 4,000 a side whose address 300 images name', images(300, sized(4_000))],
      ['a tile map of 300 tiles of one tileset of 512 a side', tileMap()],
      ['49 clones of one bitmap of 1,024 a side', clones()],
      ['the tile map where each tile says that its view is fitted whole', tileMap(' preserveAspectRatio="xMidYMid meet"')],
      ['the clones where the bitmap says that it is stretched into its box', clones(' preserveAspectRatio="none"')],
      ['90 copies of one photo of 4,000 a side, each turned and at another size', copied(4_000, Array.from({ length: 90 }, (_, at) => `<use href="#photo" transform="rotate(${at * 4}) scale(${2 ** (1 - at / 9)})"/>`))],
      ['one photo of 2,000 a side in a symbol that 300 shapes copy', `<symbol id="stamp">${images(1, sized(2_000))}</symbol>${'<use href="#stamp"/>'.repeat(300)}`],
    ])('is taken, each drawing after the second weighing what its element weighs: %s', (_, inside) => {
      expect(broken(inside)).toBeNull()
    })

    it('takes the largest picture of copies that a picture may paint, 8,998 copies of a photo of 4,000 a side, and not one copy more', () => {
      expect(broken(copied(4_000, plain(8_998)))).toBeNull()
      expect(broken(copied(4_000, plain(8_999)))).toBe('paints-too-much')
    })

    it('weighs each of a hundred different photos by its own pixels: of 800 a side they are refused for their photos, where one of them named a hundred times is taken', () => {
      expect(broken(photos(100, 800))).toBe('photos-inside')
      expect(broken(images(100, sized(800)))).toBeNull()
      expect(broken(photos(100, 6_000))).toBe('photos-inside')
    })

    it('never takes two photos for one: thirty whose addresses have one length and agree in both ends weigh each by its own pixels', () => {
      const alike = (at: number): string => photoAddress(Uint8Array.from([...pngHead(1_300 + at, 1_300), ...new Uint8Array(60)]))
      expect(alike(0).length).toBe(alike(29).length)
      expect(alike(0).slice(0, 32)).toBe(alike(29).slice(0, 32))
      expect(alike(0).slice(-32)).toBe(alike(29).slice(-32))
      expect(broken(Array.from({ length: 29 }, (_, at) => images(1, alike(at))).join(''))).toBeNull()
      expect(broken(Array.from({ length: 30 }, (_, at) => images(1, alike(at))).join(''))).toBe('photos-inside')
    })

    it('refuses as before a photo of more pixels than a page draws, and one that says no size, whatever copies it', () => {
      expect(broken(copied(18_000, plain(3)))).toBe('photos-inside')
      expect(broken(`<defs><image id="photo" href="${photoAddress(avifHead(), 'image/avif')}"/></defs>${plain(3).join('')}`)).toBe('hidden')
    })

    it('weighs an SVG picture inside the picture at every naming, as before: a browser draws it anew each time, for a copy as for its address named again', () => {
      const inside = svgAddress(svg('<rect/>'.repeat(1_000)))
      const copiedInside = (count: number): string => `<image id="inside" href="${inside}"/>${'<use href="#inside"/>'.repeat(count)}`
      expect(broken(copiedInside(40))).toBeNull()
      expect(broken(copiedInside(60))).toBe('paints-too-much')
      expect(broken(images(40, inside))).toBeNull()
      expect(broken(images(60, inside))).toBe('paints-too-much')
    })

    it.each([
      ['each image says the cut', (count: number): string => boxes(count, ' preserveAspectRatio="xMidYMid slice"')],
      ['an animation writes the cut onto each image', (count: number): string => boxes(count, '', '<set attributeName="preserveAspectRatio" to="xMidYMid slice"/>')],
      ['the word of the cut is written by a reference', (count: number): string => boxes(count, ' preserveAspectRatio="xMidYMid sl&#105;ce"')],
      ['an animation writes the cut, and both its attribute and the word are written by references', (count: number): string => boxes(count, '', '<set attributeName="preserveAspect&#82;atio" to="xMidYMid sl&#105;ce"/>')],
    ])('weighs a photo at every naming, as before, in a picture whose text may say that an image cuts a part of its own out of it: where %s, two namings of a photo of 4,900 a side pass and 10 and 30 are refused for their photos', (_, made) => {
      expect(broken(made(2))).toBeNull()
      expect(broken(made(10))).toBe('photos-inside')
      expect(broken(made(30))).toBe('photos-inside')
    })

    it('takes a text that holds the letters of the cut, or a reference, for one that may say the cut: with a title that holds a reference, or an id of those letters, a third naming is refused that passes without them', () => {
      expect(broken(images(3, sized(4_900)))).toBeNull()
      expect(broken(`<title>Research &amp; design</title>${images(2, sized(4_900))}`)).toBeNull()
      expect(broken(`<title>Research &amp; design</title>${images(3, sized(4_900))}`)).toBe('photos-inside')
      expect(broken(`<g id="slices">${images(3, sized(4_900))}</g>`)).toBe('photos-inside')
    })

    it('weighs a photo in each picture that names it: a picture inside the picture weighs its own namings, on the one sum of photos', () => {
      const inside = (side: number): string => `<image href="${svgAddress(svg(images(1, sized(side))))}"/>`
      expect(broken(`${inside(4_500)}${images(1, sized(4_500))}`)).toBeNull()
      expect(broken(`${inside(5_100)}${images(1, sized(5_100))}`)).toBe('photos-inside')
    })

    it.each([
      ['a pattern that holds the photo', (photo: string) => `<pattern id="tile">${photo}</pattern>`, 'fill="url(#tile)"', 60, 20],
      ['a pattern that copies the photo from elsewhere', (photo: string) => `${photo.replace('<image', '<image id="photo"')}<pattern id="tile"><use href="#photo"/></pattern>`, 'fill="url(#tile)"', 60, 20],
      ['a mask that holds the photo', (photo: string) => `<mask id="tile">${photo}</mask>`, 'mask="url(#tile)"', 60, 20],
      ['a marker that holds the photo', (photo: string) => `<marker id="tile">${photo}</marker>`, 'marker-end="url(#tile)"', 60, 20],
      ['a step of a filter that names the photo', (photo: string) => `<filter id="tile">${photo.replace('<image', '<feImage')}</filter>`, 'filter="url(#tile)"', 3, 2],
    ])('weighs the pixels at each wearing as before: a photo of 1,000 a side that shapes wear through %s is refused under %i of them and taken under %i', (_, worn, wears, refused, taken) => {
      const under = (shapes: number): string => `<defs>${worn(images(1, sized(1_000)))}</defs>${`<path ${wears}/>`.repeat(shapes)}`
      expect(broken(under(refused))).toBe('paints-too-much')
      expect(broken(under(taken))).toBeNull()
    })
  })
})

describe('a photo of more pixels than a page draws', () => {
  it('is not drawn by whoever asks for the address as it may be drawn; one within the bound is', () => {
    expect(drawnAddress(HUGE_PHOTO)).toBeUndefined()
    expect(drawnAddress(LARGE_PHOTO)).toBe(LARGE_PHOTO)
  })

  it('is named among the pictures of a drawing that are not drawn', () => {
    expect(boundsBrokenIn(drawingWith(LARGE_PHOTO, HUGE_PHOTO, svgAddress(TOO_MANY)))).toEqual(['too-many-pixels', 'too-many'])
  })

  it('is named by the bound of whoever draws it: a shape of the stage draws fewer pixels than a page', () => {
    const drawing = drawingWith(LARGE_PHOTO, HUGE_PHOTO, photoAddress(pngHead(4_096, 4_096)), photoAddress(pngHead(4_097, 4_096)))
    expect(boundsBrokenIn(drawing)).toEqual(['too-many-pixels'])
    expect(boundsBrokenIn(drawing, MOST_PIXELS_OF_A_SHAPE)).toEqual(['too-many-pixels', 'too-many-pixels', 'too-many-pixels'])
  })

  it('is said with the figure of the bound that it breaks', () => {
    expect(notDrawnSays(['too-many-pixels'], 'in it', MOST_PIXELS_OF_A_SHAPE)).toBe('1 picture in it is not drawn: it may unpack to more than 16.7 million pixels. Replace it with a smaller copy.')
    expect(notDrawnSays(['too-many-pixels', 'too-many-pixels'], 'in it', MOST_PIXELS_OF_A_SHAPE)).toBe('2 pictures in it are not drawn: each may unpack to more than 16.7 million pixels. Replace each with a smaller copy.')
    expect(notDrawnSays(['too-many', 'too-many-pixels'], 'in it', MOST_PIXELS_OF_A_SHAPE)).toContain('2 pictures in it are not drawn. The first: ')
  })

  it('is said with what to do about it: where a drawing holds it, and where it was to be added', () => {
    expect(notDrawnSays(['too-many-pixels'], 'in it')).toBe('1 picture in it is not drawn: it may unpack to more than 120 million pixels. Replace it with a smaller copy.')
    expect(notDrawnSays(['too-many-pixels', 'too-many-pixels'], 'of the drawing')).toBe('2 pictures of the drawing are not drawn: each may unpack to more than 120 million pixels. Replace each with a smaller copy.')
    expect(notRead('“panorama.png”', 'too-many-pixels')).toBe(
      'That picture is too large to add here (over 120 million pixels), so it was not added. Crop it, or save it smaller, and add it again.',
    )
  })

  it('is a bound that the error of a door carries', () => {
    expect(refusedBound(imageRefused('too-many-pixels'))).toBe('too-many-pixels')
  })
})

describe('the bound that a picture breaks by the size a browser read out of it', () => {
  it('is its pixels for a photo, whatever its bytes said: a kind whose bytes are not read here', () => {
    expect(brokenBySize(LARGE_PHOTO, { width: 12_000, height: 12_000 })).toBe('too-many-pixels')
    expect(brokenBySize('blob:http://127.0.0.1/5f0c', { width: 16_000, height: 8_000 })).toBe('too-many-pixels')
  })

  it('is none for a photo within the bound, and for an SVG picture of any size: it costs what it is drawn at', () => {
    expect(brokenBySize(LARGE_PHOTO, { width: 10_000, height: 10_000 })).toBeNull()
    expect(brokenBySize(svgAddress(HONEST), { width: 20_000, height: 20_000 })).toBeNull()
  })
})


/**
 * A type that begins as an SVG picture's does and is none. A browser draws no picture of such an address, and a
 * program that reads a type more widely than a browser reads an SVG picture's text out of it: so it is no photo,
 * which is asked for its size and for nothing else, and it is handed on to nothing.
 */
describe('an address whose type begins as an SVG picture\'s does and is none', () => {
  const typed = (type: string, text = HONEST): string => `data:${type};base64,${btoa(text)}`
  const LIKE_SVG = 'data:image/svg;base64,'
  const HIDDEN = 'it is written in a way that hides what it draws'

  it.each(['image/svg', 'image/svgz', 'image/svg-xml', 'image/svg+xml+zz', 'image/svg+xmlx', 'IMAGE/SVG', 'image/svg+', 'image/svg;x=y'])(
    '%s: is no SVG picture and is hidden, in base64 and written out',
    (type) => {
      expect(isSvgAddress(typed(type))).toBe(false)
      expect(brokenAddress(typed(type))).toBe('hidden')
      expect(brokenAddress(`data:${type},${encodeURIComponent(HONEST)}`)).toBe('hidden')
    },
  )

  it('reads how the type begins as a browser compares a type: a blank before it and a break inside it do not count', () => {
    expect(brokenAddress(typed(' image/svg'))).toBe('hidden')
    expect(brokenAddress(typed('im\tage/svg'))).toBe('hidden')
  })

  it.each(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/bmp', 'image/x-icon', 'image/x-svg', 'image/sv'])(
    '%s: is a photo as before, asked for the size that its bytes say and for nothing else',
    (type) => {
      expect(brokenAddress(photoAddress(pngHead(8, 8), type))).toBeNull()
      expect(brokenAddress(photoAddress(pngHead(12_000, 12_000), type))).toBe('too-many-pixels')
      expect(brokenAddress(typed(type, TOO_MANY))).toBeNull()
    },
  )

  it('counts an SVG picture of the true type as before, in small and in capital letters', () => {
    expect(brokenAddress(svgAddress(TOO_MANY))).toBe('too-many')
    expect(brokenAddress(svgAddress(HONEST))).toBeNull()
    expect(brokenAddress(typed('image/svg+XML', TOO_MANY))).toBe('too-many')
  })

  it('is handed on to no drawer: the stage and the exports ask for the address as it may be drawn', () => {
    expect(drawnAddress(`${LIKE_SVG}${btoa(HONEST)}`)).toBeUndefined()
  })

  it('is said where a drawing that holds it is opened: a drawing\'s file takes any type of image', () => {
    const address = `${LIKE_SVG}${btoa(HONEST)}`
    expect(isEmbeddedImage(address)).toBe(true)
    expect(notDrawnSays(boundsBrokenIn(drawingWith(address)), 'in it')).toBe(`1 picture in it is not drawn: ${HIDDEN}. Replace it with a PNG of it.`)
  })

  it('is refused by the operation that takes an address, with what to do', () => {
    const add = (): unknown => applyOps(createDocument('Test'), [{ op: 'addShape', kind: 'image', label: 'Picture', image: `${LIKE_SVG}${btoa(HONEST)}` }])
    expect(add).toThrow(`"image" was not read: ${HIDDEN}. Save a simpler copy of it from a drawing tool, or save it as a PNG.`)
  })
})
