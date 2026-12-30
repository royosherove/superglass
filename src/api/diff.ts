import { CONNECTOR_STYLE_TO_THE_LETTER, decisionParts, homeLoopsCompared, sameCanvasGradientWords, SHAPE_STYLE_TO_THE_LETTER } from '../flags/whatChanged'
import type { DecisionPart } from '../flags/whatChanged'
import { drawsWord } from '../look/dashesTravel'
import { inLookOf } from '../look/inLookOf'
import { INKS_DRAWN } from '../look/labelInks'
import { formatAverage, formatMoney, formatSpan } from '../factory/words/format'
import type { SankeyLaid } from '../geometry/sankeyLaid'
import { documentBackground } from '../model/backgroundOf'
import { DRAWING_LOOKS } from '../model/choices'
import { isHexColor, NO_TEXT_PLATE } from '../model/colors'
import { COVER_FIELDS, COVER_NAMES, coverOf } from '../model/cover'
import { decisionsOf, tagOf } from '../model/decisions'
import type { Decision } from '../model/decisions'
import { conceptById } from '../model/defaults'
import { CONNECTOR_DRAWN, drawnOf, NO_MARK_COLOUR } from '../model/drawn'
import { bodyParts } from '../solid/body'
import { writeParts } from '../solid/parts'
import { flattenToRoot } from '../model/diagrams'
import { gridStyleOf } from '../model/gridLook'
import { sheetMark } from '../model/layerSheet'
import { storeyPlaces } from '../model/storey'
import { opensTurning, startViewOf } from '../model/startView'
import { DEFAULT_EDGE_FACTORY, DEFAULT_NODE_FACTORY, factoryOf } from '../model/factory'
import { canvasRun } from '../model/fillRun'
import type { CanvasSaid, FillDirection } from '../model/fillRun'
import { meaningOf } from '../model/lineMeaning'
import { loopLogicOf } from '../model/loopLogic'
import { saysNoWork } from '../model/saysNoWork'
import { saysWork } from '../model/saysWork'
import { isStickyNote, readsAsMarkdown } from '../model/noteDoc'
import { phasesOf } from '../model/phases'
import type { Phased } from '../model/phases'
import { CUT_CORNER } from '../model/radiusWord'
import { reversedEdge } from '../model/reverse'
import { takesPoint } from '../startEnd/points'
import { shapeTextSize, withShapeTextSize } from '../model/textSize'
import { applyShapeTheme, shapeThemeOf } from '../model/themes'
import { TODAY_NAMES, TODAY_NUMBERS, todayOf } from '../model/today'
import type { TodayNumber } from '../model/today'
import type { ArchDocument, DiagramContent, DocSettings, EdgeItem, ID, Layer, NodeItem, NodeStyle, EdgeStyle, Phase, Sankey, Scenario, SubDiagram, WhatIf } from '../model/types'
import { BRACKETS, TAB } from '../model/zoneWords'
import { markSaid } from '../workMark/words'
import { copyOfSaid, copyTurnedSaid } from './copySaid'
import { decisionOutline } from './decisions'
import { show } from './fields'
import { homeLoopChangedLine, homeLoopListedChange, homeLoopsCounted } from './homeLoopSaid'
import { quoted, quotedWhole, sayShapeInside } from './labelSaid'
import { POINT_WORDS } from './pointWords'
import { sheetKeptChanges } from './sheetSaid'
import { farEndSaid } from './loopSaid'
import { amountChanged, bandListed, bandsCounted, barByHandListed, barsByHandCounted, handOfBar, laidAnew, MOST_BARS_NOTED, nowBand, nowPlain, sankeyAdded, sankeyRemoved, sankeysSaid, turnedCounted } from './sankeyRead'
import type { SankeysSaid } from './sankeyRead'

/**
 * What changed between two versions of a document, in plain lines a language model (or a person) can read:
 *
 *   shape theme is now tiles
 *   added layer l3 "Agents"
 *   added shape n12 "Planner" (orchestrator) on "Agents"
 *   removed connector e4 (n1 "API gateway" to n2 "Orders")
 *   renamed n3 "Orders DB" to "Billing"
 *   moved 6 shapes
 *   changed the fill of 3 shapes to #2fc5a0
 *   changed the corners of n3 "Orders DB" to cut
 *   the canvas now has a gradient: #204060 into #e0c080 downward
 *   the start view is now v2 "Along the line" (it was v1 "Overview")
 *   added decision D3 decided "One queue for every agent", about n20 "Queue" in g1
 *   changed decision D1 replaced by D3 "A queue for each agent", about n4 "Planner": its state, what replaced it
 *   changed decision D7 decided "A person reviews every merge", about n4 "Reviewer": its tag (it was D2)
 *   the first page of the design document now says "Prepared for": "The harbour board"
 *   changed today's numbers of the business case: "A change takes" 12 days, "Changes done a day" taken off
 *   in sub-diagram g1 "Inside Orders": added shape n20 "Queue" (queue) on "Layer 1"
 *
 * And what changed in the diagram as a factory (the AI factory interface), in lines like the others:
 *
 *   added scenario s3 "A quiet night" (a stream, 2 what-ifs)
 *   changed scenario s2 "A busy day": steps (14, was 12), what-ifs (added "Two reviewers")
 *   office hours are now 8 to 16, weekends too
 *   kept a run as "Before the second reviewer"
 *   changed the run properties of n3 "Reviewer": workers 6, takes 300
 *   changed the run properties of connector e1 (n1 "Ticket" to n2 "Coding agent"): times 5
 *
 * And what changed of a Sankey (./sankeyRead.ts): an amount with what it was, a band that is new or gone as a
 * band, a new Sankey by its line. Where the layout then put its bars and bands is one line, not one for each:
 *
 *   changed the amount of band e1 (n1 "Salary" to n2 "Budget") from $80 to $90
 *   added band e9 from n2 "Budget" to n10 "Pets", $4, to the Sankey sk1
 *   set the bend of band e9 (n2 "Budget" to n10 "Pets") to 40
 *   band e8 (n2 "Budget" to n9 "Spending") of the Sankey sk1 is a plain connector now
 *   laid out the Sankey sk1 anew: its bars and bands stand where the amounts put them
 *
 * Pure. The two documents may be in any open state (a sub-diagram open or not): both are read in their
 * root-open form, so opening or closing a sub-diagram is not a change. A switch of shape theme is one line,
 * not one per restyled shape. Changes of the same sort to several things are counted rather than listed, and
 * the whole list is capped, in lines and in characters: the last line says how many more changes there were.
 * No changes: an empty list.
 */

/** The most lines `describeChanges` returns before it says "and N more changes". */
export const MAX_CHANGE_LINES = 40

/**
 * The most characters that the lines of `describeChanges` hold together, the counting line apart: what the chat's
 * context keeps of the outline, which stands beside the list in one prompt. A name is said whole, as the outline
 * says it, and a file may hold a label of 10,000 marks that are each written out in six characters.
 */
export const MAX_CHANGE_CHARACTERS = 24_000

export interface DescribeChangesOptions {
  /** The most lines to return (default `MAX_CHANGE_LINES`); one more line counts what was left out. */
  limit?: number
}

/** Up to this many changes of one sort are listed one by one; more are counted in a single line. */
const LIST_UP_TO = 3
/** Additions and removals are worth their names for longer. */
const NAME_UP_TO = 8
/** A text that is a sentence and no name is said up to this many characters. */
const TEXT_UP_TO = 60

function number(value: number): string {
  return String(Math.round(value * 100) / 100)
}

/** The figure of a shape as text, each part with how it looks; null for a shape with none. */
function figureText(node: NodeItem): string | null {
  const figure = bodyParts(node)
  return figure && writeParts(figure)
}

function shapeName(node: NodeItem): string {
  return `${node.id} ${quotedWhole(node.label)}`
}

function layerName(layer: Layer): string {
  return `${layer.id} ${quotedWhole(layer.name)}`
}

function sort(node: NodeItem): string {
  return node.concept ?? node.kind
}

function same(a: unknown, b: unknown): boolean {
  if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase()
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.005
  // Field by field, not as text: a file writes the fields of the data flow settings, of a pose and of a bend
  // point in its own order, and a document that was only saved and read back has changed nothing.
  return a === b || alike(a ?? null, b ?? null)
}

/** The mark of what leaves a shape as one text, to hold two versions of it against each other; '' for none. */
function markOf(node: NodeItem): string {
  return node.mark ? markSaid(node.mark) : ''
}

/** What became of the account id of a shape: set where it had none, changed where it had another, taken off. */
function accountIdTurned(old: NodeItem, now: NodeItem): string {
  if (now.accountId === undefined) return `took the account id off ${shapeName(now)}`
  if (old.accountId === undefined) return `set the account id of ${shapeName(now)} to ${quotedWhole(now.accountId)}`
  return `changed the account id of ${shapeName(now)} from ${quotedWhole(old.accountId)} to ${quotedWhole(now.accountId)}`
}

/**
 * What became of the word of a file for a start point or an end point: set (true), said to be none (false) or taken
 * off (absent). `words`: the word as each shape has it now; where they differ, the line says only that it changed.
 */
function pointTurned(point: string, words: readonly (boolean | undefined)[], at: string, off: string, of = at): string {
  if (words.some((word) => word !== words[0])) return `changed the ${point} ${of}`
  return words[0] === undefined ? `took the word of the ${point} ${off}` : `set ${words[0] ? 'the' : 'no'} ${point} ${at}`
}

/** One line each for a few, one counted line for many. */
function listed<T>(items: T[], one: (item: T) => string, many: (items: T[]) => string, upTo = LIST_UP_TO): string[] {
  if (items.length === 0) return []
  return items.length <= upTo ? items.map(one) : [many(items)]
}

/** `n1 "A", n2 "B", n3 "C" and 4 more`. */
function names(items: string[], show = 4): string {
  if (items.length <= show) return items.join(', ')
  return `${items.slice(0, show).join(', ')} and ${items.length - show} more`
}

