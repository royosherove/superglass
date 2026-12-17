import { emitKeypressEvents } from 'node:readline'
import { NAME } from '../../src/name.mjs'
import { ANSWER_SOONEST_MS, typedAheadIsGone } from '../ask'
import type { Clock } from '../ask'
import type { Choice } from './choice'
import { thingSaid } from './list'
import type { Listed, Question, Thing } from './list'

/**
 * The questions of `start` at a terminal, as a small wizard: a box that says what comes, then one question for
 * each agent, answered by moving a highlight with the arrow keys and pressing Enter, then a box with what was
 * chosen. Nothing is typed, and the answer that sets everything up is the one that is highlighted first.
 * It draws on the stream of questions (standard error) and reads keys from standard input, which it turns from
 * reading by lines only while a question waits. It writes no file and starts no program: it hands back the
 * choice, or null where the person left (Ctrl-C) or the input ended, and the caller then writes nothing.
 */

/** The streams of a wizard and the environment that says how it may look. */
export interface WizardAt {
  input: NodeJS.ReadStream
  output: NodeJS.WriteStream
  env: NodeJS.ProcessEnv
  clock: Clock
}

/** One answer of a question: its words, and the things that it sets up. */
interface Answer {
  label: string
  /** How the answer is said in the box of what was chosen, for each thing of the question. */
  sets: readonly Thing[]
}

/** The answers of an agent's question, the yes to everything first: that one is highlighted when the question is shown. */
export function answersOf({ name, offers }: Question): Answer[] {
  const things = offers.map(({ thing }) => thing)
  if (offers.length === 1) return [{ label: 'Yes, set it up', sets: things }, { label: 'No, skip it', sets: [] }]
  return [{ label: 'Yes, set up both', sets: things }, ...offers.map(({ thing }) => ({ label: `Only the ${thing.part}`, sets: [thing] })), { label: `No, skip ${name}`, sets: [] }]
}

/** The sentence of an agent's question. */
export const sentenceOf = ({ name }: Question): string => `Connect ${name} to ${NAME.display}?`

/** The lines under the sentence: what a yes does, each thing with its whole path or command under it. */
export function detailOf({ offers }: Question): string[] {
  return [offers.length === 1 ? 'A yes does one thing:' : `A yes does ${offers.length} things:`, ...offers.flatMap(({ does, under }) => [`  - ${does}`, ...under.map((whole) => `      ${whole}`)])]
}

/** Under the answers of every question: the keys. */
export const KEYS = 'Up and Down arrows move. Enter chooses. Ctrl-C leaves and changes nothing.'

/** The lines of the box above the first question. */
export function introOf(questions: number): string[] {
  return [
    `${NAME.display} setup`,
    '',
    `Your AI agents can draw diagrams in ${NAME.display} for you.`,
    `${questions === 1 ? 'One short question' : `${questions} short questions`} first. The app starts after the last answer.`,
    `A no is remembered: "start" asks about it again only with --ask.`,
  ]
}

/** The lines of the box under the last question: each thing that was offered, and whether it is set up. */
export function summaryOf(list: Listed, chosen: ReadonlySet<Thing>): string[] {
  const rows = list.questions.flatMap(({ name, offers }) => offers.map(({ thing }) => [thingSaid(name, thing.part), chosen.has(thing) ? 'set up now' : 'skipped'] as const))
  const wide = Math.max(...rows.map(([said]) => said.length))
  return ['Your choices', '', ...rows.map(([said, does]) => `${said.padEnd(wide)}   ${does}`)]
}

/** Said in the place of the answers where the person left with Ctrl-C, or the input ended. */
export const LEFT = 'Left before the last answer.'

/** How the wizard draws: with the signs of a terminal that shows them, in colours unless the terminal or the person says no. */
interface Look {
  box: readonly [topLeft: string, topRight: string, bottomLeft: string, bottomRight: string, across: string, down: string]
  pointer: string
  done: string
  paint: (code: number, text: string) => string
}

function lookOf(env: NodeJS.ProcessEnv): Look {
  const signs = /UTF-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '')
  const colours = (env.NO_COLOR ?? '') === '' && env.TERM !== 'dumb'
  return {
    box: signs ? ['╭', '╮', '╰', '╯', '─', '│'] : ['+', '+', '+', '+', '-', '|'],
    pointer: signs ? '❯' : '>',
    done: signs ? '✔' : '*',
    paint: (code, text) => (colours ? `\u001b[${code}m${text}\u001b[0m` : text),
  }
}

const [BOLD, DIM, GREEN, CYAN] = [1, 2, 32, 36]
const [HIDE_CURSOR, SHOW_CURSOR, CLEAR_ROW] = ['\u001b[?25l', '\u001b[?25h', '\u001b[2K']
const up = (rows: number): string => `\u001b[${rows}A`

