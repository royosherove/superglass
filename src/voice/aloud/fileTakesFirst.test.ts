import { describe, expect, it } from 'vitest'
import { freedOnMain } from './testing/freedOnMain'
import { TOLD_KINDS, madeUp } from './testing/kindsByWays'
import { NAME_LINES, UNSEEN_POINTS, VALUE_LINES, smallValue, sownText } from './testing/sownTexts'
import { LEFT_OUT, ROUNDS_MOST, leftByFile, withoutSecrets } from './withoutSecrets'

const MOST = 1_000_000
const TEXTS = 30_000

/** The lines of a text that the check of a file alone leaves out and that the freeing hands on. */
function handedOn(text: string): string[] {
  const lines = text.split('\n')
  const back = new Set(withoutSecrets(text, MOST).split('\n'))
  return [...(leftByFile(text) ?? lines.keys())].map((at) => lines[at]).filter((line) => back.has(line))
}

describe('the freeing of a spoken text asks the check of a file of the text as it came, first', () => {
  it('walks as the freeing before it: what is left of 30,000 made-up texts is what that freeing gives back', () => {
    let differ = 0
    for (let seed = 0; seed < TEXTS; seed++) {
      const text = sownText(seed)
      const left = leftByFile(text)
      const lines = text.split('\n')
      const first = left === null || left.size === 0 ? -1 : Math.min(...left)
      const rest = left === null ? LEFT_OUT : first < 0 ? text : [...lines.slice(0, first), LEFT_OUT, ...lines.slice(first).filter((_line, at) => !left.has(first + at))].join('\n')
      if (rest !== freedOnMain(text, MOST)) differ++
    }
    expect(differ).toBe(0)
  })

  it('hands on no line that the check of a file alone leaves out: 30,000 made-up texts with names above values, finds between them and signs that draw nothing', () => {
    let left = 0
    let texts = 0
    const handed: number[] = []
    const freedAgain: number[] = []
    for (let seed = 0; seed < TEXTS; seed++) {
      const text = sownText(seed)
      const lines = text.split('\n')
      expect(new Set(lines).size).toBe(lines.length)
      const took = leftByFile(text)
      left += took?.size ?? lines.length
      if (took === null || took.size > 0) texts++
      if (handedOn(text).length > 0) handed.push(seed)
      const back = withoutSecrets(text, MOST)
      if (withoutSecrets(back, MOST) !== back) freedAgain.push(seed)
    }
    // The texts hold many such lines: the row holds something.
    expect(left).toBeGreaterThan(20_000)
    expect(texts).toBeGreaterThan(10_000)
    expect(handed).toEqual([])
    // A text that was freed comes back as it is when it is freed again.
    expect(freedAgain).toEqual([])
  })

  const FIND = `The token is ${TOLD_KINDS[2].value} for now.`
  const FILL = ['It runs every night.', 'Nothing else changed.', 'We keep it so.']
  const LAYS: readonly [string, (name: string, one: string, two: string) => string[]][] = [
    ['a name, its value', (name, one) => [name, one]],
    ['a name, two values', (name, one, two) => [name, one, two]],
    ['a name, a find, two plain lines, the value', (name, one) => [name, FIND, FILL[0], FILL[1], one]],
    ['a name, a plain line, a find, a plain line, the value', (name, one) => [name, FILL[0], FIND, FILL[1], one]],
    ['a name, two plain lines, a find, the value', (name, one) => [name, FILL[0], FILL[1], FIND, one]],
    ['a find, a name with a head of its own, the value', (name, one) => [`token ${TOLD_KINDS[3].value}`, `${madeUp(11, 7)}_${name.replace(/^- name: /, '')}`, one]],
    ['a name with a token behind it, two values', (name, one, two) => [`${name} # ${TOLD_KINDS[19].value}`, one, two]],
    ['plain lines above and under a name, a find, two plain lines, the value', (name, one) => [FILL[2], name, FIND, FILL[0], FILL[1], one, FILL[2]]],
  ]

  it.each(LAYS)('hands on no value that the freeing before it leaves out under the name of a secret: %s', (_lay, make) => {
    const cells = NAME_LINES.flatMap((name, at) => VALUE_LINES.map((line, way) => ({ name, values: [smallValue(100 + at * 10 + way), smallValue(500 + at * 10 + way)], line })))
    expect(cells.length).toBe(32)
    const handed = cells.filter(({ name, values, line }) => {
      const text = make(name, line(values[0]), line(values[1])).join('\n')
      const [before, now] = [freedOnMain(text, MOST), withoutSecrets(text, MOST)]
      return values.some((value) => text.includes(value) && !before.includes(value) && now.includes(value))
    })
    expect(handed.map(({ name }) => name)).toEqual([])
  })
})

