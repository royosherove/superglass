import { describe, expect, it } from 'vitest'
import { PNG_ADDRESS } from '../art/testing/madePictures'
import { bytesOfPayload, payloadOf } from './base64'
import { isWholePng } from './wholePng'

const PNG = bytesOfPayload(payloadOf(PNG_ADDRESS)!)
const with32 = (at: number, value: number): Uint8Array => {
  const bytes = PNG.slice()
  new DataView(bytes.buffer).setUint32(at, value)
  return bytes
}
const text = (words: string): Uint8Array => new TextEncoder().encode(words)
const joined = (...parts: Uint8Array[]): Uint8Array => Uint8Array.from(parts.flatMap((part) => [...part]))

describe('a whole PNG', () => {
  it('is one from its first chunk to its last, wherever its bytes lie', () => {
    expect(isWholePng(PNG, 100)).toBe(true)
    expect(isWholePng(joined(text('before'), PNG).subarray(6), 100)).toBe(true)
  })

  it.each([
    ['its first bytes and then a page', joined(PNG.slice(0, 8), text('<!doctype html><p>A page of many words.</p>'))],
    ['its head alone', PNG.slice(0, 33)],
    ['cut before its end', PNG.slice(0, -1)],
    ['followed by something', joined(PNG, text('x'))],
    ['without a picture in it', joined(PNG.slice(0, 33), PNG.slice(-12))],
    ['of no width', with32(16, 0)],
    ['higher than a picture can be', with32(20, 101)],
    ['with a chunk that is longer than the file', with32(33, 0xffffffff)],
    ['empty', new Uint8Array()],
  ])('is none where it is %s', (_, bytes) => expect(isWholePng(bytes, 100)).toBe(false))
})
