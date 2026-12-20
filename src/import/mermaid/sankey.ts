import { withSankeysSettled } from '../../geometry/sankeySettle'
import { SANKEY_LIMITS } from '../../model/sankey'
import { barKey, sankeyMade, withSankeyParts } from '../../model/sankeyMade'
import type { SankeyMadeRead, SankeyNewAsk } from '../../model/sankeyMade'
import { readSankeyTable, SANKEY_TABLE_LIMITS } from '../../model/sankeyTable'
import type { SankeyTableRow } from '../../model/sankeyTable'
import type { Vec2 } from '../../model/types'
import { labelSigns } from '../labelSigns'
import { drawingOfFile } from '../laid'
import { IMPORT_LIMITS } from '../limits'
import type { Imported, Importer } from '../result'

const tooLong = (most: number, of: string): { why: string } => ({ why: `is too long for a Sankey (${most.toLocaleString('en-US')} ${of} at the most)` })

/** What the Mermaid reader says of a Sankey file: its two refusals, each the middle of a sentence, and its one kind of what is left out. */
export const SANKEY_SAYS = {
  refusals: {
    sankeyCharacters: tooLong(SANKEY_TABLE_LIMITS.characters, 'characters'),
    sankeyRows: tooLong(SANKEY_TABLE_LIMITS.rows, 'rows'),
  },
  leftOut: {
    rows: { one: '1 row that could not be read', several: (n: string) => `${n} rows that could not be read` },
  },
} as const satisfies Pick<Importer, 'refusals' | 'leftOut'>

/** The refusal for each bound of a table that the reader of tables names. */
const PAST_A_BOUND: Readonly<Record<string, keyof typeof SANKEY_SAYS.refusals>> = { long: 'sankeyCharacters', rows: 'sankeyRows' }
const ROWS_LEFT_OUT: keyof typeof SANKEY_SAYS.leftOut = 'rows'

const NOTHING_DRAWN: Imported = { refused: { kind: 'nothingDrawn' } }

/** Deals ids by counting, from one for each ask: the same rows are dealt the same ids. */
function counting(): SankeyNewAsk['newId'] {
  const dealt = { n: 0, e: 0 }
  return (prefix) => `${prefix}${++dealt[prefix]}`
}

/** The name of a bar as a label of a file of another format keeps it, on one line: where a line ends in it stands a blank. */
const nameRead = (typed: string): string => labelSigns(typed).replaceAll('\n', ' ').trim()

/**
 * The rows with the names of their bars read, gathered again as the reader of tables gathers the rows of a
 * text: two rows whose names now read the same are one row with both amounts, a bar keeps the spelling that
 * was read first, and a row is `unread` whose name is now empty, whose two names are now one bar, or whose
 * pair would hold more than an amount may be.
 */
function withNamesRead(typed: readonly SankeyTableRow[]): { rows: SankeyTableRow[]; unread: number } {
  const rows: SankeyTableRow[] = []
  const pairs = new Map<string, SankeyTableRow>()
  const spellings = new Map<string, string>()
  const spelled = (name: string): string => spellings.get(barKey(name)) ?? (spellings.set(barKey(name), name), name)
  let unread = 0
  for (const row of typed) {
    const [from, to] = [nameRead(row.from), nameRead(row.to)]
    // A name is of one line, so a line feed parts the two names of a pair.
    const key = `${barKey(from)}\n${barKey(to)}`
    const pair = pairs.get(key)
    if (from === '' || to === '' || barKey(from) === barKey(to) || (pair !== undefined && pair.value + row.value > SANKEY_LIMITS.amount)) unread += 1
    else if (pair !== undefined) pair.value += row.value
    else {
      const made = { from: spelled(from), to: spelled(to), value: row.value }
      pairs.set(key, made)
      rows.push(made)
    }
  }
  return { rows, unread }
}

/**
 * The Sankey of a Mermaid file as a new diagram: the text is read once by the reader of Sankey tables as it
 * stands, so a comment is a comment and an amount is the number that is written; then the name of each bar is
 * read as a label of a file of another format keeps it, and the rows become one Sankey in the usual style, its
 * frame around the middle of the page, in the empty drawing of a file. A row that the reader leaves out, or
 * that the names as they are read leave no row, is counted. A text past a bound of the table has a refusal of
 * its own; more bars or more bands than an import that is laid out here holds is refused with both counts; a
 * text that the reader reads as no table that says itself a Sankey has nothing drawn. Nothing of the file says
 * a look.
 */
export function sankeyOfFile(fileName: string, text: string): Imported {
  const table = readSankeyTable(text)
  if (!table.ok) return Object.hasOwn(PAST_A_BOUND, table.why) ? { refused: { kind: 'own', key: PAST_A_BOUND[table.why] } } : NOTHING_DRAWN
  if (!table.sure) return NOTHING_DRAWN
  const { doc, layer } = drawingOfFile(fileName)
  const { rows, unread } = withNamesRead(table.rows)
  const { unit } = table
  const madeAt = (at: Vec2): SankeyMadeRead => sankeyMade(doc, { rows, layer: layer.id, drawing: doc.settings, newId: counting(), at, ...(unit !== undefined && { unit }) })
  // The maker is asked twice: once for the room of the frame, then for the Sankey around the middle of the page.
  const room = madeAt({ x: 0, z: 0 })
  if (!room.ok) return NOTHING_DRAWN
  const counts = { shapes: room.bars.length, connectors: room.bands.length }
  const most = IMPORT_LIMITS.laidOfEach
  if (counts.shapes > most || counts.connectors > most) return { refused: { kind: 'tooMany', ...counts, most } }
  const made = madeAt({ x: -room.sankey.along / 2, z: -room.sankey.across / 2 })
  if (!made.ok) return NOTHING_DRAWN
  const notRead = table.leftOut.length + unread
  const leftOut = notRead > 0 ? [{ kind: ROWS_LEFT_OUT, count: notRead }] : []
  // Settled as a paste settles it: the bars stand at their own sizes in the file, for whoever reads it before the app does.
  return { doc: withSankeysSettled(undefined, withSankeyParts(doc, made)), counts: { parts: 1, ...counts }, leftOut, laidOut: true }
}
