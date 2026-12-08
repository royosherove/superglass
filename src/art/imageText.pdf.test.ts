import { describe, expect, it, vi } from 'vitest'
import { notHeldByAPdfSays, tooLargeForAPdfSays } from './imageText'
import { photoAddress, photoOfBytes, pngHead } from './testing/madePhotos'

const photoOfThreeMegabytes = (): string => photoAddress(photoOfBytes(3 * 1024 * 1024))

describe('pictures of a drawing that are too large for a PDF', () => {
  it('are said, one picture with its own size, with the way out of a photo: a smaller copy, never a PNG of it', () => {
    expect(tooLargeForAPdfSays([photoOfThreeMegabytes()], 'file')).toBe('A picture of the drawing is left out of this file: it is too large for a PDF (3 MB). Replace it with a smaller copy.')
  })

  it('are said without a size where the count reads no picture out of the one address', () => {
    expect(tooLargeForAPdfSays(['data:image/png;base64,AAAA'], 'file')).toBe('A picture of the drawing is left out of this file: it is too large for a PDF. Replace it with a smaller copy.')
  })

  it('are said, one picture with its own size, without reading the picture again: megabytes are handed to the reader of its size once over five sayings, of the file and of the preview', () => {
    const photo = photoAddress(photoOfBytes(2 * 1024 * 1024))
    const handed = vi.spyOn(TextEncoder.prototype, 'encode')
    const said = (['file', 'preview', 'preview', 'preview', 'file'] as const).map((of) => tooLargeForAPdfSays([photo], of))
    const megabytes = handed.mock.calls.filter(([text]) => typeof text === 'string' && text.length > 1_000_000).length
    handed.mockRestore()
    expect(said.map((sentence) => sentence.includes('it is too large for a PDF (2 MB)'))).toEqual([true, true, true, true, true])
    expect(megabytes).toBe(1)
  })

  it('are said by their number where they are several, with what is true of each', () => {
    const photo = photoAddress(pngHead(64, 64))
    expect(tooLargeForAPdfSays([photo, `${photo}AAAA`, 'data:image/png;base64,AAAA'], 'file')).toBe(
      '3 pictures of the drawing are left out of this file: each is too large for a PDF. Replace each with a smaller copy.',
    )
  })

  it('say nothing where no picture is too large', () => {
    expect(tooLargeForAPdfSays([], 'file')).toBe('')
    expect(tooLargeForAPdfSays([], 'preview')).toBe('')
  })

  it('are said with the export window’s preview as pictures that will not be in the PDF: the preview shows them', () => {
    expect(tooLargeForAPdfSays([photoOfThreeMegabytes()], 'preview')).toBe('A picture of the drawing will not be in the PDF: it is too large for a PDF (3 MB). Replace it with a smaller copy.')
    const photo = photoAddress(pngHead(64, 64))
    expect(tooLargeForAPdfSays([photo, `${photo}AAAA`, 'data:image/png;base64,AAAA'], 'preview')).toBe('3 pictures of the drawing will not be in the PDF: each is too large for a PDF. Replace each with a smaller copy.')
  })
})

describe('pictures of a drawing that a PDF cannot hold as they are stored', () => {
  it('are said, one picture, with the way out: a PNG or a JPEG of it', () => {
    expect(notHeldByAPdfSays(1, 'file')).toBe('A picture of the drawing is left out of this file: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.')
  })

  it('are said by their number where they are several, with what is true of each', () => {
    expect(notHeldByAPdfSays(3, 'file')).toBe('3 pictures of the drawing are left out of this file: a PDF cannot hold them as they are stored. Replace each with a PNG or a JPEG of it.')
    expect(notHeldByAPdfSays(1_200, 'file')).toMatch(/^1,200 pictures /)
  })

  it('say nothing where no picture is left out so', () => {
    expect(notHeldByAPdfSays(0, 'file')).toBe('')
    expect(notHeldByAPdfSays(0, 'preview')).toBe('')
  })

  it('are said with the export window’s preview as pictures that will not be in the PDF', () => {
    expect(notHeldByAPdfSays(1, 'preview')).toBe('A picture of the drawing will not be in the PDF: a PDF cannot hold it as it is stored. Replace it with a PNG or a JPEG of it.')
    expect(notHeldByAPdfSays(3, 'preview')).toBe('3 pictures of the drawing will not be in the PDF: a PDF cannot hold them as they are stored. Replace each with a PNG or a JPEG of it.')
  })
})
