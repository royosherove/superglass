import { formatMoney, formatSpan } from '../factory/words/format'
import { aDay } from '../factory/words/perDay'
import { isNoMoment } from '../model/phases'
import type { PhaseNews, PhaseNewsItem, PhaseNewsList, PhaseReshaped, PhaseResized } from '../model/phases'
import { kindName } from '../model/shapeWords'
import type { ArchDocument, ID, Phase } from '../model/types'
import { mdText } from './document/mdText'
import { insideCurlyMarks, LONGEST_SHOWN } from './fields'
import { nameInMarks, nameInMarksWhole, nameOnOneLine, saidBare } from './labelSaid'
import type { PhaseRan, Roadmap, RoadmapPlan, RoadmapRow } from './roadmap'

/**
 * EVERY WORD OF THE ROADMAP (the owner's feature 9), one writer: the bar's one number, the sheet, the table
 * before a room, the Markdown and the table a mail takes. Read with `readRoadmap` of ./roadmap; the business
 * case and the design document read both and copy none. Pure.
 *
 * A number is said as a run's headline says it (`formatSpan`, `formatMoney`) and a rate BY THE WORKING DAY
 * (`aDay` of the words' perDay: the business case and the design document say the same run the same way); then
 * what it was in the phase before, and whether that is better, in a word and never by colour alone.
 */

/** The heads of what a phase brings. */
const ROADMAP_HEADS = { comes: 'New', changes: 'Changed', leaves: 'Taken away' } as const

const NEWS_COLUMNS = ['Phase', ROADMAP_HEADS.comes, ROADMAP_HEADS.changes, ROADMAP_HEADS.leaves] as const
const MEASURE_COLUMNS = ['Done', 'Lead time', 'Cost each', 'Waits most'] as const

/** The columns of the table, in order: the phase, what it brings, the four measures. A drawing marked as a picture has no measures. */
export function roadmapColumns(roadmap: Pick<Roadmap, 'picture'>): readonly string[] {
  return roadmap.picture ? NEWS_COLUMNS : [...NEWS_COLUMNS, ...MEASURE_COLUMNS]
}

/** What "Done" counts, for whoever looks for the word "throughput": there is no measure of that name. */
export const DONE_MEANS = 'Throughput: how much work was done, as a rate over the run.'

/** Every phase drawn together, as the phases' bar names it: written once, for the bar and for whoever says which phase a thing is of. */
export const ALL_PHASES_AT_ONCE = 'All phases at once'
export const NO_PHASES_YET = 'This drawing has no phases yet'
export const PICTURE_SAID = 'Nothing in this drawing says how work runs: nothing is simulated.'
export const WORKING_OUT = 'Working out…'
const NOTHING_DONE = 'Nothing was done in this phase.'
const SIMULATED = 'Simulated.'

/** A run as of a phase would be kept with no word of its phase: refused, in words. */
export const PHASE_NOT_KEPT = 'A run as of a phase is not kept yet: leave out "keep".'

/**
 * What a run's text says of the phases, in one sentence: which phase the run is as of; with none asked, on a
 * drawing whose phases take something away or change something (the model's `isNoMoment`), that it is of all
 * phases at once. '' otherwise: a run of a drawing with no phases says nothing of them. An agent reads it, and a
 * phase's name is a person's text: it stands between curly marks that it cannot close, with each mark that is
 * not seen written out.
 */
export function runOfPhaseSaid(doc: ArchDocument, phase: Phase | undefined): string {
  if (phase) return `This run is of the drawing as of “${insideCurlyMarks(saidBare(phase.name))}”.`
  return isNoMoment(doc) ? 'This run is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts. Say "phase" for the run of one.' : ''
}

/**
 * "as of" a phase, where a sentence of an answer names it: the name on one line, between curly marks that it
 * cannot close, with each mark that is not seen written out. A name of a phase is said whole; a longer text, which
 * only a server of another build can send in its place, is cut as a refusal cuts what it says back.
 */
export const asOfSaid = (name: string): string => `as of ${nameInMarks(name, LONGEST_SHOWN)}`

/** What an answer says under a file that is of the drawing as of one phase: the phase by its name. A terminal and an agent read it. */
export function fileOfPhaseSaid(name: string): string {
  return `This file is of the drawing ${asOfSaid(name)}.`
}

