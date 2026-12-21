import { describe, expect, it } from 'vitest'
import { MOST_PIXELS_OF_A_SHAPE } from '../art/drawnSize'
import { bmpHead, gifHead, jpegHead, photoAddress, pngHead, webpHead } from '../art/testing/madePhotos'
import { provenAddress, provenByBytes } from './provenPicture'

/** A text as the bytes of a file, written by the numbers of its letters. */
const bytesOf = (...codes: number[]): Uint8Array => Uint8Array.from(codes)
/** "<html><script>" as a page begins. */
const PAGE = bytesOf(60, 104, 116, 109, 108, 62, 60, 115, 99, 114, 105, 112, 116, 62)
/** "<svg onload=" as a drawing with a script begins. */
const DRAWING_WITH_SCRIPT = bytesOf(60, 115, 118, 103, 32, 111, 110, 108, 111, 97, 100, 61)
/** "%PDF-1.7" as a document begins. */
const DOCUMENT = bytesOf(37, 80, 68, 70, 45, 49, 46, 55)
/** A GIF that ends after its name: it says no size. */
const GIF_OF_NO_SIZE = gifHead(64, 64).subarray(0, 6)

const MOST = MOST_PIXELS_OF_A_SHAPE

describe('what the first bytes of a file prove before a picture that fills a seat is drawn', () => {
  it.each([
    ['a PNG', pngHead(64, 32), 'image/png'],
    ['a JPEG', jpegHead(64, 32), 'image/jpeg'],
    ['a GIF', gifHead(64, 32), 'image/gif'],
    ['a WebP', webpHead('VP8X', 64, 32), 'image/webp'],
    ['a PNG of the most pixels', pngHead(4_096, 4_096), 'image/png'],
  ] as const)('%s within the bound proves its kind', (_, bytes, type) => {
    expect(provenByBytes(bytes, MOST)).toEqual({ type })
  })

  it('bytes that say more pixels than are drawn prove nothing to draw', () => {
    expect(provenByBytes(pngHead(60_000, 60_000), MOST)).toEqual({ why: 'too-many-pixels' })
    expect(provenByBytes(pngHead(4_097, 4_096), MOST)).toEqual({ why: 'too-many-pixels' })
  })

  it('a picture of the four kinds that says no size proves nothing to draw', () => {
    expect(provenByBytes(GIF_OF_NO_SIZE, MOST)).toEqual({ why: 'no-size' })
    expect(provenByBytes(pngHead(64, 32).subarray(0, 12), MOST)).toEqual({ why: 'no-size' })
  })

  it.each([
    ['a page', PAGE],
    ['a drawing with a script', DRAWING_WITH_SCRIPT],
    ['a document', DOCUMENT],
    ['a picture of another kind', bmpHead(64, 32)],
    ['nothing', new Uint8Array()],
  ])('the bytes of %s are no picture that fills a seat', (_, bytes) => {
    expect(provenByBytes(bytes, MOST)).toEqual({ why: 'no-picture' })
  })
})

describe('the address that a browser is handed for bytes that an entry keeps inside itself', () => {
  it('is the address as it stands where its bytes are of the kind that it names', () => {
    const png = photoAddress(pngHead(64, 32))
    expect(provenAddress(png, MOST)).toEqual({ address: png })
  })

  it('names the kind that the bytes say where the address names another', () => {
    const lying = photoAddress(pngHead(64, 32), 'image/jpeg')
    expect(provenAddress(lying, MOST)).toEqual({ address: photoAddress(pngHead(64, 32)) })
  })

  it.each([
    ['a page', PAGE, 'no-picture'],
    ['a drawing with a script', DRAWING_WITH_SCRIPT, 'no-picture'],
    ['a document', DOCUMENT, 'no-picture'],
    ['60,000 by 60,000', pngHead(60_000, 60_000), 'too-many-pixels'],
    ['a GIF of no size', GIF_OF_NO_SIZE, 'no-size'],
  ] as const)('is none where an address that names a PNG holds %s', (_, bytes, why) => {
    expect(provenAddress(photoAddress(bytes), MOST)).toEqual({ why })
  })

  it('is none for an address that is not written in base64', () => {
    expect(provenAddress('data:image/png,plain', MOST)).toEqual({ why: 'no-picture' })
    expect(provenAddress('blob:made-up', MOST)).toEqual({ why: 'no-picture' })
  })
})
