import { listWords } from '../../../factory/findings/sentences'
import { outcomeName } from '../../../factory/words'
import { subDiagramsOf } from '../../../model/diagrams'
import { factoryOf } from '../../../model/factory'
import type { Scenario, ScenarioStep, StepHop } from '../../../model/types'
import { nameByWords } from '../../../model/nameByWords'
import { NAME } from '../../../name.mjs'
import { mdText } from '../../document/markdown'
import { SCENARIOS_AT_MOST } from '../../document/telling'
import type { StarterNames } from '../mark'
import { README } from '../reading'
import type { Join, Reading, Shape } from '../reading'
import { BEGIN_CLOSING, docsSays, ended, NOT_MEANT_TO_RUN, placesSaid, readmeIntro } from '../words'
import { DOCS } from './docs'
import { linkTo, named } from './link'
import type { Made } from './made'
import { hasInstructions, instructionsPath, pageText, phaseMarks, whatItIs } from './shape'

/**
 * THE README OF A STARTER (docs/scaffold.md, "The README"): what the folder is, where to begin, how work
 * travels in the architect's own words, the agents in the order the drawing is read, every file with its count,
 * and what `docs` carries. It holds no place of its own and never the mark with its colon.
 */

/** What a starter of one phase leaves out, by name. */
export interface AsOf {
  phase: string
  later: readonly string[]
  gone: readonly string[]
}

export interface ReadmeAsked {
  reading: Reading
  /** Every other file of the starter but the mark. */
  files: readonly Made[]
  /** The names of the starter's mark file and of its drawing's file. */
  names: StarterNames
  noRun: boolean
  /** Whether the drawing has phases, and the one asked for. */
  phases: boolean
  asOf: AsOf | null
}

