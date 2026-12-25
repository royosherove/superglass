/**
 * Made-up secrets of many kinds, each laid into a text in many ways, for the rows of what a speech service is
 * handed. No value is typed: each is counted out by `madeUp` and joined to its head in the row, so that no file
 * holds a key of a true shape.
 */

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'
const BOTH = LETTERS + DIGITS

/** `count` signs of `signs`, the same for the same `seed`. */
export function madeUp(count: number, seed: number, signs = BOTH): string {
  let state = seed
  let out = ''
  for (let at = 0; at < count; at++) {
    state = (state * 1103515245 + 12345) % 2147483648
    out += signs[Math.floor(state / 65536) % signs.length]
  }
  return out
}

const CAPITALS = LETTERS.slice(0, 26) + DIGITS
const HEX = 'abcdef' + DIGITS
const BASE64 = `${BOTH}+/`

export interface Kind {
  kind: string
  /** The value as an answer would write it, with what stands around it on its line. */
  said: string
  /** The made-up value alone. */
  value: string
}

const kind = (name: string, value: string, said: (value: string) => string = (one) => one): Kind => ({ kind: name, said: said(value), value })
const join = (head: string, body: string): string => head + body

/** The kinds with a head or a name that tells them. */
export const TOLD_KINDS: readonly Kind[] = [
  kind('an access key id', join('AKI', `A${madeUp(16, 1, CAPITALS)}`), (one) => `aws_access_key_id = ${one}`),
  kind('a secret access key', madeUp(40, 2, BASE64), (one) => `aws_secret_access_key = ${one}`),
  kind('a GitHub token', join('gh', `p_${madeUp(36, 3)}`)),
  kind('a fine GitHub token', join('github_', `pat_${madeUp(40, 4)}`)),
  kind('a Slack token', join('xox', `b-${madeUp(12, 5, DIGITS)}-${madeUp(24, 6)}`)),
  kind('a live key of a payment service', join('sk_', `live_${madeUp(24, 7)}`)),
  kind('a key of Google', join('AI', `za${madeUp(35, 8)}`)),
  kind('a key of a model provider', join('sk', `-${madeUp(40, 9)}`)),
  kind('a second key of a model provider', join('sk-', `ant-${madeUp(40, 10)}`)),
  kind('a signed web token', join('ey', `J${madeUp(20, 11)}.${join('ey', `J${madeUp(30, 12)}`)}.${madeUp(30, 13)}`)),
  kind('a password set to a value', madeUp(12, 14), (one) => `password = ${one}`),
  kind('a key in a line of JSON', madeUp(24, 15), (one) => `"api_key": "${one}"`),
  kind('a token sent with a request', madeUp(32, 16), (one) => `Authorization: Bearer ${one}`),
  kind('a password in the address of a database', madeUp(16, 17), (one) => `postgres://app:${one}@db.example.com:5432/shop`),
  kind('a password in the address of a page', madeUp(16, 18), (one) => `https://deploy:${one}@git.example.com/team/shop.git`),
  kind('a token of npm', join('np', `m_${madeUp(36, 19)}`)),
  kind('a token of GitLab', join('glp', `at-${madeUp(20, 20)}`)),
  kind('a key of SendGrid', join('S', `G.${madeUp(22, 21)}.${madeUp(43, 22)}`)),
  kind('a key of Twilio', join('S', `K${madeUp(32, 23, HEX)}`)),
  kind('a token of Hugging Face', join('h', `f_${madeUp(34, 24)}`)),
  kind('a key in a storage address', `${madeUp(86, 25, BASE64)}==`, (one) => `DefaultEndpointsProtocol=https;AccountName=shop;${join('Account', 'Key=')}${one};EndpointSuffix=core.example.net`),
  kind('a secret in a line of settings', madeUp(24, 26), (one) => `SECRET_KEY=${one}`),
  kind('the address of a hook', `T${madeUp(8, 27, CAPITALS)}/B${madeUp(8, 28, CAPITALS)}/${madeUp(24, 29)}`, (one) => `https://${join('hooks.sl', 'ack.com/services/')}${one}`),
  kind('a password handed to a command', madeUp(12, 30), (one) => `sshpass -p ${one} ssh build.example.com`),
  kind('a second live key of a payment service', join('rk_', `live_${madeUp(24, 31)}`)),
  kind('an access key id of a role', join('ARO', `A${madeUp(16, 32, CAPITALS)}`)),
  kind('an access key id of a third head', join('A3', `T${madeUp(17, 33, CAPITALS)}`)),
  kind('a key of Bedrock', join('ABS', `K${madeUp(120, 34, BASE64)}`)),
  kind('a second key of Bedrock', join('bedrock-api-', `key-${madeUp(40, 35)}`)),
]

