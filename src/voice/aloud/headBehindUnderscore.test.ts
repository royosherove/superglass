import { describe, expect, it } from 'vitest'
import { madeUp } from './testing/kindsByWays'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

const MOST = 4000
const FIRST = 'First the builder.'
const LAST = 'Then the judge.'
/** The head that the pages of Cartesia write before a key, put together here and typed whole nowhere in a row. */
const HEAD = ['sk', 'car', ''].join('_')
/** The signs that follow the head in a made-up key: small letters and digits, which a run of signs alone does not give away. */
const SIGNS = 'abcdefghijklmnopqrstuvwxyz0123456789'
const key = (count: number): string => HEAD + madeUp(count, 500 + count, SIGNS)
/** True where no eight signs in a row of the value stand in what goes on. */
const gone = (back: string, value: string): boolean => Array.from({ length: value.length - 7 }, (_, at) => value.slice(at, at + 8)).every((piece) => !back.includes(piece))

const WAYS: [string, (said: string) => string][] = [
  ['in italics by underscores', (said) => `Use _${said}_ now.`],
  ['in bold by underscores', (said) => `Use __${said}__ now.`],
  ['behind a word and an underscore', (said) => `Use my_${said} now.`],
  ['behind an underscore at the beginning of its line', (said) => `_${said}`],
]

describe('the head of a key of Cartesia behind an underscore, in a line that is to be read aloud', () => {
  describe.each([16, 24, 40])('with %i made-up signs behind it', (count) => {
    it.each(WAYS)('is left out %s', (_way, lay) => {
      const said = key(count)
      const back = withoutSecrets([FIRST, lay(said), LAST].join('\n'), MOST)
      expect([back, gone(back, said)]).toEqual([[FIRST, LEFT_OUT, LAST].join('\n'), true])
    })
  })

  it('takes a name with it that holds the head behind an underscore and sixteen signs after it: the check tells no key from such a name', () => {
    const name = `my_${HEAD}registration_number`
    expect(withoutSecrets([FIRST, `Rename ${name} first.`, LAST].join('\n'), MOST)).toBe([FIRST, LEFT_OUT, LAST].join('\n'))
  })

  it.each<[string, string]>([
    ['a name whose word ends in the first two letters of the head', `Rename ta${HEAD}registration_number and de${HEAD}registration_numbers.`],
    ['the head in italics with three dots', `A key of Cartesia begins _${HEAD}..._`],
    ['the head behind an underscore with a placeholder of fewer than sixteen signs', `Set my_${HEAD}your-key and ask again.`],
  ])('reads an honest line whole: %s', (_what, line) => {
    for (const text of [line, [FIRST, line, LAST].join('\n')]) expect(withoutSecrets(text, MOST)).toBe(text)
  })
})
