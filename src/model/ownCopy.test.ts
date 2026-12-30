import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../samples'
import { ownCopy } from './ownCopy'

describe('a copy of a document of its own', () => {
  it('is what structuredClone makes of each example', () => {
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)
      expect(ownCopy(doc), id).toStrictEqual(structuredClone(doc))
    }
  })

  it('may be changed in place, where what it was made of is frozen, and shares nothing but text', () => {
    const doc = Object.freeze({ name: 'Bakery', sizes: Object.freeze([1, 2]), oven: Object.freeze({ warm: true, note: undefined }) })
    const copy = ownCopy(doc) as unknown as { name: string; sizes: number[]; oven: { warm: boolean } }
    copy.sizes.push(3)
    copy.oven.warm = false
    expect(copy).toStrictEqual({ name: 'Bakery', sizes: [1, 2, 3], oven: { warm: false, note: undefined } })
    expect(doc).toStrictEqual({ name: 'Bakery', sizes: [1, 2], oven: { warm: true, note: undefined } })
  })

  it('keeps a key that every object has a meaning for as a key like any other', () => {
    const copy = ownCopy(JSON.parse('{ "__proto__": { "polluted": 1 } }') as object)
    expect(Object.keys(copy)).toEqual(['__proto__'])
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype)
  })
})