function onOff(value: boolean): string {
  return value ? 'on' : 'off'
}

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? '' : 's'}`
}

/* ---------------------------------------------------------------- as a factory */

/** Whether two values of a document are the same, whatever order their fields were written in. A field that is undefined is one that is not there. */
function alike(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => alike(item, b[index]))
  }
  const one = a as Record<string, unknown>
  const other = b as Record<string, unknown>
  const keys = new Set([...Object.keys(one), ...Object.keys(other)])
  for (const key of keys) if (!alike(one[key], other[key])) return false
  return true
}

/** The run properties the model knows, by name: only these are said by name, since a name comes out of a document too. */
const SHAPE_RUN_FIELDS: readonly string[] = Object.keys(DEFAULT_NODE_FACTORY)
const CONNECTOR_RUN_FIELDS: readonly string[] = Object.keys(DEFAULT_EDGE_FACTORY)

/**
 * The run properties (`factory`) that differ between two versions of a shape or a connector, each as it is now,
 * the way an operation writes it: `workers 6`, `hours "office"`, `parks true`; `outcomes` and `facts` are maps
 * and are only named; `takes back to its usual` for one that is no longer set.
 */
function runFields(before: object | undefined, after: object | undefined, known: readonly string[]): string[] {
  const was = (before ?? {}) as Record<string, unknown>
  const now = (after ?? {}) as Record<string, unknown>
  const out: string[] = []
  let other = false
  for (const key of new Set([...Object.keys(was), ...Object.keys(now)])) {
    if (alike(was[key], now[key])) continue
    if (!known.includes(key)) {
      other = true
      continue
    }
    const to = now[key]
    if (to === undefined || to === null) out.push(`${key} back to its usual`)
    else if (typeof to === 'number' || typeof to === 'boolean') out.push(`${key} ${String(to)}`)
    else if (typeof to === 'string') out.push(`${key} ${quotedWhole(to.length > TEXT_UP_TO ? `${to.slice(0, TEXT_UP_TO)}…` : to)}`)
    else out.push(key)
  }
  if (other) out.push('another field')
  return out
}

/** "changed the run properties of n3 "Reviewer": workers 6" for a few; many are counted, with what changed when it is the same for all. */
function runLines<T>(changed: Array<{ item: T; fields: string[] }>, name: (item: T) => string, noun: string): string[] {
  return listed(
    changed,
    (c) => `changed the run properties of ${name(c.item)}: ${c.fields.join(', ')}`,
    (all) => {
      const same = all.every((c) => c.fields.join(', ') === all[0].fields.join(', '))
      return `changed the run properties of ${all.length} ${noun}s${same ? `: ${all[0].fields.join(', ')}` : ''}`
    },
  )
}

function scenarioName(scenario: Scenario): string {
  return `${scenario.id} ${quotedWhole(String(scenario.name ?? ''))}`
}

function listOf<T>(value: readonly T[] | undefined): readonly T[] {
  return Array.isArray(value) ? value : []
}

/** What a scenario holds, for the line that says it was added: ` (a stream, 14 steps, 2 what-ifs)`. */
function scenarioHolds(scenario: Scenario): string {
  const parts: string[] = scenario.load === 'stream' ? ['a stream'] : []
  const count = (list: readonly unknown[] | undefined, one: string): void => {
    if (listOf(list).length > 0) parts.push(plural(listOf(list).length, one))
  }
  count(scenario.steps, 'step')
  count(scenario.starts, 'start')
  count(scenario.changes, 'change')
  count(scenario.expects, 'expectation')
  count(scenario.whatIfs, 'what-if')
  return parts.length > 0 ? ` (${parts.join(', ')})` : ''
}

/** The parts of a scenario that differ, its name aside: `steps (14, was 12)`, `what-ifs (added "Two reviewers")`. */
function scenarioParts(old: Scenario, now: Scenario): string[] {
  const parts: string[] = []
  if (!alike(old.about, now.about)) parts.push('what it is about')
  if (old.load !== now.load) parts.push(now.load === 'stream' ? 'it now sends a stream' : 'it now sends only what it lists')
  const list = (key: 'starts' | 'steps' | 'changes' | 'expects', word: string): void => {
    const was = listOf<unknown>(old[key])
    const is = listOf<unknown>(now[key])
    if (alike(was, is)) return
    parts.push(was.length === is.length ? word : `${word} (${is.length}, was ${was.length})`)
  }
  list('starts', 'starts')
  list('steps', 'steps')
  list('changes', 'changes')
  list('expects', 'expectations')
  const was = listOf<WhatIf>(old.whatIfs)
  const is = listOf<WhatIf>(now.whatIfs)
  if (!alike(was, is)) {
    const named = (all: WhatIf[]): string => names(all.map((whatIf) => quotedWhole(String(whatIf.name ?? ''))))
    const added = is.filter((whatIf) => !was.some((other) => other.id === whatIf.id))
    const removed = was.filter((other) => !is.some((whatIf) => whatIf.id === other.id))
    const changed = is.filter((whatIf) => {
      const other = was.find((one) => one.id === whatIf.id)
      return other !== undefined && !alike(other, whatIf)
    })
    const said = [added.length > 0 ? `added ${named(added)}` : '', removed.length > 0 ? `removed ${named(removed)}` : '', changed.length > 0 ? `changed ${named(changed)}` : ''].filter(Boolean)
    parts.push(said.length > 0 ? `what-ifs (${said.join('; ')})` : 'the order of its what-ifs')
  }
  if (!alike(old.clock, now.clock)) parts.push('when it starts, how long it lasts or its chances')
  return parts
}

/**
 * What changed in the document as a factory, the drawing aside: its scenarios, its own kinds of work and its
 * office hours (`design`: how the diagram runs), and the runs kept in it (`kept`: a kept run is a record, not
 * design). A document this cannot read has no lines.
 */
function factoryDocLines(before: ArchDocument, after: ArchDocument): { design: string[]; kept: string[] } {
  try {
    const was = factoryOf(before)
    const now = factoryOf(after)
    const design: string[] = []
    const added = now.scenarios.filter((scenario) => !was.scenarios.some((old) => old.id === scenario.id))
    const removed = was.scenarios.filter((old) => !now.scenarios.some((scenario) => scenario.id === old.id))
    const both = now.scenarios.flatMap((scenario) => {
      const old = was.scenarios.find((candidate) => candidate.id === scenario.id)
      return old ? [{ old, now: scenario }] : []
    })
    design.push(
      ...listed(added, (scenario) => `added scenario ${scenarioName(scenario)}${scenarioHolds(scenario)}`, (all) => `added ${all.length} scenarios: ${names(all.map(scenarioName))}`, NAME_UP_TO),
      ...listed(removed, (scenario) => `removed scenario ${scenarioName(scenario)}`, (all) => `removed ${all.length} scenarios: ${names(all.map(scenarioName))}`, NAME_UP_TO),
      ...listed(
        both.filter((pair) => pair.old.name !== pair.now.name),
        (pair) => `renamed scenario ${scenarioName(pair.old)} to ${quotedWhole(String(pair.now.name ?? ''))}`,
        (all) => `renamed ${all.length} scenarios: ${names(all.map((pair) => `${pair.now.id} to ${quotedWhole(String(pair.now.name ?? ''))}`))}`,
      ),
      ...listed(
        both.map((pair) => ({ scenario: pair.now, parts: scenarioParts(pair.old, pair.now) })).filter((entry) => entry.parts.length > 0),
        (entry) => `changed scenario ${scenarioName(entry.scenario)}: ${entry.parts.join(', ')}`,
        (all) => `changed ${all.length} scenarios: ${names(all.map((entry) => scenarioName(entry.scenario)))}`,
      ),
    )
    const order = (scenarios: readonly Scenario[], others: readonly Scenario[]): string => scenarios.filter((scenario) => others.some((other) => other.id === scenario.id)).map((scenario) => scenario.id).join(' ')
    if (order(was.scenarios, now.scenarios) !== order(now.scenarios, was.scenarios)) design.push(`reordered the scenarios: ${names(now.scenarios.map((scenario) => quotedWhole(String(scenario.name ?? ''))), 8)}`)
    for (const kind of now.kinds) {
      const old = was.kinds.find((candidate) => candidate.id === kind.id)
      if (!old) design.push(`added kind of work ${kind.id} ${quotedWhole(String(kind.name ?? ''))}`)
      else if (!alike(old, kind)) design.push(`changed kind of work ${kind.id} ${quotedWhole(String(kind.name ?? ''))}`)
    }
    for (const old of was.kinds) if (!now.kinds.some((kind) => kind.id === old.id)) design.push(`removed kind of work ${old.id} ${quotedWhole(String(old.name ?? ''))}`)
    if (!alike(was.office, now.office)) design.push(`office hours are now ${number(now.office.from)} to ${number(now.office.to)}, ${now.office.weekends ? 'weekends too' : 'not at weekends'}`)
    // Where the setting `explains` alone turned it, the settings have said so.
    if (saysNoWork(before) !== saysNoWork(after) && saysWork(before) !== saysWork(after)) {
      design.push(saysNoWork(after) ? 'nothing in the drawing says how work runs any more: the findings about running it are no longer listed' : 'the drawing now says how work runs: the findings about running it are listed')
    }

    // A run kept again under a name it had is a newer run of that name: said as kept, and nothing is gone.
    const flat = (name: unknown): string => String(name ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
    const kept = [
      ...listed(
        now.kept.filter((entry) => !was.kept.some((old) => old.id === entry.id)),
        (entry) => `kept a run as ${quotedWhole(String(entry.name ?? ''))}`,
        (all) => `kept ${all.length} runs: ${names(all.map((entry) => quotedWhole(String(entry.name ?? ''))))}`,
      ),
      ...listed(
        was.kept.filter((old) => !now.kept.some((entry) => flat(entry.name) === flat(old.name))),
        (old) => `the kept run ${quotedWhole(String(old.name ?? ''))} is gone`,
        (all) => `${all.length} kept runs are gone: ${names(all.map((old) => quotedWhole(String(old.name ?? ''))))}`,
      ),
    ]
    return { design, kept }
  } catch {
    return { design: [], kept: [] }
  }
}

/** The line of a drawing that was turned to a look, or back to as it was drawn, after the words that the operation answers (../look/words.ts). */
function lookLine(look: unknown): string {
  if (look === undefined) return 'the drawing is in no look now'
  return `the drawing is now in the ${DRAWING_LOOKS.some((one) => one === look) ? look : show(look)} look`
}

/**
 * What ends the line of a colour that a look keeps for the way back: the line says the drawing as it was drawn,
 * and what is seen while the look stands is the look's.
 */
export const AS_DRAWN = ' in the drawing as drawn; the look shows its own'

/**
 * The background of the canvas, or a value that a look keeps beside a field, as a line says it: bare where it
 * is a colour of three or six digits, `auto` or a number, and else as any value is shown, short and on one
 * line. `none`: the word that stands for no mark colour.
 */
function keptSaid(kept: unknown, none = false): string {
  if (typeof kept === 'number' && Number.isFinite(kept)) return number(kept)
  if (typeof kept === 'string' && (kept === 'auto' || (none && kept === NO_MARK_COLOUR) || (isHexColor(kept) && kept === kept.trim()))) return kept
  return show(kept)
}

/** The word of each direction of a gradient, as a line says it. */
const DIRECTION_SAID: Readonly<Record<FillDirection, string>> = { down: 'downward', right: 'rightward', up: 'upward', left: 'leftward' }

/**
 * The gradient that the canvas draws, as a line says it: its two colours, each # and six digits, and its
 * direction, as `canvasRun` answers them. Nothing where the canvas draws none.
 */
export function canvasGradientSaid(settings: CanvasSaid): string | undefined {
  const run = canvasRun(settings)
  return run === undefined ? undefined : `${run.stops[0].color} into ${run.stops[1].color} ${DIRECTION_SAID[run.direction]}`
}

/**
 * What became of the gradient of the canvas: one that came, changed or went, by what the canvas draws; and one
 * line that shows no value where the words of the gradient changed and what they draw did not.
 */
function canvasGradientLines(a: CanvasSaid, b: CanvasSaid): string[] {
  const was = canvasGradientSaid(a)
  const is = canvasGradientSaid(b)
  if (was === is) return sameCanvasGradientWords(a, b) ? [] : ['changed the words of the gradient of the canvas, and what they draw is as it was']
  if (is === undefined) return ['the canvas shows no gradient any more']
  return [was === undefined ? `the canvas now has a gradient: ${is}` : `the gradient of the canvas is now ${is}`]
}

/** The background that a diagram inside a shape says now, as a line says it; under a look of the drawing the diagram shows the one of the look. */
function ownBackgroundSaid({ background }: SubDiagram, { palette }: DocSettings): string {
  const said = background === undefined ? 'background is that of the drawing again' : `background is now ${keptSaid(background)}`
  return palette === undefined ? said : `${said}${AS_DRAWN}`
}

/** `before`: the older version in the look of the newer one; `lookWas`: the look that it said as it stood. */
function settingsLines(before: ArchDocument, after: ArchDocument, lookWas: unknown): string[] {
  const lines: string[] = []
  const a = before.settings
  const b = after.settings
  if (shapeThemeOf(before) !== shapeThemeOf(after)) lines.push(`shape theme is now ${shapeThemeOf(after)}`)
  if (lookWas !== b.palette) lines.push(lookLine(b.palette))
  if (JSON.stringify(a.brand) !== JSON.stringify(b.brand)) lines.push(b.brand === undefined ? 'the drawing is in no brand any more' : `the drawing is now in the brand ${show(b.brand.name)}`)
  if (!same(documentBackground(before), documentBackground(after))) lines.push(`background is now ${keptSaid(documentBackground(after))}`)
  // The canvas that a look keeps for the way back: said where the newer version keeps one that is not the older one's.
  if (b.paletteOver !== undefined && !same(a.paletteOver, b.paletteOver)) lines.push(`background is now ${keptSaid(b.paletteOver)}${AS_DRAWN}`)
  lines.push(...canvasGradientLines(a, b))
  if (!same(a.layerSpacing, b.layerSpacing)) lines.push(`layer spacing is now ${number(b.layerSpacing)}`)
  if (!same(a.gridSize, b.gridSize)) lines.push(`grid size is now ${number(b.gridSize)}`)
  if (!same(a.connectorFontSize, b.connectorFontSize)) lines.push(b.connectorFontSize === undefined ? 'the text on connectors is at its usual size again' : `the text size on connectors is now ${number(b.connectorFontSize)}`)
  if (!same(a.shapeFontSize, b.shapeFontSize)) lines.push(b.shapeFontSize === undefined ? 'the text on shapes is at its usual size again' : `the text size on shapes is now ${number(b.shapeFontSize)}`)
  if (!same(a.layerFontSize, b.layerFontSize)) lines.push(b.layerFontSize === undefined ? 'the names of the layers are at their usual size again' : `the text size on layer names is now ${number(b.layerFontSize)}`)
  if (a.labelMode !== b.labelMode) lines.push(b.labelMode === 'billboard' ? 'names now float above the shapes and face the viewer' : 'names now lie flat on the shapes')
  if (a.showShadows !== b.showShadows) lines.push(`shadows are now ${onOff(b.showShadows)}`)
  if (a.showGrid !== b.showGrid) lines.push(`the grid is now ${b.showGrid ? 'shown' : 'hidden'}`)
  if (!same(a.gridColor, b.gridColor)) lines.push(b.gridColor === undefined ? 'the grid is in its usual colour again' : `the grid colour is now ${isHexColor(b.gridColor) ? b.gridColor.trim() : show(b.gridColor)}`)
  // A word that this build draws as lines is lines: said where what is drawn changed.
  if (gridStyleOf(a.gridStyle) !== gridStyleOf(b.gridStyle)) lines.push(`the grid is now drawn as ${gridStyleOf(b.gridStyle)}`)
  if (a.showLayerPlanes !== b.showLayerPlanes) lines.push(`layer sheets are now ${b.showLayerPlanes ? 'shown' : 'hidden'}`)
  if ((a.bundles === true) !== (b.bundles === true)) lines.push(`curved connectors are ${b.bundles === true ? 'now' : 'no longer'} bundled`)
  if ((a.layersApart === true) !== (b.layersApart === true)) lines.push(`in the flat view each layer ${b.layersApart === true ? 'now lies below the one above it' : 'lies where its shapes stand again'}`)
  if ((a.explains === true) !== (b.explains === true)) lines.push(`the drawing ${b.explains === true ? 'now only explains and does not run' : 'no longer says that it only explains'}`)
  if (a.snapToGrid !== b.snapToGrid) lines.push(`snapping to the grid is now ${onOff(b.snapToGrid)}`)
  if (!same(a.sim, b.sim)) lines.push('changed the data flow settings of the document')
  return lines
}

/** The layer that each layer of a list stands beside, by the id of the layer: the first of its height, and none for a layer that is the first of one. */
function besideWhich(layers: readonly Layer[]): Map<ID, Layer | null> {
  return new Map(storeyPlaces(layers).map((place, at) => [layers[at].id, place.at > 0 ? place.run[0] : null]))
}

function layerLines(before: DiagramContent, after: DiagramContent, doc: ArchDocument): string[] {
  const lines: string[] = []
  const [stoodBeside, standsBeside] = [besideWhich(before.layers), besideWhich(after.layers)]
  const was = new Map(before.layers.map((l) => [l.id, l]))
  const is = new Map(after.layers.map((l) => [l.id, l]))
  for (const layer of after.layers) {
    const beside = standsBeside.get(layer.id)
    if (!was.has(layer.id)) lines.push(`added layer ${layerName(layer)}${beside ? ` beside ${quotedWhole(beside.name)}` : ''}`)
  }
  for (const layer of before.layers) if (!is.has(layer.id)) lines.push(`removed layer ${layerName(layer)}`)
  for (const layer of after.layers) {
    const old = was.get(layer.id)
    if (!old) continue
    if (old.name !== layer.name) lines.push(`renamed layer ${layerName(old)} to ${quotedWhole(layer.name)}`)
    if (old.visible !== layer.visible) lines.push(`${layer.visible ? 'showed' : 'hid'} layer ${layerName(layer)}`)
    if (old.locked !== layer.locked) lines.push(`${layer.locked ? 'locked' : 'unlocked'} layer ${layerName(layer)}`)
    if (!same(old.color, layer.color)) lines.push(`changed the colour of layer ${layerName(layer)} to ${layer.color}`)
    const [stood, stands] = [stoodBeside.get(layer.id), standsBeside.get(layer.id)]
    if (stands && stands.id !== stood?.id) lines.push(`layer ${layerName(layer)} now stands beside ${quotedWhole(stands.name)}`)
    if (stood && !stands) lines.push(`layer ${layerName(layer)} has a floor of its own again`)
    // Its sheet in the 3D view, in the pane's words: "outline only", "solid", "60% solid".
    if (sheetMark(old) !== sheetMark(layer)) lines.push(`made the sheet of layer ${layerName(layer)} ${sheetMark(layer) ?? 'see-through again'}`)
    lines.push(...sheetKeptChanges(old, layer, layerName(layer), { nodes: after.nodes, settings: doc.settings }))
  }
  // The order of the layers both versions have, bottom to top.
  const keptBefore = before.layers.filter((l) => is.has(l.id)).map((l) => l.id)
  const keptAfter = after.layers.filter((l) => was.has(l.id)).map((l) => l.id)
  if (keptBefore.join(' ') !== keptAfter.join(' ')) {
    lines.push(`reordered the layers: top to bottom ${[...after.layers].reverse().map((l) => quotedWhole(l.name)).join(', ')}`)
  }
  if (before.groundLayerId !== after.groundLayerId && is.has(after.groundLayerId) && was.has(after.groundLayerId)) {
    lines.push(`the ground layer is now ${layerName(is.get(after.groundLayerId)!)}`)
  }
  return lines
}

export const SHAPE_STYLE_WORDS: Array<[keyof NodeStyle, string]> = [
  ['fill', 'fill'],
  ['stroke', 'outline colour'],
  ['strokeWidth', 'outline width'],
  ['dash', 'outline style'],
  ['textColor', 'text colour'],
  ['markColor', 'mark colour'],
  ['fontSize', 'text size'],
  ['bold', 'bold'],
  ['italic', 'italic'],
  ['font', 'font'],
  ['iconMode', 'icon mode'],
  ['opacity', 'opacity'],
  ['glow', 'glow'],
  ['radius', 'corner radius'],
]

/** What the line of a look of a shape ends with where the look was taken away and "to none" would say it wrongly: an outline with no dash is a solid line. */
const SHAPE_STYLE_AWAY: Partial<Record<keyof NodeStyle, string>> = { dash: 'to solid' }

/**
 * How a word of a file is said to whoever reads a drawing: bare where it is one of the words that this build
 * draws, and else as any value out of a file is shown.
 */
const bareWhereDrawn =
  (drawn: readonly string[]) =>
  (word: unknown): string =>
    drawn.find((known) => known === word) ?? show(word)

/** Whether the corners of a shape are cut straight: the word for cut corners bare. */
const cornerSaid = bareWhereDrawn([CUT_CORNER])

/** A look of a shape that its file alone says: its word in a line, how its value is said, and what the line of a change ends with where the word went. */
interface FileLook {
  key: keyof NodeStyle
  word: string
  said: (to: unknown) => string
  away: string
}

/** The looks of a shape that a drawing file alone says. */
export const SHAPE_FILE_WORDS: readonly FileLook[] = [{ key: 'corner', word: 'corners', said: cornerSaid, away: 'to round' }]

/**
 * How strong the floor, the frame and the title of a zone are drawn, where the style of a shape says so: the
 * words of the outline and of the list of what changed, each with a number that an operation takes back. A word
 * that went leaves the floor to the opacity of the shape, and the frame and the title whole.
 */
export const ZONE_STRENGTHS_SAID: readonly FileLook[] = [
  { key: 'fillOpacity', word: 'floor opacity', said: value, away: 'back to its opacity' },
  { key: 'strokeOpacity', word: 'frame opacity', said: value, away: 'back to the whole frame' },
  { key: 'labelOpacity', word: 'title opacity', said: value, away: 'back to the whole title' },
]

/**
 * The looks of a shape that a drawing file alone says and that the outline says in lines of its own: the list
 * of what changed walks them behind `SHAPE_FILE_WORDS`. Each is read to the letter. A prompt is a text of
 * whoever wrote the file: never said bare.
 */
export const SHAPE_FILE_WORDS_OUTLINED_APART: readonly FileLook[] = [
  { key: 'frame', word: 'frame', said: bareWhereDrawn([BRACKETS]), away: 'to the whole wall' },
  { key: 'titleAs', word: 'title place', said: bareWhereDrawn([TAB]), away: 'to the corner' },
  ...ZONE_STRENGTHS_SAID,
  { key: 'prompt', word: 'prompt', said: show, away: 'to no prompt' },
  { key: 'inks', word: 'inks', said: bareWhereDrawn(INKS_DRAWN), away: 'to one ink' },
]

export const CONNECTOR_STYLE_WORDS: Array<[keyof EdgeStyle, string]> = [
  ['color', 'colour'],
  ['width', 'width'],
  ['dash', 'line style'],
  ['arrowStart', 'start arrowhead'],
  ['arrowEnd', 'end arrowhead'],
  ['opacity', 'opacity'],
  ['fontSize', 'text size'],
  ['font', 'font'],
  ['textColor', 'text colour'],
  ['textBackground', 'text background'],
  ['glow', 'glow'],
  ['animate', 'movement'],
  ['textPlate', 'text plate'],
]

/**
 * What the line of a look of a connector ends with where the look was taken away and "to none" would say it
 * wrongly: a line with no movement stands still, and with no word for the plate under its text the plate is drawn.
 */
const CONNECTOR_STYLE_AWAY: Partial<Record<keyof EdgeStyle, string>> = { animate: 'to still', textPlate: 'back to drawn' }

/**
 * How the line of a connector moves, said to whoever reads a drawing: the word bare where this build draws it,
 * and anything else as any value out of a file is shown (between quotation marks, on one line, cut at its bound).
 */
export const movementSaid = (word: unknown): string => (drawsWord(word) ? String(word) : show(word))

/**
 * Whether a plate is drawn under the text of a connector, said to whoever reads a drawing: the word for no plate
 * bare, and any other word as any value out of a file is shown.
 */
export const textPlateSaid = (word: unknown): string => (word === NO_TEXT_PLATE ? NO_TEXT_PLATE : show(word))

/** The looks of a connector whose value is a word out of a file: each is said by a sayer of its own, never as it came. */
const CONNECTOR_STYLE_SAID: Partial<Record<keyof EdgeStyle, (to: unknown) => string>> = { animate: movementSaid, textPlate: textPlateSaid }

/** Whether two values of a look that is read to the letter are the same: two texts only where they are equal. */
const sameToTheLetter = (a: unknown, b: unknown): boolean => (typeof a === 'string' && typeof b === 'string' ? a === b : same(a, b))

/** How two values of a look are held against each other: to the letter for the looks named so, else as any two values. */
const styleSame = <Style>(toTheLetter: ReadonlyArray<keyof Style>, key: keyof Style): typeof same => (toTheLetter.includes(key) ? sameToTheLetter : same)

/** The colours that the text of a connector may say: its own and that of the plate under it. Each has a usual colour to go back to. */
export const CONNECTOR_TEXT_COLOURS = ['textColor', 'textBackground'] as const satisfies ReadonlyArray<keyof EdgeStyle>

function value(v: unknown): string {
  // A field that was taken away is said in the operation's own word for taking it away.
  return typeof v === 'number' ? number(v) : v === undefined ? 'none' : String(v)
}

/**
 * "changed the fill of n3 "Billing" to #ff0000" for a few, "changed the fill of 12 shapes (to #ff0000)" for many.
 * `away`: what the line ends with where the look was taken away, for a look that "to none" would say wrongly.
 * `sameValue`: how two values are held against each other where one line counts many.
 */
function styleLines<T>(changed: Array<{ item: T; to: unknown }>, word: string, name: (item: T) => string, noun: string, away = 'to none', said: (to: unknown) => string = value, ending = '', sameValue = same): string[] {
  const went = (to: unknown): string => (to === undefined ? away : `to ${said(to)}`)
  return listed(
    changed,
    (c) => `changed the ${word} of ${name(c.item)} ${went(c.to)}${ending}`,
    (all) => {
      const oneValue = all.every((c) => sameValue(c.to, all[0].to))
      return `changed the ${word} of ${all.length} ${noun}s${oneValue ? ` ${went(all[0].to)}` : ''}${ending}`
    },
  )
}

type Styled = { style: object }
type StyleChange<T> = { item: T; to: unknown }

/**
 * The items whose value of `key` moved, in one walk, apart from those for which a look keeps a new value beside
 * it for the way back (`keptUnder` names where; ../model/drawn.ts). An item is in one list at the most. A kept
 * value that is gone is no change of its own. Where the value moved as well, the kept one is told only where
 * it is a colour that neither version shows: a value kept beside itself, and one that the look took as it
 * stood, are told by the value that moved. `sameValue`: how two values are held against each other.
 */
function styleMoved<T extends Styled>(pairs: ReadonlyArray<{ old: T; now: T }>, key: string, keptUnder: (item: T) => string | undefined, sameValue = same): { changed: Array<StyleChange<T>>; kept: Array<StyleChange<T>> } {
  const changed: Array<StyleChange<T>> = []
  const kept: Array<StyleChange<T>> = []
  for (const { old, now } of pairs) {
    const was = (old.style ?? {}) as Readonly<Record<string, unknown>>
    const is = (now.style ?? {}) as Readonly<Record<string, unknown>>
    const moved = !sameValue(was[key], is[key])
    const name = keptUnder(now)
    const keeps = name === undefined ? undefined : is[name]
    const anew = name !== undefined && keeps !== undefined && !sameValue(was[name], keeps)
    if (anew && (!moved || (!sameValue(keeps, is[key]) && !sameValue(keeps, was[key])))) kept.push({ item: now, to: keeps })
    else if (moved) changed.push({ item: now, to: is[key] })
  }
  return { changed, kept }
}

function shapeLines(before: DiagramContent, after: DiagramContent, sankeys: SankeysCompared): string[] {
  const lines: string[] = []
  // Where a bar of a Sankey stands and how long it is, the layout says: told once for the Sankey (`sankeyLines`).
  const placedByHand = (p: { now: NodeItem }): boolean => sankeys.is.sankeyOfBar(p.now.id) === undefined
  const layerOf = (content: DiagramContent, id: ID) => quotedWhole(content.layers.find((l) => l.id === id)?.name ?? id)
  const added = Object.values(after.nodes).filter((n) => !before.nodes[n.id])
  const removed = Object.values(before.nodes).filter((n) => !after.nodes[n.id])
  const kept = Object.values(after.nodes)
    .filter((n) => before.nodes[n.id])
    .map((n) => ({ old: before.nodes[n.id], now: n }))

  lines.push(
    ...listed(
      added,
      (n) => `added shape ${shapeName(n)} (${sort(n)}) on ${layerOf(after, n.layerId)}`,
      (all) => `added ${all.length} shapes: ${names(all.map((n) => `${shapeName(n)} (${sort(n)})`))}`,
      NAME_UP_TO,
    ),
    ...listed(
      removed,
      (n) => `removed shape ${shapeName(n)}`,
      (all) => `removed ${all.length} shapes: ${names(all.map(shapeName))}`,
      NAME_UP_TO,
    ),
    ...listed(
      kept.filter((p) => p.old.label !== p.now.label),
      (p) => `renamed ${shapeName(p.old)} to ${quotedWhole(p.now.label)}`,
      (all) => `renamed ${all.length} shapes: ${names(all.map((p) => `${p.now.id} to ${quotedWhole(p.now.label)}`))}`,
      NAME_UP_TO,
    ),
    // A note that became another shape is told by what it is now, not by the word that it lost with that.
    ...listed(
      kept.filter((p) => isStickyNote(p.now) && readsAsMarkdown(p.old) !== readsAsMarkdown(p.now)),
      (p) => `${shapeName(p.now)} ${readsAsMarkdown(p.now) ? 'now reads as Markdown' : 'is a plain note again'}`,
      (all) => `changed whether ${all.length} notes read as Markdown`,
    ),
    ...listed(
      kept.filter((p) => p.old.kind !== p.now.kind || (p.old.concept ?? null) !== (p.now.concept ?? null) || (p.old.art ?? null) !== (p.now.art ?? null)),
      (p) => {
        const concept = conceptById(p.now.concept)
        return `${shapeName(p.now)} is now ${concept ? `${concept.id} (${p.now.kind})` : p.now.kind}`
      },
      (all) => {
        const alike = all.every((p) => sort(p.now) === sort(all[0].now))
        return `changed what ${all.length} shapes are${alike ? ` to ${sort(all[0].now)}` : ''}: ${names(all.map((p) => p.now.id), 8)}`
      },
    ),
    ...listed(
      kept.filter((p) => (p.old.artSvg ?? null) !== (p.now.artSvg ?? null) || (p.old.imageSrc ?? null) !== (p.now.imageSrc ?? null)),
      (p) => `changed the picture of ${shapeName(p.now)}`,
      (all) => `changed the picture of ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => figureText(p.old) !== figureText(p.now)),
      (p) => `changed the parts of ${shapeName(p.now)}`,
      (all) => `changed the parts of ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => p.old.layerId !== p.now.layerId),
      (p) => `moved ${shapeName(p.now)} to layer ${layerOf(after, p.now.layerId)}`,
      (all) => {
        const alike = all.every((p) => p.now.layerId === all[0].now.layerId)
        return `moved ${all.length} shapes to ${alike ? `layer ${layerOf(after, all[0].now.layerId)}` : 'other layers'}`
      },
    ),
    ...listed(
      kept.filter((p) => placedByHand(p) && (!same(p.old.position.x, p.now.position.x) || !same(p.old.position.z, p.now.position.z))),
      (p) => `moved ${shapeName(p.now)} to ${number(p.now.position.x)},${number(p.now.position.z)}`,
      (all) => `moved ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => placedByHand(p) && (!same(p.old.size.width, p.now.size.width) || !same(p.old.size.depth, p.now.size.depth) || !same(p.old.size.height, p.now.size.height))),
      (p) => `resized ${shapeName(p.now)} to ${number(p.now.size.width)}x${number(p.now.size.depth)}x${number(p.now.size.height)}`,
      (all) => `resized ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => !same(p.old.rotation, p.now.rotation)),
      (p) => `rotated ${shapeName(p.now)} to ${number(p.now.rotation)} degrees`,
      (all) => `rotated ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => !same(p.old.lift, p.now.lift)),
      (p) => `lifted ${shapeName(p.now)} to ${number(p.now.lift)} above its layer`,
      (all) => `changed the lift of ${all.length} shapes`,
    ),
  )
  for (const [key, word] of SHAPE_STYLE_WORDS) {
    const moved = styleMoved(kept, key, (node) => drawnOf(node)[key])
    lines.push(...styleLines(moved.changed, word, shapeName, 'shape', SHAPE_STYLE_AWAY[key]))
    lines.push(...styleLines(moved.kept, word, shapeName, 'shape', undefined, (to) => keptSaid(to, key === 'markColor'), AS_DRAWN))
  }
  const fileLookLines = ({ key, word, said, away }: FileLook, sameValue: typeof same): string[] => styleLines(styleMoved(kept, key, () => undefined, sameValue).changed, word, shapeName, 'shape', away, said, '', sameValue)
  for (const look of SHAPE_FILE_WORDS) lines.push(...fileLookLines(look, styleSame(SHAPE_STYLE_TO_THE_LETTER, look.key)))
  for (const look of SHAPE_FILE_WORDS_OUTLINED_APART) lines.push(...fileLookLines(look, sameToTheLetter))
  lines.push(
    ...listed(
      kept.filter((p) => Boolean(p.old.locked) !== Boolean(p.now.locked)),
      (p) => `${p.now.locked ? 'locked' : 'unlocked'} ${shapeName(p.now)}`,
      (all) => `locked or unlocked ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => p.old.state !== p.now.state),
      (p) => (p.now.state === undefined ? `took the state off ${shapeName(p.now)}` : `set the state of ${shapeName(p.now)} to ${quotedWhole(p.now.state)}`),
      (all) => `changed the state of ${all.length} shapes`,
    ),
    ...POINT_WORDS.flatMap(({ key, point }) =>
      listed(
        kept.filter((p) => takesPoint(p.now) && p.old[key] !== p.now[key]),
        (p) => pointTurned(point, [p.now[key]], `at ${shapeName(p.now)}`, `off ${shapeName(p.now)}`),
        (all) => pointTurned(point, all.map((p) => p.now[key]), `at ${all.length} shapes`, `off ${all.length} shapes`, `of ${all.length} shapes`),
      ),
    ),
    ...listed(
      kept.filter((p) => p.old.accountId !== p.now.accountId),
      (p) => accountIdTurned(p.old, p.now),
      (all) => `${all.every((p) => p.old.accountId === undefined) ? 'set the account id of' : all.every((p) => p.now.accountId === undefined) ? 'took the account id off' : 'changed the account id of'} ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => markOf(p.old) !== markOf(p.now)),
      (p) => (p.now.mark ? `${shapeName(p.now)} now marks what leaves it (${markSaid(p.now.mark)})` : `${shapeName(p.now)} no longer marks what leaves it`),
      (all) => `changed the mark of what leaves ${all.length} shapes`,
    ),
    ...listed(
      kept.filter((p) => (p.old.explodesTo ?? null) !== (p.now.explodesTo ?? null)),
      (p) => (p.now.explodesTo ? `${shapeName(p.now)} now opens sub-diagram ${p.now.explodesTo}` : `${shapeName(p.now)} no longer opens a sub-diagram`),
      (all) => `changed which sub-diagram ${all.length} shapes open`,
    ),
    ...listed(
      kept.filter((p) => !same(p.old.sim, p.now.sim)),
      (p) => `changed the data flow settings of ${shapeName(p.now)}`,
      (all) => `changed the data flow settings of ${all.length} shapes`,
    ),
    ...runLines(
      kept.map((p) => ({ item: p.now, fields: runFields(p.old.factory, p.now.factory, SHAPE_RUN_FIELDS) })).filter((c) => c.fields.length > 0),
      shapeName,
      'shape',
    ),
  )
  return lines
}

