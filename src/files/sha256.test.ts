import { describe, expect, it } from 'vitest'
import { isHash, sha256 } from './sha256'

const text = (value: string): Uint8Array => new TextEncoder().encode(value)

describe('sha256: the standard test vectors', () => {
  it('hashes the empty text', () => {
    expect(sha256(new Uint8Array())).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  })

  it('hashes "abc"', () => {
    expect(sha256(text('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('hashes a message of two blocks', () => {
    expect(sha256(text('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1')
  })

  it('hashes a million "a"', () => {
    expect(sha256(new Uint8Array(1_000_000).fill(0x61))).toBe('cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0')
  })
})

describe('isHash', () => {
  it('takes 64 hex characters in small letters and nothing else', () => {
    const hash = sha256(text('abc'))
    expect(isHash(hash)).toBe(true)
    expect(isHash(hash.slice(1))).toBe(false)
    expect(isHash(hash.toUpperCase())).toBe(false)
    expect(isHash(`../${hash.slice(3)}`)).toBe(false)
    expect(isHash(7)).toBe(false)
  })
})
