import { HONEST_NINE, ORDINARY_TEXTS } from './honestSaid'
import { TEXTS_HARD_TO_TELL, TEXTS_OVER_LINES } from './honestOverLines'
import { BESIDE_WAYS, CUT_WAYS, PLAIN_WAYS, RUN_KINDS, TOLD_KINDS, UNSEEN_WAYS, WIDE_WAYS, cutAt, madeUp, madeUpKey } from './kindsByWays'
import type { Kind } from './kindsByWays'
import { sownText } from './sownTexts'

/**
 * Made texts for the rows that hold what the walks of ../withoutSecrets.ts leave out: sown texts, made-up values
 * of every kind in every way that the rows of this folder lay them, and values cut over lines with marks of
 * Markdown around, inside and between their parts. Every value here is made up, the same at every run.
 */

const FIRST = 'First the builder.'
const LAST = 'Then the judge.'
const KINDS: readonly Kind[] = [...TOLD_KINDS, ...RUN_KINDS]

/** Lines that hold nothing once their marks are gone, an empty line among them. */
const MARK_LINES: readonly string[] = ['', '***', '---', '<br>', '<!-- note -->', '&nbsp;', '__', '<hr/>', '>', '<details>', '   ']

/** What stands around a part of a value on its line. */
const AROUND: readonly ((part: string) => string)[] = [
  (part) => part,
  (part) => `**${part}**`,
  (part) => `> ${part}`,
  (part) => `${part}<br>`,
  (part) => `_${part}_`,
  (part) => `<${part}>`,
  (part) => `- ${part}`,
  (part) => `| ${part} |`,
  (part) => `${part}\\`,
  (part) => `  ${part}  `,
  (part) => `<!--${part}-->`,
  (part) => `&${part};`,
]

/** A mark of Markdown laid inside a part, behind half of its signs. */
const INSIDE: readonly ((head: string, tail: string) => string)[] = [
  (head, tail) => `**${head}**${tail}`,
  (head, tail) => `${head}~~${tail}~~`,
  (head, tail) => `__${head}____${tail}__`,
  (head, tail) => `${head}\\${tail}`,
  (head, tail) => `${head}<b>${tail}</b>`,
  (head, tail) => `${head}&#8203;${tail}`,
  (head, tail) => `${head}<!-- -->${tail}`,
]

/** Numbers under a bound, the same in the same order for the same seed. */
function drawer(seed: number): (under: number) => number {
  let state = seed * 2 + 1
  return (under) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor(state / 65536) % under
  }
}

/** A value of a kind cut over two to four lines as the seed draws: each part with something around it, some with a mark inside, and now and then a line of marks between two parts. */
function cutText(seed: number): string {
  const draw = drawer(seed)
  const one = KINDS[seed % KINDS.length]
  const [head, rest] = cutAt(one, 2 + draw(Math.max(1, one.value.length - 4)))
  const parts = [head]
  for (let left = rest; left !== ''; ) {
    const cut = parts.length === 3 || left.length < 8 || draw(2) === 0 ? left.length : 1 + draw(left.length - 1)
    parts.push(left.slice(0, cut))
    left = left.slice(cut)
  }
  const lines = parts.flatMap((part, at) => {
    const marked = draw(4) === 0 && part.length > 3 ? INSIDE[draw(INSIDE.length)](part.slice(0, part.length >> 1), part.slice(part.length >> 1)) : part
    return [...(at > 0 && draw(3) === 0 ? [MARK_LINES[draw(MARK_LINES.length)]] : []), AROUND[draw(AROUND.length)](marked)]
  })
  const all = [...(draw(4) === 0 ? [] : [FIRST]), ...lines, ...(draw(4) === 0 ? [] : [LAST])]
  return all.join(draw(5) === 0 ? '\r\n' : '\n')
}

/** A key with the head of a speech service, made up: whole on a line, and cut behind its head and inside its run. */
const SPEECH_HEAD = ['sk', 'car', ''].join('_')
const speechKey = (count: number): string => SPEECH_HEAD + madeUp(count, 700 + count, 'abcdefghijklmnopqrstuvwxyz0123456789')
const SPEECH_TEXTS: readonly string[] = [24, 32, 48].flatMap((count) => {
  const key = speechKey(count)
  return [
    [FIRST, key, LAST],
    [FIRST, `The key is ${SPEECH_HEAD}`, key.slice(SPEECH_HEAD.length), LAST],
    [`${key.slice(0, 12)}`, '', `${key.slice(12)}`, LAST],
    [FIRST, `**${key.slice(0, 9)}`, `${key.slice(9)}**`],
  ].map((lines) => lines.join('\n'))
})

/** The texts, in an order that stays: 3,000 sown, 3,000 cut, every kind in every way, and what the rows of the folder know by name. */
export const TEXTS_FOR_WALKS: readonly string[] = [
  ...Array.from({ length: 3000 }, (_, seed) => sownText(seed)),
  ...Array.from({ length: 3000 }, (_, seed) => cutText(seed)),
  ...[...PLAIN_WAYS, ...UNSEEN_WAYS, ...CUT_WAYS, ...BESIDE_WAYS, ...WIDE_WAYS].flatMap((way) => KINDS.map((one) => way.lay(one).text)),
  ...TEXTS_OVER_LINES.map(({ text }) => text),
  ...TEXTS_HARD_TO_TELL.map(({ text }) => text),
  ...KINDS.map((one) => one.said),
  ...SPEECH_TEXTS,
  [FIRST, ...madeUpKey(), LAST].join('\n'),
  madeUpKey().join('\r\n'),
  ...ORDINARY_TEXTS,
  HONEST_NINE.join('\n'),
  '',
  '\n\n',
]