/**
 * One line for each connector whose ends say another shape inside than they did (`EdgeEnd.inside`), or none any
 * more while they are still at the same shape: `connector e12 now goes in at "Lint"`, "connector e12 no longer
 * says where it goes in". `doc` is the document `after` is a diagram of: the shape inside is named from it.
 */
function wayLines(before: DiagramContent, after: DiagramContent, doc: ArchDocument | undefined): string[] {
  const lines: string[] = []
  for (const now of Object.values(after.edges)) {
    const old: EdgeItem | undefined = before.edges[now.id]
    const parts: string[] = []
    for (const end of ['source', 'target'] as const) {
      const was = old?.[end]
      const is = now[end]
      if (is.inside !== undefined) {
        if (was && was.inside === is.inside && was.nodeId === is.nodeId) continue
        const name = (doc ? sayShapeInside(doc, after, is) : undefined) ?? is.inside
        parts.push(end === 'target' ? `now goes in at ${name}` : `now comes out of ${name}`)
      } else if (was?.inside !== undefined && was.nodeId === is.nodeId) {
        parts.push(end === 'target' ? 'no longer says where it goes in' : 'no longer says where it comes out')
      }
    }
    if (parts.length > 0) lines.push(`connector ${now.id} ${parts.join(' and ')}`)
  }
  return lines
}

