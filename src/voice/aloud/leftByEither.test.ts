import { describe, expect, it } from 'vitest'
import { leftAsWritten } from './linesAsWritten'
import { RUN_KINDS, TOLD_KINDS, cutAt } from './testing/kindsByWays'
import type { Kind } from './testing/kindsByWays'
import { LEFT_OUT, ROUNDS_MOST, leftByFile, withoutSecrets } from './withoutSecrets'

const MOST = 1_000_000
const KINDS: readonly Kind[] = [...TOLD_KINDS, ...RUN_KINDS]
const FIRST = 'First the builder.'
const LAST = 'Then the judge.'
const MORE = 'and so on.'

/** The places of the lines that the check of a file and the walk of the lines as written leave out between them; null where one of the two says that the sentence is all that may be said. */
function leftWritten(text: string): ReadonlySet<number> | null {
  const byFile = leftByFile(text)
  const byWalk = byFile === null ? null : leftAsWritten(text, LEFT_OUT, ROUNDS_MOST, { times: 0 }, { signs: 0 })
  return byFile === null || byWalk === null ? null : new Set([...byFile, ...byWalk])
}

/** The lines that come back more often than they stand at a place that is not among `left`, the sentence once more than it stood; every line of the text where the sentence alone was to come back and more does. */
function stillSaid(text: string, left: ReadonlySet<number> | null): string[] {
  const lines = text.split('\n')
  const back = withoutSecrets(text, MOST)
  if (left === null) return back === LEFT_OUT ? [] : lines
  const may = new Map<string, number>([[LEFT_OUT, 1]])
  lines.forEach((line, at) => {
    if (!left.has(at)) may.set(line, (may.get(line) ?? 0) + 1)
  })
  return back.split('\n').filter((line) => {
    const more = (may.get(line) ?? 0) - 1
    may.set(line, more)
    return more < 0
  })
}

/** A number under `under`, the same for the same seed and turn. */
const drawn = (seed: number, turn: number, under: number): number => (Math.imul(seed * 64 + turn + 1, 2654435761) >>> 8) % under

/** The words around a value in three parts, cut at two places of the value. */
function inThree(one: Kind, draw: (under: number) => number): [string, string, string] {
  const first = 3 + draw((one.value.length >> 1) - 3)
  const [head, rest] = cutAt(one, first)
  const second = 3 + draw(one.value.length - first - 5)
  return [head, rest.slice(0, second), rest.slice(second)]
}

const MARK_LINES = ['', '***', '---', '<br>', '<!-- note -->', '&nbsp;', '__', '<hr/>', '>', '<details>']
const WRAPS: readonly ((part: string) => string)[] = [(part) => part, (part) => `**${part}**`, (part) => `> ${part}`, (part) => `${part}<br>`, (part) => `\\${part}`, (part) => `_${part}_`]
const LIST_MARKS = ['- ', '* ', '1. ', '| ']

/** The lines of a value that lies over a line break, or two, by the halves or the three parts that it is cut in. */
const SHAPES: readonly { shape: string; parts: 2 | 3; lines: (parts: string[], draw: (under: number) => number) => string[] }[] = [
  { shape: 'its rest alone in a tag on the lower line', parts: 2, lines: ([above, below]) => [above, `<${below}>`] },
  { shape: 'its rest alone in a comment on the lower line', parts: 2, lines: ([above, below]) => [above, `<!--${below}-->`] },
  { shape: 'its rest alone in the form of an entity on the lower line', parts: 2, lines: ([above, below]) => [above, `&${below};`] },
  { shape: 'its head alone in a tag or a comment on the upper line', parts: 2, lines: ([above, below], draw) => [draw(2) === 0 ? `<${above}>` : `<!--${above}-->`, below] },
  { shape: 'a line of marks between its halves', parts: 2, lines: ([above, below], draw) => [above, MARK_LINES[draw(MARK_LINES.length)], below] },
  { shape: 'over three lines, each part in marks', parts: 3, lines: (parts, draw) => parts.map((part) => WRAPS[draw(WRAPS.length)](part)) },
  { shape: 'its rest as an item of a list', parts: 2, lines: ([above, below], draw) => [above, LIST_MARKS[draw(LIST_MARKS.length)] + below] },
  { shape: 'over three lines as they are', parts: 3, lines: (parts) => parts },
]
const SOWN = KINDS.length * SHAPES.length * 16

/** A seeded text: a kind of value in a shape, cut at places and joined by line ends that the seed draws. */
function sown(seed: number): { name: string; text: string } {
  let turn = 0
  const draw = (under: number): number => drawn(seed, turn++, under)
  const one = KINDS[seed % KINDS.length]
  const { shape, parts, lines } = SHAPES[Math.floor(seed / KINDS.length) % SHAPES.length]
  const cut = parts === 3 ? inThree(one, draw) : cutAt(one, 3 + draw(one.value.length - 6))
  const end = draw(4) === 0 ? '\r\n' : '\n'
  return { name: `${seed}: ${one.kind}, ${shape}`, text: [FIRST, ...lines(cut, draw), LAST].join(end) }
}

