import { describe, expect, it } from 'vitest'
import { cleanText } from '../model/line'
import { LABEL_SIGNS, labelSigns } from './labelSigns'
import { chanceOf, codesOf, HONEST_WORDS, withSignsLaid, wordOf, wordRead } from './testing/honestWords'

const sign = (...codes: number[]): string => String.fromCodePoint(...codes)
const everyOf = (runs: ReadonlyArray<readonly [number, number]>): string[] => runs.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, nth) => sign(first + nth)))

const [BREAK] = everyOf(LABEL_SIGNS.breaks)
const [NON_JOINER, JOINER] = everyOf(LABEL_SIGNS.joiners)

/** The cleaning that every reader lays on a label after the signs are read. */
const cleaned = (text: string): string => cleanText(labelSigns(text), 'label')

describe('honest words through the signs of an imported label', () => {
  it('the table holds seventy words: 66 are read as they are written, two lose a mark of direction, two a joiner beside a letter of another script', () => {
    const losing = HONEST_WORDS.filter((word) => word.loses !== undefined)
    expect([HONEST_WORDS.length, losing.length, losing.filter((word) => word.loses?.some((code) => code === 0x200e || code === 0x200f)).length]).toEqual([70, 4, 2])
  })

  it.each(HONEST_WORDS.map((word) => [word.name, word] as const))('%s: to the code point, alone and between two words', (_, word) => {
    const [typed, read] = [wordOf(word), wordRead(word)]
    expect(codesOf(labelSigns(typed))).toBe(codesOf(read))
    expect(codesOf(labelSigns(`alpha ${typed} beta`))).toBe(codesOf(`alpha ${read} beta`))
    expect(codesOf(labelSigns(`(${typed})`))).toBe(codesOf(`(${read})`))
    expect(codesOf(labelSigns(labelSigns(typed)))).toBe(codesOf(read))
    if (!word.tagsGo) expect(codesOf(cleaned(typed))).toBe(codesOf(read))
  })

  it.each([
    ['Thai', [0x0e20, 0x0e32], [0x0e44, 0x0e17]],
    ['Thai, after a tone mark', [0x0e19, 0x0e49, 0x0e33], [0x0e14, 0x0e37, 0x0e48, 0x0e21]],
    ['Lao', [0x0e9e, 0x0eb2], [0x0eaa, 0x0eb2]],
    ['Khmer', [0x179f, 0x17b6], [0x1781, 0x17d2, 0x1798]],
    ['Myanmar', [0x1014, 0x102c], [0x1019, 0x102c]],
  ] as const)('a space of no width stays between two letters of %s, and nowhere else', (_, first, second) => {
    const [one, other] = [sign(...first), sign(...second)]
    expect(labelSigns(`${one}${BREAK}${other}`)).toBe(`${one}${BREAK}${other}`)
    expect(labelSigns(`${one}${BREAK}`)).toBe(one)
    expect(labelSigns(`${BREAK}${other}`)).toBe(other)
    expect(labelSigns(`${one}${BREAK} ${other}`)).toBe(`${one} ${other}`)
    expect(labelSigns(`${one}${BREAK}x`)).toBe(`${one}x`)
    expect(labelSigns(`${one}${BREAK}7`)).toBe(`${one}7`)
    expect(labelSigns(`${one}${BREAK}${BREAK}${other}`)).toBe(`${one}${other}`)
    expect(labelSigns(`${one}${BREAK}${sign(0x0633)}`)).toBe(`${one}${sign(0x0633)}`)
  })

  it('one joiner stays at the end of a word of a joined script and at its start, and a run of them goes whole', () => {
    const [heh, lam] = [sign(0x0647), sign(0x0644)]
    for (const one of [JOINER, NON_JOINER]) {
      for (const kept of [`${heh}${one}`, `${one}${heh}`, `${heh}${one} ${lam}`, `${heh}${one}.`, `${heh}${one}7`, `(${one}${heh})`, `${heh}${one}\n${lam}`]) expect(codesOf(labelSigns(kept))).toBe(codesOf(kept))
      expect(labelSigns(`${heh}${one}${one}`)).toBe(heh)
      expect(labelSigns(`${heh}${JOINER}${NON_JOINER}${lam}`)).toBe(`${heh}${lam}`)
      expect(labelSigns(`${heh}${one}${BREAK}`)).toBe(heh)
      expect(labelSigns(`${heh}${one}x`)).toBe(`${heh}x`)
      expect(labelSigns(`x${one}${heh}`)).toBe(`x${heh}`)
      expect(labelSigns(`a${one} b`)).toBe('a b')
      expect(labelSigns(` ${one} `)).toBe('  ')
      expect(labelSigns(`7${one}.`)).toBe('7.')
    }
  })

  it('no joiner is kept by a sign beside it that goes, in this reading or in the cleaning after it', () => {
    const [heh, wordJoiner, bell, tagLetter, mark] = [sign(0x0647), sign(0x2060), sign(0x0007), sign(0xe0041), sign(0x200e)]
    for (const going of [wordJoiner, bell, tagLetter, sign(0xfeff)]) expect(codesOf(cleaned(`${heh}${JOINER}${going}x`))).toBe(codesOf(`${heh}x`))
    expect(codesOf(labelSigns(`${heh}${JOINER}${mark}x`))).toBe(codesOf(`${heh}x`))
    expect(codesOf(labelSigns(`${heh}${JOINER}${mark}${JOINER}x`))).toBe(codesOf(`${heh}x`))
    expect(codesOf(labelSigns(`${heh}${JOINER}${mark}`))).toBe(codesOf(`${heh}${JOINER}`))
  })

  it('half of a pair that stands alone goes, so two halves about a sign that goes make no sign', () => {
    const [first, second] = [String.fromCharCode(0xd834), String.fromCharCode(0xdd73)]
    expect(labelSigns(`a${first}${BREAK}${second}b`)).toBe('ab')
    expect(labelSigns(`a${first}b${second}`)).toBe('ab')
    expect(labelSigns(`a${second}${first}b`)).toBe('ab')
    expect(labelSigns(`a${first}${second}b`)).toBe('ab')
    expect(labelSigns(`a${sign(0x1f600)}b`)).toBe(`a${sign(0x1f600)}b`)
    expect(labelSigns(`${sign(0x0633)}${second}${JOINER}${sign(0x0644)}`)).toBe(`${sign(0x0633)}${JOINER}${sign(0x0644)}`)
  })

  it('a text is read twice as it is read once, and the cleaning after it leaves nothing to read: 4,000 texts made by chance', () => {
    const signs = [...everyOf([...LABEL_SIGNS.gone, ...LABEL_SIGNS.lineEnds, ...LABEL_SIGNS.breaks, ...LABEL_SIGNS.joiners]), String.fromCharCode(0xd834), String.fromCharCode(0xdd73), sign(0x2060), sign(0xfeff), sign(0x0007), sign(0xe0041), ' ', '.', '7', 'x', '\t', '\r', '\n']
    const chance = chanceOf(4435)
    const differ: string[] = []
    for (let nth = 0; nth < 4000; nth += 1) {
      const word = HONEST_WORDS[Math.floor(chance() * HONEST_WORDS.length)]
      const typed = withSignsLaid(wordOf(word), signs, 1 + Math.floor(chance() * 6), chance)
      const once = labelSigns(typed)
      const after = cleaned(typed)
      if (labelSigns(once) !== once || labelSigns(after) !== after) differ.push(codesOf(typed))
    }
    expect(differ).toEqual([])
  })
})
