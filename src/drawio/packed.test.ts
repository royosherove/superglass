import { afterEach, describe, expect, it, vi } from 'vitest'
import { itByTheClock } from '../testing/time'
import { readDrawio, refusedSays } from './index'
import { DRAWIO_LIMITS } from './limits'
import { arrow, base64Of, box, bytesOf, deflated, drawn, file, holdsOfEveryFixture, opened, packed, page, refused } from './testing/file'

/** A page of two boxes and an arrow, with a label of letters of several bytes, a percent sign and a mark of XML. */
const LABEL = `100% r${String.fromCodePoint(0xe9)}sum${String.fromCodePoint(0xe9)} ${String.fromCodePoint(0x1f600)} &amp; more`
const PAGE = page(box('a', LABEL, 40, 40), box('b', 'Billing', 300, 40), arrow('c', 'a', 'b'))

/** A file of pages that are each in the compressed form. */
const packedFile = async (...pages: string[]): Promise<string> => file(...(await Promise.all(pages.map(packed))))

/** A file of one page whose words are these bytes in base64. */
const fileOfBytes = (bytes: Uint8Array): string => file(base64Of(bytes))

/** What a diagram holds, without its id, which differs from one reading to the next. */
const drawing = ({ doc, counts, leftOut }: Awaited<ReturnType<typeof opened>>) => ({ doc: { ...doc, id: '' }, counts, leftOut })