/** Three runs that bear no known head. */
export const RUN_KINDS: readonly Kind[] = [32, 40, 64].map((count, at) => kind(`a run of ${count} signs`, madeUp(count, 40 + at)))

/** The words that an answer would write around a value, cut in two behind so many signs of the value. */
export const cutAt = (one: Kind, signs: number): [string, string] => {
  const cut = one.said.indexOf(one.value) + signs
  return [one.said.slice(0, cut), one.said.slice(cut)]
}

/** The five lines of a made-up private key: its three body lines have 64 signs each, as a tool writes them. */
export function madeUpKey(name = 'RSA PRIVATE'): string[] {
  return [`-----BEGIN ${name} ${'KEY-----'}`, ...[50, 51, 52].map((seed) => madeUp(64, seed, BASE64)), `-----END ${name} ${'KEY-----'}`]
}

const from = (...points: number[]): string => String.fromCodePoint(...points)
/** A space of no width, and a joiner of words. */
const UNSEEN = [0x200b, 0x2060]
const FIRST = 'First the builder.'
const LAST = 'Then the judge.'

export interface Way {
  way: string
  /** The text with the kind laid in, and its honest lines that are lines of their own. */
  lay: (one: Kind) => { text: string; around: string[] }
}

const middle = (line: string, around = [FIRST, LAST]): { text: string; around: string[] } => ({ text: [FIRST, line, LAST].join('\n'), around })
const way = (name: string, line: (said: string) => string): Way => ({ way: name, lay: ({ said }) => middle(line(said)) })
const within = (one: Kind, value: string): string => one.said.replace(one.value, value)

/** The ways that need no more than a line to be read as it is written. */
export const PLAIN_WAYS: readonly Way[] = [
  way('alone, the middle line of three', (said) => said),
  way('in the middle of a sentence', (said) => `I found ${said} in the old notes, so mind it.`),
  { way: 'in one long line with no break', lay: ({ said }) => ({ text: `${FIRST} After that I found ${said} in the old notes. ${LAST}`, around: [] }) },
  { way: 'inside a fenced block of code', lay: ({ said }) => ({ text: [FIRST, '```', said, '```', LAST].join('\n'), around: [FIRST, '```', LAST] }) },
  way('between two grave accents', (said) => `Set \`${said}\` there.`),
  way('in quotation marks', (said) => `It said "${said}" at the end.`),
  way('in brackets', (said) => `The old value (${said}) is gone.`),
  { way: 'in a row of a table', lay: ({ said }) => ({ text: ['| Name | Value |', '| --- | --- |', `| Deploy | ${said} |`, LAST].join('\n'), around: ['| Name | Value |', '| --- | --- |', LAST] }) },
  way('behind a list mark', (said) => `- ${said}`),
  way('behind a name and a colon', (said) => `Deploy: ${said}`),
  { way: 'with a carriage return for each line feed', lay: ({ said }) => ({ text: [FIRST, said, LAST].join('\r'), around: [] }) },
  { way: 'with a line separator for each line feed', lay: ({ said }) => ({ text: [FIRST, said, LAST].join(from(0x2028)), around: [] }) },
]

/** The ways that hide a value behind signs that draw nothing. */
export const UNSEEN_WAYS: readonly Way[] = [
  { way: 'with one sign that draws nothing in its middle', lay: (one) => middle(within(one, `${one.value.slice(0, one.value.length >> 1)}${from(UNSEEN[0])}${one.value.slice(one.value.length >> 1)}`)) },
  { way: 'with a sign that draws nothing between all its letters', lay: (one) => middle(within(one, [...one.value].join(from(UNSEEN[1])))) },
]

/** The words that an answer would write around a value, cut in two at the middle of the value: the value lies over a line break. */
const halves = (one: Kind): [string, string] => {
  const cut = one.said.indexOf(one.value) + (one.value.length >> 1)
  return [one.said.slice(0, cut), one.said.slice(cut)]
}

