import path from 'node:path'
import { readSankeyTable, SANKEY_TABLE_LIMITS } from '../../src/model/sankeyTable'
import type { LeftOutWhy, RowLeftOut, SankeyTableRead } from '../../src/model/sankeyTable'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { compact, flag, point, size, text } from '../args'
import type { Parsed } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { textOf } from '../files'
import { counts, resultLine, sentence } from '../format'
import { PastBound } from '../io'
import type { Io } from '../io'
import { pathSaid } from '../pathSaid'
import { expandHome, openDiagram } from '../where'

/**
 * `superglass sankey <diagram> <table | ->`: a table of from, to and amount, as a file or on the standard
 * input, becomes a Sankey of the diagram. The text is read by the reader that reads a table pasted into the
 * app, so every form that a paste takes is taken here, and the Sankey is made or changed by the operation
 * `setSankey`. Nothing of the text but the names and the amounts of its rows goes on.
 */
const NAME = 'sankey'

/**
 * The most bytes that are read of a table. A text within the table's bound of characters never holds more: a
 * character takes three bytes at the most, and one that counts as two takes four.
 */
export const TABLE_BYTES = SANKEY_TABLE_LIMITS.characters * 3

const counted = (count: number, one: string): string => `${count.toLocaleString('en')} ${count === 1 ? one : `${one}s`}`

/**
 * Why a line of a table was left out, in the words that the app says after a paste. The app's sentences stand
 * in a file of its commands (src/commands/defs/sankeyWords.ts), which nothing that runs in Node imports: a row
 * of this command's test holds `rowsSaid` to them.
 */
const WHY_LEFT_OUT: Record<LeftOutWhy, string> = {
  cells: 'too few cells',
  name: 'no name',
  number: 'no amount',
  below: 'an amount below 0',
  large: 'an amount that is too large',
  itself: 'from a bar to itself',
  total: 'a total',
}

/** The lines that were left out, by their numbers, and why, each reason once; past three, how many and the first. Empty where none was. */
function leftOutSaid(leftOut: readonly RowLeftOut[]): string {
  if (leftOut.length === 0) return ''
  const lines = leftOut.map((row) => row.line)
  const whys = [...new Set(leftOut.map((row) => WHY_LEFT_OUT[row.fault]))].join(', ')
  if (lines.length === 1) return ` Line ${lines[0]} was left out: ${whys}.`
  if (lines.length > 3) return ` ${counted(lines.length, 'line')} were left out (${whys}), the first is line ${lines[0]}.`
  return ` Lines ${lines.slice(0, -1).join(', ')} and ${lines[lines.length - 1]} were left out: ${whys}.`
}

/** How many of these lines one sentence names each by its number. */
const NAMED_IN_THE_SENTENCE = 3

/**
 * How many rows of the table were read (two rows of one pair are two) and the lines that were left out: of a
 * new Sankey in the sentence of a paste, of one that stood (`into`) by its id.
 */
export function rowsSaid(rows: number, leftOut: readonly RowLeftOut[], into?: string): string {
  const made = into === undefined ? `Made a Sankey from ${counted(rows, 'row')}.` : `Laid ${counted(rows, 'row')} onto the Sankey ${into}.`
  return `${made}${leftOutSaid(leftOut)}`
}

/** Each line that was left out with why, a line each, where the sentence names only the first of them. */
function eachLeftOut(leftOut: readonly RowLeftOut[]): string[] {
  return leftOut.length > NAMED_IN_THE_SENTENCE ? leftOut.map((row) => `Line ${row.line}: ${WHY_LEFT_OUT[row.fault]}.`) : []
}

/** What every refusal ends with: the diagram is as it was. */
const NOTHING_CHANGED = 'so nothing was changed'

