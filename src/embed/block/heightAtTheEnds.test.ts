import { describe, expect, it, vi } from 'vitest'
import { BLOCK_ATTRIBUTE, BLOCK_BOUND } from './blockForm'
import type { BlockOptions } from './blockOptions'
import { blockOf, bodyOf, marks } from './blockTestkit'
import { ENDS_READ, heightAtTheEnds } from './heightAtTheEnds'
import { readBlock } from './readBlock'

/**
 * The look at the two ends of a text is held to the reader of a block: for a text that the reader reads and
 * that writes no option twice, a height that the look answers is the height that the reader answers.
 */

const [QUOTE, BACKSLASH] = [marks(0x22), marks(0x5c)]

/** The height that the reader answers for a text, or the word with which it refuses the text. */
function readerSays(text: string): number | string | undefined {
  const read = readBlock(text)
  return 'refused' in read ? read.refused : read.height
}

/** A chance that is the same at every run: numbers from nought to one, by a seed. */
function chanceOf(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

const oneOf = <Thing>(chance: () => number, things: readonly Thing[]): Thing => things[Math.floor(chance() * things.length)]

/** The letters of the option as a stranger may write them into the names and values of a diagram. */
const LETTERS_OF_THE_OPTION: readonly string[] = [
  `,${QUOTE}height${QUOTE}:480}`,
  `{${QUOTE}height${QUOTE}:300,`,
  `,${QUOTE}height${QUOTE}:480,${QUOTE}view${QUOTE}:${QUOTE}3d${QUOTE}}`,
  `{${QUOTE}view${QUOTE}:${QUOTE}2d${QUOTE},${QUOTE}height${QUOTE}:777,`,
  `${QUOTE}height${QUOTE}:640`,
  'height',
  ':480}',
  BACKSLASH,
  `${BACKSLASH}${BACKSLASH}`,
  `${BACKSLASH}${QUOTE}`,
  QUOTE,
  '}',
  '{',
  ', ',
  'Sorting hall',
]

const lettersBy = (chance: () => number): string => Array.from({ length: 1 + Math.floor(chance() * 3) }, () => oneOf(chance, LETTERS_OF_THE_OPTION)).join('')

/** A made-up diagram that bears the letters of the option at its head and at its foot: an object, a text, a number or a list. */
function diagramBy(chance: () => number): unknown {
  const text = lettersBy(chance)
  return oneOf(chance, [
    text,
    480,
    [text, { height: 480 }, 480],
    { height: 480, [text]: text },
    { [text]: text, height: 480 },
    { name: text, inner: { view: '3d', height: 300 } },
    { height: 300, view: '2d', name: text, rooms: [{ height: 480 }] },
  ])
}

const BLANKS = ['', ' ', '\n  ', '\t', '\r\n      ']

/** The members of an object written by hand in their order, with the same blank between every two marks. */
function writtenByHand(members: readonly (readonly [key: string, value: string])[], blank: string): string {
  return `${blank}{${blank}${members.map(([key, value]) => `${JSON.stringify(key)}${blank}:${blank}${value}`).join(`${blank},${blank}`)}${blank}}${blank}`
}

/** The text of the attribute of the block that the maker writes, as a parser of HTML hands it over. */
const madeText = (diagram: object, options: BlockOptions): string => bodyOf(blockOf(diagram, options).div).querySelector('div')!.getAttribute(BLOCK_ATTRIBUTE.written)!

const VIEWS = [undefined, '2d', '3d'] as const
const HEIGHTS = [undefined, 100, 512, 4000]

describe('the height that the two ends of a block say', () => {
  it('is the height that the reader answers, for the block that the maker writes of made-up diagrams with every set of the two options', () => {
    const chance = chanceOf(2394)
    for (let seeded = 0; seeded < 12; seeded++) {
      const diagram = { name: lettersBy(chance), holds: diagramBy(chance) }
      for (const view of VIEWS) {
        for (const height of HEIGHTS) {
          const text = madeText(diagram, { view, height })
          expect([text, heightAtTheEnds(text)]).toEqual([text, height])
          expect(readerSays(text)).toBe(height)
        }
      }
    }
  })

  it('stands at the foot of a block of the maker: the options are written after the diagram, in the order of the table', () => {
    expect(madeText({ name: 'Cold store' }, { height: 512 }).endsWith(',"height":512}')).toBe(true)
    expect(madeText({ name: 'Cold store' }, { height: 512, view: '3d' }).endsWith(',"view":"3d","height":512}')).toBe(true)
  })

  it('is the height that the reader answers for the six orders of the three keys written by hand, with and without blanks', () => {
    const members = { diagram: ['diagram', '{"name":"Depot"}'], view: ['view', '"3d"'], height: ['height', '640'] } as const
    const orders = [
      ['diagram', 'view', 'height'],
      ['diagram', 'height', 'view'],
      ['view', 'diagram', 'height'],
      ['view', 'height', 'diagram'],
      ['height', 'diagram', 'view'],
      ['height', 'view', 'diagram'],
    ] as const
    for (const order of orders) {
      for (const blank of BLANKS) {
        const whole = writtenByHand(order.map((key) => members[key]), blank)
        const withoutAView = writtenByHand(order.filter((key) => key !== 'view').map((key) => members[key]), blank)
        const withoutAHeight = writtenByHand(order.filter((key) => key !== 'height').map((key) => members[key]), blank)
        expect([whole, heightAtTheEnds(whole), readerSays(whole)]).toEqual([whole, 640, 640])
        expect([withoutAView, heightAtTheEnds(withoutAView), readerSays(withoutAView)]).toEqual([withoutAView, 640, 640])
        expect([withoutAHeight, heightAtTheEnds(withoutAHeight), readerSays(withoutAHeight)]).toEqual([withoutAHeight, undefined, undefined])
      }
    }
  })

  it('is the height that the reader answers where a play stands beside it or beside the view, at either end', () => {
    const members = { diagram: ['diagram', '{"name":"Depot"}'], view: ['view', '"3d"'], play: ['play', '"auto"'], screen: ['screen', '"phone"'], names: ['names', '"off"'], height: ['height', '640'] } as const
    const options = [['play', 'height'], ['height', 'play'], ['view', 'play', 'height'], ['play', 'view', 'height'], ['height', 'view', 'play'], ['height', 'play', 'view'], ['view', 'height', 'play'], ['play', 'height', 'view'], ['screen', 'height'], ['view', 'play', 'screen', 'height'], ['height', 'view', 'play', 'screen'], ['names', 'height'], ['height', 'names'], ['height', 'screen', 'names']] as const
    for (const order of options.flatMap((set) => [['diagram', ...set], [...set, 'diagram']] as (keyof typeof members)[][])) {
      for (const blank of BLANKS) {
        const text = writtenByHand(order.map((key) => members[key]), blank)
        expect([text, heightAtTheEnds(text), readerSays(text)]).toEqual([text, 640, 640])
      }
    }
  })

  it('is seen beside every option at once in a block with no blanks, as the maker writes one', () => {
    for (const text of ['{"diagram":{},"view":"3d","play":"auto","screen":"computer","names":"off","height":640}', '{"height":640,"view":"3d","play":"auto","screen":"computer","names":"off","diagram":{}}', '{"diagram":{},"height":640,"view":"3d","play":"auto","screen":"computer","names":"off"}']) {
      expect([text, heightAtTheEnds(text), readerSays(text)]).toEqual([text, 640, 640])
    }
  })

  it('is never a height that the reader does not answer, for ten thousand blocks whose diagram bears the letters of the option', () => {
    const chance = chanceOf(368)
    const written = ['480', '100', '4000', '99', '4001', '480.0', '4.8e2', '-480', `${QUOTE}480${QUOTE}`, '1234567890'.repeat(3), 'null']
    const differ: string[] = []
    let answered = 0
    let unseen = 0
    for (let seeded = 0; seeded < 10_000; seeded++) {
      const members: [string, string][] = [['diagram', JSON.stringify(diagramBy(chance))]]
      if (chance() < 0.5) members.push(['view', JSON.stringify(oneOf(chance, ['2d', '3d', '4d']))])
      if (chance() < 0.7) members.push(['height', oneOf(chance, written)])
      // A member that is no option, with a key that ends as the option does behind a quotation mark of its own.
      if (chance() < 0.3) members.push([oneOf(chance, ['theme', `x${QUOTE}height`, `,${QUOTE}height`, `, ${QUOTE}height`]), oneOf(chance, ['480', JSON.stringify(lettersBy(chance))])])
      members.sort(() => chance() - 0.5)
      const text = writtenByHand(members, oneOf(chance, BLANKS))
      const [look, reader] = [heightAtTheEnds(text), readerSays(text)]
      if (typeof reader === 'string' || (look !== undefined && look !== reader)) differ.push(text)
      if (look !== undefined) answered++
      else if (reader !== undefined) unseen++
    }
    expect(differ).toEqual([])
    // Both happen among the ten thousand: a height that both answer, and one that the reader answers and the look does not see.
    expect([answered > 1000, unseen > 100]).toEqual([true, true])
  })

  it.each<[written: string, answered: number | undefined]>([
    ['99', undefined],
    ['100', 100],
    ['4000', 4000],
    ['4001', undefined],
    ['0480', undefined],
    ['480.5', undefined],
    ['480.0', undefined],
    ['-480', undefined],
    ['+480', undefined],
    ['4.8e2', undefined],
    ['48e1', undefined],
    ['4'.repeat(30), undefined],
    [`${QUOTE}480${QUOTE}`, undefined],
  ])('a height written %s at the foot or at the head is answered as %s', (written, answered) => {
    expect(heightAtTheEnds(`{"diagram":{},"height":${written}}`)).toBe(answered)
    expect(heightAtTheEnds(`{"diagram":{},"height":${written},"view":"2d"}`)).toBe(answered)
    expect(heightAtTheEnds(`{"height":${written},"diagram":{}}`)).toBe(answered)
    expect(heightAtTheEnds(`{"view":"2d","height":${written},"diagram":{}}`)).toBe(answered)
  })
})

describe('what the look costs', () => {
  /** The answer for a text, with the length of every text that a pattern was handed on the way. */
  function looked(text: string): { answer: number | undefined; handed: number[] } {
    const handed: number[] = []
    const exec = RegExp.prototype.exec
    const heard = vi.spyOn(RegExp.prototype, 'exec').mockImplementation(function (this: RegExp, letters: string) {
      handed.push(letters.length)
      return exec.call(this, letters)
    })
    try {
      return { answer: heightAtTheEnds(text), handed }
    } finally {
      heard.mockRestore()
    }
  }

  const HEAD = '{"diagram":"'
  const FOOT = '","height":512}'
  const around = (middle: string): string => `${HEAD}${'a'.repeat(ENDS_READ)}${middle}${'a'.repeat(ENDS_READ)}${FOOT}`

  it('reads fewer than 200 letters at each end', () => {
    expect(ENDS_READ).toBeLessThan(200)
  })

  it('hands its patterns the same letters of the longest block as of a short one, and never more than one end', () => {
    const short = looked(around(''))
    const longest = looked(around('a'.repeat(BLOCK_BOUND - around('').length)))
    expect(longest).toEqual(short)
    expect([short.answer, short.handed.length > 0, Math.max(...short.handed)]).toEqual([512, true, ENDS_READ])
  })

  it('answers the same whatever stands between the two ends', () => {
    const chance = chanceOf(77)
    for (let seeded = 0; seeded < 200; seeded++) expect(heightAtTheEnds(around(Array.from({ length: 40 }, () => lettersBy(chance)).join('')))).toBe(512)
  })

  it.each([
    ['spaces', ' '],
    ['digits', '7'],
    ['quotation marks', QUOTE],
  ])('answers nothing for ends that are all %s, and hands no pattern more than one end', (_what, mark) => {
    const { answer, handed } = looked(mark.repeat(3 * ENDS_READ))
    expect([answer, Math.max(...handed)]).toEqual([undefined, ENDS_READ])
  })
})

describe('what two ends cannot tell', () => {
  it('a text that writes the option twice gets the later one where it stands at the foot, as from the reader', () => {
    const text = '{"height":300,"diagram":{},"height":512}'
    expect([heightAtTheEnds(text), readerSays(text)]).toEqual([512, 512])
  })

  it('a foot that says a number that the option does not take answers nothing, whatever the head says', () => {
    const text = '{"height":300,"diagram":{},"height":99}'
    expect([heightAtTheEnds(text), readerSays(text)]).toEqual([undefined, undefined])
  })

  it('a text that writes the option twice may get the first one from the head where the reader answers the later one or none', () => {
    const laterInTheMiddle = '{"height":300,"height":512,"diagram":{}}'
    const laterNotTaken = '{"height":300,"height":"tall","diagram":{}}'
    expect([heightAtTheEnds(laterInTheMiddle), readerSays(laterInTheMiddle)]).toEqual([300, 512])
    expect([heightAtTheEnds(laterNotTaken), readerSays(laterNotTaken)]).toEqual([300, undefined])
  })

  it('a text that is no JSON, or JSON that holds no diagram, may get a height: one that the option takes', () => {
    const noJson = `{"height":300,"diagram":{${QUOTE}`
    const noDiagram = '{"drawing":{},"height":512}'
    expect([heightAtTheEnds(noJson), readerSays(noJson)]).toEqual([300, 'no JSON'])
    expect([heightAtTheEnds(noDiagram), readerSays(noDiagram)]).toEqual([512, 'no diagram'])
    expect(heightAtTheEnds('{"drawing":{},"height":4001}')).toBeUndefined()
  })

  it.each([
    ['a whole number written with a point', '{"diagram":{},"height":512.0}'],
    ['a whole number written with an exponent', '{"diagram":{},"height":5.12e2}'],
    ['a key written with an escape', `{"diagram":{},"he${BACKSLASH}u0069ght":512}`],
    ['another member between the option and the foot', '{"diagram":{},"height":512,"theme":"dark"}'],
    ['another member between the head and the option', '{"theme":"dark","height":512,"diagram":{}}'],
    ['more blanks at the foot than the look reads', `{"diagram":{},"height":512${' '.repeat(ENDS_READ)}}`],
  ])('%s is a height for the reader and none for the look', (_what, text) => {
    expect([heightAtTheEnds(text), readerSays(text)]).toEqual([undefined, 512])
  })
})
