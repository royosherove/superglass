import path from 'node:path'
import { endedWith, NONE_CHANGED, withoutEnd } from '../../src/api/refusedEnds'
import { counted, LINES_NAMED_AT_MOST, madeFromRows, rowsEnd, WHY_LEFT_OUT } from '../../src/model/sankeyRowsSaid'
import { readSankeyTable, SANKEY_TABLE_LIMITS } from '../../src/model/sankeyTable'
import type { RowLeftOut, SankeyTableRead, SankeyTableRows } from '../../src/model/sankeyTable'
import { NAME as PRODUCT_NAME } from '../../src/name.mjs'
import { compact, flag, point, size, text } from '../args'
import type { Parsed } from '../args'
import { DIAGRAM_ARGUMENT, GLOBAL_HELP, identity } from '../command'
import type { Command, Context, Outcome } from '../command'
import { CliError, EXIT, toCliError, UsageError } from '../errors'
import { PIPE_WITHIN, textOf } from '../files'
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

/**
 * How many rows of the table were read (two rows of one pair are two), that the text outside it was left out,
 * and the lines that were left out: of a new Sankey in the sentence that the app says after a paste, of one
 * that stood (`into`) by its id.
 */
function rowsSaid(table: SankeyTableRows, into?: string): string {
  if (into === undefined) return madeFromRows(table.lines, table.leftOut, table.outside)
  return `Laid ${counted(table.lines, 'row')} onto the Sankey ${into}${rowsEnd(table.leftOut, table.outside)}`
}

/** How many of the lines that were left out are named each on a line of its own. */
const NAMED_EACH = 10

/** The lines that were left out with why, a line each, where the sentence names only the first of them: no more than ten, and then how many more there are. */
function eachLeftOut(leftOut: readonly RowLeftOut[]): string[] {
  if (leftOut.length <= LINES_NAMED_AT_MOST) return []
  const named = leftOut.slice(0, NAMED_EACH).map((row) => `Line ${row.line}: ${WHY_LEFT_OUT[row.fault]}.`)
  const more = leftOut.length - named.length
  return more > 0 ? [...named, `${counted(more, 'more line')} ${more === 1 ? 'was' : 'were'} left out.`] : named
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
 * A pipe with a name is read for a time and no longer, as the commands that store a file read one.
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
  const taken = { most: TABLE_BYTES, what: 'a table', tooLargeFor: 'to be a table', tooLarge: () => tooLong(named, 'characters').message, pipeWithin: io.pipeWithin ?? PIPE_WITHIN }
  return { written: await textOf(file, taken), named }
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

/** The flag that writes a field of the operation. */
const FLAG_OF: ReadonlyMap<string, string> = new Map([
  ['sankey', '--into'],
  ['replace', '--replace'],
  ['at', '--at'],
  ['size', '--size'],
  ['layer', '--layer'],
])

/**
 * A refusal of the operation in the words of the command. The operation names the field that it refuses at
 * the head of its sentence: a field that a flag wrote is said there as that flag, and a part of it in brackets
 * behind the flag. A unit that no flag wrote is the table's. Where the operation says how to go on by an
 * operation, the command says it by a flag or by a command. A name between quotes anywhere else is one that
 * a person typed or that the diagram holds: it stays as it is.
 */
function inWordsOfTheCommand(words: string, unitTyped: boolean): string {
  return words
    .replace(/^"([a-z]+)(?:\.([a-z]+))?"/, (named: string, field: string, part?: string) => {
      const flag = field === 'unit' ? (unitTyped ? '--unit' : 'the unit of the table') : FLAG_OF.get(field)
      if (flag === undefined) return named
      return part === undefined ? flag : `${flag} (${part})`
    })
    .replace(/ Leave "sankey" out to make a new one\.$/, ' Leave --into out to make a new one.')
    .replace(/make one with \{ "op": "setSankey".*$/s, 'leave --into out to make one.')
    .replace(/Add one with \{ "op": "addLayer".*$/s, `Add one with ${PRODUCT_NAME.command} add-layer <diagram> <name>.`)
}

/** A refusal of the one operation, said as being about the command: the batch is not the caller's. */
function refusedByOperation(error: unknown, unitTyped: boolean): CliError {
  const failure = toCliError(error)
  const about = /^ops\[0\] \([A-Za-z]+\): (.*)$/s.exec(failure.message)
  return about ? new CliError(endedWith(sentence(inWordsOfTheCommand(withoutEnd(about[1]), unitTyped)), NONE_CHANGED), failure.exit, failure.details) : failure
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

  const unit = text(args, 'unit')
  const op = compact({ op: 'setSankey', sankey: into, links: read.rows, replace: replace ? true : undefined, unit: unit ?? read.unit, ...placed })
  const handle = await openDiagram(diagram, ctx.globals, ctx.io)
  const applied = await handle.apply([op]).catch((error: unknown) => {
    throw refusedByOperation(error, unit !== undefined)
  })
  const [result] = applied.results
  const lines = [
    rowsSaid(read, into === undefined ? undefined : result.id),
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

A text is a table where enough of its rows read: two, or three where they are lines like
"Salary -> Budget: 80". A row between commas, tabs or semicolons that fails makes the text no table, and
so does a line with an arrow that fails. A first line that says sankey is for rows between commas, tabs
or semicolons: under it one row is enough and a row that fails is left out. Above lines with an arrow or
a JSON list it makes the text no table.

A table holds ${MOST_ROWS} rows at the most, in ${MOST_CHARACTERS} characters at the most. No more than
that is read of a file or of standard input: a longer text is refused (exit 4). A pipe with a name is
read for ${PIPE_WITHIN / 1000} seconds at the most (exit 3).

The answer says how many rows were read and which lines were left out, with why: of many, the first ten
and how many more there are (--json holds every line). A text that is no table is refused in one sentence
(exit 1), and nothing is changed.

Without --into a new Sankey is made, also where the diagram holds one already. With --into the rows are laid
onto that Sankey: two bars that have a band get the amount, a new pair gets a band, a new name gets a bar,
and nothing is removed. A name of the table that is the id of one of its bars is that bar.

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