/** A text that holds more than a table may: said with the bound, as the app says it of a paste. */
const tooLong = (named: string, of: 'characters' | 'rows'): CliError =>
  new CliError(`${named} is too long for a Sankey (${SANKEY_TABLE_LIMITS[of].toLocaleString('en')} ${of} at the most), ${NOTHING_CHANGED}.`, EXIT.refused)

/** How a row reads, for a text that holds none. */
const A_ROW = 'a row reads like Tea, Sales, 40'

/** A text that is no table, in one sentence that holds no word of it: a row that fails is named by its line. */
function noTable(named: string, written: string, read: Extract<SankeyTableRead, { ok: false }>): CliError {
  if (read.why === 'long') return tooLong(named, 'characters')
  if (read.why === 'rows') return tooLong(named, 'rows')
  if (written.trim() === '') return new CliError(`${named} is empty, ${NOTHING_CHANGED}: ${A_ROW}.`, EXIT.failed)
  const at = read.why === 'row' ? ` (line ${read.line}: ${WHY_LEFT_OUT[read.fault]})` : ''
  return new CliError(`${named} is no table of from, to and amount${at}, ${NOTHING_CHANGED}: ${A_ROW}.`, EXIT.failed)
}

/**
 * The text of the table and what a sentence calls it. A file is looked at before a byte of it is read, and
 * the standard input is read through the reader that counts: no further than the bound of bytes either way.
 */
async function tableText(io: Io, source: string): Promise<{ written: string; named: string }> {
  if (source === '-') {
    const named = 'Standard input'
    const written = await io.readStdin(TABLE_BYTES).catch((error: unknown) => {
      throw error instanceof PastBound ? tooLong(named, 'characters') : error
    })
    return { written, named }
  }
  const file = path.resolve(io.cwd, expandHome(source, io.home))
  const named = pathSaid(file)
  return { written: await textOf(file, { most: TABLE_BYTES, what: 'a table', tooLargeFor: 'to be a table', tooLarge: () => tooLong(named, 'characters').message }), named }
}

/** `--size 900x500`: the frame of a Sankey has a width along the flow and a depth across it, and no height. */
function frame(written: string | undefined): { width: number; depth: number } | undefined {
  const given = size(written)
  if (given?.height !== undefined) throw new UsageError('--size takes the width along the flow and the depth across it, as in --size 900x500: a Sankey has no height.', NAME)
  return given
}

/** `--at 240,-80`; `auto` is the place that a Sankey takes by itself. */
function corner(written: string | undefined): { x: number; z: number } | undefined {
  const given = point(written)
  return given === 'auto' ? undefined : given
}

/** A refusal of the operation with the flags that were typed: the field that a flag wrote is said as that flag. */
const inFlags = (words: string): string => words.replace(/"sankey"/g, '--into').replace(/"(replace|unit|at|size|layer)"/g, '--$1')

/** A refusal of the one operation, said as being about the command: the batch is not the caller's. */
function refusedByOperation(error: unknown): CliError {
  const failure = toCliError(error)
  const about = /^ops\[0\] \([A-Za-z]+\): (.*)$/s.exec(failure.message)
  return about ? new CliError(sentence(inFlags(about[1])), failure.exit, failure.details) : failure
}