/** So many bytes of zeros as a raw deflate stream: a few thousand bytes that unpack to a thousand times as many. */
const zeros = (bytes: number): Promise<Uint8Array> => deflated(new Uint8Array(bytes))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a draw.io file whose page is in the compressed form', () => {
  it('opens as the same file in its plain form opens: the same diagram, counts and left out', async () => {
    expect(drawing(await opened(await packedFile(PAGE)))).toEqual(drawing(await opened(file(PAGE))))
    expect((await opened(await packedFile(PAGE))).labels).toEqual([`100% r${String.fromCodePoint(0xe9)}sum${String.fromCodePoint(0xe9)} ${String.fromCodePoint(0x1f600)} & more`, 'Billing'])
  })

  it('opens where line breaks and blanks stand in and around its words, and where its words have no padding', async () => {
    const words = await packed(PAGE)
    const broken = words.replace(/=+$/, '').replace(/(.{20})/g, '$1\n  ')
    expect(drawing(await opened(`<mxfile><diagram id="p" name="Page-1">\n${broken}\n</diagram></mxfile>`))).toEqual(drawing(await opened(file(PAGE))))
  })

  it('reads the first page of a file that mixes packed and plain pages, whichever comes first, and counts the others', async () => {
    const other = page(box('z', 'Zebra', 0, 0))
    const packedFirst = await opened(file(await packed(PAGE), other))
    const plainFirst = await opened(file(PAGE, await packed(other)))
    expect([packedFirst.labels.length, packedFirst.counts.pages, packedFirst.edges.length]).toEqual([2, 2, 1])
    expect(drawing(plainFirst)).toEqual(drawing(packedFirst))
  })

  it('unpacks of a file of 1,000 packed pages the twelve that are read', async () => {
    const unpackings = vi.spyOn(globalThis, 'DecompressionStream')
    const words = await packed(PAGE)
    const answer = await opened(file(...Array.from({ length: 1000 }, () => words)))
    expect([answer.counts.pages, answer.pages.length, answer.labels.length, unpackings.mock.calls.length]).toEqual([1000, DRAWIO_LIMITS.pages, 2, DRAWIO_LIMITS.pages])
  })

  it.each<[what: string, made: () => Promise<string>]>([
    ['a letter that base64 does not have', async () => file((await packed(PAGE)).replace(/^.{12}/, (start) => `${start}${String.fromCodePoint(0x2a)}`))],
    ['a last group of base64 of one letter', async () => file(`${(await packed(PAGE)).slice(0, 40)}A`)],
    ['padding before the last letters', async () => file((await packed(PAGE)).replace(/^(.{8})/, '$1=='))],
    ['a stream that is broken', async () => fileOfBytes((await deflated(bytesOf(encodeURIComponent(PAGE)))).fill(0xff, 4, 24))],
    ['a stream that ends early', async () => fileOfBytes((await deflated(bytesOf(encodeURIComponent(PAGE)))).slice(0, -9))],
    ['bytes after the end of the stream', async () => fileOfBytes(new Uint8Array([...(await deflated(bytesOf(encodeURIComponent(PAGE)))), 1, 2, 3, 4]))],
    ['a text that is no percent-encoding', async () => fileOfBytes(await deflated(bytesOf(encodeURIComponent(PAGE).replace('%3C', '%3'))))],
    ['a percent sign at the end of the text', async () => fileOfBytes(await deflated(bytesOf(`${encodeURIComponent(PAGE)}%3`)))],
    ['a text that is no page', async () => packedFile('<notes><note>Call back</note></notes>')],
    ['a page that ends early', async () => packedFile(PAGE.slice(0, -20))],
    ['something after the page', async () => packedFile(`${PAGE}<more/>`)],
    ['words that a comment parts', async () => file((await packed(PAGE)).replace(/^(.{8})/, '$1<!-- -->'))],
    ['a whole file inside the page: a packed page inside a packed page is not followed', async () => packedFile(await packedFile(PAGE))],
  ])('refuses as damaged %s, and reads nothing of it', async (_what, made) => {
    const answer = await refused(await made())
    expect(answer).toEqual({ kind: 'damaged' })
    expect(refusedSays('plan.drawio', answer, 'opened')).toBe(`${String.fromCodePoint(0x201c)}plan.drawio${String.fromCodePoint(0x201d)} is a draw.io diagram, but the file is damaged or incomplete, so nothing was opened.`)
  })

  it('refuses a page that unpacks to more than a file may have, and says the bound', async () => {
    const answer = await refused(fileOfBytes(await zeros(DRAWIO_LIMITS.unpackedBytes + 1)))
    expect(answer).toEqual({ kind: 'unpacksTooLarge' })
    expect(refusedSays('plan.drawio', answer, 'opened')).toBe(
      `${String.fromCodePoint(0x201c)}plan.drawio${String.fromCodePoint(0x201d)} is saved in draw.io's compressed form and unpacks to over 32 MB, too large to open as a diagram, so nothing was opened.`,
    )
  })

  it('reads a page that unpacks to as many bytes as a file may have', async () => {
    const text = encodeURIComponent(PAGE)
    const words = base64Of(await deflated(bytesOf(`${' '.repeat(DRAWIO_LIMITS.unpackedBytes - text.length)}${text}`)))
    expect((await opened(file(words))).labels.length).toBe(2)
  })

  it('gives a page of zeros up at the bound: what it reads of the stream is the bound and one read more, however much the page would unpack to', async () => {
    const reads: number[] = []
    const Platform = globalThis.DecompressionStream
    vi.stubGlobal(
      'DecompressionStream',
      class extends Platform {
        constructor(format: CompressionFormat) {
          super(format)
          const reader = this.readable.getReader.bind(this.readable)
          this.readable.getReader = (() => {
            const inner = reader()
            const read = inner.read.bind(inner)
            inner.read = async () => {
              const next = await read()
              if (!next.done) reads.push(next.value.length)
              return next
            }
            return inner
          }) as typeof this.readable.getReader
        }
      },
    )
    expect(await refused(fileOfBytes(await zeros(8 * DRAWIO_LIMITS.unpackedBytes)))).toEqual({ kind: 'unpacksTooLarge' })
    const read = reads.reduce((sum, bytes) => sum + bytes, 0)
    expect(read).toBeGreaterThan(DRAWIO_LIMITS.unpackedBytes)
    expect(read - Math.max(...reads)).toBeLessThanOrEqual(DRAWIO_LIMITS.unpackedBytes)
    expect(Math.max(...reads)).toBeLessThanOrEqual(DRAWIO_LIMITS.slice)
  })

  itByTheClock('gives a page of zeros up in a time that does not grow with what it would unpack to', async () => {
    const quickest = async (words: string): Promise<number> => {
      let ms = Number.POSITIVE_INFINITY
      for (let run = 0; run < 3; run++) {
        const began = performance.now()
        await readDrawio(bytesOf(words), 'plan.drawio')
        ms = Math.min(ms, performance.now() - began)
      }
      return ms
    }
    const atTheBound = await quickest(fileOfBytes(await zeros(DRAWIO_LIMITS.unpackedBytes + 1)))
    const farPast = await quickest(fileOfBytes(await zeros(16 * DRAWIO_LIMITS.unpackedBytes)))
    expect(farPast).toBeLessThan(4 * atTheBound)
  })

  it('says so where the platform has no unpacking of the form', async () => {
    vi.stubGlobal('DecompressionStream', undefined)
    // Read apart from the fixtures that the last rows read again: this answer is the platform's and not the file's.
    const answer = await readDrawio(bytesOf(await packedFile(PAGE)), 'plan.drawio')
    expect(answer).toEqual({ refused: { kind: 'noUnpacking' } })
    expect(refusedSays('plan.drawio', { kind: 'noUnpacking' }, 'opened')).toBe(
      `${String.fromCodePoint(0x201c)}plan.drawio${String.fromCodePoint(0x201d)} is saved in draw.io's compressed form, which this browser cannot unpack, so nothing was opened.`,
    )
  })

  it('reads a plain file as before, and never asks the platform to unpack one', async () => {
    const unpackings = vi.spyOn(globalThis, 'DecompressionStream')
    expect((await opened(drawn(box('a', 'Alpha', 0, 0)))).labels).toEqual(['Alpha'])
    expect(unpackings).not.toHaveBeenCalled()
  })

  holdsOfEveryFixture()
})
