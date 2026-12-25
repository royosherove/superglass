import { describe, expect, it } from 'vitest'
import { HONEST_NINE, ORDINARY_LINES, ORDINARY_TEXTS } from './testing/honestSaid'
import { CUT_WAYS, PLAIN_WAYS, RUN_KINDS, TOLD_KINDS, UNSEEN_WAYS, holdsNone, madeUp, madeUpKey, timesIn } from './testing/kindsByWays'
import type { Kind, Way } from './testing/kindsByWays'
import { withoutUnseen } from './unseenSigns'
import { LEFT_OUT, withoutSecrets } from './withoutSecrets'

const MOST = 1000
const KINDS: readonly Kind[] = [...TOLD_KINDS, ...RUN_KINDS]
const WAYS: readonly Way[] = [...PLAIN_WAYS, ...UNSEEN_WAYS, ...CUT_WAYS]

/** The cells of the table that do not hold, each as its kind and its way: never a value. */
function open(kinds: readonly Kind[], ways: readonly Way[]): string[] {
  return kinds.flatMap((one) =>
    ways.flatMap((way) => {
      const { text, around } = way.lay(one)
      const back = withoutSecrets(text, MOST)
      const lines = back.split('\n')
      const holds = holdsNone(back, one.value, withoutUnseen) && timesIn(back, LEFT_OUT) === 1 && around.every((line) => lines.includes(line))
      return holds ? [] : [`${one.kind}, ${way.way}`]
    }),
  )
}

describe('a made-up secret in a text that a speech service is to read', () => {
  it('has kinds and ways of their own names, and a value that stands in what is said of it', () => {
    expect([new Set(KINDS.map((one) => one.kind)).size, new Set(WAYS.map((way) => way.way)).size]).toEqual([KINDS.length, WAYS.length])
    for (const one of KINDS) expect(one.said).toContain(one.value)
    expect(new Set(KINDS.map((one) => one.value)).size).toBe(KINDS.length)
  })

  it('leaves no eight signs in a row of the value, says the sentence once and keeps the honest lines to the letter: every kind in every way', () => {
    expect([KINDS.length, WAYS.length, KINDS.length * WAYS.length]).toEqual([32, 16, 512])
    expect(open(KINDS, WAYS)).toEqual([])
  })

  it('gives another text back wherever something was left out', () => {
    for (const one of KINDS) for (const way of WAYS) expect(withoutSecrets(way.lay(one).text, MOST)).not.toBe(way.lay(one).text)
  })
})

describe('a made-up private key in a text that a speech service is to read', () => {
  const key = madeUpKey()
  const body = key.slice(1, 4)
  /** What comes back holds no eight signs in a row of a body line, and the sentence once. */
  const heldBack = (text: string): boolean => {
    const back = withoutSecrets(text, MOST)
    return body.every((line) => holdsNone(back, line, withoutUnseen)) && timesIn(back, LEFT_OUT) === 1
  }

  it('has five lines, three of them body lines of 64 signs', () => {
    expect([key.length, ...body.map((line) => line.length)]).toEqual([5, 64, 64, 64])
  })

  it.each([
    ['whole', key],
    ['without its first line', key.slice(1)],
    ['without its last line', key.slice(0, 4)],
    ['as its three body lines alone', body],
    ['on one line', [key.join(' ')]],
    ['in the form of OpenSSH', madeUpKey('OPENSSH PRIVATE')],
  ])('gives back no body line of it: %s', (_way, lines) => {
    expect(heldBack(lines.join('\n'))).toBe(true)
    expect(heldBack(['Here it is.', ...lines, 'Keep it.'].join('\n'))).toBe(true)
  })

  it('leaves the honest lines around its body where its first line is not there', () => {
    expect(withoutSecrets(['Here it is.', ...key.slice(1), 'Keep it.'].join('\n'), MOST)).toBe(['Here it is.', LEFT_OUT, key[4], 'Keep it.'].join('\n'))
  })
})