const kindOf = (name: string): Kind => KINDS.find((one) => one.kind === name)!
const cutOf = (name: string, signs: number): [string, string] => cutAt(kindOf(name), signs)
const [run32, run40] = RUN_KINDS.map(({ value }) => value)

/** Texts by name: the lines of each, and the places that the check of a file and the walk of the lines as written leave out of it. */
const NAMED: readonly { name: string; lines: string[]; end?: string; left: number[] }[] = [
  { name: 'the rest of a Slack token in a tag, then words', lines: (([above, below]) => [above, `<${below}>`, MORE, LAST])(cutOf('a Slack token', 29)), left: [0, 1] },
  { name: 'the head of the address of a database in a comment, between lines that end with a return too', lines: (([above, below]) => [FIRST, `<!--${above}-->`, below, LAST])(cutOf('a password in the address of a database', 3)), end: '\r\n', left: [1, 2] },
  { name: 'the rest of a secret access key in a tag', lines: (([above, below]) => [above, `<${below}>`, LAST])(cutOf('a secret access key', 28)), left: [0, 1] },
  { name: 'the rest of the address of a hook in a tag, then words', lines: (([above, below]) => [above, `<${below}>`, MORE, LAST])(cutOf('the address of a hook', 30)), left: [0, 1] },
  { name: 'the rest of a secret access key in the form of an entity', lines: (([above, below]) => [above, `&${below};`, LAST])(cutOf('a secret access key', 28)), left: [0, 1] },
  { name: 'the longer rest of a Slack token in a tag', lines: (([above, below]) => [above, `<${below}>`, LAST])(cutOf('a Slack token', 27)), left: [0, 1] },
  { name: 'the head of a key of a model provider in a tag behind a letter', lines: (([above, below]) => [FIRST, `<x${above}>`, below, LAST])(cutOf('a key of a model provider', 15)), left: [1, 2] },
  { name: 'the rest of a secret in a line of settings in a tag, then words', lines: (([above, below]) => [above, `<${below}>`, MORE, LAST])(cutOf('a secret in a line of settings', 11)), left: [0, 1] },
  { name: 'the rest of a key of Bedrock in a tag, then words', lines: (([above, below]) => [above, `<${below}>`, MORE, LAST])(cutOf('a key of Bedrock', 103)), left: [0, 1] },
  { name: 'the head of the address of a database in a tag', lines: (([above, below]) => [`<${above}>`, below, LAST])(cutOf('a password in the address of a database', 7)), left: [0, 1] },
  { name: 'a named key over three lines with marks in its name and its value', lines: [`A~PI_KEY=${run32.slice(0, 3)}`, `\\${run32.slice(3, 8)}<br>${run32.slice(8, 16)}`, `${run32.slice(16, 31)}_${run32.slice(31)}`, LAST, LAST], left: [1, 2] },
  { name: 'a token sent with a request, two lines of marks, then its rest', lines: [FIRST, `\\Authorization: Bearer ${run40.slice(0, 18)}`, '__', '<hr/>', run40.slice(18), LAST], left: [1, 2, 4, 5] },
]

describe('a line that the check of a file or the walk of the lines as written leaves out', () => {
  it('is in nothing that comes back: every kind in every shape, at sixteen cuts', () => {
    const tally = { texts: 0, theSentenceAlone: 0, linesLeftOut: 0 }
    const said: string[] = []
    for (let seed = 0; seed < SOWN; seed++) {
      const { name, text } = sown(seed)
      const left = leftWritten(text)
      tally.texts++
      if (left === null) tally.theSentenceAlone++
      else tally.linesLeftOut += left.size
      if (stillSaid(text, left).length > 0) said.push(name)
    }
    expect(said).toEqual([])
    expect(tally).toEqual({ texts: 4096, theSentenceAlone: 0, linesLeftOut: 4405 })
  }, 60_000)

  it('is in nothing that comes back, by name', () => {
    expect(NAMED.length).toBe(12)
    const texts = NAMED.map(({ name, lines, end }) => ({ name, text: lines.join(end ?? '\n') }))
    expect(texts.filter(({ text }) => stillSaid(text, leftWritten(text)).length > 0).map(({ name }) => name)).toEqual([])
    expect(texts.map(({ name, text }) => ({ name, left: [...(leftWritten(text) ?? [])].sort((one, other) => one - other) }))).toEqual(NAMED.map(({ name, left }) => ({ name, left })))
  })
})
