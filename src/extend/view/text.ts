import { closest, show, showLines, showWhole } from '../../api/fields'
import { readFactory, readRun, simulate } from '../../factory/engine'
import { formatCount } from '../../factory/words'
import { flattenToRoot } from '../../model/diagrams'
import { hasLoad, scenariosOf } from '../../model/factory'
import { scenarioMeant } from '../../model/scenarioNamed'
import type { ArchDocument } from '../../model/types'
import { fill } from './fill'
import type { Filled, FilledBlock, ViewContent } from './types'

/**
 * A view's description in words (the plan of "extend", section 4, step 3): what the kind says of a member on
 * the card that asks, and what a view WOULD SHOW for a diagram and its scenario in hand, as lines of text, for
 * an agent's try. The lines are made from the very answer the host draws (`fill`), so what the agent reads back
 * is what a person sees: the card's sentence, each fact, each table's head and first rows, each plate.
 *
 * The run is worked out here as the server works one out for `run_scenario` (src/api/factory.ts): the drawing
 * with its main diagram on top, the scenario by id or by name as that tool reads one (`scenarioMeant`), the part
 * the view plays. Pure: no React, no store.
 */

/** What a view adds, for the card that asks a person: the same sentences for every view, since every view of contract 1 only reads. */
export function says(_content: ViewContent): string {
  return 'It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.'
}

/** How many rows of a table the text has. */
export const ROWS_SHOWN = 8

/**
 * A line of the text as it is said: its marks written out as `showLines` writes them, and a line break and a
 * tab written out too, so that a text of the description or of the drawing neither ends its line nor turns it.
 * Nothing is cut: each text was held to its length before it came here.
 */
function lineSaid(line: string): string {
  return showLines(line).replace(/[\n\t]/g, (mark) => (mark === '\n' ? '\\n' : '\\t'))
}

/** True for something that can be read as a drawing: it has shapes and layers. */
function isDrawing(doc: unknown): doc is ArchDocument {
  if (typeof doc !== 'object' || doc === null) return false
  const { nodes, layers } = doc as Partial<ArchDocument>
  return typeof nodes === 'object' && nodes !== null && Array.isArray(layers)
}

function blockLines(block: FilledBlock, place: string): string[] {
  const title = block.title === null ? '' : ` ${showWhole(block.title)}`
  if (block.block === 'facts') return [`${place}${title}, facts:`, ...block.facts.map((fact) => `  ${fact.name}: ${fact.value}`)]
  const rows = block.rows.slice(0, ROWS_SHOWN)
  const count = block.count === 1 ? '1 row' : `${formatCount(block.count)} rows`
  const lines = [`${place}${title}, a table of ${block.of}, ${count}, ${block.sorted}:`, `  ${block.columns.map((column) => column.label).join(' | ')}`]
  for (const row of rows) lines.push(`  ${row.cells.join(' | ')}${row.inside === undefined ? '' : ` (${row.inside})`}`)
  if (block.rows.length === 0) lines.push('  No rows.')
  else if (block.count > rows.length) lines.push(`  and ${formatCount(block.count - rows.length)} more.`)
  return lines
}

/** What `fill` answered, as lines of text. With nothing to read: one sentence. */
export function linesOf(filled: Filled): string[] {
  if (filled.empty !== null) return [`${filled.empty.title} ${filled.empty.hint}`]
  const lines = [`On the scenario ${showWhole(filled.scenario)}, the whole run:`, `Card: ${filled.card.say}`]
  for (const fact of filled.card.facts) lines.push(`  ${fact.name}: ${fact.value}`)
  if (filled.dock) filled.dock.blocks.forEach((block, at) => lines.push(...blockLines(block, at === 0 && filled.dock?.title ? `Dock ${showWhole(filled.dock.title)}` : 'Dock')))
  if (filled.panel) for (const block of filled.panel.blocks) lines.push(...blockLines(block, 'Side tab'))
  for (const plate of filled.plates) lines.push(`Plate on ${plate.title}: ${plate.text}`)
  if (filled.plates.length > 0) lines.push(`Lit: ${filled.plates.map((plate) => plate.on).join(', ')}.`)
  return lines.map(lineSaid)
}

/** The one sentence for what is no drawing, and for a drawing the engine cannot run. */
export const NOT_A_DIAGRAM = 'This is not a diagram, so the view has nothing to show.'
export const COULD_NOT_RUN = 'This diagram could not be run, so the view has nothing to show.'

/**
 * What a view would show for a diagram, as lines of text. `opts.scenario`: the scenario in hand, by id or name
 * (the drawing's first when absent). A scenario that is not there is refused in the one sentence `run_scenario`
 * answers, and nothing of another scenario is shown: whoever asked for one must not read another's numbers.
 * For a diagram with nothing to run, one sentence. It never throws: what is no drawing, and a drawing the
 * engine cannot run, are each said in a sentence of the app's own.
 */
export function shows(content: ViewContent, doc: ArchDocument, opts: { scenario?: string } = {}): string[] {
  if (!isDrawing(doc)) return [NOT_A_DIAGRAM]
  try {
    const root = flattenToRoot(doc)
    const meant = scenarioMeant(scenariosOf(root), opts.scenario, { show, closest })
    if ('refused' in meant) return [meant.refused]
    const { scenario } = meant
    const graph = readFactory(root)
    const takesPart = [...graph.stations.values()].some((station) => station.role !== 'none')
    if (!takesPart) return ['Nothing in this diagram takes part in a run, so the view has nothing to show yet.']
    // The part the view plays: its lead, or everything the scenario sends where it sends more than one piece of work.
    const part = content.plays !== 'lead' && hasLoad(scenario) ? 'load' : 'lead'
    const run = simulate(graph, scenario, { part })
    return linesOf(fill(content, { run, reader: readRun(run, graph), graph, doc: root, scenario, at: run.ended }))
  } catch {
    return [COULD_NOT_RUN]
  }
}
