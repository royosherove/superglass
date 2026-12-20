import { describe, expect, it, vi } from 'vitest'
import { keptByAddress } from './keptByAddress'

describe('what is reckoned of an address, kept by the address', () => {
  it('is reckoned once for an address, and found again by an address of the same letters', () => {
    const reckon = vi.fn((address: string) => address.length)
    const lengthOf = keptByAddress(reckon)
    const address = `data:image/png;base64,${'A'.repeat(40)}`
    expect([lengthOf(address), lengthOf(`${address.slice(0, 30)}${address.slice(30)}`), lengthOf('data:,')]).toEqual([62, 62, 6])
    expect(reckon.mock.calls).toEqual([[address], ['data:,']])
  })

  it('keeps an answer that is no answer at all: null is found again as any other', () => {
    const reckon = vi.fn(() => null)
    const none = keptByAddress(reckon)
    expect([none('a'), none('a')]).toEqual([null, null])
    expect(reckon).toHaveBeenCalledTimes(1)
  })

  it('holds its bound of characters: the address that was asked for longest ago goes first, and is reckoned again', () => {
    const reckon = vi.fn((address: string) => address[0])
    const firstOf = keptByAddress(reckon, 10)
    for (const address of ['aaaa', 'bbbb', 'aaaa', 'cccc', 'aaaa', 'bbbb']) firstOf(address)
    // Ten characters hold two addresses of four: "cccc" puts out "bbbb", which was asked for before "aaaa" was asked again.
    expect(reckon.mock.calls.map(([address]) => address)).toEqual(['aaaa', 'bbbb', 'cccc', 'bbbb'])
  })

  it('holds a bound of addresses where a table names one, and counts an address as the table says', () => {
    const reckon = vi.fn((address: string) => address[0])
    const firstOf = keptByAddress(reckon, 10, 2, () => 1)
    for (const address of ['aaaaaaaaaaaaaaaaaaaa', 'bbbb', 'cccc', 'bbbb', 'aaaaaaaaaaaaaaaaaaaa']) firstOf(address)
    // Each address counts one, so the ten characters hold them all: the bound of two addresses puts out the first.
    expect(reckon.mock.calls.map(([address]) => address[0])).toEqual(['a', 'b', 'c', 'a'])
  })

  it('counts an address that holds a letter past Latin-1 as twice its length: under a bound of ten, of two such addresses of four letters the first goes, and is reckoned again', () => {
    const reckon = vi.fn((address: string) => address[0])
    const firstOf = keptByAddress(reckon, 10)
    for (const address of ['aaa→', 'bbb→', 'aaa→']) firstOf(address)
    expect(reckon.mock.calls.map(([address]) => address)).toEqual(['aaa→', 'bbb→', 'aaa→'])
    // Two addresses of four letters of Latin-1 count eight together, and both stay.
    for (const address of ['cccé', 'dddé', 'cccé']) firstOf(address)
    expect(reckon.mock.calls.map(([address]) => address).slice(3)).toEqual(['cccé', 'dddé'])
  })

  it('lets every address go where it is emptied: it holds nothing then, and reckons each again', () => {
    const reckon = vi.fn((address: string) => address.length)
    const lengthOf = keptByAddress(reckon)
    for (const address of ['aaaa', 'bbbbbb', 'aaaa']) lengthOf(address)
    expect(lengthOf.holds()).toEqual({ addresses: 2, counted: 10 })
    lengthOf.empty()
    expect(lengthOf.holds()).toEqual({ addresses: 0, counted: 0 })
    lengthOf('aaaa')
    expect(reckon.mock.calls.map(([address]) => address)).toEqual(['aaaa', 'bbbbbb', 'aaaa'])
  })

  it('answers of an address that is longer than its bound, and keeps nothing of it', () => {
    const reckon = vi.fn((address: string) => address.length)
    const lengthOf = keptByAddress(reckon, 3)
    expect([lengthOf('abcdef'), lengthOf('abcdef')]).toEqual([6, 6])
    expect(reckon).toHaveBeenCalledTimes(2)
  })
})
