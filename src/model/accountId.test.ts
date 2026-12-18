import { describe, expect, it } from 'vitest'
import { ACCOUNT_ID_MAX_LENGTH, accountIdOf, accountZoneConcepts, isAccountId, isAccountZone } from './accountId'
import { createNode } from './defaults'

const made = (...codes: number[]): string => String.fromCodePoint(...codes)

describe('an account zone', () => {
  it('is a shape whose concept is the account zone, or runs as it', () => {
    expect(isAccountZone({ concept: 'cloud-account' })).toBe(true)
    expect(isAccountZone({ concept: 'aws-account' })).toBe(true)
    expect(isAccountZone(createNode({ concept: 'aws-account', layerId: 'l1' }))).toBe(true)
  })

  it.each([undefined, '', 'boundary', 'sandbox', 'service', 'aws-organizations', 'no-such-concept', '__proto__', 'constructor'])('is no shape of the concept %s', (concept) => {
    expect(isAccountZone({ concept })).toBe(false)
  })

  it('is made by the shipped concepts that the model names, the plain one first', () => {
    const concepts = accountZoneConcepts()
    expect(concepts[0]).toBe('cloud-account')
    expect(concepts).toContain('aws-account')
    for (const concept of concepts) expect(isAccountZone({ concept })).toBe(true)
  })
})

describe('the account id of an account zone', () => {
  it('is any text on one line: 12 digits, digits that begin with 0, a name, an id with hyphens', () => {
    for (const id of ['123456789012', '001234', 'my-project-42', '9f1c2d3e-0000-4a5b-8c6d-7e8f9a0b1c2d', 'x'.repeat(ACCOUNT_ID_MAX_LENGTH)]) {
      expect(accountIdOf(id)).toBe(id)
      expect(isAccountId(id)).toBe(true)
    }
  })

  it('is kept on one line with no space around it, however long: a break becomes a blank, a control and a mark of direction go', () => {
    expect(accountIdOf('  123456789012 ')).toBe('123456789012')
    expect(accountIdOf(`1234${made(0x0d, 0x0a)}5678`)).toBe('1234 5678')
    expect(accountIdOf(`1234${made(0x09)}5678`)).toBe('1234 5678')
    expect(accountIdOf(`1234${made(0x2028)}5678`)).toBe('1234 5678')
    expect(accountIdOf(`${made(0x1b)}[31m1234${made(0x07)}`)).toBe('[31m1234')
    expect(accountIdOf(`12${made(0x202e)}34${made(0x200f)}`)).toBe('1234')
    expect(accountIdOf('x'.repeat(100))).toBe('x'.repeat(100))
  })

  it.each([
    ['an empty text', []],
    ['blanks', [0x20, 0x20]],
    ['a line break and a tab', [0x0a, 0x09]],
    ['a no-width space', [0x200b]],
    ['a byte-order mark', [0xfeff]],
    ['a mark of direction', [0x202e]],
    ['a tag', [0xe0061]],
    ['several of them with blanks between', [0x200b, 0x20, 0x2060, 0x00a0, 0x200d]],
  ])('a text that shows nothing is no id: %s', (_what, codes) => {
    expect(accountIdOf(made(...codes))).toBeUndefined()
    expect(isAccountId(made(...codes))).toBe(false)
  })

  it('is 40 characters at the most, and nothing but a text that is kept as it is written', () => {
    expect(ACCOUNT_ID_MAX_LENGTH).toBe(40)
    expect(isAccountId('x'.repeat(41))).toBe(false)
    for (const other of [123456789012, null, undefined, true, ['1'], { id: '1' }, ' 1', '1 ', `1${made(0x0a)}2`, `1${made(0x202e)}2`]) expect(isAccountId(other)).toBe(false)
  })

  it('is kept the same when it is kept a second time', () => {
    const UNITS = [0x31, 0x32, 0x20, 0x09, 0x0a, 0x0d, 0x00, 0x1b, 0x7f, 0x85, 0xad, 0x200b, 0x200d, 0x200e, 0x202e, 0x2028, 0x2060, 0xfeff, 0xd83d, 0xde00, 0xdb40, 0xdc41, 0xdc7f, 0x3c]
    let state = 7
    const next = (below: number): number => {
      state = (Math.imul(state, 1103515245) + 12345) >>> 0
      return (state >>> 8) % below
    }
    for (let round = 0; round < 2_000; round++) {
      const written = String.fromCharCode(...Array.from({ length: next(41) }, () => UNITS[next(UNITS.length)]))
      const kept = accountIdOf(written)
      if (kept !== undefined) expect(accountIdOf(kept)).toBe(kept)
    }
  })
})