/** The bend of a band that was set, changed or taken off, with the bend it had. */
function bendChanged(band: EdgeItem, route: string, was: number | undefined): string {
  const whose = `band ${band.id} (${route})`
  if (band.bow === undefined) return `took the bend of ${number(was ?? 0)} off ${whose}`
  return was === undefined ? `set the bend of ${whose} to ${number(band.bow)}` : `changed the bend of ${whose} from ${number(was)} to ${number(band.bow)}`
}

function connectorLines(before: DiagramContent, after: DiagramContent, sankeys: SankeysCompared, doc?: ArchDocument): string[] {
  const lines: string[] = []
  const end = (content: DiagramContent, id: ID) => (content.nodes[id] ? shapeName(content.nodes[id]) : id)
  const route = (content: DiagramContent, e: EdgeItem) => `${end(content, e.source.nodeId)} to ${farEndSaid(e, end(content, e.target.nodeId))}`
  const label = (e: EdgeItem) => (e.label.trim() ? ` ${quotedWhole(e.label)}` : '')
  const [newBands, added] = bandsApart(Object.values(after.edges).filter((e) => !before.edges[e.id]), sankeys.is)
  const [goneBands, removed] = bandsApart(Object.values(before.edges).filter((e) => !after.edges[e.id]), sankeys.was)
  const kept = Object.values(after.edges)
    .filter((e) => before.edges[e.id])
    .map((e) => ({ old: before.edges[e.id], now: e }))
  /** A band of a Sankey: which sides it attaches to, where, and its curve are the layout's (`sankeyLines`). */
  const laidByHand = (p: (typeof kept)[number]): boolean => sankeys.is.sankeyOfBand(p.now.id) === undefined
  /** Turned round: its two shapes changed places. */
  const turned = (p: (typeof kept)[number]): boolean => p.old.source.nodeId !== p.old.target.nodeId && p.old.source.nodeId === p.now.target.nodeId && p.old.target.nodeId === p.now.source.nodeId
  /**
   * The connector a change is told against: one that was turned round is held against the turn alone (the
   * model's `reversedEdge`: its ends whole, its bend points in the other order, its text's place measured from
   * the other end), so that a turn is told once, as a turn, and what else was changed of it is told beside it.
   */
  const from = (p: (typeof kept)[number]): EdgeItem => (turned(p) ? { ...p.old, ...reversedEdge(p.old) } : p.old)
  /**
   * A label that the router placed and that has a place of its own since its connector was turned: the turn
   * writes one where the label would else go to the other of two equally long legs (the model's
   * `reversedInPlace`). It stands where it stood, so it is not told as moved.
   */
  const placedAtATurn = (p: (typeof kept)[number]): boolean => turned(p) && p.old.label === p.now.label && p.old.labelAlong === undefined && p.now.labelAlong !== undefined

  lines.push(
    ...listed(
      added,
      (e) => `added connector ${e.id}${label(e)} from ${route(after, e)}${loopLogicOf(e) === undefined ? '' : `, which says "${loopLogicOf(e)}"`}${meaningOf(e) === undefined ? '' : `, which means "${meaningOf(e)}"`}`,
      (all) => `added ${all.length} connectors: ${names(all.map((e) => `${e.id} (${e.source.nodeId} to ${farEndSaid(e, e.target.nodeId)})`))}`,
      NAME_UP_TO,
    ),
    ...listed(
      removed,
      (e) => `removed connector ${e.id}${label(e)} (${route(before, e)})`,
      (all) => `removed ${all.length} connectors: ${names(all.map((e) => e.id), 8)}`,
      NAME_UP_TO,
    ),
    ...listed(
      newBands,
      ({ band, of }) => bandListed('added', band, route(after, band), of),
      (all) => bandsCounted('added', all.length),
    ),
    ...listed(
      goneBands,
      ({ band, of }) => bandListed('removed', band, route(before, band), of),
      (all) => bandsCounted('removed', all.length),
    ),
    ...listed(
      kept.flatMap((p) => {
        const [was, is] = [sankeys.was.sankeyOfBand(p.old.id), sankeys.is.sankeyOfBand(p.now.id)]
        return was && is && !same(p.old.value, p.now.value) ? [{ band: p.now, was: p.old.value ?? 0, unit: is.unit }] : []
      }),
      ({ band, was, unit }) => amountChanged(band, route(after, band), was, unit),
      (all) => bandsCounted('changed the amounts of', all.length),
    ),
    ...listed(
      kept.filter((p) => sankeys.is.sankeyOfBand(p.now.id) && !same(p.old.bow, p.now.bow)),
      (p) => bendChanged(p.now, route(after, p.now), p.old.bow),
      (all) => `changed the bends of ${all.length} bands`,
    ),
    ...listed(
      kept.flatMap((p) => {
        const is = sankeys.is.sankeyOfBand(p.now.id)
        return is && !sankeys.was.sankeyOfBand(p.old.id) ? [{ band: p.now, of: is }] : []
      }),
      ({ band, of }) => nowBand(band, route(after, band), of),
      (all) => turnedCounted('bands', all.length),
    ),
    ...listed(
      kept.flatMap((p) => {
        const was = sankeys.was.sankeyOfBand(p.old.id)
        return was && !sankeys.is.sankeyOfBand(p.now.id) ? [{ edge: p.now, of: was }] : []
      }),
      ({ edge, of }) => nowPlain(edge, route(after, edge), of),
      (all) => turnedCounted('plain connectors', all.length),
    ),
    ...listed(
      kept.filter(turned),
      (p) => `reversed connector ${p.now.id} (now ${route(after, p.now)})`,
      (all) => `reversed ${all.length} connectors: ${names(all.map((p) => p.now.id), 8)}`,
    ),
    ...listed(
      kept.filter((p) => !turned(p) && (p.old.source.nodeId !== p.now.source.nodeId || p.old.target.nodeId !== p.now.target.nodeId)),
      (p) => `connector ${p.now.id} now goes from ${route(after, p.now)}`,
      (all) => `re-attached ${all.length} connectors to other shapes: ${names(all.map((p) => p.now.id), 8)}`,
    ),
    ...listed(
      wayLines(before, after, doc),
      (line) => line,
      (all) => `changed where ${all.length} connectors go in or come out`,
    ),
    // The logic a loop says: laid, changed, or taken off (with the loop itself, where an end went to another shape).
    ...listed(
      kept.filter((p) => loopLogicOf(p.old) !== loopLogicOf(p.now)),
      (p) => {
        const [was, is] = [loopLogicOf(p.old), loopLogicOf(p.now)]
        if (is === undefined) return `connector ${p.now.id} no longer says "${was}"`
        return `connector ${p.now.id} now says "${is}"${was === undefined ? '' : `, not "${was}"`}`
      },
      (all) => `changed what ${all.length} connectors say`,
    ),
    // What a connector says of its two shapes: laid, or taken off.
    ...listed(
      kept.filter((p) => meaningOf(p.old) !== meaningOf(p.now)),
      (p) => (meaningOf(p.now) === undefined ? `connector ${p.now.id} no longer means "${meaningOf(p.old)}"` : `connector ${p.now.id} now means "${meaningOf(p.now)}"`),
      (all) => `changed what ${all.length} connectors mean: ${names(all.map((p) => p.now.id), 8)}`,
    ),
    ...listed(
      kept.filter((p) => p.old.label !== p.now.label),
      (p) => (p.now.label.trim() ? `labelled connector ${p.now.id} ${quotedWhole(p.now.label)}` : `removed the label of connector ${p.now.id}`),
      (all) => `changed the label of ${all.length} connectors`,
    ),
    ...listed(
      kept.filter((p) => {
        const was = from(p)
        return laidByHand(p) && (was.source.side !== p.now.source.side || was.target.side !== p.now.target.side || !same(was.source.offset, p.now.source.offset) || !same(was.target.offset, p.now.target.offset))
      }),
      (p) => `changed where connector ${p.now.id} attaches`,
      (all) => `changed where ${all.length} connectors attach`,
    ),
    ...listed(
      kept.filter((p) => laidByHand(p) && p.old.routing !== p.now.routing),
      (p) => `connector ${p.now.id} is now ${p.now.routing}`,
      (all) => {
        const alike = all.every((p) => p.now.routing === all[0].now.routing)
        return `changed the routing of ${all.length} connectors${alike ? ` to ${all[0].now.routing}` : ''}`
      },
    ),
    ...listed(
      kept.filter((p) => !same(from(p).waypoints, p.now.waypoints) || !same(from(p).waypointsApart, p.now.waypointsApart)),
      (p) => `changed the bends of connector ${p.now.id}`,
      (all) => `changed the bends of ${all.length} connectors`,
    ),
    // A label that was dragged along its line (`EdgeItem.labelAlong`), or given back to the router. A text that
    // was emptied takes its place with it, and that is said as the label's change above.
    ...listed(
      // A connector that was turned round measures the same place from its other end: a turn that leaves the
      // label where it stands moved nothing, and nothing is said of the label.
      kept.filter((p) => p.old.label === p.now.label && !same(from(p).labelAlong, p.now.labelAlong) && !placedAtATurn(p)),
      (p) => `moved the label of connector ${p.now.id} along its line`,
      (all) => `moved the labels of ${all.length} connectors along their lines`,
    ),
    ...listed(
      kept.filter(placedAtATurn),
      (p) => `the label of connector ${p.now.id} has a place of its own along its line now`,
      (all) => `the labels of ${all.length} connectors have places of their own along their lines now`,
    ),
  )
  for (const [key, word] of CONNECTOR_STYLE_WORDS) {
    const sameValue = styleSame(CONNECTOR_STYLE_TO_THE_LETTER, key)
    const moved = styleMoved(kept, key, () => (CONNECTOR_DRAWN as Readonly<Record<string, string>>)[key], sameValue)
    // A colour of the text that is taken away is not gone: the text and its plate are drawn in their usual colours.
    const away = CONNECTOR_STYLE_AWAY[key] ?? ((CONNECTOR_TEXT_COLOURS as readonly string[]).includes(key) ? 'back to the usual colour' : undefined)
    lines.push(...styleLines(moved.changed, word, (e) => `connector ${e.id}`, 'connector', away, CONNECTOR_STYLE_SAID[key], '', sameValue))
    lines.push(...styleLines(moved.kept, word, (e) => `connector ${e.id}`, 'connector', undefined, keptSaid, AS_DRAWN))
  }
  lines.push(
    ...listed(
      kept.filter((p) => !same(p.old.flow, p.now.flow)),
      (p) => `changed the data flow of connector ${p.now.id}`,
      (all) => `changed the data flow of ${all.length} connectors`,
    ),
    ...runLines(
      kept.map((p) => ({ item: p.now, fields: runFields(p.old.factory, p.now.factory, CONNECTOR_RUN_FIELDS) })).filter((c) => c.fields.length > 0),
      (e) => `connector ${e.id} (${route(after, e)})`,
      'connector',
    ),
  )
  return lines
}