const cell = (words: string): string => mdText(words, 'cell')
const table = (head: readonly string[], rows: ReadonlyArray<readonly string[]>): string => [head, head.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n')

/** What stands in the drawing's phases: the whole drawing, or one phase with what it leaves out. */
function phasesSay({ phases, asOf }: ReadmeAsked): string[] {
  if (asOf !== null) {
    const names = (lead: string, shapes: readonly string[]): string[] => (shapes.length === 0 ? [] : [`${lead}: ${listWords(shapes.map(cell))}.`])
    return [[`This starter is the drawing as of the phase "${cell(asOf.phase)}".`, ...names('Not in it, because they come in later', asOf.later), ...names('Not in it, because they were gone before', asOf.gone)].join(' ')]
  }
  return phases ? ['This drawing has phases, and this starter is the whole drawing: the old way and the new way are both in it. A shape that comes in with a later phase, or is gone from one, says so.'] : []
}

/** "Where to begin", made only from what is there: the first agent, the other agents, the gates' rules, the commands. */
function whereToBegin({ reading, files }: ReadmeAsked): string[] {
  const count = new Map(files.map((file) => [file.path, file.toWrite]))
  const left = (shapes: readonly Shape[]): string => `${placesSaid(shapes.reduce((sum, shape) => sum + (count.get(shape.home) ?? 0) + (hasInstructions(shape) ? (count.get(instructionsPath(shape)) ?? 0) : 0), 0))}.`
  const [first, ...others] = reading.shapes.filter(hasInstructions)
  const pages = (lead: string, groups: readonly string[]): string[] => {
    const shapes = reading.shapes.filter((shape) => shape.own !== null && shape.group !== undefined && groups.includes(shape.group))
    return shapes.length === 0 ? [] : [`${lead}: ${shapes.map((shape) => named(README, shape)).join(', ')}. ${left(shapes)}`]
  }
  const lines = [
    ...(first ? [`${named(README, first)}, the first agent as the drawing is read: its ${linkTo(README, instructionsPath(first), 'instructions')}. ${left([first])}`] : []),
    ...(others.length > 0 ? [`The other agents, in the order of the table below. ${left(others)}`] : []),
    ...pages('The rules of the gates', ['Decisions']),
    ...pages('The commands of the pipelines and the tests', ['CI/CD', 'Tests']),
  ]
  return lines.length === 0 ? [] : ['## Where to begin', lines.map((line, index) => `${index + 1}. ${line}`).join('\n'), BEGIN_CLOSING.join('\n')]
}

/** Where a hop goes, by the names of its two shapes: "Dev to Staging". */
function hopSays(reading: Reading, hop: StepHop): string[] {
  const content = hop.diagram === undefined ? reading.doc : subDiagramsOf(reading.doc)[hop.diagram]
  const edge = content && Object.hasOwn(content.edges, hop.edge) ? content.edges[hop.edge] : undefined
  if (!edge) return []
  const ends = [edge.source.nodeId, edge.target.nodeId].map((id) => (Object.hasOwn(content.nodes, id) ? nameByWords(content.nodes[id]) : 'a shape'))
  return [(hop.back ? ends.reverse() : ends).join(' to ')]
}

/** A step in the person's own words: its title, then its caption; with no caption, its hand-off. */
function stepSays(reading: Reading, step: ScenarioStep): string {
  const said = step.say.trim() || listWords(step.hops.flatMap((hop) => hopSays(reading, hop)))
  const words = [step.title?.trim() ?? '', said].filter((part) => part !== '').map(ended)
  return cell(words.join(' ')) || 'Nothing is said of this step.'
}

function scenarioSays(reading: Reading, scenario: Scenario): string[] {
  const checks = scenario.expects.map((check) => check.say?.trim() ?? '').filter((say) => say !== '')
  return [
    `**${cell(ended(scenario.name))}** ${cell(scenario.about)}`.trim(),
    scenario.steps.map((step, index) => `${index + 1}. ${stepSays(reading, step)}`).join('\n'),
    ...(checks.length === 0 ? [] : [`It holds when: ${cell(checks.map(ended).join(' '))}`]),
  ]
}

/** "How work travels": where work starts and ends as the drawing reads, then the drawing's own scenarios that have steps. */
function howWorkTravels({ reading }: ReadmeAsked): string[] {
  const [main] = reading.diagrams
  const flows = (shape: Shape, out: boolean): boolean => reading.joins(shape).some((join) => join.role === 'flow' && join.out === out)
  const ends = main.shapes.filter((shape) => flows(shape, false) && !flows(shape, true))
  const names = (shapes: readonly Shape[]): string => listWords(shapes.map((shape) => cell(shape.name)))
  const says = [...(reading.starts.length > 0 ? [`starts at ${names(reading.starts)}`] : []), ...(ends.length > 0 ? [`ends at ${names(ends)}`] : [])]
  const told = factoryOf(reading.doc)
    .scenarios.filter((scenario) => scenario.steps.length > 0)
    .slice(0, SCENARIOS_AT_MOST)
  const blocks = [...(says.length === 0 ? [] : [`Work ${says.join(', and ')}.`]), ...told.flatMap((scenario) => scenarioSays(reading, scenario))]
  return blocks.length === 0 ? [] : ['## How work travels', ...blocks]
}

/** The shapes at the other end of an agent's hand-offs, those of one outcome said together: "Planning; CI pipeline and Evals when they end "failed"". */
function handsCell(joins: readonly Join[], out: boolean): string {
  const name = (join: Join): string => cell(typeof join.other === 'string' ? join.other : join.other.name)
  const flows = joins.filter((join) => join.role === 'flow' && join.out === out)
  const outcomes = [...new Set(flows.map((join) => join.on))].filter((on) => on !== '')
  const when = outcomes.map((on) => {
    const names = flows.filter((join) => join.on === on).map(name)
    return `${listWords(names)} when ${out || names.length === 1 ? 'it ends' : 'they end'} "${cell(outcomeName(on))}"`
  })
  const always = flows.filter((join) => join.on === '').map(name)
  return [...(always.length > 0 ? [always.join(', ')] : []), ...when].join('; ')
}

/** The agents, in the order the drawing is read: what each is, who hands it work, whom it hands to, and what is left to write. */
function agents({ reading, files }: ReadmeAsked): string[] {
  const count = new Map(files.map((file) => [file.path, file.toWrite]))
  const rows = reading.shapes.filter(hasInstructions).map((shape) => {
    const marks = phaseMarks(reading, shape.node)
    return [
      `${named(README, shape)}${marks.length === 0 ? '' : ` (${marks.join(' ')})`}`,
      cell(whatItIs(shape.node).split(':')[0].replace(/\.$/, '')),
      handsCell(reading.joins(shape), false),
      handsCell(reading.joins(shape), true),
      String((count.get(shape.home) ?? 0) + (count.get(instructionsPath(shape)) ?? 0)),
    ]
  })
  return rows.length === 0 ? [] : ['## The agents, in the order the drawing is read', table(['Agent', 'What it is', 'Gets work from', 'Hands work to', 'Left to write'], rows)]
}

/** Every other file with what it holds and its count: the second way to list the places, for a person who has no `grep`. */
function everyFile(files: readonly Made[], markFile: string): string[] {
  const rows = [...files.map((file) => [linkTo(README, file.path, file.path), cell(file.holds), String(file.toWrite)]), [`\`${markFile}\``, `Which files ${NAME.display} wrote, so that a second writing keeps what a person changed`, '0']]
  return ['## Every file, by folder', table(['File', 'What it holds', 'Left to write'], rows)]
}

/** The README. Its own count of places is none. */
export function readme(asked: ReadmeAsked): Made {
  const { reading, files, noRun } = asked
  const has = (path: string): string | null => (files.some((file) => file.path === path) ? path : null)
  const blocks = [
    `# ${cell(reading.doc.name)}`,
    readmeIntro(cell(reading.doc.name), reading.shapes.length, files.reduce((sum, file) => sum + file.toWrite, 0)),
    ...(noRun ? [NOT_MEANT_TO_RUN] : []),
    ...phasesSay(asked),
    ...whereToBegin(asked),
    ...howWorkTravels(asked),
    ...agents(asked),
    ...everyFile(files, asked.names.markFile),
    '## docs',
    docsSays({ design: has(DOCS.design), drawing: asked.names.drawingFile, decisions: has(DOCS.decisions) }),
  ]
  return { path: README, text: pageText(blocks), toWrite: 0, holds: 'This page' }
}