/**
 * What an answer says of the phases under a picture of the drawing, in one sentence: which phase the picture is
 * as of; with none asked, on a drawing whose phases take something away or change something (the model's
 * `isNoMoment`), that it is of all phases at once. '' otherwise: a picture of a drawing with no phases, or whose
 * phases only add, says nothing of them.
 */
export function pictureOfPhaseSaid(doc: ArchDocument, phase: string | undefined): string {
  if (phase !== undefined) return `This picture is of the drawing ${asOfSaid(phase)}.`
  return isNoMoment(doc) ? 'This picture is of all phases at once: what a later phase takes away is still in it, and what a later phase changes is as it starts. Say "phase" for the picture of one.' : ''
}

/** The one number beside the bar: which of the three it is. */
export type RoadmapNumber = 'leadTime' | 'done' | 'costEach'

/** The three, in the order they are offered and said, each by the name it is said by. The first stands beside the bar until a person chooses. */
export const ROADMAP_NUMBERS: ReadonlyArray<{ id: RoadmapNumber; name: string }> = [
  { id: 'done', name: 'Done' },
  { id: 'leadTime', name: 'Lead time' },
  { id: 'costEach', name: 'Cost each' },
]

const plural = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`

/** A list of what comes or leaves, by name: the shapes, then the connectors. */
function namesOf(list: PhaseNewsList): string[] {
  return [...list.shapes, ...list.connectors].map((one) => one.name)
}

/** "3 shapes and 1 connector", by the two counts: the one reader, for whoever holds counts and no list (the phases' bar). '' for none. */
export function thingsSaid(shapes: number, connectors: number): string {
  return [shapes > 0 ? plural(shapes, 'shape') : '', connectors > 0 ? plural(connectors, 'connector') : ''].filter(Boolean).join(' and ')
}

/** "3 shapes and 1 connector"; "Nothing" for none. */
function thingsCounted(list: PhaseNewsList): string {
  return thingsSaid(list.shapes.length, list.connectors.length) || 'Nothing'
}

/** The half sentence of a shape that changes shape, with the one word that the model has for its new sort: "changed to Database". */
export function changedTo(sort: string): string {
  return `changed to ${nameOnOneLine(sort)}`
}

/** The one word of a shape that has another size from a phase on: under "Changed" and in the options of the shape. */
export const RESIZED = 'resized'

/** The one word of a shape that bears another name from a phase on: under "Changed" and in the options of the shape. */
export const RENAMED = 'renamed'

/** What one shape changes in a phase, each thing said once and in the one order (changed, moved, resized, renamed): "A", "A and B", "A, B and C". */
export function changesInOrder(what: readonly string[]): string {
  return what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what[what.length - 1]}` : what[0]
}

/** A line under "Changed": the shape, then what it changes in the phase. */
const changesSaid = (shape: PhaseNewsItem, what: ReadonlyArray<string | false | undefined>): string => `${shape.name}: ${changesInOrder(what.filter((said) => typeof said === 'string'))}`

/** A shape that changes shape in a phase: "Review: changed to Database", "Review: changed to Database, resized and renamed". */
function reshapedSaid(shape: PhaseReshaped): string {
  return changesSaid(shape, [changedTo(kindName(shape.drawn)), shape.resized && RESIZED, shape.renamed && RENAMED])
}

/** A shape that has another size in a phase and stays the sort it was: "Build: resized", "Build: resized and renamed". */
function resizedSaid(shape: PhaseResized): string {
  return changesSaid(shape, [RESIZED, shape.renamed && RENAMED])
}

/** A shape that only bears another name in a phase: "Build: renamed". */
function renamedSaid(shape: PhaseNewsItem): string {
  return changesSaid(shape, [RENAMED])
}

/** How many shapes a phase changes: those that change shape, those that have another size and those that only bear another name, each once. */
const shapesChanged = (news: PhaseNews): number => news.reshaped.length + news.resized.length + news.renamed.length

/** What a phase brings under its three heads: how many, in words, and every name. */
export interface NewsSaid {
  head: string
  count: string
  names: string[]
}

