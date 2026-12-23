import { describe, expect, it } from 'vitest'
import { fenceCarriesAWord, openingFences } from './explanationMarks'

/** Whether a fence that opens a block of code carries a word after its signs. The words are a made-up firing log of a pottery. */

const [TICKS, TILDES] = ['`'.repeat(3), '~'.repeat(3)]
const CR = String.fromCharCode(13)

describe('a fence that opens a block of code in a text', () => {
  it.each<[name: string, text: string, carries: boolean]>([
    ['a word right after its signs', `${TICKS}kiln\ncone 06\n${TICKS}`, true],
    ['a word after a blank', `${TICKS} kiln log\ncone 06\n${TICKS}`, true],
    ['nothing after its signs', `${TICKS}\ncone 06\n${TICKS}`, false],
    ['blanks alone after its signs', `${TICKS}  \t\ncone 06\n${TICKS}`, false],
    ['tildes and a word', `${TILDES}kiln\ncone 06\n${TILDES}`, true],
    ['tildes and no word', `${TILDES}\ncone 06\n${TILDES}`, false],
    ['a word, after three blanks', `   ${TICKS}kiln\ncone 06\n${TICKS}`, true],
    ['a word, after four blanks: such a line opens nothing', `    ${TICKS}kiln\ncone 06`, false],
    ['a line of three backticks and a word inside a longer fence', `${TICKS}\`\n${TICKS}kiln\n${TICKS}\`\n`, false],
    ['a word, and no line closes it', `Glaze firing\n\n${TICKS}kiln\ncone 06`, true],
    ['no word, and no line closes it', `Glaze firing\n\n${TICKS}\ncone 06`, false],
    ['a word on the second fence, after a block that is closed', `${TICKS}\ncone 06\n${TICKS}\n\n${TILDES}kiln\ncone 6\n${TILDES}`, true],
    ['a word on a line of signs inside the block: that line closes nothing and is a line of it', `${TICKS}\ncone 06\n${TICKS}kiln\n${TICKS}`, false],
    ['tildes and a word inside a block of backticks', `${TICKS}\n${TILDES}kiln\n${TICKS}`, false],
    ['a word, the lines ended by a carriage return and a line feed', `${TICKS}kiln${CR}\ncone 06${CR}\n${TICKS}${CR}\n`, true],
    ['no word, the lines ended by a carriage return and a line feed', `${TICKS}${CR}\ncone 06${CR}\n${TICKS}${CR}\n`, false],
    ['a word, the lines ended by a carriage return alone', `${TICKS}kiln${CR}cone 06${CR}${TICKS}`, true],
    ['no word, the lines ended by a carriage return alone', `${TICKS}${CR}cone 06${CR}${TICKS}`, false],
    ['no fence at all', 'Glaze firing at cone 6', false],
    ['no text', '', false],
  ])('is said to carry a word or not: %s', (_name, text, carries) => {
    expect(fenceCarriesAWord(text)).toBe(carries)
  })

  /** Numbers from 0 to 1, the same at every run. */
  function numbersFrom(seed: number): () => number {
    let state = seed
    return () => {
      state = (state * 48_271) % 2_147_483_647
      return state / 2_147_483_647
    }
  }

  it('is answered as the maker laid it in 1,000 made texts: fences of both signs and several lengths, with and without a word, lines of signs inside them, the last one open', () => {
    let withWord = 0
    for (let seed = 1; seed <= 1_000; seed += 1) {
      const next = numbersFrom(seed)
      const pick = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)]
      let carries = false
      const count = 1 + Math.floor(next() * 5)
      const parts = Array.from({ length: count }, (_, part) => {
        if (next() < 0.4) return pick(['Bisque firing', '# Glaze', '- wedge\n- throw', `two ${TICKS.slice(1)} signs`])
        const [sign, other] = next() < 0.5 ? ['`', '~'] : ['~', '`']
        const fence = sign.repeat(3 + Math.floor(next() * 3))
        const word = next() < 0.3 ? pick(['kiln', ' kiln log', '\tash']) : pick(['', '  '])
        carries ||= word.trim() !== ''
        // Inside: the other sign with a word, the same signs with a word, and fewer of them alone: none closes the block.
        const inside = Array.from({ length: 1 + Math.floor(next() * 3) }, () => pick(['cone 06', `${other.repeat(3)}ash`, other.repeat(4), `${fence}ash`, fence.slice(1)]))
        const open = part === count - 1 && next() < 0.3
        return [`${pick(['', ' ', '   '])}${fence}${word}`, ...inside, ...(open ? [] : [fence])].join('\n')
      })
      expect(fenceCarriesAWord(parts.join('\n\n')), `seed ${seed}`).toBe(carries)
      if (carries) withWord += 1
    }
    expect(withWord).toBeGreaterThan(100)
    expect(withWord).toBeLessThan(900)
  })
})

describe('the fences that open a block of code in a text', () => {
  it.each<[name: string, text: string, opening: number]>([
    ['no fence at all', 'Glaze firing at cone 6', 0],
    ['one block that is closed', `${TICKS}\ncone 06\n${TICKS}`, 1],
    ['one block that no line closes', `Glaze firing\n\n${TICKS}\ncone 06`, 1],
    ['two blocks, the second of tildes', `${TICKS}\ncone 06\n${TICKS}\n\n${TILDES}\ncone 6\n${TILDES}`, 2],
    ['lines of signs inside a longer fence', `${TICKS}\`\n${TICKS}\ncone 06\n${TICKS}\n${TICKS}\``, 1],
    ['a fence that carries a word', `${TICKS}kiln\ncone 06\n${TICKS}`, 1],
    ['fences around blanks alone', `${TICKS}\n  \n${TICKS}`, 1],
    ['two fences with no line between them', `${TICKS}\n${TICKS}`, 1],
    ['a fence as the last line', `Glaze firing\n${TICKS}`, 1],
    ['a block of words and fences around a blank line', `${TICKS}\ncone 06\n${TICKS}\n\n${TICKS}\n\n${TICKS}`, 2],
    ['the lines ended by a carriage return alone', `${TICKS}${CR}cone 06${CR}${TICKS}${CR}${TICKS}${CR}cone 6`, 2],
  ])('are counted: %s', (_name, text, opening) => {
    expect(openingFences(text)).toBe(opening)
  })
})
