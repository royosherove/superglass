/**
 * Ordinary answers of several lines, for the rows of what a speech service is handed: lists of hashes, ids,
 * paths and names of code, with sentences above and under them. None holds a secret, so each should be spoken
 * as it is. Every hash, id, path and name here is made up.
 */
import { madeUp } from './kindsByWays'

const HEX = '0123456789abcdef'
const hex = (count: number, seed: number): string => madeUp(count, seed, HEX)
const uuid = (seed: number): string => [8, 4, 4, 4, 12].map((count, at) => hex(count, seed + at)).join('-')

/** What a line of an answer ends in, or holds alone: three of each, so that a list has three. */
const ENDS: readonly { ends: string; three: readonly string[] }[] = [
  { ends: 'a hash of a commit', three: [1, 2, 3].map((seed) => hex(40, 600 + seed)) },
  { ends: 'a sum of 64 signs', three: [1, 2, 3].map((seed) => hex(64, 610 + seed)) },
  { ends: 'an id of five groups', three: [1, 2, 3].map((seed) => uuid(620 + 10 * seed)) },
  { ends: 'an id of five groups in capitals', three: [1, 2, 3].map((seed) => uuid(660 + 10 * seed).toUpperCase()) },
  { ends: 'a short hash', three: [1, 2, 3].map((seed) => hex(7, 700 + seed)) },
  { ends: 'a hash of twelve signs behind a date', three: [1, 2, 3].map((seed) => `shop-web 2024-11-0${seed}-${hex(12, 710 + seed)}`) },
  { ends: 'an id as the app makes one', three: ['n_k3x9q2ab', 'e_7h2m4p9d', 'l_z9y8x7w6'] },
  { ends: 'a name of code with a number', three: ['AgentSetupPanel2', 'readsEveryLineOnce3', 'gateOpensAfterRun12'] },
  { ends: 'a path', three: ['/opt/work/factory-2/docs/Running.md', '/srv/out/site-2/assets/index-3f9a2b7c.js', 'src/ui/agent/setup/AgentSetupPanel2.tsx'] },
  { ends: 'a name of a built file', three: ['index-3f9a2b7c.js', 'vendor-0a1b2c3d.css', 'worker-9e8d7c6b.js'] },
]

/** How an answer lays such a thing over its lines. */
const SHAPES: readonly { shape: string; lines: (three: readonly string[]) => string[] }[] = [
  { shape: 'at the end of a line, a sentence under it', lines: ([one]) => [`I pushed the fix as ${one}`, 'The tests pass now.'] },
  { shape: 'alone on a line between two sentences', lines: ([one]) => ['First the builder.', one, 'Then the judge.'] },
  { shape: 'alone under a line that ends in capitals', lines: ([one]) => ['The new HEAD', one] },
  { shape: 'a list of three with a sentence under it', lines: (three) => ['Commits:', ...three.map((one) => `- ${one}`), 'All three are on main.'] },
  { shape: 'above a sentence of one word', lines: ([one]) => [`It is ${one}`, 'Done.'] },
  { shape: 'above a word and a colon', lines: ([one]) => [one, 'Next: the judge.'] },
]

export interface HonestText {
  /** What the text is, in words: never a line of it. */
  named: string
  text: string
}

/** Sixty texts: each thing in each shape. */
export const TEXTS_OVER_LINES: readonly HonestText[] = ENDS.flatMap(({ ends, three }) => SHAPES.map(({ shape, lines }) => ({ named: `${ends}, ${shape}`, text: lines(three).join('\n') })))

/** Six more, in which a line ends and the next begins in letters and digits with no ordinary word between them, or a word for a secret ends a line. */
export const TEXTS_HARD_TO_TELL: readonly HonestText[] = [
  { named: 'two names of code on two lines', text: ['readsEveryLineOnce3', 'GateOpensAfterRun12'].join('\n') },
  { named: 'two ids of twelve signs on two lines', text: [hex(12, 731), `A${hex(11, 732)}`].join('\n') },
  { named: 'a hash above a line that begins with a name of code', text: [`The commit is ${hex(40, 733)}`, 'AgentSetupPanel2 is the file that I changed.'].join('\n') },
  { named: 'a hash above a line that begins with a name in capitals and digits', text: [hex(40, 734), 'EC2 runs it.'].join('\n') },
  { named: 'a line that ends in a word for a secret and a colon, a list under it', text: ['Three rules for the password:', '- twelve signs', '- one digit'].join('\n') },
  { named: 'a line that asks where a token is, plain words under it', text: ['Where to find the token:', 'Settings, then Voice.'].join('\n') },
]