/** Under "Changed": the numbers that the phase changes, then every shape that changes shape in it, then every shape that has another size, then every shape that only bears another name, a line each. */
export function newsSaid(row: RoadmapRow): NewsSaid[] {
  const changed = [...row.changed, ...row.news.reshaped.map(reshapedSaid), ...row.news.resized.map(resizedSaid), ...row.news.renamed.map(renamedSaid)]
  return [
    { head: ROADMAP_HEADS.comes, count: thingsCounted(row.news.comes), names: namesOf(row.news.comes) },
    { head: ROADMAP_HEADS.changes, count: changed.length > 0 ? plural(changed.length, 'change') : 'Nothing', names: changed },
    { head: ROADMAP_HEADS.leaves, count: thingsCounted(row.news.leaves), names: namesOf(row.news.leaves) },
  ]
}

/**
 * WHAT A PHASE BRINGS, IN SHORT: the one reader, for the phases' bar, the table before a room and the design
 * document. "6 new, 1 taken away, 1 changed" (shapes and connectors counted together, in every diagram; changed:
 * the numbers that the phase changes and the shapes that change shape, have another size or bear another name in it); "nothing new". The FIRST phase is where the drawing starts, so nothing of it is new: it says what the drawing
 * holds then, "5 shapes and 4 connectors"; "nothing yet".
 */
export function phaseBrings(news: PhaseNews, first: boolean): string {
  if (first) return news.comes.shapes.length + news.comes.connectors.length > 0 ? thingsCounted(news.comes) : 'nothing yet'
  const count = (list: PhaseNewsList): number => list.shapes.length + list.connectors.length
  const parts = [
    [count(news.comes), 'new'],
    [count(news.leaves), 'taken away'],
    [news.changes.length + shapesChanged(news), 'changed'],
  ] as const
  return (
    parts
      .filter(([many]) => many > 0)
      .map(([many, word]) => `${many} ${word}`)
      .join(', ') || 'nothing new'
  )
}

/** What a row's phase brings, in short (`phaseBrings`). */
export function newsCounted(row: RoadmapRow): string {
  return phaseBrings(row.news, row.first)
}

/** One of the three numbers of a phase: what it is now, what it was, and whether now is the better. */
export interface NumberSaid {
  now: string
  /** Null for the first phase that has numbers. */
  was: string | null
  /** "better", "worse", "the same"; null where there is nothing to hold it against. */
  judged: string | null
}

/** Two figures that READ the same are the same, whatever lies behind their rounding: never "16 a day, was 16 a day (better)". */
function judged(now: string, was: string, better: boolean | null | undefined): string | null {
  if (now === was) return 'the same'
  if (better === true) return 'better'
  return better === false ? 'worse' : null
}

const doneADay = (ran: PhaseRan): number => ran.totals.done / ran.days

const SAY: Record<RoadmapNumber, (ran: PhaseRan) => string | null> = {
  done: (ran) => aDay(ran.totals.done, ran.days),
  leadTime: (ran) => (ran.totals.leadTime ? formatSpan(ran.totals.leadTime.typical) : null),
  costEach: (ran) => (ran.totals.costPerDone === null ? null : formatMoney(ran.totals.costPerDone)),
}

/** Whether this row's number is the better of the two. What was done is judged as it is said, by the day: two runs need not be of one length. */
function better(row: RoadmapRow & { ran: PhaseRan; was: PhaseRan }, which: RoadmapNumber): boolean | null | undefined {
  if (which === 'done') return doneADay(row.ran) === doneADay(row.was) ? null : doneADay(row.ran) > doneADay(row.was)
  return row.compared[which === 'costEach' ? 'costPerDone' : which]?.better
}

/** One number of a row that has numbers, beside the row before. Null where the run has no such number. */
export function numberSaid(row: RoadmapRow, which: RoadmapNumber): NumberSaid | null {
  const { ran, was } = row
  const now = ran && SAY[which](ran)
  if (!ran || now === null) return null
  const before = was && SAY[which](was)
  return { now, was: before, judged: was && before !== null ? judged(now, before, better({ ...row, ran, was }, which)) : null }
}

/** "3 days, was 9 days (better)"; "3 days" where nothing was before. */
function withWas(said: NumberSaid): string {
  if (said.was === null) return said.now
  return `${said.now}, was ${said.was}${said.judged === null ? '' : ` (${said.judged})`}`
}

