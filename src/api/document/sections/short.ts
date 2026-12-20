import { readDrawing } from '../../../factory/advice'
import type { Finding } from '../../../factory/advice'
import { countOf } from '../../../factory/findings/sentences'
import { QUIET_MEANS, quietWithShapes } from '../../../factory/picture'
import { numbersNobodySet, verdictText } from '../../../factory/simulate'
import type { ScoreRow } from '../../../factory/simulate'
import { decisionsText } from '../../../model/decisionsText'
import { loadWords } from '../../../model/factory'
import type { ArchDocument } from '../../../model/types'
import { phasesInShort } from '../asOf'
import type { ScenarioRun } from '../runs'
import type { Telling } from '../telling'
import type { DocBlock } from '../types'

/** What a cell of the scenarios' table says where the run has no such figure. */
const NOT_WORKED_OUT = 'Not worked out'

/** How many shapes the drawing has: on its layers, and in the diagrams inside its shapes (each diagram once). */
function shapesDrawn({ doc, inside }: Telling): { onLayers: number; within: number } {
  return { onLayers: Object.keys(doc.nodes).length, within: inside.reduce((sum, { diagram }) => sum + Object.keys(diagram.nodes).length, 0) }
}

/**
 * The app's sentence of usual numbers, then WHAT IT COUNTS (the shapes that take part in a run, which may be
 * fewer than the shapes counted above it) and what a usual number is: no later figure contradicts the first.
 */
function usualLine(telling: Telling, usual: { taking: number; say: string }): string {
  const { onLayers, within } = shapesDrawn(telling)
  const apart = onLayers + within - usual.taking
  const counted = apart > 0 ? `That counts the shapes that take part in a run: ${countOf(apart, 'shape of the drawing takes', 'shapes of the drawing take')} no part in one.` : 'That counts every shape of the drawing.'
  return `These numbers are simulated. ${usual.say} ${counted} Usual numbers are the ones a kind of shape has until its own are set.`
}

/** How many shapes, connectors and layers the drawing has, in ONE sentence that says both kinds of count; '' for a drawing with no shape. */
function countsLine(telling: Telling): string {
  const { doc, inside } = telling
  const { onLayers: shapes, within } = shapesDrawn(telling)
  if (shapes === 0) return ''
  const connectors = Object.values(doc.edges).filter((edge) => Object.hasOwn(doc.nodes, edge.source.nodeId) && Object.hasOwn(doc.nodes, edge.target.nodeId)).length
  const drawn = connectors === 0 ? countOf(shapes, 'shape', 'shapes') : `${countOf(shapes, 'shape', 'shapes')} and ${countOf(connectors, 'connector', 'connectors')}`
  const more = within === 0 ? '' : `, and ${countOf(within, 'more shape', 'more shapes')} in the ${inside.length === 1 ? 'diagram' : `${inside.length} diagrams`} inside`
  return `It is drawn on ${countOf(doc.layers.length, 'layer', 'layers')}: ${drawn}${more}.`
}

/** A row of the card as a cell says it: its value and what stands beside it, as the results' text writes a row. */
function cellOf(row: ScoreRow | undefined): string {
  if (!row) return NOT_WORKED_OUT
  if (row.detail === undefined) return row.value
  return row.value.startsWith('none') ? `${row.value} (${row.detail})` : `${row.value}, ${row.detail}`
}

/** One row a scenario, read from its card as data; of one that was not run, the engine's sentence and no figure. */
function scenarioRow(doc: ArchDocument, { scenario, ran, refused }: ScenarioRun): string[] {
  if (!ran) return [scenario.name, loadWords(doc, scenario), refused ?? NOT_WORKED_OUT, NOT_WORKED_OUT, NOT_WORKED_OUT, NOT_WORKED_OUT]
  const { card } = ran
  const row = (id: ScoreRow['id']): string => cellOf(card.rows.find((one) => one.id === id))
  const result = card.verdict.kind === 'workingOut' ? card.verdict.say : verdictText(card.verdict)
  return [scenario.name, card.load ?? loadWords(doc, scenario), result, row('leadTime'), row('done'), row('cost')]
}

/** "The check found nothing to fix." or how many things it found, by kind. */
function checkLine(findings: readonly Finding[]): string {
  const count = (level: Finding['level']): number => findings.filter((finding) => finding.level === level).length
  const toFix = count('error') + count('warning')
  if (toFix === 0) return 'The check found nothing to fix.'
  const kinds = [count('error') > 0 ? `${count('error')} will not run` : '', count('warning') > 0 ? `${count('warning')} worth fixing` : ''].filter((part) => part !== '')
  return `The check found ${countOf(toFix, 'thing', 'things')} to fix: ${kinds.join(', ')}.`
}

/** "2 decisions are recorded: 1 decided, 1 proposed.", from the counts the decisions' own text begins with; '' where none is. */
function decisionsLine(doc: ArchDocument): string {
  const [counts] = decisionsText(doc, { whole: false })
  if (counts === undefined) return ''
  const [many, ...states] = counts.split(': ')
  return `${many} ${many.startsWith('1 ') ? 'is' : 'are'} recorded${states.length > 0 ? `: ${states.join(': ')}` : ''}.`
}

/** The scenarios' table, a row a run. With every phase of a drawing at once a scenario has a row a phase, and the column "As of" names it. */
function scenariosTable({ doc, phases, runs }: Telling): DocBlock {
  const head = ['Scenario', 'Work', 'Result', 'Lead time', 'Done', 'Cost']
  const rows = runs.map((run) => scenarioRow(run.asOf?.doc ?? doc, run))
  if (phases === null || phases.asOf) return { block: 'table', head, rows }
  return { block: 'table', head: [head[0], 'As of', ...head.slice(1)], rows: rows.map(([name, ...rest], index) => [name, runs[index].asOf?.name ?? '', ...rest]) }
}

/**
 * Section 2, in short: the introduction as typed; which phase the document is of; the counts; where work starts and ends; that the drawing is
 * marked as not meant to run as a factory; a row a scenario;
 * what the check found, counted; the decisions, counted; how many shapes run on usual numbers. Each is left
 * out where there is nothing to say: no table where no scenario ran, nothing of the check where nothing runs.
 */
export function shortSection(telling: Telling): DocBlock[] {
  const { doc, cover, graph, findings, marked, runs } = telling
  const blocks: DocBlock[] = []
  if (cover.intro) blocks.push({ block: 'words', words: cover.intro })
  blocks.push(...phasesInShort(telling.phases))
  const drawn = [countsLine(telling), ...(graph ? readDrawing(doc, graph).slice(1) : [])].filter((line) => line !== '')
  if (drawn.length > 0) blocks.push({ block: 'words', words: drawn.join(' ') })
  if (marked && quietWithShapes(doc)) blocks.push({ block: 'words', words: QUIET_MEANS })
  if (runs.length > 0) {
    blocks.push(scenariosTable(telling))
  }
  const found = [graph ? checkLine(findings) : '', decisionsLine(doc)].filter((line) => line !== '')
  if (found.length > 0) blocks.push({ block: 'words', words: found.join(' ') })
  const usual = graph && runs.some((run) => run.ran) ? numbersNobodySet(doc, graph) : null
  if (usual && usual.unset > 0) blocks.push({ block: 'words', words: usualLine(telling, usual) })
  return blocks.length === 0 ? [] : [{ block: 'heading', level: 2, words: 'In short' }, ...blocks]
}
