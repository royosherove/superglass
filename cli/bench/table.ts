import type { Run } from './measure'
import { namedBy, spreadOf } from './result'
import type { BenchResult, BenchRow } from './result'

/** A run of the bench as a person reads it: one row for each ask, the sums, and what the look at the program took. */

const DASH = '-'

type Spread = ReturnType<typeof spreadOf>

/** A row's figures over the turns that ended well. */
interface Figures {
  seconds: Spread
  firstAct: Spread | null
  calls: Spread
  words: Spread
  differ: Spread
  clean: Spread
  /** How many of the turns with a proof left the drawing as asked. */
  done: { yes: number; of: number }
  model: string
  effort: string
}

function figuresOf(runs: readonly Run[]): Figures | null {
  const ended = runs.filter((run) => run.refusal === undefined)
  if (ended.length === 0) return null
  const of = (read: (run: Run) => number | null): number[] => ended.map(read).filter((value) => value !== null)
  const acted = of((run) => run.firstAct)
  const proved = ended.filter((run) => run.done !== null)
  return {
    seconds: spreadOf(of((run) => run.seconds)),
    firstAct: acted.length > 0 ? spreadOf(acted) : null,
    calls: spreadOf(of((run) => run.calls)),
    words: spreadOf(of((run) => run.words)),
    differ: spreadOf(of((run) => run.differ)),
    clean: spreadOf(of((run) => run.clean)),
    done: { yes: proved.filter((run) => run.done).length, of: proved.length },
    model: namedBy(ended, 'model'),
    effort: namedBy(ended, 'effort'),
  }
}

/** A figure as it is printed: the middle value, with the least and the most where they are asked for and differ as printed. */
function said(spread: Spread | null, digits: number, wide: boolean): string {
  if (spread === null) return DASH
  const [middle, least, most] = [spread.middle, spread.least, spread.most].map((value) => value.toFixed(digits))
  return wide && least !== most ? `${middle} (${least} to ${most})` : middle
}

function doneSaid({ yes, of }: Figures['done']): string {
  if (of === 0) return DASH
  if (yes === of) return 'yes'
  return yes === 0 ? 'no' : `${yes} of ${of}`
}

const nothingElseSaid = (differ: Spread, wide: boolean): string => (differ.most === 0 ? 'yes' : said(differ, 0, wide))

const FIGURES = ['Seconds', 'First act', 'Calls', 'Words', 'Done', 'Nothing else', 'Clean'] as const

/** The seven figures of a row, in the order of `FIGURES`. A row none of whose turns ended well has none. */
function figureCells(figures: Figures | null, wide: boolean): string[] {
  if (figures === null) return FIGURES.map(() => DASH)
  return [said(figures.seconds, 1, wide), said(figures.firstAct, 1, wide), said(figures.calls, 0, wide), said(figures.words, 0, wide), doneSaid(figures.done), nothingElseSaid(figures.differ, wide), said(figures.clean, 0, wide)]
}

/** The row of sums: each ask counted by its middle value. */
function sumCells(rows: ReadonlyArray<Figures | null>): string[] {
  const there = rows.filter((figures) => figures !== null)
  if (there.length === 0) return FIGURES.map(() => DASH)
  const sum = (read: (figures: Figures) => number): number => there.reduce((total, figures) => total + read(figures), 0)
  const differ = sum((figures) => figures.differ.middle)
  return [
    sum((figures) => figures.seconds.middle).toFixed(1),
    there.some((figures) => figures.firstAct !== null) ? sum((figures) => figures.firstAct?.middle ?? 0).toFixed(1) : DASH,
    sum((figures) => figures.calls.middle).toFixed(0),
    sum((figures) => figures.words.middle).toFixed(0),
    doneSaid({ yes: sum((figures) => figures.done.yes), of: sum((figures) => figures.done.of) }),
    differ === 0 ? 'yes' : differ.toFixed(0),
    sum((figures) => figures.clean.middle).toFixed(0),
  ]
}

const GAP = '  '