async function sankey(ctx: Context, args: Parsed): Promise<Outcome> {
  const [diagram, source] = args.positionals
  const into = text(args, 'into')
  const replace = flag(args, 'replace') === true
  if (replace && into === undefined) throw new UsageError('--replace needs --into <sankey>: it leaves that Sankey with the rows of the table alone.', NAME)
  const placed = { at: corner(text(args, 'at')), size: frame(text(args, 'size')), layer: text(args, 'layer') }

  // Read and judged before the diagram is opened: of a text that is refused nothing is written.
  const { written, named } = await tableText(ctx.io, source)
  const read = readSankeyTable(written)
  if (!read.ok) throw noTable(named, written, read)

  const op = compact({ op: 'setSankey', sankey: into, links: read.rows, replace: replace ? true : undefined, unit: text(args, 'unit') ?? read.unit, ...placed })
  const handle = await openDiagram(diagram, ctx.globals, ctx.io)
  const applied = await handle.apply([op]).catch((error: unknown) => {
    throw refusedByOperation(error)
  })
  const [result] = applied.results
  const lines = [
    rowsSaid(read.lines, read.leftOut, into === undefined ? undefined : result.id),
    ...eachLeftOut(read.leftOut),
    sentence(resultLine(result)),
    `${handle.describe()}: ${counts(applied.summary)}${applied.revision === null ? '' : ` (revision ${applied.revision})`}`,
  ]
  return {
    json: {
      ...identity(handle),
      revision: applied.revision,
      sankey: result.id,
      created: into === undefined,
      rows: read.lines,
      leftOut: read.leftOut.map((row) => ({ line: row.line, why: WHY_LEFT_OUT[row.fault] })),
      results: applied.results,
      warnings: applied.warnings,
      ...applied.kept,
      summary: applied.summary,
    },
    text: lines.join('\n'),
    warnings: applied.warnings,
    kept: applied.kept,
  }
}

const MOST_CHARACTERS = SANKEY_TABLE_LIMITS.characters.toLocaleString('en')
const MOST_ROWS = SANKEY_TABLE_LIMITS.rows.toLocaleString('en')

export const sankeyCommand: Command = {
  name: NAME,
  group: 'Drawing',
  summary: 'make a Sankey from a table of from, to and amount: a file, or - for standard input',
  usage: `${PRODUCT_NAME.command} sankey <diagram> <table | -> [--into <sankey>] [--replace] [--unit <text>] [--at <x,z>] [--size <WxD>] [--layer <layer>] [options]`,
  help: `Makes a Sankey from a table: a bar for each name and a band for each row, as wide as its amount. The
table is read as a table pasted into the app is: a row a line with its cells between commas, tabs or
semicolons, a Markdown table or one drawn with lines, a JSON list of rows, or lines like
"Salary -> Budget: 80".

A table holds ${MOST_ROWS} rows at the most, in ${MOST_CHARACTERS} characters at the most. No more than
that is read of a file or of standard input: a longer text is refused (exit 4).

The answer says how many rows were read and each line that was left out, with why. A text that is no table
is refused in one sentence (exit 1), and nothing is changed.

Without --into a new Sankey is made, also where the diagram holds one already. With --into the rows are laid
onto that Sankey: two bars that have a band get the amount, a new pair gets a band, a new name gets a bar,
and nothing is removed.

Arguments
${DIAGRAM_ARGUMENT}
  <table | ->            the file of the table, or - to read it from standard input

Options
  --into <sankey>        lay the rows onto this Sankey: its id (sk1), or a bar of it by id or label
  --replace              with --into: leave that Sankey with the rows of the table alone
  --unit <text>          what is counted, beside every amount: "$", "TWh" (default: the unit that every
                         amount of the table is written with)
  --at <x,z>             the corner of its frame toward the top left of the page (default: under
                         everything that the diagram holds)
  --size <WxD>           its frame: the width along the flow and the depth across it
  --layer <layer>        the layer of its new bars (default: the ground layer, or with --into the layer of
                         that Sankey's first bar)

${GLOBAL_HELP}

Examples
  ${PRODUCT_NAME.command} sankey household month.csv --unit "$"
  printf 'Salary,Budget,80\\nBudget,Rent,30\\nBudget,Food,25\\n' | ${PRODUCT_NAME.command} sankey household -
  ${PRODUCT_NAME.command} sankey household june.csv --into sk1 --replace`,
  options: {
    into: { type: 'string' },
    replace: { type: 'boolean' },
    unit: { type: 'string' },
    at: { type: 'string' },
    size: { type: 'string' },
    layer: { type: 'string' },
  },
  positionals: [2, 2],
  run: sankey,
}