function viewLines(before: DiagramContent, after: DiagramContent): string[] {
  const lines: string[] = []
  const was = new Map(before.views.map((v) => [v.id, v]))
  const is = new Map(after.views.map((v) => [v.id, v]))
  for (const view of after.views) {
    const old = was.get(view.id)
    if (!old) lines.push(`saved view ${view.id} ${quotedWhole(view.name)}`)
    else if (old.name !== view.name) lines.push(`renamed view ${view.id} ${quotedWhole(old.name)} to ${quotedWhole(view.name)}`)
    else if (!same(old.pose, view.pose)) lines.push(`changed saved view ${view.id} ${quotedWhole(view.name)}`)
  }
  for (const view of before.views) if (!is.has(view.id)) lines.push(`removed saved view ${view.id} ${quotedWhole(view.name)}`)
  return lines
}

/**
 * The start view of a diagram (the saved view that the drawing opens with, or that a diagram inside a shape is
 * shown from), where it is another view than it was: which it is now, or that there is none any more. The same view with another camera or another
 * name is still the start view: that change has its own line. Where the start view says that the drawing opens
 * with a slow turn in one and not in the other (`SavedView.slowTurn`), a line of its own says which way.
 */
function startViewLines(before: DiagramContent, after: DiagramContent): string[] {
  const was = startViewOf(before.views)
  const is = startViewOf(after.views)
  const turns = opensTurning(after.views)
  const turn = is && turns !== opensTurning(before.views) ? [`the start view ${is.id} ${quotedWhole(is.name)} ${turns ? 'now' : 'no longer'} opens with a slow turn`] : []
  if (was?.id === is?.id) return turn
  const old = was ? ` (it was ${was.id} ${quotedWhole(was.name)})` : ''
  return [is ? `the start view is now ${is.id} ${quotedWhole(is.name)}${old}` : `there is no start view any more${old}`, ...turn]
}

