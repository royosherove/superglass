import { NAME, NPM_PACKAGE } from '../../src/name.mjs'
import type { Command } from '../command'
import { jsonSaid } from '../format'
import { installedAs } from '../host/installed'
import type { Io } from '../io'
import { packageVersion } from '../paths'

/**
 * The version of the command line: the command and the option that print it, the line that says it where the
 * app starts, and the drawing of the name that a person at a terminal sees above it, in the form that fits.
 */

/** What `--version` and `version` print: the version alone, or with `--json` the command's name, the name of the package at npm and how this copy came here beside it. */
export function versionSaid(json: boolean): string {
  return json ? jsonSaid({ name: NAME.command, package: NPM_PACKAGE, version: packageVersion(), installed: installedAs() }) : packageVersion()
}

export const versionCommand: Command = {
  name: 'version',
  group: 'Running',
  summary: `print the version of ${NAME.display}`,
  usage: `${NAME.command} version [--json]`,
  help: `Prints the installed version of ${NAME.display}, as "${NAME.command} --version" does.

Options
  --json                 print { name, package, version, installed } as JSON: "package" is the name to give
                         npm, "name" is the command, "installed" is how this copy came here: release,
                         source, global, local, npx or other
  -h, --help             show this help

Examples
  ${NAME.command} version
  ${NAME.command} version --json`,
  options: {},
  positionals: [0, 0],
  run: async (ctx) => {
    const art = showsArt(ctx.io, ctx.json) ? drawn(NAME.display, columnsOf(ctx.io)) : undefined
    if (art !== undefined) ctx.io.err(art)
    ctx.io.out(versionSaid(ctx.json))
    return null
  },
}

/** The rows of each letter that a form can draw. */
type Letters = Readonly<Partial<Record<string, readonly string[]>>>

/**
 * The drawing, made by hand from plain ASCII so that every terminal and font shows it alike. It has two forms.
 * The large one is the name in bold letters that cast a shadow, standing on three sheets (the layers of a
 * diagram, seen at an angle). The small one is the three sheets with the name beside them in thin letters.
 */
const ART: { large: Letters; shadow: string; small: Letters; sheets: readonly string[] } = {
  large: {
    A: [' #### ', '##  ##', '######', '##  ##', '##  ##'],
    E: ['######', '##    ', '####  ', '##    ', '######'],
    G: [' #####', '##    ', '## ###', '##  ##', ' #####'],
    L: ['##    ', '##    ', '##    ', '##    ', '######'],
    P: ['##### ', '##  ##', '##### ', '##    ', '##    '],
    R: ['##### ', '##  ##', '##### ', '## ## ', '##  ##'],
    S: [' #####', '##    ', ' #### ', '    ##', '##### '],
    U: ['##  ##', '##  ##', '##  ##', '##  ##', ' #### '],
  },
  shadow: '.',
  small: {
    A: [' ## ', '#  #', '####', '#  #', '#  #'],
    E: ['####', '#   ', '### ', '#   ', '####'],
    G: [' ###', '#   ', '# ##', '#  #', ' ###'],
    L: ['#   ', '#   ', '#   ', '#   ', '####'],
    P: ['### ', '#  #', '### ', '#   ', '#   '],
    R: ['### ', '#  #', '### ', '# # ', '#  #'],
    S: [' ###', '#   ', ' ## ', '   #', '### '],
    U: ['#  #', '#  #', '#  #', '#  #', ' ## '],
  },
  sheets: ['   ______', '  /_____/', ' /_____/', '/_____/', ''],
}

/** The column where the small letters begin, beside the sheets. */
const LETTERS_AT = 11

/**
 * A name in the letters of a form, row by row, a free column between two letters. `as` says how a letter is
 * drawn from its rows. Nothing where one of its letters has no drawing.
 */
function inLetters(letters: Letters, name: string, as: (letter: readonly string[]) => readonly string[] = (letter) => letter): string[] | undefined {
  const drawings: Array<readonly string[]> = []
  for (const letter of name.toUpperCase()) {
    const drawing = letters[letter]
    if (drawing === undefined) return undefined
    drawings.push(as(drawing))
  }
  return drawings[0]?.map((_, row) => drawings.map((drawing) => drawing[row]).join(' '))
}

/** A letter with its shadow: one row under and one column right of every mark, where the letter's own columns have room, so that no shadow reaches the next letter. */
function shadowed(letter: readonly string[]): string[] {
  const marked = (row: number, column: number): boolean => (letter[row]?.[column] ?? ' ') !== ' '
  return [...letter, ''].map((_, row) => Array.from(letter[0], (_, column) => (marked(row, column) ? letter[row][column] : marked(row - 1, column - 1) ? ART.shadow : ' ')).join(''))
}

/** The large form: the name in letters with their shadows, and under it the near edges of three sheets. */
function onTheSheets(name: string): string[] | undefined {
  const standing = inLetters(ART.large, name, shadowed)
  if (standing === undefined) return undefined
  const edge = '_'.repeat(standing[0].length - 1)
  return [...standing.map((row) => `  ${row}`), ...[2, 1, 0].map((indent) => `${' '.repeat(indent)}/${edge}/`)]
}

/** The small form: the name beside the sheets. */
function besideTheSheets(name: string): string[] | undefined {
  const word = inLetters(ART.small, name)
  return word === undefined ? undefined : ART.sheets.map((sheet, row) => `${sheet.padEnd(LETTERS_AT)}${word[row]}`)
}

/** A name in each form of the drawing, the largest first, with how many columns its widest row takes. None where one of its letters has no drawing. */
export function forms(name: string): Array<{ width: number; rows: string[] }> {
  return [onTheSheets, besideTheSheets].flatMap((form) => {
    const rows = form(name)?.map((row) => row.trimEnd())
    return rows === undefined ? [] : [{ width: Math.max(...rows.map((row) => row.length)), rows }]
  })
}

/** The width that a terminal is taken to have when it does not say one. */
const USUAL_COLUMNS = 80

/**
 * A name drawn for a terminal of so many columns: the largest form that is narrower than the terminal, so that
 * no row fills the last column and none wraps. Nothing where no form is, or where one of its letters has no drawing.
 */
export function drawn(name: string, columns = Number.POSITIVE_INFINITY): string | undefined {
  return forms(name)
    .find((form) => form.width < columns)
    ?.rows.join('\n')
}

/** The version in a line of its own. */
export function versionLine(): string {
  return `${NAME.display} ${packageVersion()}`
}

/** The name drawn, the version under it and an empty line. Where the name cannot be drawn in so many columns, the version's line alone. */
export function splash(columns = USUAL_COLUMNS): string {
  const art = drawn(NAME.display, columns)
  return `${art === undefined ? '' : `${art}\n`}${versionLine()}\n\n`
}

/** How many columns the drawing has: those of standard error, where it is written. */
function columnsOf(io: Io): number {
  return io.errColumns?.() || USUAL_COLUMNS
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
  if (showsArt(io, json)) io.err(splash(columnsOf(io)))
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
  if (!json) io.err(showsArt(io, json) ? splash(columnsOf(io)) : versionLine())
}