describe('a find that shows in one reading of a line alone', () => {
  it('is left out: a password with a spacing mark and a sign that draws nothing in it, 1,152 lines', () => {
    const from = String.fromCodePoint
    let cells = 0
    const goesOn: string[] = []
    for (const mark of [0xb4, 0xa8, 0xaf, 0xb8]) {
      for (const unseen of UNSEEN_POINTS) {
        for (let one = 1; one <= 11; one += 2) {
          for (let two = 1; two <= 11; two += 2) {
            const value = smallValue(900 + one * 12 + two)
            const [low, high] = [Math.min(one, two), Math.max(one, two)]
            const [first, second] = one <= two ? [from(mark), from(unseen)] : [from(unseen), from(mark)]
            const password = value.slice(0, low) + first + value.slice(low, high) + second + value.slice(high)
            for (const line of [['postgres://app:', password, '@', 'db.example.com:5432/shop'].join(''), `sshpass -p ${password} ssh db.example.com`]) {
              cells++
              if (withoutSecrets(`Run this.\n${line}\nThen we go on.`, MOST).includes(line)) goesOn.push(`${mark.toString(16)} ${unseen.toString(16)} ${one} ${two}`)
            }
          }
        }
      }
    }
    expect(cells).toBe(1152)
    expect(goesOn).toEqual([])
  })
})

describe('the rounds in which the answer is asked of the checks', () => {
  /** A find and a plain line above first halves and, in turned order, second halves: each round one pair more meets. */
  const nested = (pairs: number): string =>
    [
      `api_key: ${madeUp(24, 1)}`,
      'Here it is.',
      ...Array.from({ length: pairs }, (_one, at) => smallValue(1000 + at)),
      ...Array.from({ length: pairs }, (_one, at) => madeUp(12, 5000 + at, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')).reverse(),
    ].join('\n')

  it.each([38, 600, 2400])('are sixteen at the most, and a text that needs more is not said: %i pairs of halves that meet one a round', (pairs) => {
    expect(ROUNDS_MOST).toBe(16)
    const text = nested(pairs)
    const asked = { times: 0, signs: 0 }
    const back = withoutSecrets(text, MOST, asked)
    const walk = { times: 0 }
    leftByFile(text, walk)
    // Each round asks the answer in three readings at the most; the check of a file alone asks as it did.
    expect(asked.times - walk.times).toBeLessThanOrEqual(3 * ROUNDS_MOST)
    expect(back).toBe(LEFT_OUT)
  })

  it('are enough for an answer with a dozen values, each under the name of its secret: the other lines are said', () => {
    const text = ['Here are the settings.', ...NAME_LINES.flatMap((name, at) => [name, VALUE_LINES[at % 4](smallValue(40 + at))]), 'That is all.'].join('\n')
    const back = withoutSecrets(text, MOST)
    expect(back).not.toBe(LEFT_OUT)
    expect(back.split('\n')).toEqual(expect.arrayContaining(['Here are the settings.', 'That is all.']))
  })
})