/** How wide each column is. The last cell of a row with fewer cells than the first (an ask that failed, said in one long cell) widens none. */
function widthsOf(rows: ReadonlyArray<readonly string[]>): number[] {
  const counts = (row: readonly string[], column: number): boolean => column < row.length - 1 || row.length === rows[0].length
  return rows[0].map((_, column) => Math.max(...rows.filter((row) => counts(row, column)).map((row) => row[column].length)))
}

function lines(rows: ReadonlyArray<readonly string[]>, widths: readonly number[] = widthsOf(rows)): string {
  return rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column])).join(GAP).trimEnd()).join('\n')
}

/** What is said of an ask's turns that failed: how many, and the first refusal. Null: all ended well. */
function failed(row: BenchRow): string | null {
  const refused = row.runs.filter((run) => run.refusal !== undefined)
  return refused.length === 0 ? null : `${refused.length} of ${row.runs.length} ${row.runs.length === 1 ? 'turn' : 'turns'} failed: ${refused[0].refusal}`
}

/** The lines under a table for the asks that had a failed turn. */
const failures = (rows: readonly BenchRow[]): string[] => rows.flatMap((row) => (failed(row) === null ? [] : [`${row.ask}: ${failed(row)}`]))

const lookSaid = (result: BenchResult): string => `${spreadOf(result.looks).middle.toFixed(2)} s`

const SUMS = 'All'

function headLine(result: BenchResult): string {
  const asks = `${result.rows.length} ${result.rows.length === 1 ? 'ask' : 'asks'}${result.times > 1 ? `, each ${result.times} times` : ''}`
  return `${result.agent.name} on ${result.server}: ${asks}; no page was open, so nothing was selected and nothing was shown.`
}

const ranWith = (model: string, effort: string): string => `Model: ${model}; effort: ${effort}.`

/** The model and the effort of every row, where all rows ran with the same: said once over the table, which is then two columns narrower. */
function sharedBy(figures: ReadonlyArray<Figures | null>): string | null {
  const there = figures.filter((row) => row !== null)
  const same = (what: 'model' | 'effort'): boolean => there.every((row) => row[what] === there[0][what])
  return there.length > 0 && same('model') && same('effort') ? ranWith(there[0].model, there[0].effort) : null
}

/** What is said where `--care` was sent and no turn's record names a care: the server is older than the choice. */
function careUnheard(result: BenchResult): string[] {
  const turns = result.rows.flatMap((row) => row.runs).filter((run) => run.refusal === undefined)
  const heard = turns.length === 0 || turns.some((run) => typeof run.care === 'string')
  return result.asked.care === undefined || heard ? [] : [`--care ${result.asked.care} was sent, but this server knows no such choice: its turns ran as they always do.`]
}

/** One run: a row for each ask, the sums, the turns that failed, and the look. */
export function resultText(result: BenchResult): string {
  const figures = result.rows.map((row) => figuresOf(row.runs))
  const wide = result.times > 1
  const shared = sharedBy(figures)
  const own = (cells: string[]): string[] => (shared === null ? cells : [])
  const table = lines([
    ['Ask', ...FIGURES, ...own(['Model', 'Effort'])],
    // An ask none of whose turns ended well says why in its row; where some did, the row has their figures and the failure stands under the table.
    ...result.rows.map((row, index) => {
      const ended = figures[index]
      return ended === null ? [row.ask, failed(row) ?? DASH] : [row.ask, ...figureCells(ended, wide), ...own([ended.model, ended.effort])]
    }),
    [SUMS, ...sumCells(figures), ...own(['', ''])],
  ])
  const partly = result.rows.filter((_, index) => figures[index] !== null)
  return [headLine(result), ...(shared === null ? [] : [shared]), '', table, ...failures(partly), ...careUnheard(result), '', `the look at ${result.agent.name}: ${lookSaid(result)}`].join('\n')
}
/** The model or the effort a whole run's turns ran with. */
const namedIn = (result: BenchResult, what: 'model' | 'effort'): string => namedBy(result.rows.flatMap((row) => row.runs), what)

