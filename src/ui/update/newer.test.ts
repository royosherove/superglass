import { describe, expect, it } from 'vitest'
import { isNewer } from './newer'

describe('whether a version is newer than the one that runs, as the page reckons it', () => {
  it.each([
    ['0.4.0', '0.3.0'],
    ['0.3.1', '0.3.0'],
    ['1.0.0', '0.99.99'],
    // By the numbers, not by their letters.
    ['0.10.0', '0.9.0'],
    ['0.3.10', '0.3.9'],
    // The tail after a plus says nothing of the order, and does not stand in the way.
    ['0.4.0+build.5', '0.3.0+build.9'],
  ])('%s is newer than %s', (latest, version) => {
    expect(isNewer(latest, version)).toBe(true)
    expect(isNewer(version, latest)).toBe(false)
  })

  it.each([
    ['the same version', '0.3.0', '0.3.0'],
    ['the same version with another tail after a plus', '0.3.0+b2', '0.3.0+b1'],
    ['an older patch', '0.3.0', '0.3.1'],
    ['an older minor', '0.2.9', '0.3.0'],
    ['an older major', '0.9.9', '1.0.0'],
    ['a far older version', '0.0.1', '9.9.9'],
  ])('%s is not newer: %s for a copy that runs %s', (_, latest, version) => {
    expect(isNewer(latest, version)).toBe(false)
  })

  it.each([
    ['a release stands after its own pre-release', '1.0.0', '1.0.0-rc.1'],
    ['two numbers go by their size', '1.0.0-rc.10', '1.0.0-rc.9'],
    ['two words go by their letters', '1.0.0-rc.1', '1.0.0-beta.9'],
    ['a number stands before a word', '1.0.0-alpha', '1.0.0-1'],
    ['where one tail begins as the other, the shorter stands first', '1.0.0-alpha.1', '1.0.0-alpha'],
    ['a pre-release of a later version, for a copy that runs a pre-release', '1.1.0-rc.1', '1.0.0-rc.5'],
  ])('a tail after a hyphen is a pre-release: %s', (_, latest, version) => {
    expect(isNewer(latest, version)).toBe(true)
    expect(isNewer(version, latest)).toBe(false)
  })

  it('a pre-release is never newer for a copy that runs a release', () => {
    expect(isNewer('1.1.0-rc.1', '1.0.0')).toBe(false)
    expect(isNewer('2.0.0-beta', '1.0.0+build')).toBe(false)
  })

  it.each([
    ['a letter before it', 'v0.4.0'],
    ['two numbers', '0.4'],
    ['four numbers', '0.4.0.1'],
    ['a number that begins with a nought', '0.04.0'],
    ['a blank behind it', '0.4.0 '],
    ['a word', 'latest'],
    ['nothing', ''],
    ['an empty tail', '0.4.0-'],
    ['a sign of a shell in the tail', '0.4.0-a;b'],
    ['a number too long to be held exactly', '0.4.99999999999999999999'],
    ['65 letters', `0.4.0-${'a'.repeat(59)}`],
    ['a number', 4],
    ['nothing at all', null],
    ['a list', ['0.4.0']],
  ])('what is not written as a version is neither newer nor older: %s', (_, said) => {
    expect(isNewer(said, '0.3.0')).toBe(false)
    expect(isNewer('9.9.9', said)).toBe(false)
  })
})
