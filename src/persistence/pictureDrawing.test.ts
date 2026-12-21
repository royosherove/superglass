import { beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingOf } from '../drawio'
import { DRAWIO_LIMITS } from '../drawio/limits'
import { carrier, carrying, FILE_VALUE } from '../drawio/testing/carrier'
import { ENCODED_PICTURES } from '../drawio/testing/encodedPictures'
import { arrow, box, bytesOf, drawn, read } from '../drawio/testing/file'
import { TELL_BYTES, tell } from '../drop/tell'
import { createDocument } from '../model/defaults'
import { serializeDocument } from '../model/validate'
import { importsOf } from '../testing/imports'
import { drawingFileOf, drawingNameOf } from './pictureDrawing'

/**
 * The draw.io file that an SVG picture carries, as the door of files asks for it: counted by how often the picture
 * is read and how often a drawing is taken out.
 */

vi.mock('../drawio', async (original) => {
  const real = await original<typeof import('../drawio')>()
  return { ...real, drawingOf: vi.fn(real.drawingOf) }
})

const PLAN = drawn(box('a', 'Orders', 40, 40), box('b', 'Billing', 300, 40), arrow('c', 'a', 'b'))

/** A picture as a file, with the count of its whole readings. */
function pictureFile(parts: BlobPart[], name = 'plan.drawio.svg') {
  const file = new File(parts, name, { type: 'image/svg+xml' })
  return { file, readings: vi.spyOn(file, 'arrayBuffer') }
}

const bytesIn = async (file: File): Promise<Uint8Array> => new Uint8Array(await file.arrayBuffer())

beforeEach(() => void vi.mocked(drawingOf).mockClear())

describe('the draw.io file that an SVG picture carries', () => {
  it('is answered byte for byte, after one reading of the picture and one taking out', async () => {
    const { file, readings } = pictureFile([carrying(PLAN)])
    const drawing = await drawingFileOf(file)
    expect(drawing && (await bytesIn(drawing))).toEqual(bytesOf(PLAN))
    expect([readings.mock.calls.length, vi.mocked(drawingOf).mock.calls.length]).toEqual([1, 1])
  })

  it('is none of a picture of one byte more than is asked: the picture is not read and nothing is taken out', async () => {
    const picture = carrying(PLAN)
    const { file, readings } = pictureFile([picture, new Uint8Array(DRAWIO_LIMITS.pictureBytes + 1 - picture.length)])
    expect(file.size).toBe(DRAWIO_LIMITS.pictureBytes + 1)
    expect(await drawingFileOf(file)).toBeNull()
    expect([readings.mock.calls.length, vi.mocked(drawingOf).mock.calls.length]).toEqual([0, 0])
  })

  it.each([
    ['a value that is not read', carrier(`${FILE_VALUE}<`)],
    ['a tag that does not close', carrier(FILE_VALUE).replace('><rect', ' <rect')],
    ['no SVG at all', 'Three boxes and two arrows.'],
  ])('is none where no drawing is taken out, after one taking out: %s', async (_, picture) => {
    expect(await drawingFileOf(pictureFile([picture]).file)).toBeNull()
    expect(vi.mocked(drawingOf)).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a text', 'Three boxes and two arrows.'],
    ['a diagram of the app', serializeDocument(createDocument('Budget'))],
    ['an SVG picture', carrier('')],
    ['a picture that carries a drawing again', carrying(PLAN)],
  ])('is none where what comes out is no draw.io file to the teller, and nothing is taken out a second time: %s', async (_, inside) => {
    expect(await drawingFileOf(pictureFile([carrying(inside)]).file)).toBeNull()
    expect(vi.mocked(drawingOf)).toHaveBeenCalledTimes(1)
  })

  it('is a copy as long as the drawing: it does not hold the longer buffer that the drawing was taken out into', async () => {
    const wide = drawn(box('a', '&'.repeat(4000), 40, 40))
    const drawing = await drawingFileOf(pictureFile([carrying(wide)]).file)
    const [{ value: out }] = vi.mocked(drawingOf).mock.results
    const view = 'bytes' in out ? out.bytes : new Uint8Array()
    expect(view.buffer.byteLength).toBeGreaterThan(2 * view.length)
    expect(drawing?.size).toBe(view.length)
    expect(drawing && (await bytesIn(drawing))).toEqual(bytesOf(wide))
  })

  it('is none of a picture that cannot be read: nothing is thrown', async () => {
    const { file, readings } = pictureFile([carrying(PLAN)])
    readings.mockRejectedValueOnce(new Error('The file is gone.'))
    expect(await drawingFileOf(file)).toBeNull()
  })

  it.each([
    ['plan.drawio.svg', 'plan.drawio', 'plan'],
    ['Plan.DRAWIO.SVG', 'Plan.DRAWIO', 'Plan'],
    ['sketch.dio.svg', 'sketch.dio', 'sketch'],
    ['budget.svg', 'budget.drawio', 'budget'],
    ['budget.v2.svg', 'budget.v2.drawio', 'budget.v2'],
    ['budget', 'budget.drawio', 'budget'],
  ])('of a picture named %s is handed to the reader as %s, which names the diagram %s', async (picture, handed, diagram) => {
    expect(drawingNameOf(picture)).toBe(handed)
    const drawing = await drawingFileOf(pictureFile([carrying(PLAN)], picture).file)
    expect(drawing?.name).toBe(handed)
    const opened = await read(PLAN, handed)
    expect('refused' in opened ? null : opened.pages[0].doc.name).toBe(diagram)
  })

  it('loads the reader of draw.io files when it is asked, and nothing of it before', () => {
    const reader = importsOf('src/persistence/pictureDrawing.ts').filter(({ from }) => from.startsWith('../drawio'))
    expect(reader).toEqual([{ from: '../drawio', runs: true, takes: '' }])
  })

  it.each(ENCODED_PICTURES)('of a picture that %s: the teller says a picture with a drawing, and the door answers the drawing, only where it is written in UTF-8', async (_, picture, carries) => {
    const told = tell(picture.subarray(0, TELL_BYTES), picture.length, 'plan.svg')
    expect(told === 'svg-drawio').toBe(carries)
    const { file } = pictureFile([picture.slice()])
    const drawing = await drawingFileOf(file)
    expect(drawing === null ? null : drawing.name).toBe(carries ? 'plan.drawio' : null)
    // Nothing is taken out of a picture that is not written so: the door hands on no byte of it.
    expect(vi.mocked(drawingOf).mock.results.map(({ value }) => 'bytes' in value)).toEqual([carries])
  })
})