/**
 * The drawing's phases (model/phases.ts): one that is new, gone, renamed, moved in the order, or changed in what
 * it is about or in the changes it holds. The order is that of the phases both versions have, so a phase that
 * is new or gone moves none; of several that changed places the one that went furthest is named.
 */
function phaseLines(before: ArchDocument, after: ArchDocument): string[] {
  const was = phasesOf(before)
  const now = phasesOf(after)
  const said = (phase: Phase): string => `phase ${phase.id} ${quotedWhole(phase.name)}`
  const kept = now.flatMap((phase) => was.filter((old) => old.id === phase.id).map((old) => ({ old, now: phase })))
  const lines = [
    ...now.filter((phase) => !was.some((old) => old.id === phase.id)).map((phase) => `added ${said(phase)}`),
    ...was.filter((old) => !now.some((phase) => phase.id === old.id)).map((old) => `removed ${said(old)}`),
    ...kept.filter((p) => p.old.name !== p.now.name).map((p) => `renamed ${said(p.old)} to ${quotedWhole(p.now.name)}`),
  ]
  const places = kept.map((p, place) => ({ phase: p.now, went: Math.abs(place - was.filter((old) => now.some((phase) => phase.id === old.id)).indexOf(p.old)) }))
  const furthest = places.reduce((most, one) => (one.went > most.went ? one : most), { phase: undefined as Phase | undefined, went: 0 })
  if (furthest.phase) lines.push(`moved ${said(furthest.phase)}: the phases are now ${now.map((phase) => quotedWhole(phase.name)).join(', ')}`)
  lines.push(
    ...kept.filter((p) => (p.old.about ?? '') !== (p.now.about ?? '')).map((p) => `changed what ${said(p.now)} is about`),
    ...kept.filter((p) => !same(p.old.changes ?? [], p.now.changes ?? [])).map((p) => `${said(p.now)} now holds ${plural(p.now.changes?.length ?? 0, 'change')}`),
  )
  return lines
}

