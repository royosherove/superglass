import { describe, expect, it } from 'vitest'
import { show } from '../src/api/fields'
import { LONGEST_ADDRESS, normalizeServerUrl } from './client'

/**
 * The blanks around an address are not of it: they are taken off before the address is measured against the
 * longest that one may be.
 */

/** An address as long as one may be. */
const LONGEST = 'http://127.0.0.1:1/'.padEnd(LONGEST_ADDRESS, 'm')

describe('the blanks around a server address', () => {
  it('do not count towards its length', () => {
    expect(normalizeServerUrl(`${' '.repeat(183)}http://127.0.0.1:1`)).toBe('http://127.0.0.1:1')
    expect(normalizeServerUrl(`\t ${LONGEST} \n`)).toBe(LONGEST)
  })

  it('leave an address of one character more refused, named by its own first letters', () => {
    expect(() => normalizeServerUrl(`${' '.repeat(70)}${LONGEST}m `)).toThrow(`${show(`${LONGEST}m`)} is not a server address: one has ${LONGEST_ADDRESS} characters at the most.`)
  })
})
