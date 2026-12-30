import { describe, expect, it } from 'vitest'
import { isFileType, isPicture, typeOfBytes, UNKNOWN_TYPE } from './kinds'

const text = (value: string): Uint8Array => new TextEncoder().encode(value)
const bytes = (...values: number[]): Uint8Array => new Uint8Array(values)

describe('typeOfBytes: a file is told by its first bytes', () => {
  it.each([
    ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0)],
    ['image/jpeg', bytes(0xff, 0xd8, 0xff, 0xe0)],
    ['image/gif', text('GIF89a..')],
    ['image/gif', text('GIF87a..')],
    ['image/webp', text('RIFF1234WEBPVP8 ')],
    ['model/gltf-binary', text('glTF\u0002\u0000\u0000\u0000')],
    ['application/pdf', text('%PDF-1.7\n')],
    ['application/zip', bytes(0x50, 0x4b, 0x03, 0x04, 20, 0)],
    ['font/ttf', bytes(0, 1, 0, 0, 0, 12, 0, 128)],
    ['font/woff', text('wOFF\u0000\u0001\u0000\u0000')],
    ['text/plain', text('Notes of the meeting\n\tone, two\r\n')],
    ['text/plain', bytes(0xef, 0xbb, 0xbf, 0x68, 0x69)],
  ])('%s', (type, head) => {
    expect(typeOfBytes(head)).toBe(type)
  })

  it.each([
    ['an SVG', text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ['an SVG after an XML head and blank lines', text('\n\n  <?xml version="1.0"?><svg/>')],
    ['an HTML page', text('<!doctype html><script>alert(1)</script>')],
    ['bytes of no known mark', bytes(0, 1, 2, 3, 4)],
    ['a RIFF file that is no WebP', bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45)],
    ['a database that begins as a font does', bytes(0, 1, 0, 0, 0x53, 0x74, 0x61, 0x6e)],
    ['a font packed as .woff2', text('wOF2\u0000\u0001\u0000\u0000')],
    ['nothing at all', bytes()],
  ])('%s is of no known type', (_what, head) => {
    expect(typeOfBytes(head)).toBe(UNKNOWN_TYPE)
  })
})

describe('the list of types', () => {
  it('knows its own types and no other', () => {
    expect(isFileType('image/png')).toBe(true)
    expect(isFileType('image/svg+xml')).toBe(false)
    expect(isFileType('text/html')).toBe(false)
    expect(isFileType(undefined)).toBe(false)
  })

  it('calls PNG, JPEG, GIF and WebP pictures', () => {
    expect(['image/png', 'image/jpeg', 'image/gif', 'image/webp'].every((type) => isFileType(type) && isPicture(type))).toBe(true)
    expect(isPicture('application/pdf')).toBe(false)
    expect(isPicture('model/gltf-binary')).toBe(false)
  })
})