/**
 * The shapes and connectors that say their phases another way than they did (model/phases.ts): the phase one
 * comes in with, the phase it is gone from, or neither any more; and what a NEW one says of them, which the
 * line that says it was added does not. `doc` is the document `after` is a diagram of:
 * a phase is named from it.
 */
function phaseMarkLines(before: DiagramContent, after: DiagramContent, doc: ArchDocument | undefined): string[] {
  const phases = doc ? phasesOf(doc) : []
  const named = (id: ID | undefined): string => quotedWhole((phases.find((phase) => phase.id === id) ?? phases[0])?.name ?? id ?? '')
  const told = <Item extends Phased & { id: ID }>(was: Record<ID, Item>, now: Record<ID, Item>, name: (item: Item) => string, noun: string): string[] => {
    const changed = Object.values(now).filter((item) => was[item.id] !== undefined && (was[item.id].phase !== item.phase || was[item.id].until !== item.until))
    const always = changed.filter((item) => item.phase === undefined && item.until === undefined)
    const marked = changed.filter((item) => !always.includes(item))
    const fresh = Object.values(now).filter((item) => was[item.id] === undefined)
    return [
      ...listed(
        marked.filter((item) => was[item.id].phase !== item.phase),
        (item) => `${name(item)} now comes in with ${named(item.phase)}`,
        (all) => `changed the phase ${all.length} ${noun}s come in with`,
      ),
      ...listed(
        marked.filter((item) => was[item.id].until !== item.until),
        (item) => (item.until === undefined ? `${name(item)} is no longer gone from a phase` : `${name(item)} is now gone from ${named(item.until)}`),
        (all) => `changed the phase ${all.length} ${noun}s are gone from`,
      ),
      ...listed(
        always,
        (item) => `${name(item)} is there in every phase`,
        (all) => `${all.length} ${noun}s are there in every phase`,
      ),
      ...listed(
        fresh.filter((item) => item.phase !== undefined),
        (item) => `${name(item)} comes in with ${named(item.phase)}`,
        (all) => `${all.length} new ${noun}s come in with a later phase`,
      ),
      ...listed(
        fresh.filter((item) => item.until !== undefined),
        (item) => `${name(item)} is gone from ${named(item.until)}`,
        (all) => `${all.length} new ${noun}s are gone from a phase`,
      ),
    ]
  }
  return [...told(before.nodes, after.nodes, shapeName, 'shape'), ...told(before.edges, after.edges, (edge) => `connector ${edge.id}`, 'connector')]
}

/**
 * How the line of a changed decision names each part that turned, in the order it says them: the parts of the
 * outline's line first. A word of the list's own: no part's text is said. Behind "its tag" stands the tag that
 * the decision had, a letter and digits: whoever was handed that one knows which decision is meant.
 */
const PART_TURNED: Record<DecisionPart, string> = {
  tag: 'its tag',
  state: 'its state',
  title: 'its title',
  about: 'what it is about',
  replacedBy: 'what replaced it',
  why: 'why',
  considered: 'what else was considered',
  follows: 'what follows',
  by: 'who decided',
  on: 'the day',
}

/**
 * Each decision of a drawing as the outline says it (`decisionOutline`: a head line, then a line a record in the
 * records' order): its tag, its state, its title and what it is about, the title and the names quoted there. The
 * list of changes has no second way to say a decision.
 */
function decisionsSaid(doc: ArchDocument): (record: Decision) => string {
  const records = decisionsOf(doc)
  const lines = decisionOutline(doc).slice(1)
  return (record) => lines[records.indexOf(record)].trim()
}

/**
 * The drawing's decisions (model/decisions.ts): one that is new, gone, or changed in a part (`decisionParts`,
 * the one comparison of a decision, which the flags ask too). A decision is said as the outline says it: by the
 * newer version's line, one that is gone by the older's; behind a changed one, which parts turned. More than
 * three of a sort are counted and named by their tags alone.
 */
function decisionLines(before: ArchDocument, after: ArchDocument): string[] {
  const was = decisionsOf(before)
  const now = decisionsOf(after)
  const added = now.filter((record) => !was.some((old) => old.id === record.id))
  const removed = was.filter((old) => !now.some((record) => record.id === old.id))
  const changed = now.flatMap((record) => {
    const old = was.find((one) => one.id === record.id)
    const parts = old ? decisionParts(old, record) : []
    return old && parts.length > 0 ? [{ record, old, parts }] : []
  })
  if (added.length + removed.length + changed.length === 0) return []
  const [saidBefore, said] = [decisionsSaid(before), decisionsSaid(after)]
  const tags = (records: readonly Decision[]): string => names(records.map(tagOf))
  const turned = ({ old, parts }: (typeof changed)[number]): string =>
    (Object.keys(PART_TURNED) as DecisionPart[])
      .filter((part) => parts.includes(part))
      .map((part) => (part === 'tag' ? `${PART_TURNED.tag} (it was ${tagOf(old)})` : PART_TURNED[part]))
      .join(', ')
  return [
    ...listed(added, (record) => `added decision ${said(record)}`, (all) => `added ${all.length} decisions: ${tags(all)}`),
    ...listed(removed, (record) => `removed decision ${saidBefore(record)}`, (all) => `removed ${all.length} decisions: ${tags(all)}`),
    ...listed(changed, (entry) => `changed decision ${said(entry.record)}: ${turned(entry)}`, (all) => `changed ${all.length} decisions: ${tags(all.map((entry) => entry.record))}`),
  ]
}

/** The first page of the design document (model/cover.ts): a line for each of its texts that was written, changed or taken off. */
function firstPageLines(before: ArchDocument, after: ArchDocument): string[] {
  const [was, now] = [coverOf(before), coverOf(after)]
  return COVER_FIELDS.filter((field) => was[field] !== now[field]).map((field) => {
    const words = now[field]
    const name = `"${COVER_NAMES[field]}"`
    return `the first page of the design document ${words === undefined ? `no longer says ${name}` : `now says ${name}: ${quoted(words, TEXT_UP_TO)}`}`
  })
}

/** How a number of today is said: as the page of the business case writes them. */
const TODAY_SAID: Readonly<Record<TodayNumber, (value: number) => string>> = { leadTime: formatSpan, perDay: formatAverage, costPerDone: formatMoney, peopleTime: formatSpan, personHour: formatMoney, workingDays: number }

/** Today, the left column of the business case (model/today.ts): one line that names each of its fields that changed, with what it says now. */
function todayLines(before: ArchDocument, after: ArchDocument): string[] {
  const factory = factoryOf(after)
  const [was, now] = [todayOf(factoryOf(before)), todayOf(factory)]
  const field = (key: keyof typeof TODAY_NAMES, said: string | undefined): string[] => (was[key] === now[key] ? [] : [`"${TODAY_NAMES[key]}" ${said ?? 'taken off'}`])
  const fields = [
    ...TODAY_NUMBERS.flatMap((key) => field(key, now[key] === undefined ? undefined : TODAY_SAID[key](now[key]))),
    ...field('from', now.from === undefined ? undefined : quoted(now.from, TEXT_UP_TO)),
    ...field('kept', now.kept === undefined ? undefined : quotedWhole(String(factory.kept.find((run) => run.id === now.kept)?.name ?? now.kept))),
  ]
  return fields.length > 0 ? [`changed today's numbers of the business case: ${fields.join(', ')}`] : []
}

/**
 * The lines of the things that run from one shape out to another and back: one that is new or gone with its trip,
 * one that differs with what stands of it now (`homeLoopsCompared`, the one comparison of them, which the flags
 * ask too). Each sentence is worded in ./homeLoopSaid.ts; more than three of a sort are counted.
 */
function homeLoopLines(before: DiagramContent, after: DiagramContent): string[] {
  const { added, removed, changed } = homeLoopsCompared(before, after)
  const named = (content: DiagramContent) => (shape: ID) => shapeName(content.nodes[shape])
  return [
    ...listed(added, (one) => homeLoopListedChange('added', one, named(after)), (all) => homeLoopsCounted('added', all.length)),
    ...listed(removed, (one) => homeLoopListedChange('removed', one, named(before)), (all) => homeLoopsCounted('removed', all.length)),
    ...listed(changed, ({ now, parts }) => homeLoopChangedLine(now, parts, named(after)), (all) => homeLoopsCounted('changed', all.length)),
  ]
}

