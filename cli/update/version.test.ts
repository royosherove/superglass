import { describe, expect, it } from 'vitest'
import { MOST_VERSION_LETTERS, newerThan, readVersion, writeVersion } from './version'

describe('readVersion: a version, read strictly', () => {
  it.each([
    ['0.3.0', { major: 0, minor: 3, patch: 0, pre: [] }],
    ['10.20.30', { major: 10, minor: 20, patch: 30, pre: [] }],
    ['0.4.0-beta.1', { major: 0, minor: 4, patch: 0, pre: ['beta', '1'] }],
    ['1.0.0-rc-1.0.x-y', { major: 1, minor: 0, patch: 0, pre: ['rc-1', '0', 'x-y'] }],
    ['1.0.0-0a', { major: 1, minor: 0, patch: 0, pre: ['0a'] }],
  ])('reads %s', (text, version) => {
    expect(readVersion(text)).toEqual(version)
  })

  it.each([
    ['0.3.0+build', '0.3.0'],
    ['0.3.0+build.7-x', '0.3.0'],
    ['0.4.0-beta.1+exp.sha.5114f85', '0.4.0-beta.1'],
  ])('drops the build part of %s', (text, written) => {
    expect(writeVersion(readVersion(text)!)).toBe(written)
  })

  it.each([
    ['a v before it', 'v1.2.3'],
    ['two numbers', '1.2'],
    ['four numbers', '1.2.3.4'],
    ['a leading zero', '01.2.3'],
    ['a leading zero in the last number', '1.2.03'],
    ['a leading zero in a pre-release word of digits', '1.2.3-beta.01'],
    ['a blank before it', ' 1.2.3'],
    ['a blank after it', '1.2.3 '],
    ['a line break after it', '1.2.3\n'],
    ['a line break before it', '\n1.2.3'],
    ['a mark that is not seen (U+200B)', '1.2.3\u200b'],
    ['a byte order mark before it (U+FEFF)', '\ufeff1.2.3'],
    ['digits of another alphabet (U+0661)', '\u0661.2.3'],
    ['wide digits (U+FF11)', '\uff11.2.3'],
    ['a number too large to be held exactly', '9007199254740992.0.0'],
    ['a number of very many digits', `${'9'.repeat(40)}.0.0`],
    ['a negative number', '-1.2.3'],
    ['an empty pre-release part', '1.2.3-'],
    ['an empty pre-release word', '1.2.3-beta..1'],
    ['an empty build part', '1.2.3+'],
    ['a pre-release word with another mark', '1.2.3-beta_1'],
    ['a range', '^1.2.3'],
    ['a tag', 'latest'],
    ['an empty text', ''],
    ['a second version after it', '1.2.3 1.2.4'],
  ])('takes no version from %s', (_what, text) => {
    expect(readVersion(text)).toBeNull()
  })

  it.each([
    ['a number', 1],
    ['null', null],
    ['nothing', undefined],
    ['a list', ['1.2.3']],
    ['an object', { version: '1.2.3' }],
    ['a text held in an object', Object('1.2.3')],
  ])('takes no version from %s', (_what, value) => {
    expect(readVersion(value)).toBeNull()
  })

  it('holds the largest number that is exact', () => {
    expect(readVersion('9007199254740991.0.0')?.major).toBe(Number.MAX_SAFE_INTEGER)
  })

  it(`reads ${MOST_VERSION_LETTERS} letters and no more`, () => {
    const longest = `1.2.3-${'a'.repeat(MOST_VERSION_LETTERS - 6)}`
    expect(longest).toHaveLength(MOST_VERSION_LETTERS)
    expect(readVersion(longest)).not.toBeNull()
    expect(readVersion(`${longest}a`)).toBeNull()
  })

  it('refuses by its length a text of 100,000 letters that is a version in every other way', () => {
    expect(readVersion(`1.2.3-${'a'.repeat(100_000)}`)).toBeNull()
  })
})

describe('writeVersion: a version written anew', () => {
  it.each(['0.3.0', '0.4.0-beta.1', '1.0.0-rc-1.0.x-y'])('writes %s as it read it', (text) => {
    expect(writeVersion(readVersion(text)!)).toBe(text)
  })
})

describe('newerThan: whether the latest release is newer than the installed one', () => {
  it.each([
    ['0.3.0', '0.4.0', 'newer'],
    ['0.3.0', '0.3.1', 'newer'],
    ['0.3.0', '1.0.0', 'newer'],
    ['0.3.0', '0.3.0', 'current'],
    ['0.4.0', '0.3.9', 'current'],
    ['1.0.0', '0.99.99', 'current'],
    ['0.9.0', '0.10.0', 'newer'],
    ['0.10.0', '0.9.0', 'current'],
    ['0.3.0', '0.4.0-beta.1', 'current'],
    ['0.3.0', '0.3.0-beta.1', 'current'],
    ['0.4.0-beta.1', '0.4.0', 'newer'],
    ['0.4.0-beta.1', '0.4.0-beta.2', 'newer'],
    ['0.4.0-beta.2', '0.4.0-beta.1', 'current'],
    ['0.4.0-beta.2', '0.4.0-beta.10', 'newer'],
    ['0.4.0-beta.10', '0.4.0-beta.2', 'current'],
    ['0.4.0-beta.1', '0.4.0-beta.1', 'current'],
    ['0.4.0-1', '0.4.0-alpha', 'newer'],
    ['0.4.0-alpha', '0.4.0-1', 'current'],
    ['0.4.0-alpha', '0.4.0-alpha.1', 'newer'],
    ['0.4.0-alpha.1', '0.4.0-alpha', 'current'],
    ['0.4.0-alpha', '0.4.0-beta', 'newer'],
    ['0.4.0-beta.1', '0.5.0-alpha.1', 'newer'],
    ['0.4.0-beta.99999999999999999999', '0.4.0-beta.100000000000000000000', 'newer'],
    ['0.5.0-beta.1', '0.4.0', 'current'],
    ['0.3.0+build', '0.3.0', 'current'],
    ['0.3.0', '0.3.0+build', 'current'],
    ['0.3.0+build', '0.4.0+other', 'newer'],
    ['', '0.4.0', 'unknown'],
    ['0.3.0', '', 'unknown'],
    ['0.3', '0.4.0', 'unknown'],
    ['0.3.0', 'v0.4.0', 'unknown'],
    ['0.3.0', 'latest', 'unknown'],
    ['not a version', 'nor this', 'unknown'],
  ])('installed %s, latest %s: %s', (installed, latest, says) => {
    expect(newerThan({ installed, latest })).toBe(says)
  })
})