/** Why a row has no numbers, in one sentence: the first problem of the run's own report, else that nothing was done. Empty beside numbers. */
export function noNumbersSaid(row: RoadmapRow): string {
  if (row.why === null) return ''
  if (row.why === 'picture') return PICTURE_SAID
  return row.reason ?? NOTHING_DONE
}

const SHORT_WHY: Record<NonNullable<RoadmapRow['why']>, (phase: string) => string> = {
  refused: () => 'No number: the scenario asked is not there.',
  picture: () => 'No number: nothing in this drawing says how work runs.',
  nothingStarts: (phase) => `No number: nothing can start in ${nameInMarks(phase)}.`,
  nothingDone: (phase) => `No number: nothing was done in ${nameInMarks(phase)}.`,
}

/** What the numbers are from: "from “A day of tickets”, simulated". Nothing for a picture: nothing of it is simulated. */
function fromSaid(of: Pick<RoadmapPlan, 'scenario' | 'picture'>): string | undefined {
  return of.scenario && !of.picture ? `from ${nameInMarksWhole(of.scenario.name)}, simulated` : undefined
}

/**
 * The fact while the numbers are worked out: the sentence, over what they will be from where the plan in work is
 * known, so that the fact stands in as many lines as the number it makes way for.
 */
export function workingOutSaid(plan: Pick<RoadmapPlan, 'scenario' | 'picture'> | null): { say: string; from?: string } {
  return { say: WORKING_OUT, from: plan ? fromSaid(plan) : undefined }
}

/**
 * The one short fact of a phase, on the bar and before a room: "Lead time 3 days, was 9 days (better)". A
 * sentence in every state: "Working out…" while the roadmap is not worked out (null), and why a phase has no
 * number. Null only for a phase the roadmap does not have.
 */
export function phaseFactSaid(roadmap: Roadmap | null, phaseId: ID, which: RoadmapNumber): { say: string; from?: string } | null {
  if (roadmap === null) return workingOutSaid(null)
  const row = roadmap.rows.find((one) => one.phase.id === phaseId)
  if (!row) return null
  const from = fromSaid(roadmap)
  if (row.why !== null) return { say: SHORT_WHY[row.why](row.phase.name), from }
  const name = ROADMAP_NUMBERS.find((one) => one.id === which)?.name ?? ''
  const said = numberSaid(row, which)
  return { say: said ? `${name} ${withWas(said)}` : `No number: ${name.toLowerCase()} cannot be said of ${nameInMarks(row.phase.name)}.`, from }
}

/** The line of numbers of a phase that has numbers, as it leaves the app: every number with what it was, then "Simulated.". */
function numbersLine(row: RoadmapRow): string {
  const numbers = ROADMAP_NUMBERS.flatMap(({ id, name }) => {
    const said = numberSaid(row, id)
    return said ? [`${name} ${withWas(said)}.`] : []
  })
  return [...numbers, `Waits most: ${row.waitsMost ?? 'nothing waits'}.`, SIMULATED].join(' ')
}

/** The sheet's head: "Roadmap of {drawing}: 3 phases. Numbers from “{scenario}”, simulated." */
export function roadmapHead(roadmap: Roadmap): string {
  const start = `Roadmap of ${roadmap.name}: ${plural(roadmap.rows.length, 'phase')}.`
  if (roadmap.picture) return `${start} ${PICTURE_SAID}`
  if (!roadmap.scenario) return `${start} ${roadmap.refused ?? ''}`.trim()
  return `${start} Numbers from ${nameInMarksWhole(roadmap.scenario.name)}, simulated.`
}

/** The table as plain cells, a row a phase: what the Markdown and the table a mail takes are both written from. */
function tableCells(roadmap: Roadmap): string[][] {
  return roadmap.rows.map((row) => {
    const number = (which: RoadmapNumber): string => {
      const said = numberSaid(row, which)
      return said ? withWas(said) : ''
    }
    const measures = row.ran ? [number('done'), number('leadTime'), number('costEach'), row.waitsMost ?? 'Nothing waits'] : [noNumbersSaid(row), '', '', '']
    return [row.phase.name, ...newsSaid(row).map((news) => news.count), ...(roadmap.picture ? [] : measures)]
  })
}

/** Words of a drawing where Markdown gives them one line: a heading, a list's item, a cell. */
const markdownLine = (words: string): string => mdText(words, 'cell')
const markdownRow = (cells: readonly string[]): string => `| ${cells.map(markdownLine).join(' | ')} |`

