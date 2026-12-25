import { describe, expect, it } from 'vitest'
import { freedOnMain } from './testing/freedOnMain'
import { TEXTS_HARD_TO_TELL, TEXTS_OVER_LINES } from './testing/honestOverLines'
import { withoutSecrets } from './withoutSecrets'

const MOST = 1000
const ALL = [...TEXTS_OVER_LINES, ...TEXTS_HARD_TO_TELL]
const refused = (free: (text: string, most: number) => string): string[] => ALL.filter(({ text }) => free(text, MOST) !== text).map(({ named }) => named)

describe('an ordinary answer of several lines on its way to a speech service', () => {
  it('is one of 66 texts of their own names, each of two lines and more', () => {
    expect([TEXTS_OVER_LINES.length, TEXTS_HARD_TO_TELL.length, new Set(ALL.map(({ named }) => named)).size, new Set(ALL.map(({ text }) => text)).size]).toEqual([60, 6, 66, 66])
    for (const { text } of ALL) expect(text.split('\n').length).toBeGreaterThan(1)
  })

  it('comes back byte for byte in each of the sixty: a hash, an id, a path or a name of code with sentences above and under it', () => {
    expect(TEXTS_OVER_LINES.filter(({ text }) => withoutSecrets(text, MOST) !== text).map(({ named }) => named)).toEqual([])
  })

  it('is refused in four of 66, a tenth at the most: where two lines meet in letters and digits that are no word, and under a word for a secret and a colon', () => {
    expect(refused(withoutSecrets)).toEqual([
      'two names of code on two lines',
      'a hash above a line that begins with a name of code',
      'a line that ends in a word for a secret and a colon, a list under it',
      'a line that asks where a token is, plain words under it',
    ])
    expect(refused(withoutSecrets).length * 10).toBeLessThanOrEqual(ALL.length)
  })

  it('was refused in none before the check of a spoken line was added', () => {
    expect(refused(freedOnMain)).toEqual([])
  })

  it('is the same freed twice as freed once', () => {
    for (const { text } of ALL) {
      const once = withoutSecrets(text, MOST)
      expect(withoutSecrets(once, MOST)).toBe(once)
    }
  })
})
