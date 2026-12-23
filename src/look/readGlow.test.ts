import { describe, expect, it } from 'vitest'
import { readGlow } from './fields'
import { GLOW_BOUNDS } from './glow'
import type { SaysGlow } from './glow'

/** The reader of an operation as far as a glow asks it: what was written under "glow", and the bounds that it was asked with. */
function written(raw: Record<string, unknown>) {
  const asked: Array<[number, number]> = []
  return {
    asked,
    isNull: (key: string): boolean => raw[key] === null,
    number(key: string, min: number, max: number): number | undefined {
      asked.push([min, max])
      return raw[key] as number | undefined
    },
  }
}

const read = (raw: Record<string, unknown>, style: SaysGlow = {}): SaysGlow => {
  readGlow(written(raw), style)
  return style
}

describe('the glow of a style as an operation writes it', () => {
  it('lays a number over 0 as it was written', () => {
    expect(read({ glow: 0.35 })).toEqual({ glow: 0.35 })
  })

  it.each([null, 0, -0])('writes %s as a glow that is taken away: the key stands and holds nothing', (off) => {
    const style = read({ glow: off }, { glow: 0.5 })
    expect('glow' in style).toBe(true)
    expect(style.glow).toBeUndefined()
  })

  it('leaves a style alone where the word was not written', () => {
    expect(read({}, { glow: 0.5 })).toEqual({ glow: 0.5 })
    expect('glow' in read({})).toBe(false)
  })

  it('asks for a number inside the bounds of a glow, and for none where null was written', () => {
    const [number, nothing] = [written({ glow: 0.2 }), written({ glow: null })]
    readGlow(number, {})
    readGlow(nothing, {})
    expect(number.asked).toEqual([[GLOW_BOUNDS.least, GLOW_BOUNDS.most]])
    expect(nothing.asked).toEqual([])
  })
})
