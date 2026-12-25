import { describe, expect, it } from 'vitest'
import { HONEST_NINE, NINE_STOPPED, ORDINARY_LINES, ORDINARY_TEXTS } from './testing/honestSaid'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

const MOST = 1000
const stopped = (texts: readonly string[]): string[] => texts.filter((text) => withoutSecrets(text, MOST) !== text)

describe('an ordinary answer on its way to a speech service', () => {
  it('is stopped in two of nine lines about passwords, keys and tokens: a word for a secret, a colon, plain words', () => {
    expect(new Set(HONEST_NINE).size).toBe(9)
    expect(stopped(HONEST_NINE)).toEqual(NINE_STOPPED)
    for (const line of NINE_STOPPED) expect(withoutSecrets(line, MOST)).toBe(LEFT_OUT)
  })

  it('comes back byte for byte in each of sixty lines: ids, hashes, paths, names, addresses, numbers, other scripts', () => {
    expect(new Set(ORDINARY_LINES).size).toBe(60)
    expect(stopped(ORDINARY_LINES)).toEqual([])
  })

  it('comes back byte for byte in each of twenty texts of several lines, with no line left out', () => {
    expect(new Set(ORDINARY_TEXTS).size).toBe(20)
    for (const text of ORDINARY_TEXTS) expect(text.split('\n').length).toBeGreaterThan(1)
    expect(stopped(ORDINARY_TEXTS)).toEqual([])
  })

  it('is the same freed twice as freed once', () => {
    for (const text of [...HONEST_NINE, ...ORDINARY_LINES, ...ORDINARY_TEXTS]) {
      const once = withoutSecrets(text, MOST)
      expect(withoutSecrets(once, MOST)).toBe(once)
    }
  })
})
