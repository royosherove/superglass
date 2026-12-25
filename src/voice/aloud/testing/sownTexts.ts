import { TOLD_KINDS, madeUp } from './kindsByWays'

/**
 * Made-up texts of a few lines for the rows of what a speech service is handed: names of secrets, values under
 * them, lines with a find, halves of a value, plain sentences, and signs that draw nothing sown in. Counted out
 * from a seed: the same texts at every run, no value typed, and no line twice in one text.
 */

const SMALL = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** The names of a secret that stand alone on a line, a value under them. */
export const NAME_LINES: readonly string[] = ['db_password:', 'password:', '- name: DB_PASSWORD', 'DB_PASSWORD:', 'api_key:', 'client_secret:', 'variable "db_password" {', 'auth_token:']

/** The ways a value of twelve signs stands on the line under its name. */
export const VALUE_LINES: readonly ((value: string) => string)[] = [(value) => `  value: ${value}`, (value) => `  default: ${value}`, (value) => `  value: "${value}"`, (value) => `  default = "${value}"`]

/** A value of twelve small letters and digits. */
export const smallValue = (seed: number): string => madeUp(12, seed, SMALL)

/** Signs that draw nothing, by their numbers: a form feed, a soft hyphen, a space of no width, a mark of the byte order. */
export const UNSEEN_POINTS: readonly number[] = [0x0c, 0xad, 0x200b, 0xfeff]

const PLAIN: readonly string[] = ['It runs every night', 'Nothing else changed', 'We keep it so', 'First the builder, then the judge', 'Done']

/** A counter that steps the same way from the same seed. */
function counter(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 1103515245 + 12345) % 2147483648
    return Math.floor(state / 65536) % below
  }
}

/** One text of one to seven lines, the same for the same seed. */
export function sownText(seed: number): string {
  const next = counter(seed + 1)
  const lines: string[] = []
  const lay = (line: string): void => {
    if (!lines.includes(line)) lines.push(line)
  }
  /** A line with a sign that draws nothing at one of its places, one time in four. */
  const sown = (line: string): string => {
    if (next(4) !== 0) return line
    const at = next(line.length + 1)
    return line.slice(0, at) + String.fromCodePoint(UNSEEN_POINTS[next(UNSEEN_POINTS.length)]) + line.slice(at)
  }
  for (let count = 1 + next(7); count > 0; count--) {
    const value = smallValue(seed * 8 + count)
    const turn = next(10)
    if (turn < 2) lay(NAME_LINES[next(NAME_LINES.length)])
    else if (turn < 5) lay(sown(VALUE_LINES[next(VALUE_LINES.length)](value)))
    else if (turn < 7) lay(sown(`Step ${count}: ${TOLD_KINDS[next(TOLD_KINDS.length)].said}`))
    else if (turn < 8) lay(sown(value))
    else lay(`${PLAIN[next(PLAIN.length)]}, step ${count}.`)
  }
  return lines.join('\n')
}