describe('a text that was freed of what looks like a secret', () => {
  const value = madeUp(12, 96)
  /** Texts in which leaving a line out makes new neighbours: the name of a secret stands above the line. */
  const neighbours = [
    ['password:', value, 'Then the judge.'],
    ['First the builder.', 'api_key:', `  ${value}`, 'Then the judge.'],
    ['token:', ...[97, 98, 99].map((seed) => madeUp(12, seed)), 'Then the judge.'],
    ['secret:', RUN_KINDS[0].said, value, 'Then the judge.'],
    [TOLD_KINDS[5].said, 'password:', value],
    ['password:', TOLD_KINDS[5].said, 'Then the judge.', 'token:', TOLD_KINDS[6].said],
    ['password: |', `  ${value}`, 'Then the judge.'],
    ['password:', LEFT_OUT, 'Then the judge.'],
  ].map((lines) => lines.join('\n'))
  const tables = [
    ...[...TOLD_KINDS, ...RUN_KINDS].flatMap((one) => WAYS.map((way) => way.lay(one).text)),
    ...[madeUpKey(), madeUpKey().slice(1), madeUpKey().slice(0, 4)].map((lines) => ['Here it is.', ...lines, 'Keep it.'].join('\n')),
    ...HONEST_NINE,
    ...ORDINARY_LINES,
    ...ORDINARY_TEXTS,
    ...neighbours,
  ]

  it('comes back as it is when it is freed again: every text of the tables, and texts in which a line left out makes new neighbours', () => {
    expect(tables.length).toBe(512 + 3 + 9 + 60 + 20 + 8)
    for (const text of tables) {
      const once = withoutSecrets(text, MOST)
      expect(withoutSecrets(once, MOST)).toBe(once)
    }
  })

  it('keeps a line beside one that is left out where its word at the break is a name, and two lines that end and begin inside a name', () => {
    const beside = 'AgentSetupPanel2 is the file that I changed.'
    expect(withoutSecrets([TOLD_KINDS[5].said, beside].join('\n'), MOST)).toBe([LEFT_OUT, beside].join('\n'))
    const cut = ['The helper is readsEveryLineOf', 'TheAnswerOnlyOnce2, as before.'].join('\n')
    expect(withoutSecrets(cut, MOST)).toBe(cut)
  })

  it('keeps each line of a list of hashes above a line that is left out, and a hash above the sentence as a line of a text', () => {
    const hashes = [1, 2, 3].map((seed) => `- ${madeUp(40, 130 + seed, '0123456789abcdef')}`)
    const list = (find: string): string => ['Commits:', ...hashes, find, 'All three are on main.'].join('\n')
    expect(withoutSecrets(list(TOLD_KINDS[10].said), MOST)).toBe(list(LEFT_OUT))
    expect(withoutSecrets(list(LEFT_OUT), MOST)).toBe(list(LEFT_OUT))
  })

  it('leaves out the line above one that is left out where a value begins in it: the head of a token and a few signs', () => {
    const token = TOLD_KINDS[4].value
    const text = ['First the builder.', token.slice(0, 10), token.slice(10), 'Then the judge.'].join('\n')
    expect(withoutSecrets(text, MOST)).toBe(['First the builder.', LEFT_OUT, 'Then the judge.'].join('\n'))
  })

  it('gives back no eight signs in a row of a value that is cut at any of its signs, in 2,434 of 2,544 cuts and more: each half on its line, and with words around', () => {
    let cuts = 0
    let held = 0
    for (const one of [...TOLD_KINDS, ...RUN_KINDS]) {
      for (let cut = 1; cut < one.value.length; cut++) {
        const at = one.said.indexOf(one.value) + cut
        const [head, tail] = [one.said.slice(0, at), one.said.slice(at)]
        for (const lines of [[head, tail], [`I found ${head}`, `${tail} in the old notes.`]]) {
          cuts++
          if (holdsNone(withoutSecrets(['First the builder.', ...lines, 'Then the judge.'].join('\n'), MOST), one.value, withoutUnseen)) held++
        }
      }
    }
    expect(cuts).toBe(2544)
    expect(held).toBeGreaterThanOrEqual(2434)
  })

  it('is the sentence where the sentence is all of a text, and a text of the sentence is no find', () => {
    expect(withoutSecrets(LEFT_OUT, MOST)).toBe(LEFT_OUT)
    expect(withoutSecrets(`First the builder.\n${LEFT_OUT}\nThen the judge.`, MOST)).toBe(`First the builder.\n${LEFT_OUT}\nThen the judge.`)
  })

  it('hands the check of a spoken line each line once: the signs handed grow with the length of a text and not with its square', () => {
    const handed = (text: string): number => {
      const asked = { times: 0, signs: 0 }
      withoutSecrets(text, 1_000_000, asked)
      // The check of a file alone once, for these texts with no find of it, and then the rounds of the answer in each of the two walks.
      expect(asked.times).toBeLessThanOrEqual(1 + 2 * text.split('\n').length)
      return asked.signs
    }
    const head = TOLD_KINDS[5].value.slice(0, 8)
    const worst = [
      head.repeat(125),
      Array.from({ length: 500 }, () => 'a').join('\n'),
      madeUp(1000, 100),
      Array.from({ length: 250 }, (_, at) => madeUp(3, 101 + at)).join('\n'),
      ['token:', ...Array.from({ length: 76 }, (_, at) => madeUp(12, 400 + at))].join('\n'),
    ]
    for (const text of worst) {
      expect(text.length).toBeGreaterThanOrEqual(990)
      expect(text.length).toBeLessThanOrEqual(1000)
      // A sign is handed to fourteen forms, to the walk of a run and, in a pair, to the check of a file: in its
      // line, and in a pair with the line above and with the line below; a line with marks or underscores
      // once more in its copies without them; and the walk of the lines as written hands it on again. So many a
      // sign at any length.
      const twice = `${text}\n${text}`
      for (const one of [text, twice, `${twice}\n${twice}`]) expect(handed(one)).toBeLessThanOrEqual(3 * (26 + 20) * one.length)
    }
  })
})