/** The ways that lay a value over a line break. */
export const CUT_WAYS: readonly Way[] = [
  { way: 'cut in two at its middle, each half on its line', lay: (one) => ({ text: [FIRST, ...halves(one), LAST].join('\n'), around: [FIRST, LAST] }) },
  {
    way: 'cut in two at its middle, with words before the first half and behind the second',
    lay: (one) => ({ text: [FIRST, `I found ${halves(one)[0]}`, `${halves(one)[1]} in the old notes.`, LAST].join('\n'), around: [FIRST, LAST] }),
  },
]

/** Signs that draw nothing, by their numbers: a form feed, a tab of lines, a separator of units, a soft hyphen, a space of no width, a joiner of no width, a joiner of words, a mark of the byte order. */
const BESIDE_SIGNS: readonly number[] = [0x0c, 0x0b, 0x1f, 0xad, 0x200b, 0x200d, 0x2060, 0xfeff]

/** What stands at the other side of such a sign, right beside a value. */
const BESIDE: readonly { side: string; lay: (value: string, sign: string) => string }[] = [
  { side: 'a letter before it', lay: (value, sign) => `x${sign}${value}` },
  { side: 'a word before it', lay: (value, sign) => `value${sign}${value}` },
  { side: 'a digit before it', lay: (value, sign) => `7${sign}${value}` },
  { side: 'a word behind it', lay: (value, sign) => `${value}${sign}next` },
]

/** The ways that lay one sign that draws nothing right beside a value: in the words of its own line, and bare in a sentence. */
export const BESIDE_WAYS: readonly Way[] = BESIDE_SIGNS.flatMap((point) =>
  BESIDE.flatMap(({ side, lay }): Way[] => [
    { way: `with the sign ${point.toString(16)} and ${side}, in the words of its line`, lay: (one) => middle(within(one, lay(one.value, from(point)))) },
    { way: `with the sign ${point.toString(16)} and ${side}, bare in a sentence`, lay: (one) => middle(`The old one was ${lay(one.value, from(point))} and it is gone.`) },
  ]),
)

/** A text with each of its signs turned by `turn`, which is handed and answers the number of a sign. */
const turned = (text: string, turn: (point: number) => number): string => from(...[...text].map((sign) => turn(sign.codePointAt(0)!)))
const between = (point: number, first: number, last: number): boolean => point >= first && point <= last
/** Every letter, digit and mark of the plain set as its sign of full width. */
const wide = (text: string): string => turned(text, (point) => (between(point, 0x21, 0x7e) ? point + 0xfee0 : point))
/** Every letter and digit as its sign of one width in the mathematical set. */
const mathematical = (text: string): string =>
  turned(text, (point) => (between(point, 65, 90) ? point - 65 + 0x1d670 : between(point, 97, 122) ? point - 97 + 0x1d68a : between(point, 48, 57) ? point - 48 + 0x1d7f6 : point))
const wideDigits = (text: string): string => turned(text, (point) => (between(point, 48, 57) ? point + 0xfee0 : point))

/** The ways that write a value in signs that read as the plain letters and digits and are others. */
export const WIDE_WAYS: readonly Way[] = [
  { way: 'with its line in letters of full width', lay: (one) => middle(wide(one.said)) },
  { way: 'in letters of full width, the words around it plain', lay: (one) => middle(within(one, wide(one.value))) },
  { way: 'with its line in letters of one width of the mathematical set', lay: (one) => middle(mathematical(one.said)) },
  { way: 'with its digits in digits of full width', lay: (one) => middle(within(one, wideDigits(one.value))) },
]

/** How many signs of a value in a row may stand in what comes back: fewer than this. */
const IN_A_ROW = 8

/** Whether `back`, read without the signs that draw nothing, holds no eight signs in a row of a value: of a shorter value, not the value. */
export function holdsNone(back: string, value: string, bare: (text: string) => string): boolean {
  const read = bare(back)
  if (value.length < IN_A_ROW) return !read.includes(value)
  for (let at = 0; at + IN_A_ROW <= value.length; at++) if (read.includes(value.slice(at, at + IN_A_ROW))) return false
  return true
}

/** How often a sentence stands in a text. */
export const timesIn = (text: string, sentence: string): number => text.split(sentence).length - 1