/** The Sankeys of one diagram as they were and as they are. */
interface SankeysCompared {
  was: SankeysSaid
  is: SankeysSaid
}

/** The bands among some connectors of a diagram, each with its Sankey, and the plain connectors. */
function bandsApart(edges: EdgeItem[], sankeys: SankeysSaid): [bands: Array<{ band: EdgeItem; of: Sankey }>, plain: EdgeItem[]] {
  const bands: Array<{ band: EdgeItem; of: Sankey }> = []
  const plain: EdgeItem[] = []
  for (const edge of edges) {
    const of = sankeys.sankeyOfBand(edge.id)
    if (of) bands.push({ band: edge, of })
    else plain.push(edge)
  }
  return [bands, plain]
}

/**
 * The lines of the Sankeys of one diagram: one that is new by its line, one that is gone by its id, and one
 * that stands in both whose layout put a bar or a band somewhere else: once, where the lists of the shapes and
 * the connectors would say every bar moved and resized and every band attached anew.
 */
function sankeyLines(before: DiagramContent, { was, is }: SankeysCompared): string[] {
  if (was.laid.length === 0 && is.laid.length === 0) return []
  const then = new Map(was.laid.map((laid) => [laid.sankey.id, laid]))
  const now = new Set(is.laid.map((laid) => laid.sankey.id))
  const ends = (edge: EdgeItem): unknown => [edge.source.side, edge.source.offset, edge.target.side, edge.target.offset]
  /** What somebody set of a bar by hand: how far it stands from its place and how high it is, and nothing else that its entry says. */
  const setByHand = (sankey: Sankey, bar: NodeItem): unknown => {
    const said = handOfBar(sankey, bar.id)
    return said && [said.x, said.z, said.height]
  }
  /** A bar that stood before and of which the record says another thing by hand now: it stands elsewhere, or is another height, because somebody said so. */
  const byHandAnew = (laid: SankeyLaid, bar: NodeItem): boolean => {
    const stood = then.get(laid.sankey.id)
    return stood !== undefined && before.nodes[bar.id] !== undefined && !same(setByHand(stood.sankey, bar), setByHand(laid.sankey, bar))
  }
  const laidElsewhere = is.laid.filter(
    (laid) =>
      then.has(laid.sankey.id) &&
      (laid.bars.some((bar) => before.nodes[bar.id] && !byHandAnew(laid, bar) && (!same(before.nodes[bar.id].position, bar.position) || !same(before.nodes[bar.id].size, bar.size))) ||
        laid.bands.some((band) => before.edges[band.id] && !same(ends(before.edges[band.id]), ends(band)))),
  )
  return [
    ...is.laid.flatMap((laid, at) => (then.has(laid.sankey.id) ? [] : [sankeyAdded(is.lines[at])])),
    ...was.laid.flatMap((laid) => (now.has(laid.sankey.id) ? [] : [sankeyRemoved(laid.sankey.id)])),
    ...is.laid.flatMap((laid) => byHandLines(laid, laid.bars.filter((bar) => byHandAnew(laid, bar)))),
    ...laidElsewhere.map((laid) => laidAnew(laid.sankey.id)),
  ]
}

/** The lines of the bars of one Sankey of which the record says another thing by hand: those that it says by hand now and those that it put back, the first few one by one and the rest by their count. */
function byHandLines(laid: SankeyLaid, bars: readonly NodeItem[]): string[] {
  const { id } = laid.sankey
  const [set, back] = [bars.filter((bar) => handOfBar(laid.sankey, bar.id)), bars.filter((bar) => !handOfBar(laid.sankey, bar.id))]
  const listed = (some: readonly NodeItem[], how: 'set' | 'put back'): string[] =>
    some.length > MOST_BARS_NOTED ? [barsByHandCounted(how, some.length, id)] : some.map((bar) => barByHandListed(shapeName(bar), id, handOfBar(laid.sankey, bar.id), laid.hand.get(bar.id)?.followed !== false))
  return [...listed(set, 'set'), ...listed(back, 'put back')]
}

function contentLines(before: DiagramContent, after: DiagramContent, doc: ArchDocument): string[] {
  const sankeys: SankeysCompared = { was: sankeysSaid(before), is: sankeysSaid(after) }
  return [...layerLines(before, after, doc), ...shapeLines(before, after, sankeys), ...connectorLines(before, after, sankeys, doc), ...sankeyLines(before, sankeys), ...homeLoopLines(before, after), ...phaseMarkLines(before, after, doc), ...viewLines(before, after)]
}

/**
 * True when what the document says of the factory changed between two versions: a run property of a shape or a
 * connector that is in both, a scenario, a kind of work or the office hours. Then a run is no longer what it was.
 * A kept run is a record, not design, and is not counted; neither is the drawing itself (a shape or a connector
 * added or removed), which `describeChanges` says in its own lines.
 */
export function factoryChanged(before: ArchDocument, after: ArchDocument): boolean {
  try {
    const a = flattenToRoot(before)
    const b = flattenToRoot(after)
    if (a.id !== b.id) return true
    if (factoryDocLines(a, b).design.length > 0) return true
    const pairs: Array<[DiagramContent, DiagramContent]> = [[a, b]]
    for (const sub of Object.values(b.diagrams ?? {})) {
      const old = a.diagrams?.[sub.id]
      if (old) pairs.push([old, sub])
    }
    return pairs.some(
      ([was, now]) =>
        Object.values(now.nodes).some((node) => was.nodes[node.id] !== undefined && runFields(was.nodes[node.id].factory, node.factory, SHAPE_RUN_FIELDS).length > 0) ||
        Object.values(now.edges).some((edge) => was.edges[edge.id] !== undefined && runFields(was.edges[edge.id].factory, edge.factory, CONNECTOR_RUN_FIELDS).length > 0),
    )
  } catch {
    return false
  }
}

/**
 * The lines that the list says, in their order: at most `limit` of them, of `MAX_CHANGE_CHARACTERS` characters
 * together. A line that does not fit in what is left is not said, and the lines behind it that fit still are: a
 * long line leaves out itself alone. One last line counts the changes that were not said.
 */
function withinBounds(lines: readonly string[], limit: number): string[] {
  const said: string[] = []
  let room = MAX_CHANGE_CHARACTERS
  for (const line of lines) {
    if (said.length === limit || line.length > room) continue
    said.push(line)
    room -= line.length
  }
  const left = lines.length - said.length
  return left === 0 ? said : [...said, `and ${left} more change${left === 1 ? '' : 's'}`]
}

/**
 * What changed from `before` to `after`, most telling first: the document itself (its name, its settings, its
 * decisions, the first page of its design document and today of its business case, then its scenarios, kinds of
 * work, office hours and kept runs, and its phases), the root diagram, then each sub-diagram (its lines start
 * "in sub-diagram g1 "Name": "). A decision is rarer than a change of the factory and weighs more: its lines
 * stand where no number of other changes pushes them past the bound. The run properties of a shape or a connector
 * are said with the diagram it is in. At most `limit` lines of `MAX_CHANGE_CHARACTERS` characters together, and
 * one that counts the rest (`withinBounds`).
 */
export function describeChanges(before: ArchDocument, after: ArchDocument, options: DescribeChangesOptions = {}): string[] {
  const limit = Math.max(1, Math.floor(options.limit ?? MAX_CHANGE_LINES))
  let a = flattenToRoot(before)
  const b = flattenToRoot(after)
  if (a.id !== b.id) return [`a different document is open: ${quotedWhole(b.name)} (${b.id})`]

  const lines: string[] = []
  if (a.name !== b.name) lines.push(`renamed the document to ${quotedWhole(b.name)}`)
  // A turn of the look restyles the whole drawing: say it once, among the settings, and compare the rest in the newer look.
  const lookWas = a.settings.palette
  a = inLookOf(a, b)
  lines.push(...settingsLines(a, b, lookWas), ...decisionLines(a, b), ...firstPageLines(a, b), ...todayLines(a, b))
  const factory = factoryDocLines(a, b)
  lines.push(...factory.design, ...factory.kept)
  lines.push(...phaseLines(a, b))
  // A theme switch restyles every concept shape: say it once (above) and compare the rest in the new theme.
  if (shapeThemeOf(a) !== shapeThemeOf(b)) a = applyShapeTheme(a, shapeThemeOf(b))
  // So does the number that a drawing says for the text on its shapes: every shape is resized, and it is said once.
  a = withShapeTextSize(a, shapeTextSize(b.settings))
  lines.push(...contentLines(a, b, b), ...startViewLines(a, b))

  const subsBefore = a.diagrams ?? {}
  const subsAfter = b.diagrams ?? {}
  for (const sub of Object.values(subsAfter)) {
    const old = subsBefore[sub.id]
    if (!old) {
      const shapes = Object.keys(sub.nodes).length
      const connectors = Object.keys(sub.edges).length
      lines.push(`added sub-diagram ${sub.id} ${quotedWhole(sub.name)}${copyOfSaid(sub)}${shapes + connectors > 0 ? ` with ${plural(shapes, 'shape')} and ${plural(connectors, 'connector')}` : ''}`)
      continue
    }
    const where = `in sub-diagram ${sub.id} ${quotedWhole(sub.name)}: `
    if (old.name !== sub.name) lines.push(`renamed sub-diagram ${sub.id} ${quotedWhole(old.name)} to ${quotedWhole(sub.name)}`)
    const turned = copyTurnedSaid(old, sub)
    if (turned) lines.push(where + turned)
    if (!same(old.background, sub.background)) lines.push(`${where}${ownBackgroundSaid(sub, b.settings)}`)
    lines.push(...[...contentLines(old, sub, b), ...startViewLines(old, sub)].map((line) => where + line))
  }
  for (const sub of Object.values(subsBefore)) {
    if (!subsAfter[sub.id]) lines.push(`removed sub-diagram ${sub.id} ${quotedWhole(sub.name)}`)
  }

  return withinBounds(lines, limit)
}