/** Lines in a box with round corners, two blanks in from the edge of the terminal. */
function boxed(lines: readonly string[], { box: [topLeft, topRight, bottomLeft, bottomRight, across, down], paint }: Look): string[] {
  const wide = Math.max(...lines.map((line) => line.length))
  const edge = (text: string): string => paint(CYAN, text)
  return [`  ${edge(`${topLeft}${across.repeat(wide + 2)}${topRight}`)}`, ...lines.map((line, row) => `  ${edge(down)} ${row === 0 ? paint(BOLD, line.padEnd(wide)) : line.padEnd(wide)} ${edge(down)}`), `  ${edge(`${bottomLeft}${across.repeat(wide + 2)}${bottomRight}`)}`]
}

/**
 * Shows the answers under a question that stands on the screen, and waits for one: the place of the answer
 * that Enter chose, or null where the person left with Ctrl-C or the input ended. Up and Down (and k and j)
 * move the highlight, round from the last to the first. An Enter that comes sooner than a person reads a
 * question (`ANSWER_SOONEST_MS`) is nobody's answer and is passed over. The terminal reads by lines again, and
 * shows its cursor again, in every way out.
 */
async function picked(labels: readonly string[], { input, output, clock }: WizardAt, look: Look): Promise<number | null> {
  let at = 0
  const rows = (): string => labels.map((label, place) => `${CLEAR_ROW}  ${place === at ? look.paint(CYAN, `${look.pointer} ${label}`) : `  ${label}`}\n`).join('') + `${CLEAR_ROW}\n${CLEAR_ROW}  ${look.paint(DIM, KEYS)}\n`
  const shownAt = clock()
  output.write(`${HIDE_CURSOR}${rows()}`)
  emitKeypressEvents(input)
  input.setRawMode(true)
  let heard = (_typed?: string, _key?: { name?: string; ctrl?: boolean }): void => {}
  let ended = (): void => {}
  try {
    return await new Promise<number | null>((resolve) => {
      ended = () => resolve(null)
      heard = (_typed, key) => {
        if (key === undefined) return
        if (key.ctrl && (key.name === 'c' || key.name === 'd')) return resolve(null)
        if (key.name === 'return' || key.name === 'enter') return clock() - shownAt >= ANSWER_SOONEST_MS ? resolve(at) : undefined
        const step = key.name === 'up' || key.name === 'k' ? -1 : key.name === 'down' || key.name === 'j' ? 1 : 0
        if (step === 0) return
        at = (at + step + labels.length) % labels.length
        output.write(`${up(labels.length + 2)}${rows()}`)
      }
      input.on('keypress', heard).once('end', ended).resume()
    })
  } finally {
    input.off('keypress', heard).off('end', ended).pause()
    try {
      input.setRawMode(false)
    } catch {
      // The terminal went away meanwhile: nothing is left to turn back.
    }
    // The answers give way to the one line of what was chosen, which the caller writes in their place.
    output.write(`${up(labels.length + 2)}${`${CLEAR_ROW}\n`.repeat(labels.length + 2)}${up(labels.length + 2)}${SHOW_CURSOR}`)
  }
}

/**
 * Asks the questions of a list, one after the other, and hands back what they chose among its things: those to
 * set up and those left out, or a no to all. Null where the person left or the input ended before the last
 * answer, and where standard input cannot be turned from reading by lines: nothing was chosen then. What was
 * typed before the first question is read away first and answers nothing.
 */
export async function wizardChoice(list: Listed, at: WizardAt = { input: process.stdin, output: process.stderr, env: process.env, clock: () => performance.now() }): Promise<Choice<Thing> | null> {
  const { input, output } = at
  if (typeof input.setRawMode !== 'function' || !(await typedAheadIsGone(input))) return null
  const look = lookOf(at.env)
  const say = (lines: readonly string[]): void => void output.write(`${lines.join('\n')}\n`)
  say(['', ...boxed(introOf(list.questions.length), look)])
  const chosen = new Set<Thing>()
  for (const [place, question] of list.questions.entries()) {
    const answers = answersOf(question)
    say(['', look.paint(DIM, `  Question ${place + 1} of ${list.questions.length}`), `  ${look.paint(BOLD, sentenceOf(question))}`, '', ...detailOf(question).map((line) => `  ${line}`), ''])
    const answer = await picked(answers.map(({ label }) => label), at, look)
    if (answer === null) {
      say([`  ${LEFT}`])
      return null
    }
    for (const thing of answers[answer].sets) chosen.add(thing)
    say([`  ${look.paint(GREEN, look.done)} ${answers[answer].label}`])
  }
  say(['', ...boxed(summaryOf(list, chosen), look), ''])
  if (chosen.size === 0) return { is: 'no' }
  return { is: 'setUp', chosen: list.numbered.filter((thing) => chosen.has(thing)), leftOut: list.numbered.filter((thing) => !chosen.has(thing)) }
}
