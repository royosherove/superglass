import { NAME } from '../../src/name.mjs'
import type { Command } from '../command'
import { jsonSaid } from '../format'
import type { Io } from '../io'
import { packageVersion } from '../paths'

/**
 * The version of the command line: the command and the option that print it, the line that says it where the
 * app starts, and the drawing of the name that a person at a terminal sees above it.
 */

/** What `--version` and `version` print: the version alone, or with `--json` the command's name beside it. */
export function versionSaid(json: boolean): string {
  return json ? jsonSaid({ name: NAME.command, version: packageVersion() }) : packageVersion()
}

export const versionCommand: Command = {
  name: 'version',
  group: 'Running',
  summary: `print the version of ${NAME.display}`,
  usage: `${NAME.command} version [--json]`,
  help: `Prints the installed version of ${NAME.display}, as "${NAME.command} --version" does.

Options
  --json                 print { name, version } as JSON
  -h, --help             show this help

Examples
  ${NAME.command} version
  ${NAME.command} version --json`,
  options: {},
  positionals: [0, 0],
  run: async (ctx) => {
    ctx.io.out(versionSaid(ctx.json))
    return null
  },
}

/**
 * The drawing, made by hand from plain ASCII so that every terminal and font shows it alike: three sheets (the
 * layers of a diagram, seen at an angle) and the letters that a name is drawn with, each five rows high.
 */
const ART: { sheets: readonly string[]; letters: Readonly<Partial<Record<string, readonly string[]>>> } = {
  sheets: ['   ______', '  /_____/', ' /_____/', '/_____/', ''],
  letters: {
    A: [' ## ', '#  #', '####', '#  #', '#  #'],
    E: ['####', '#   ', '### ', '#   ', '####'],
    G: [' ###', '#   ', '# ##', '#  #', ' ###'],
    L: ['#   ', '#   ', '#   ', '#   ', '####'],
    P: ['### ', '#  #', '### ', '#   ', '#   '],
    R: ['### ', '#  #', '### ', '# # ', '#  #'],
    S: [' ###', '#   ', ' ## ', '   #', '### '],
    U: ['#  #', '#  #', '#  #', '#  #', ' ## '],
  },
}

/** The column where the letters begin, beside the sheets. */
const LETTERS_AT = 11

/** A name in the letters of the drawing, beside the sheets. Nothing where one of its letters has no drawing. */
export function drawn(name: string): string | undefined {
  const letters: Array<readonly string[]> = []
  for (const letter of name.toUpperCase()) {
    const drawing = ART.letters[letter]
    if (drawing === undefined) return undefined
    letters.push(drawing)
  }
  return ART.sheets.map((sheet, row) => `${sheet.padEnd(LETTERS_AT)}${letters.map((letter) => letter[row]).join(' ')}`.trimEnd()).join('\n')
}

/** The version in a line of its own. */
export function versionLine(): string {
  return `${NAME.display} ${packageVersion()}`
}

/** The name drawn, the version under it and an empty line. A name that cannot be drawn has the version's line alone. */
export function splash(): string {
  const art = drawn(NAME.display)
  return `${art === undefined ? '' : `${art}\n`}${versionLine()}\n\n`
}

/**
 * Who is shown the drawing: a person, who reads both output streams at a terminal and did not ask for JSON.
 * A pipe, a script and an agent read at least one of the streams as a program does, and get none.
 */
function showsArt(io: Io, json: boolean): boolean {
  return io.terminal === true && !json
}

/** Above the list of commands: the splash for a person at a terminal, on standard error. Nothing for anyone else. */
export function greet(io: Io, json: boolean): void {
  if (showsArt(io, json)) io.err(splash())
}

/** The streams of the command lines that have come to a start of the app. */
const STARTED = new WeakSet<Io>()

/**
 * Where a command starts the app, the version on standard error: the splash for a person at a terminal, one
 * plain line for anyone else, and nothing on a command line that asked for JSON. The first start of a command
 * line decides: `start` runs `serve`, and the version is said once.
 */
export function sayVersion(io: Io, json: boolean): void {
  if (STARTED.has(io)) return
  STARTED.add(io)
  if (!json) io.err(showsArt(io, json) ? splash() : versionLine())
}