/** The head of the sheet's list of where the scenario does not fit the phase in hand: advice's own sentences, for the person who draws. */
export const NOT_FITTING_HEAD = 'Where it does not fit'

/**
 * That the scenario as written cannot all happen as of a phase that has numbers, in one sentence for a reader:
 * "“A day of tickets” does not fit “Pilot” in 3 places." None where it fits. Which places: `row.problems`.
 */
export function problemsSaid(roadmap: Roadmap, row: RoadmapRow): string[] {
  const scenario = roadmap.scenario
  return row.ran && scenario && row.problems.length > 0 ? [`${nameInMarksWhole(scenario.name)} does not fit ${nameInMarks(row.phase.name)} in ${plural(row.problems.length, 'place')}.`] : []
}

/** A phase's three lists by name, a line each: "New: Reviewer agent, Build to Reviewer agent"; "Changed: nothing". */
function listsByName(row: RoadmapRow): string[] {
  return newsSaid(row).map((news) => `${news.head}: ${news.names.length > 0 ? news.names.join(', ') : 'nothing'}`)
}

/** What is said under a phase: its numbers, else why it has none; then, beside numbers, that the scenario does not fit. */
function underPhase(roadmap: Roadmap, row: RoadmapRow): string[] {
  if (!row.ran) return roadmap.picture ? [] : [noNumbersSaid(row)]
  return [numbersLine(row), ...problemsSaid(roadmap, row)]
}

/**
 * The roadmap as Markdown: `# {drawing}: roadmap`, the table, then each phase with what it is about, its three
 * lists by name and its line of numbers. For a drawing with no phases: its title and that it has none. Every name
 * and every sentence goes through `mdText`: a mark of Markdown in a name reads as it was typed.
 */
export function roadmapMarkdown(roadmap: Roadmap): string {
  const lines = [`# ${markdownLine(`${roadmap.name}: roadmap`)}`, '']
  if (roadmap.rows.length === 0) return [...lines, `${NO_PHASES_YET}.`, ''].join('\n')
  const columns = roadmapColumns(roadmap)
  const rule = `| ${columns.map(() => '---').join(' | ')} |`
  lines.push(markdownLine(roadmapHead(roadmap)), '', markdownRow(columns), rule, ...tableCells(roadmap).map(markdownRow), '')
  for (const row of roadmap.rows) {
    lines.push(`## ${markdownLine(row.phase.name)}`, '')
    if (row.phase.about) lines.push(mdText(row.phase.about), '')
    lines.push(...listsByName(row).map((list) => `- ${markdownLine(list)}`))
    lines.push('', ...underPhase(roadmap, row).flatMap((line) => [markdownLine(line), '']))
  }
  return lines.join('\n')
}

const html = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const htmlRow = (cells: readonly string[], cell: 'th' | 'td'): string => `<tr>${cells.map((text) => `<${cell}>${html(text)}</${cell}>`).join('')}</tr>`

/** The roadmap as a real table, for a mail or a document: the head, the table of the Markdown, and under it each phase as the Markdown has it: its three lists by name and what is said under it. */
export function roadmapHtml(roadmap: Roadmap): string {
  const under = roadmap.rows.flatMap((row) => [
    `<h2>${html(row.phase.name)}</h2>`,
    ...(row.phase.about ? [`<p>${html(row.phase.about)}</p>`] : []),
    `<ul>${listsByName(row).map((list) => `<li>${html(list)}</li>`).join('')}</ul>`,
    ...underPhase(roadmap, row).map((line) => `<p>${html(line)}</p>`),
  ])
  return [
    `<h1>${html(roadmap.name)}: roadmap</h1>`,
    `<p>${html(roadmap.rows.length === 0 ? `${NO_PHASES_YET}.` : roadmapHead(roadmap))}</p>`,
    ...(roadmap.rows.length === 0 ? [] : [`<table border="1" cellpadding="6" cellspacing="0"><thead>${htmlRow(roadmapColumns(roadmap), 'th')}</thead><tbody>${tableCells(roadmap).map((cells) => htmlRow(cells, 'td')).join('')}</tbody></table>`]),
    ...under,
  ].join('\n')
}