/** Where two runs differ in who answered, with what, and what was asked how often: a before and after is one in which none of these differ. */
function differences(before: BenchResult, after: BenchResult): string {
  const [then, now] = [placed(before.rows), placed(after.rows)]
  const inBoth = [...now.keys()].filter((place) => then.has(place)).length
  const differ = [
    ...(before.agent.id === after.agent.id ? [] : [`the agent (${before.agent.name} before, ${after.agent.name} after)`]),
    ...(['model', 'effort'] as const).flatMap((what) => (namedIn(before, what) === namedIn(after, what) ? [] : [`the ${what} (${namedIn(before, what)} before, ${namedIn(after, what)} after)`])),
    ...(inBoth === then.size && inBoth === now.size ? [] : [`the asks (${inBoth} in both runs, ${then.size - inBoth} before alone, ${now.size - inBoth} after alone)`]),
    ...(before.times === after.times ? [] : [`how often each ask was put (${before.times} before, ${after.times} after)`]),
  ]
  return differ.length === 0 ? 'Both runs had the same agent, model and effort, and the same asks.' : `The two runs differ in ${differ.join(' and in ')}: a before and after is one with the same agent, model, effort and asks.`
}
/** A run's rows by what pairs them with another run's: the ask's name and example, and for two rows that share both, their order. */
function placed(rows: readonly BenchRow[]): Map<string, BenchRow> {
  const seen = new Map<string, number>()
  return new Map(
    rows.map((row) => {
      const name = JSON.stringify([row.ask, row.example])
      const nth = seen.get(name) ?? 0
      seen.set(name, nth + 1)
      return [`${name}${nth}`, row]
    }),
  )
}

/** Two runs side by side, ask by ask: each figure's middle value as it was in the kept run and as it is now. */
export function compareText(before: BenchResult, after: BenchResult, beforeFile: string): string {
  const [then, now] = [placed(before.rows), placed(after.rows)]
  const places = [...new Set([...now.keys(), ...then.keys()])]
  const asks = places.map((place) => (now.get(place) ?? then.get(place))?.ask ?? '')
  const figuresIn = (rows: Map<string, BenchRow>): Array<Figures | null> => places.map((place) => figuresOf(rows.get(place)?.runs ?? []))
  const was = figuresIn(then)
  const is = figuresIn(now)
  const paired = (left: readonly string[], right: readonly string[]): string[] => left.flatMap((cell, index) => [cell, right[index]])
  // A sum of asks that only one run put would set different things side by side: the sums are of the asks both put.
  const both = places.map((place) => then.has(place) && now.has(place))
  const inBoth = (figures: ReadonlyArray<Figures | null>): Array<Figures | null> => figures.filter((_, index) => both[index])
  const sums = both.includes(true) ? [[both.includes(false) ? 'In both runs' : SUMS, ...paired(sumCells(inBoth(was)), sumCells(inBoth(is)))]] : []
  const rows = [['Ask', ...FIGURES.flatMap(() => ['was', 'now'])], ...asks.map((ask, index) => [ask, ...paired(figureCells(was[index], false), figureCells(is[index], false))]), ...sums]
  const widths = widthsOf(rows)
  // Each figure's name stands over its two columns, which are made as wide together as the name where it is the longer.
  for (const [index, figure] of FIGURES.entries()) widths[2 + 2 * index] = Math.max(widths[2 + 2 * index], figure.length - widths[1 + 2 * index] - GAP.length)
  const over = ['', ...FIGURES.map((figure, index) => figure.padEnd(widths[1 + 2 * index] + GAP.length + widths[2 + 2 * index]))]
  const table = [lines([over], [widths[0], ...over.slice(1).map((name) => name.length)]), lines(rows, widths)].join('\n')
  return [
    headLine(after),
    ranWith(namedIn(after, 'model'), namedIn(after, 'effort')),
    `Before: ${before.agent.name} on ${before.server} at ${before.at} (${beforeFile}). ${differences(before, after)}`,
    '',
    table,
    ...failures(before.rows).map((line) => `Before, ${line}`),
    ...failures(after.rows),
    ...careUnheard(after),
    '',
    `the look at ${after.agent.name}: ${lookSaid(after)} (before, at ${before.agent.name}: ${lookSaid(before)})`,
  ].join('\n')
}
