import { STYLE_CHANGED, STYLE_TOOL } from '../../src/api/agentStyle'
import { kindWord } from '../../src/api/extensions'
import { NULL_TAKES_OFF } from '../../src/api/ops'
import { removedBySankeySentence } from '../../src/api/sankeySaid'
import { showLines, showWhole } from '../../src/api/fields'
import { BREAKPOINT_VERBS, didSomething, endsCut, factoryAsked, FACTORY_VIEW_NAMES, letsWorkGo, phaseFromOutside, phaseStepOf, presentsAlone, readSlide, RECORD_VERBS, slideAsked, stepOrNamedSaid, SWITCH_WORDS, WINDOW_WORDS } from '../../src/api/view'
import type { UiBreakpointVerb, UiRecordVerb, UiWindow } from '../../src/api/view'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { knownById, takenOut } from '../../src/extend/known'
import { PLAYS } from '../../src/factory/bottleneck'
import { LENSES } from '../../src/factory/lenses'
import { formatSpan } from '../../src/factory/words'
import { FACTORY_LIMITS } from '../../src/model/validate'
import { TECH } from '../../src/name.mjs'

/**
 * What an agent did, as one plain line a person can read: "Read the diagram", "Added 3 shapes and 2
 * connectors", "Showed only 4 shapes". Made from the name of the tool it called and the arguments it gave.
 *
 * `kind` is for a small icon next to the line in the chat.
 *
 * The lines are read on screen, so they keep the screen's words (ai-factory-toc.md, its table of
 * words): an entry of the playbook is "a thing to try", and the view is named as its tab is.
 */

export type ActivityKind = 'read' | 'add' | 'change' | 'remove' | 'view' | 'agent' | 'other'

export interface Activity {
  line: string
  kind: ActivityKind
}

type Input = Record<string, unknown>

function isRecord(value: unknown): value is Input {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

/** Whether a field of an operation says something: one that is left out, or sent as null, does not. */
const isSent = (field: unknown): boolean => field !== undefined && field !== null

/** The most of a kept run's name that a line of the chat says. */
const KEPT_NAME = 100

/** Text an agent supplied, cut to a length that fits one line and with nothing that breaks one. */
export function brief(value: unknown, most = 60): string {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > most ? `${text.slice(0, most - 1)}…` : text
}

/** The most of a file's path that a line says. */
const SAID_PATH = 200

/** The most of a page's address that a line says: its front, where it goes. */
const SAID_ADDRESS = 200

/** A path an agent supplied, on one line and cut at its front: what stays is its end, the file's own name. */
function briefEnd(value: unknown, most: number): string {
  const text = brief(value, Number.MAX_SAFE_INTEGER)
  return text.length > most ? `…${text.slice(text.length - most + 1)}` : text
}

function listed(parts: string[]): string {
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
}

/** How many things a reference names: a list counts its items, anything else is one. */
function amount(value: unknown): number {
  return Array.isArray(value) ? value.length : 1
}

/** What an operation changes, when it names shapes by a list or by "all". */
function shapesOf(op: Input): number | 'all' {
  if (op.shapes === 'all' || isRecord(op.where) || isRecord(op.match)) return 'all'
  return op.shapes !== undefined ? amount(op.shapes) : 1
}

const isUpdate = (op: Input): boolean => op.op === 'updateShape' || op.op === 'updateConnector'

/** The fields of an update that say which shapes or which connector it is of. */
const NAMES_ITS_ITEMS = ['op', 'diagram', 'shape', 'shapes', 'connector']

/** True for a field of an update that is written as null where null is a deed: it takes that thing off (the operations' own list). */
const takesOff = (op: Input, key: string): boolean => op[key] === null && NULL_TAKES_OFF[op.op as keyof typeof NULL_TAKES_OFF].includes(key)

/**
 * An update of a shape or a connector that carries this one field and nothing else of it. A field written as
 * null beside it carries nothing, since an agent's tools send null for what they leave alone: but for the few
 * fields where null takes a thing off, which is a change like any other.
 */
function carriesOnly(op: Input, field: string): boolean {
  if (!isUpdate(op) || op[field] === undefined) return false
  return Object.keys(op).every((key) => key === field || NAMES_ITS_ITEMS.includes(key) || op[key] === undefined || (op[key] === null && !takesOff(op, key)))
}

/** The operations that are of shapes, among those a line counts by what they are of: the others are of one connector. */
const OF_SHAPES = ['addShape', 'updateShape']
/** The operations that take the field "explanation". */
const EXPLAINS = [...OF_SHAPES, 'connect', 'updateConnector']

/** The shapes a list of operations names: "3 shapes", or "the shapes that match" where one names them by a rule or all. */
function shapesIn(ops: Input[]): string {
  return ops.some((op) => shapesOf(op) === 'all') ? 'the shapes that match' : plural(ops.reduce((sum, op) => sum + (shapesOf(op) as number), 0), 'shape')
}

/** The shapes and the connectors a list of operations names: "2 shapes and 1 connector". */
function itemsIn(ops: Input[]): string {
  const shapes = ops.filter((op) => OF_SHAPES.includes(String(op.op)))
  return listed([...(shapes.length > 0 ? [shapesIn(shapes)] : []), ...(ops.length > shapes.length ? [plural(ops.length - shapes.length, 'connector')] : [])])
}

/**
 * What a list of operations says of explanations, wherever one was written: with a new shape or connector too,
 * and beside whatever else an update carries. They are words on a card, of which "Added" and "Changed" tell
 * nothing. null on a new shape takes nothing off.
 */
function explanationsSaid(list: Input[]): string[] {
  const written = list.filter((op) => EXPLAINS.includes(String(op.op)) && op.explanation !== undefined)
  const explained = written.filter((op) => op.explanation !== null)
  const takenOff = written.filter((op) => op.explanation === null && isUpdate(op))
  return [...(explained.length > 0 ? [`explained ${itemsIn(explained)}`] : []), ...(takenOff.length > 0 ? [`took the explanation off ${itemsIn(takenOff)}`] : [])]
}

/** What a tool was handed as a list of operations: each as it is, or as the operation the tool stands for (a shape of add_shapes is an addShape). */
const asOps = (items: unknown, op?: string): Input[] => (Array.isArray(items) ? items.filter(isRecord).map((item) => (op === undefined ? item : { ...item, op })) : [])

/** True for facts that are none: `"facts": null` and an empty map take a shape's facts off. */
const noFacts = (facts: unknown): boolean => facts === null || (isRecord(facts) && Object.keys(facts).length === 0)

/** The parts of a line as one sentence: "Added 3 shapes and 2 connectors, tidied the layout". A part that has an "and" of its own is set off with commas. */
function sentenceOf(parts: string[]): string {
  const line = parts.some((part) => part.includes(' and ')) ? parts.join(', ') : listed(parts)
  return line[0].toUpperCase() + line.slice(1)
}

/** Every key under which an agent's program may keep the MCP server, as the alternatives of a pattern: a technical word holds letters and digits alone. */
const KEYS = `(?:${TECH.mcpKey.read.join('|')})`

/** What stands before a tool's own name, in the three ways a harness names a tool of the server. */
const KEY_IN_FRONT = new RegExp(`^(?:mcp__${KEYS}__|${KEYS}_{2,3}|@${KEYS}/)`)

/** The tool's own name, whatever the harness calls it: `mcp__<key>__add_shapes`, `<key>___add_shapes`, `@<key>/add_shapes`. */
export function toolName(name: string): string {
  return name.replace(KEY_IN_FRONT, '')
}

/**
 * How a text names the server by one key: a tool in one of the three ways, the whole server as Claude Code's
 * rules name it (`mcp__<key>`, with `__` or the name's end behind it) and as a profile of Kiro's does (`@<key>`
 * at a name's end). The find stands behind no letter, digit or underscore, and a name ends where no letter,
 * digit, underscore, dot or dash follows: a longer word and the host of a mail address name no key.
 */
const namesKey = (key: string): RegExp => new RegExp(`(?<![A-Za-z0-9_])(?:mcp__${key}(?:__|(?![\\w.-]))|${key}_{2,3}|@${key}(?:/|(?![\\w.-])))`)

/** Each key of the declaration, today's first, with how a text names the server by it. */
const NAMED_BY_KEY = TECH.mcpKey.read.map((key) => ({ key, named: namesKey(key) }))

/** The first key of the declaration, today's first, by which one of the texts names the server or a tool of it; undefined where none does. */
export function keyNamedBy(texts: readonly string[]): string | undefined {
  return NAMED_BY_KEY.find(({ named }) => texts.some((text) => named.test(text)))?.key
}

/** Whether a tool makes a diagram, by the name a harness gives it. */
export function makesDiagram(name: string): boolean {
  return toolName(name) === 'create_diagram'
}

/**
 * The id of the diagram that create_diagram made or replaced, read from what the tool answered: its answer begins
 * `Created "review-team" (Review team)` or `Replaced "review-team" (…` (mcp/server.ts; made.test.ts holds the two together). Undefined where
 * the answer names none: the chat's line then offers nothing to open.
 */
export function diagramMade(answer: string): string | undefined {
  return /^(?:Created|Replaced) "([a-z0-9][a-z0-9_-]{0,79})" \(/.exec(answer)?.[1]
}

/** Whether a tool belongs to the Superglass MCP server, by the name a harness gives it. */
export function isArch3dTool(name: string): boolean {
  return toolName(name) !== name
}

/** What went with a `setSankey` that leaves a Sankey with its new links alone. */
interface LeftOut {
  shapes: number
  connectors: number
}

/**
 * How the line begins that says where the diagram stands, in earnest or tried: the tool writes it after the
 * lines of the operations of a batch (`appliedText` of mcp/text.ts; activity.sankey.test.ts holds the two together).
 */
const DIAGRAM_STANDS = /^.{1,200} is (?:now|still) at revision \d+[:.] /

/**
 * What the answer of a batch says that the "replace" of its operation `index` took away. Undefined where there
 * is no answer, where the answer has no one whole line of that operation, or where the line is no sentence of
 * a Sankey that was changed: then nobody knows what went. A line is whole where the line after it is the line
 * of the next operation or the line where the diagram stands: an answer that was cut short, with or without a
 * word about the cut after it, has neither there.
 */
function leftOutBy(answer: string | undefined, index: number): LeftOut | undefined {
  const mark = `${index + 1}. `
  const lines = (answer ?? '').split('\n')
  const found = lines.flatMap((line, at) => (line.startsWith(mark) ? [at] : []))
  const next = found.length === 1 ? lines[found[0] + 1] : undefined
  const whole = next !== undefined && (next.startsWith(`${index + 2}. `) || DIAGRAM_STANDS.test(next))
  const gone = whole ? removedBySankeySentence(lines[found[0]].slice(mark.length)) : undefined
  return gone && { shapes: gone.bars, connectors: gone.bands + gone.others }
}

/**
 * A batch of operations in words: "Added 3 shapes and 2 connectors, changed 1 shape and tidied the layout".
 * `answer` is what the tool answered for the batch, where the line is made after it.
 */
export function describeOps(ops: unknown, answer?: string): Activity {
  const list = Array.isArray(ops) ? ops.filter(isRecord) : []
  const count = (name: string): number => list.filter((op) => op.op === name).length
  const added: string[] = []
  const changed: string[] = []
  const removed: string[] = []
  const other: string[] = []

  if (count('addLayer') > 0) added.push(plural(count('addLayer'), 'layer'))
  if (count('addShape') > 0) added.push(plural(count('addShape'), 'shape'))
  if (count('connect') > 0) added.push(plural(count('connect'), 'connector'))
  if (count('addLoop') > 0) added.push(plural(count('addLoop'), 'loop'))
  if (count('addLegend') > 0) added.push(plural(count('addLegend'), 'legend'))
  if (count('createSubDiagram') > 0) added.push(plural(count('createSubDiagram'), 'inner diagram'))
  // A saveView that brings "start" says which saved view the drawing opens with, or takes that mark off: on a
  // view that is there it adds nothing. So it is said once, as a change, and never counted among what was added
  // (the line read "Added 1 saved view" over an answer that said the view is no longer the start view).
  const marks = list.filter((op) => op.op === 'saveView' && op.start !== undefined).length
  // One that names a "view" changes that view, most often its name, and adds none.
  const viewsChanged = list.filter((op) => op.op === 'saveView' && op.start === undefined && isSent(op.view))
  const viewsRenamed = viewsChanged.filter((op) => isSent(op.name)).length
  const viewsAdded = count('saveView') - marks - viewsChanged.length
  if (viewsAdded > 0) added.push(plural(viewsAdded, 'saved view'))

  // An update that writes only an explanation, only run properties or only facts changes nothing a person sees
  // on the stage: the line says which it was, where "Changed 3 shapes" left them to guess:
  // a person must be able to see what was edited.
  const ofARun = list.filter((op) => carriesOnly(op, 'factory'))
  const ofFacts = ofARun.filter((op) => isRecord(op.factory) && Object.keys(op.factory).every((key) => key === 'facts'))
  const factsOff = ofFacts.filter((op) => isRecord(op.factory) && noFacts(op.factory.facts))
  const noted = ofFacts.filter((op) => !factsOff.includes(op))
  const behaves = ofARun.filter((op) => !ofFacts.includes(op))
  const said = new Set([...list.filter((op) => carriesOnly(op, 'explanation')), ...ofARun])

  const updates = list.filter((op) => (op.op === 'updateShape' || op.op === 'moveToLayer') && !said.has(op))
  if (updates.length > 0) changed.push(shapesIn(updates))
  if (count('updateWhere') > 0) changed.push('everything that matches a rule')
  const connectors = list.filter((op) => op.op === 'updateConnector' && !said.has(op)).length
  if (connectors > 0) changed.push(plural(connectors, 'connector'))
  if (count('updateLoop') > 0) changed.push(plural(count('updateLoop'), 'loop'))
  if (count('updateLayer') > 0) changed.push(plural(count('updateLayer'), 'layer'))
  if (count('setSettings') > 0) changed.push('the settings')
  if (count('setWorkKind') > 0) changed.push(plural(count('setWorkKind'), 'kind of work', 'kinds of work'))
  // A setFactory is about the office hours, but for one that sends the first page of the design document alone.
  const firstPages = list.filter((op) => op.op === 'setFactory' && isSent(op.cover))
  if (count('setFactory') > firstPages.filter((op) => !isSent(op.office)).length) changed.push('the office hours')
  if (firstPages.length > 0) changed.push('the first page of the design document')
  if (marks > 0) changed.push('the start view')
  if (viewsChanged.length > viewsRenamed) changed.push(plural(viewsChanged.length - viewsRenamed, 'saved view'))
  other.push(...explanationsSaid(list))
  if (behaves.length > 0) other.push(`changed how ${itemsIn(behaves)} ${behaves.length === 1 && shapesOf(behaves[0]) === 1 ? 'behaves' : 'behave'} in a run`)
  if (noted.length > 0) other.push(`noted facts about ${itemsIn(noted)}`)
  if (factsOff.length > 0) other.push(`took the facts off ${itemsIn(factsOff)}`)

  const gone = (name: string, key: string): number => list.filter((op) => op.op === name).reduce((sum, op) => sum + amount(op[key] ?? op[`${key}s`]), 0)
  if (count('removeShape') > 0) removed.push(plural(gone('removeShape', 'shape'), 'shape'))
  if (count('removeConnector') > 0) removed.push(plural(gone('removeConnector', 'connector'), 'connector'))
  if (count('removeLoop') > 0) removed.push(plural(count('removeLoop'), 'loop'))
  if (count('removeLayer') > 0) removed.push(plural(count('removeLayer'), 'layer'))
  if (count('removeView') > 0) removed.push(plural(count('removeView'), 'saved view'))
  if (count('removeScenario') > 0) removed.push(plural(count('removeScenario'), 'scenario'))
  if (count('removeMovie') > 0) removed.push(plural(count('removeMovie'), 'movie'))
  if (count('removeDecision') > 0) removed.push(plural(count('removeDecision'), 'decision'))
  if (count('removePhase') > 0) removed.push(plural(count('removePhase'), 'phase'))
  if (count('removeSankey') > 0) removed.push(plural(count('removeSankey'), 'Sankey'))
  if (count('removeWorkKind') > 0) removed.push(plural(count('removeWorkKind'), 'kind of work', 'kinds of work'))

  // linkSubDiagram makes no diagram: it gives shapes one that is there already, or with "to": null takes theirs
  // off them (the diagram may stay, where another shape opens it). So neither is counted among what was added.
  const links = list.filter((op) => op.op === 'linkSubDiagram')
  const given = links.filter((op) => op.to !== null)
  const taken = links.filter((op) => op.to === null)
  if (given.length > 0) other.push(`gave ${shapesIn(given)} an inner diagram that was there already`)
  if (taken.length > 0) other.push(`took the inner diagram off ${shapesIn(taken)}`)
  if (count('rename') > 0) other.push('renamed the diagram')
  if (viewsRenamed > 0) other.push(`renamed ${plural(viewsRenamed, 'saved view')}`)
  if (count('mergeLayers') > 0) other.push('merged layers')
  if (count('splitLayer') > 0) other.push(count('splitLayer') === 1 ? 'split a layer' : 'split layers')
  // Made or changed: the operation is the same for both, so the line says neither. One that adds a what-if
  // ("addWhatIf") leaves the rest of its scenario as it was: it wrote a what-if, not the scenario.
  const whatIfs = list.filter((op) => op.op === 'setScenario' && isRecord(op.addWhatIf)).length
  // A setSankey with "replace" takes away what its links leave out. The line says a removal: counted where the
  // answer says what went, in fixed words where nobody knows; one that took nothing away wrote a Sankey.
  const replaced = (Array.isArray(ops) ? ops : []).flatMap((op, index) => (isRecord(op) && op.op === 'setSankey' && op.replace === true ? [leftOutBy(answer, index)] : []))
  const took = replaced.filter((gone) => gone !== undefined && gone.shapes + gone.connectors > 0) as LeftOut[]
  const unknown = replaced.filter((gone) => gone === undefined).length
  const leftOut: string[] = []
  if (took.length > 0) {
    const [shapes, connectors] = [took.reduce((sum, gone) => sum + gone.shapes, 0), took.reduce((sum, gone) => sum + gone.connectors, 0)]
    const what = [...(shapes > 0 ? [plural(shapes, 'shape')] : []), ...(connectors > 0 ? [plural(connectors, 'connector')] : [])]
    leftOut.push(`removed ${what.join(' and ')} that the new links of ${plural(took.length, 'Sankey')} leave out`)
  }
  if (unknown > 0) leftOut.push(`removed what the new links of ${plural(unknown, 'Sankey')} leave out`)
  const sankeysWritten = count('setSankey') - took.length - unknown
  const wrote = [...(count('setScenario') > whatIfs ? [plural(count('setScenario') - whatIfs, 'scenario')] : []), ...(whatIfs > 0 ? [plural(whatIfs, 'what-if')] : []), ...(count('setMovie') > 0 ? [plural(count('setMovie'), 'movie')] : []), ...(count('setDecision') > 0 ? [plural(count('setDecision'), 'decision')] : []), ...(count('setPhase') > 0 ? [plural(count('setPhase'), 'phase')] : []), ...(sankeysWritten > 0 ? [plural(sankeysWritten, 'Sankey')] : [])]
  if (wrote.length > 0) other.push(`wrote ${listed(wrote)}`)
  // "Write the what-if into the drawing", the app's command: said here in the words the command line has for it.
  if (count('adoptWhatIf') > 0) other.push(count('adoptWhatIf') === 1 ? 'wrote a what-if into the drawing' : `wrote ${count('adoptWhatIf')} what-ifs into the drawing`)
  if (count('layout') > 0) other.push('tidied the layout')
  if (count('fix') > 0) other.push('cleaned up what the check finds')
  if (count('wrapShapes') > 0) other.push(count('wrapShapes') === 1 ? 'wrapped shapes in a new shape' : `wrapped shapes in ${count('wrapShapes')} new shapes`)
  // The reverse ("Unwrap this shape"): what was inside a shape stands on its diagram again, and the shape is gone.
  if (count('unwrapShape') > 0) other.push(count('unwrapShape') === 1 ? 'unwrapped a shape' : `unwrapped ${count('unwrapShape')} shapes`)
  if (count('moveInto') > 0) other.push(`moved shapes into the diagram inside ${count('moveInto') === 1 ? 'a shape' : `${count('moveInto')} shapes`}`)
  if (count('copyShapes') > 0) other.push('copied shapes')
  if (count('insertDiagram') > 0) other.push(`put a copy of ${count('insertDiagram') === 1 ? 'a diagram inside a shape' : 'diagrams inside shapes'}`)
  if (count('updateFromOriginal') > 0) other.push('brought copies of diagrams up to date')
  if (count('groupShapes') > 0) other.push('grouped shapes')
  if (count('ungroupShapes') > 0) other.push('ungrouped shapes')
  if (count('alignShapes') > 0) other.push('lined up shapes')
  if (count('setNotation') > 0) other.push('wrote the drawing in another notation')
  if (count('markIntended') > 0) other.push('marked findings as intended')

  const known = [
    ...['addLayer', 'addShape', 'connect', 'createSubDiagram', 'insertDiagram', 'updateFromOriginal', 'linkSubDiagram', 'saveView', 'updateShape', 'moveToLayer', 'updateWhere', 'updateConnector', 'updateLayer', 'setSettings'],
    ...['setScenario', 'setWorkKind', 'setFactory', 'removeShape', 'removeConnector', 'removeLayer', 'removeView', 'removeScenario', 'removeWorkKind', 'rename', 'layout', 'fix', 'wrapShapes', 'unwrapShape', 'moveInto', 'copyShapes', 'groupShapes', 'ungroupShapes', 'alignShapes'],
    ...['mergeLayers', 'splitLayer', 'adoptWhatIf', 'setMovie', 'removeMovie', 'setDecision', 'removeDecision', 'addLoop', 'updateLoop', 'removeLoop', 'setPhase', 'removePhase', 'setSankey', 'removeSankey', 'markIntended', 'addLegend', 'setNotation'],
  ]
  const rest = list.filter((op) => !known.includes(String(op.op))).length
  if (rest > 0) other.push(`made ${plural(rest, 'other change')}`)

  const parts = [
    ...(added.length > 0 ? [`added ${listed(added)}`] : []),
    ...(changed.length > 0 ? [`changed ${listed(changed)}`] : []),
    ...(removed.length > 0 ? [`removed ${listed(removed)}`] : []),
    ...leftOut,
    ...other,
  ]
  if (parts.length === 0) return { line: 'Changed the diagram', kind: 'change' }
  const kind: ActivityKind = added.length > 0 ? 'add' : removed.length + leftOut.length > 0 && changed.length === 0 && other.length === 0 ? 'remove' : 'change'
  return { line: sentenceOf(parts), kind }
}

/** What a rule matches, in a few words: "the database shapes", "the shapes on Data", "the connectors that match". */
function matched(input: Input): string {
  const one = (value: unknown): string => brief(Array.isArray(value) ? value.join(', ') : value, 40)
  const rule = isRecord(input.shapes) ? input.shapes : null
  if (!rule) return isRecord(input.connectors) ? 'the connectors that match a rule' : 'everything that matches a rule'
  const keys = Object.keys(rule)
  if (keys.length === 1 && (rule.concept !== undefined || rule.kind !== undefined || rule.family !== undefined)) return `the ${one(rule.concept ?? rule.kind ?? rule.family)} shapes`
  if (keys.length === 1 && rule.layer !== undefined) return `the shapes on ${one(rule.layer)}`
  if (keys.length === 1 && Array.isArray(rule.among)) return plural(rule.among.length, 'shape')
  return 'the shapes that match a rule'
}

/** A scenario as the agent named it, for a line: "Ticket to merged pull request", in quotes. */
function scenarioWords(value: unknown): string {
  const name = brief(value, 50)
  return name ? `"${name}"` : 'in hand'
}

/** True for text an agent gave that has something in it. */
function said(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** "none", as the tools take it for "no what-if". */
function isNone(value: string): boolean {
  return value.trim().toLowerCase() === 'none'
}

/** The views show_scenario takes a tab to, by the names on their tabs. */
const VIEW_NAMES: Record<string, string> = FACTORY_VIEW_NAMES

/**
 * A moment of a run as an agent gave it, in seconds from its start: "5 days in", "at the start"; null when it
 * gave none, or one no run can reach (a run lasts a year at the most): such a number is not said as a time.
 */
function momentIn(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > FACTORY_LIMITS.seconds) return null
  return value < 0.5 ? 'at the start' : `${formatSpan(value)} in`
}

/**
 * What a run was asked to say of its bottleneck beside its card (T8.2): the things to try ("plays"), what work
 * waits for at a moment ("at") and the trials of "Prove it" ("prove"). Empty when it was asked for none.
 */
function askedOfBottleneck(args: Input): string {
  const asked: string[] = []
  if (args.plays === true) asked.push('the things to try')
  const moment = args.at === 'worst' ? 'at the worst moment' : momentIn(args.at)
  if (moment !== null) asked.push(`what waits ${moment}`)
  if (args.prove === true) asked.push('the trials of "Prove it"')
  return asked.length === 0 ? '' : `, with ${listed(asked)}`
}

/**
 * The name of the what-if a call adds ("addWhatIf"): the one it gives (a what-if whole, or one change with a name
 * beside it), else the name of the thing to try that made it ("play"). A what-if with no name of its own goes by
 * that thing's name (docs/api.md, setScenario), and the line a run's text gives for a ready-made change has
 * none: `{ "preset": "Works all hours", "at": "Reviewers", "play": "allHours" }` stands in the person's tab as
 * "Open when work is waiting", so the chat names it so. Empty where the call gives neither: "a what-if".
 */
function addedWhatIf(value: unknown): { name: string } | null {
  if (!isRecord(value)) return null
  if (said(value.name)) return { name: brief(value.name, 60) }
  const made = PLAYS.find((play) => play.id === value.play)
  return { name: made ? brief(made.name, 60) : '' }
}

/** What the chat says of a word of Record that an agent sent: the word, since the view is not what it changes. */
const RECORD_LINES: Record<UiRecordVerb, string> = { start: 'Started a recording', stop: 'Stopped the recording', play: 'Played the recording', discard: 'Discarded the recording' }

/**
 * A phase as the line names it, by the word that was sent: every phase for the word that means it; for the two
 * words of a step, words that are true of a phase so named too (the call alone does not say which); else the word.
 */
function phaseShown(word: string): string {
  if (phaseFromOutside(word) === null) return 'every phase'
  const shown = showWhole(brief(word, 60))
  const step = phaseStepOf(word)
  return step ? stepOrNamedSaid(step, shown) : `the phase ${shown}`
}

function viewLine(input: Input): string {
  const record = RECORD_VERBS.find((verb) => verb === input.record)
  if (record !== undefined) return RECORD_LINES[record]
  const mode = input.mode ?? input.viewMode ?? input.view
  const camera = input.viewpoint ?? input.camera
  const frame = input.frame
  const parts: string[] = []
  if (mode === '2d' || mode === 'flat') parts.push('switched to the flat view')
  else if (mode === '3d') parts.push('switched to the 3D view')
  if (typeof camera === 'string') parts.push(`looked from ${brief(camera, 24)}`)
  if (frame !== undefined) parts.push(frame === 'selection' ? 'framed the selection' : Array.isArray(frame) || isRecord(frame) ? 'framed some shapes' : 'framed everything')
  if (isRecord(input.pose)) parts.push('moved the camera to a given position')
  if (said(input.phase)) parts.push(`showed ${phaseShown(input.phase)}`)
  if (parts.length === 0) return 'Changed the view'
  const line = listed(parts)
  return line[0].toUpperCase() + line.slice(1)
}

/** The windows of the app that set_view opens, in the everyday words of a line of the chat. */
const WINDOW_SAID: Readonly<Record<UiWindow, string>> = {
  shortcuts: 'the shortcuts',
  tutorials: 'the tutorials',
  settings: 'Settings',
  roadmap: 'the roadmap',
  factoryFolders: 'the factory folders',
  explanationPicture: 'the picture of the explanation',
}

/** How the answer of a view tool begins the line that says what the page did with the list (`toldBack` of src/api/view.ts). */
const BECAME = 'What became of it: '

/**
 * The window that a call of set_view asks for, in the words of a line, with its place behind it: the place as
 * it was given, cut, each mark of it that no person sees written out by its number. A word outside the list is
 * not repeated. Null for a call that asks for no window.
 */
function windowAsked(input: Input): string | null {
  if (input.window === undefined) return null
  const word = WINDOW_WORDS.find((one) => one === input.window)
  const window = word === undefined ? 'a window of the app' : WINDOW_SAID[word]
  return said(input.windowAt) ? `${window} at ${showWhole(brief(input.windowAt, 40))}` : window
}

/**
 * The line of a call that asked for a window, once the tool has answered. Opened only where the page said, in
 * its own fixed words, that it did the action: that stands on one of the two lines under the first sentence of
 * the answer, above every word of a drawing. Else the window did not open, with what the tool said of it: the
 * word of the page, or the one sentence that is the whole answer for a list that was dropped.
 */
function windowLine(window: string, answer: string): string {
  const { did, why } = becameOf(answer)
  if (did) return `Opened ${window}`
  return why === undefined ? `Asked for ${window}; the page did not say whether it opened` : `Asked for ${window}, which did not open (${brief(why, 200)})`
}

/**
 * What the answer of a tool says became of its call. `did` only where the page said, in its own fixed words,
 * that it did the action; `why` is the word of the page, or the one sentence that is the whole answer for a
 * list that was dropped, and undefined where the answer does not say.
 */
function becameOf(answer: string): { did: boolean; why: string | undefined } {
  const lines = answer.split('\n')
  const became = lines.slice(1, 3).find((line) => line.startsWith(BECAME))?.slice(BECAME.length)
  return { did: became !== undefined && didSomething(became), why: became ?? (lines.length === 1 ? answer : undefined) }
}

/** What a call of focus_layers asks of the height of the layers or of their cut, and the line once the page did it. Fixed words, and never the name of the layer. */
interface RaiseSaid {
  ask: string
  done: string
}

/** The raises and the cut that a call of focus_layers asks for, in the forms that the tool takes. */
function raisesAsked(input: Input): RaiseSaid[] {
  return [
    ...(typeof input.raise === 'string' ? [{ ask: 'raise a layer', done: 'Raised a layer' }] : []),
    ...(typeof input.letDown === 'string' ? [{ ask: 'let a layer down', done: 'Let a layer down' }] : []),
    ...(input.putAllBack === true ? [{ ask: 'put all layers back', done: 'Put all layers back' }] : []),
    ...(typeof input.cut === 'string' ? [endsCut(input.cut) ? { ask: 'take the cut of layers away', done: 'Took the cut of layers away' } : { ask: 'show one layer and those beneath it', done: 'Showed one layer and those beneath it' }] : []),
  ]
}

/** The line of a call that asked for one raise, for one cut, or for one switch of the page: what was asked until the tool has answered, then what became of it by the word of the answer, each mark of that word that no person sees written out by its number. */
function raiseLine({ ask, done }: RaiseSaid, answer: string | undefined): string {
  if (answer === undefined) return `Asked to ${ask}`
  const { did, why } = becameOf(answer)
  if (did) return done
  return why === undefined ? `Asked to ${ask}; the page did not say what became of it` : `Asked to ${ask}, which was not done (${showLines(brief(why, 200))})`
}

/** The switch of the page of the person that a call of set_view asks for, in fixed words by its word and its value alone; a value that the word does not take is not repeated. Null for a call that asks for none. */
function switchAsked(input: Input): RaiseSaid | null {
  const turned = SWITCH_WORDS.find((word) => input[word] !== undefined)
  if (turned === undefined) return null
  const asked = input[turned]
  if (turned === 'theme' && (asked === 'dark' || asked === 'light')) return { ask: `turn the page ${asked}`, done: `Turned the page ${asked}` }
  if (turned === 'waits' && typeof asked === 'boolean') return asked ? { ask: 'draw the signs for waiting work', done: 'Drew the signs for waiting work' } : { ask: 'hide the signs for waiting work', done: 'Hid the signs for waiting work' }
  if (turned === 'spotlight' && typeof asked === 'boolean') return { ask: `turn the spotlight while presenting ${asked ? 'on' : 'off'}`, done: `Turned the spotlight while presenting ${asked ? 'on' : 'off'}` }
  if (turned === 'moving' && typeof asked === 'boolean') return asked ? { ask: 'let the dashes and glows move again', done: 'Let the dashes and glows move again' } : { ask: 'hold the moving dashes and glows still', done: 'Held the moving dashes and glows still' }
  return { ask: 'turn a switch of the page', done: 'Turned a switch of the page' }
}

/** "a view" for the kind an extension says; "an extension" for a kind this server does not read. */
function aKind(kind: unknown): string {
  const word = kindWord(kind)
  return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`
}

/** The name an extension goes by in a line: as the server's shelf has it, else as it was taken out, else its id. */
function extensionNamed(id: unknown): string {
  const kept = typeof id === 'string' ? (knownById(id)?.extension?.name ?? takenOut().find((gone) => gone.id === id)?.name) : undefined
  return brief(kept ?? id, EXTENSION_LIMITS.name)
}

/**
 * The line for a call of `set_extension`, read off the server's shelf as it stands when the call is told: a new
 * id is an offer, one a person added is a change, one that still waits for its button is a changed offer.
 */
function setExtensionLine(args: Input): Activity {
  if (!isRecord(args.extension)) return { line: `Switched ${args.on === false ? 'off' : 'on'} ${extensionNamed(args.id)}`, kind: 'change' }
  const { id, kind, name } = args.extension
  const kept = typeof id === 'string' ? knownById(id)?.extension : undefined
  const named = brief(name, EXTENSION_LIMITS.name)
  if (!kept) return { line: `Offered ${aKind(kind)}: ${named}`, kind: 'add' }
  return { line: kept.accepted ? `Changed the ${kindWord(kind)} ${named}` : `Changed the offer ${named}`, kind: 'change' }
}

/** The line for a call of `run_scenario`: what was run, what it was set beside, and whether the run was kept. */
function runScenarioLine(args: Input): Activity {
  // The part that was run, when the agent chose one: "the load of "Month-end close"".
  const part = args.part === 'lead' || args.part === 'load' ? `the ${args.part} of ` : ''
  const named = typeof args.scenario === 'string' && args.scenario.trim() !== ''
  const what = named ? `${part || 'the scenario '}${scenarioWords(args.scenario)}` : `${part}the first scenario`
  const whatIf = said(args.whatIf) && !isNone(args.whatIf) ? ` with the what-if "${brief(args.whatIf, 60)}"` : ''
  const drawn = args.asDrawn === true ? ' on the factory as drawn' : ''
  // What it is set beside: the same scenario without the what-if, the factory as drawn, or a run by its name
  // (another what-if, or a kept run: the name is said whole, long enough to hold the one the agent is told to
  // keep under, "Before the agent's change: <the scenario's name>", since it is how the person finds that run).
  const beside = said(args.compare) ? args.compare.trim() : ''
  const compared = !beside ? '' : /^no[\s-]?what[\s-]?if$/i.test(beside) ? ', compared with no what-if' : /^as[\s-]?drawn$/i.test(beside) ? ', compared with the factory as drawn' : `, compared with "${brief(beside, KEPT_NAME)}"`
  const kept = said(args.keep) ? `, and kept the run as "${brief(args.keep, KEPT_NAME)}"` : ''
  // What it was asked to say of the bottleneck: the things to try, what waits at a moment, the trials.
  const more = askedOfBottleneck(args)
  // A run changes nothing in the diagram unless it is kept.
  return { line: `Ran ${what}${whatIf}${drawn}${compared}${more}${kept}`, kind: kept ? 'change' : 'read' }
}

/** The line for a call of `show_scenario` that only presents or turns a slide: it shows no scenario, and names none. Null for any other call. */
function presentLine(args: Input): Activity | null {
  if (!presentsAlone(args)) return null
  const slide = readSlide(args.slide)
  if (args.present === true) return { line: `Started a presentation${slide === undefined ? '' : `, at ${slideAsked(slide)}`}`, kind: 'view' }
  if (args.present === false) return { line: 'Ended the presentation', kind: 'view' }
  return slide === undefined ? null : { line: `Turned to ${slideAsked(slide)}`, kind: 'view' }
}

/**
 * What a call of `show_scenario` did with a breakpoint, one clause a verb, in the words of the command that the
 * person has for it (src/runDebug/words.ts), said as done.
 */
const BREAKPOINT_DONE: Record<UiBreakpointVerb, string> = {
  set: 'Set a breakpoint',
  clear: 'Cleared the breakpoint',
  clearAll: 'Cleared all breakpoints',
  putBack: 'Put the cleared breakpoints back',
  next: 'Jumped to the next breakpoint',
  back: 'Went back to the last stop',
}

/** What stands for a breakpoint that names none of those verbs: one was asked, and the tool refuses it. */
const BREAKPOINT_ASKED = 'Asked for a breakpoint action'

/**
 * The clause for the breakpoint of a call of `show_scenario`; null for a call with none. The shape of a set and
 * of a clear is a word of a drawing or of the agent: cut to one line, in quotation marks that it cannot close,
 * and each mark of it that no person sees written out by its number (`showWhole`).
 */
function breakpointClause(args: Input): string | null {
  const asked = args.breakpoint
  if (asked === undefined) return null
  const verb = isRecord(asked) ? BREAKPOINT_VERBS.find((one) => one === asked.do) : undefined
  if (!isRecord(asked) || verb === undefined) return BREAKPOINT_ASKED
  const done = BREAKPOINT_DONE[verb]
  return (verb === 'set' || verb === 'clear') && said(asked.shape) ? `${done} on ${showWhole(brief(asked.shape, 50))}` : done
}

/** The speed that a call of `show_scenario` asks, as a clause of the line: a step by its number, or one step up or down. Null where it asks none. */
function speedClause(args: Input): string | null {
  const { speed } = args
  if (typeof speed === 'number' && Number.isFinite(speed)) return `Set the speed to ${speed}×`
  return speed === 'faster' || speed === 'slower' ? `Set the speed one step ${speed}` : null
}

/**
 * The line for a call of `show_scenario`: every deed of the list that the call becomes (`scenarioActions` of
 * cli/commands/view.ts), in its order. A speed, a piece of work let go, one piece of work sent, the route of a
 * story and a breakpoint are done last, and are the only deeds where the call asks nothing else: then no
 * scenario is shown and the line names none.
 */
function showScenarioLine(args: Input): Activity {
  // One piece of work sent and the route of a story are what the page may not do: the line says what was asked, in fixed words.
  const sends = args.sendOne === true ? 'Asked to send one piece of work' : null
  const lights = typeof args.route === 'boolean' ? (args.route ? 'Asked to light the route of the story so far' : 'Asked to light only the step of the story') : null
  const last = [speedClause(args), letsWorkGo(args.work) ? 'Stopped following a piece of work' : null, sends, lights, breakpointClause(args)].filter((clause) => clause !== null)
  if (last.length === 0) return shownLine(args)
  const then = (clauses: readonly string[]): string => clauses.map((clause) => `${clause[0].toLowerCase()}${clause.slice(1)}`).join(', then ')
  if (args.interface === undefined && factoryAsked(args) === undefined && !presentsAlone(args)) return { line: [last[0], ...(last.length > 1 ? [then(last.slice(1))] : [])].join(', then '), kind: 'view' }
  return { line: `${shownLine(args).line}, then ${then(last)}`, kind: 'view' }
}

/** The line for what a call of `show_scenario` shows: a presentation or a slide alone, else the scenario, the view, the step or the moment, the lens and what is followed. */
function shownLine(args: Input): Activity {
  const presents = presentLine(args)
  if (presents !== null) return presents
  const view = typeof args.view === 'string' && Object.hasOwn(VIEW_NAMES, args.view) ? ` in ${VIEW_NAMES[args.view]}` : ''
  const step = typeof args.beat === 'number' && Number.isInteger(args.beat) ? args.beat : null
  // A step, or the moment a view that moves in time is taken to ("time", in seconds): "5 days in".
  const moment = step === null ? momentIn(args.time) : null
  const how =
    step !== null
      ? args.play === true
        ? `, playing from step ${step}`
        : `, at step ${step}`
      : moment !== null
        ? args.play === true
          ? `, playing from ${moment.replace(/^at /, '')}`
          : `, ${moment}`
        : args.play === true
          ? ', playing'
          : ''
  const part = args.part === 'lead' || args.part === 'load' ? `the ${args.part} of ` : ''
  const whatIf = !said(args.whatIf) ? '' : isNone(args.whatIf) ? ' with no what-if' : ` with the what-if "${brief(args.whatIf, 60)}"`
  // The lens by the name the app gives it, the piece of work it follows, and the shape it points at.
  const lens = LENSES.find((known) => known.id === args.lens)
  const through = !lens ? '' : lens.id === 'none' ? ', with no lens' : `, through the lens "${lens.name}"`
  const work = args.work
  const following =
    typeof work === 'number' && Number.isInteger(work)
      ? `, following piece of work ${work}`
      : work === 'lead' || work === 'first'
        ? ', following the lead'
        : work === 'slowest' || work === 'costliest'
          ? `, following the ${work} piece of work`
          : work === 'failed'
            ? ', following the first piece of work that failed'
            : ''
  const pointing = said(args.pick) ? `, pointing at "${brief(args.pick, 50)}"` : ''
  const presenting = args.present === true ? ', presenting' : ''
  return { line: `Showed you ${part}the scenario ${scenarioWords(args.scenario)}${whatIf}${view}${how}${through}${following}${pointing}${presenting}`, kind: 'view' }
}

/** The chat's line for a look at the pictures of a message (get_message_pictures): at one of them, or at all of them. */
function lookLine(picture: unknown): string {
  return Number.isInteger(picture) ? `Looked at picture ${String(picture)} of your message` : 'Looked at the pictures of your message'
}

const LOOK = /^Looked at (?:picture \d+|the pictures) of your message$/

/** Which message's pictures a call of get_message_pictures asked for: the chat and the turn it named. */
export interface Look {
  chat: string
  turn: number
}

/** What a tool call asked to look at, where it is a call for a message's pictures that names a chat and a turn; else nothing. */
export function lookOf(name: string, input: unknown): Look | undefined {
  if (toolName(name) !== 'get_message_pictures' || !isRecord(input)) return undefined
  const { chat, turn } = input
  return typeof chat === 'string' && typeof turn === 'number' ? { chat, turn } : undefined
}

/**
 * The line of a look that was not at the pictures of the message in hand: under that message "of your message"
 * would say what is not so. A look that was refused has its reason after those words, in brackets.
 */
export function lookedElsewhere(line: string): string {
  return line.replace(/ of your message(?=$| \()/, ' of an earlier message')
}

/**
 * Whether a line of the chat is a look at a message's pictures that the agent itself made and that went well: a
 * sub-agent's line and a failed call's begin with other words.
 */
export function lookedAtPictures(line: string): boolean {
  return LOOK.test(line)
}

/** A turn's last line where an agent whose calls the server sees answered a message with pictures, well, without one such look. */
export function answeredWithoutLooking(count: number): string {
  return count === 1 ? 'The agent answered without looking at your picture.' : 'The agent answered without looking at your pictures.'
}

/**
 * The line for one tool call. `name` is the tool's name as the harness reports it; `input` its arguments.
 * Tools of the Superglass MCP server get a sentence of their own; anything else is named as it is.
 * `answer` is what the tool answered, where the line is made after it.
 */
export function describeToolCall(name: string, input: unknown, answer?: string): Activity {
  const args: Input = isRecord(input) ? input : {}
  const tool = toolName(name)
  const dry = args.dryRun === true
  const shapes = Array.isArray(args.shapes) ? args.shapes.length : Array.isArray(args.ids) ? args.ids.length : null

  switch (tool) {
    case 'list_diagrams':
      return { line: args.linked === true ? 'Listed the kept copies of linked diagrams' : 'Listed the diagrams', kind: 'read' }
    case 'get_diagram':
      return { line: args.format === 'json' ? 'Read the whole document' : 'Read the diagram', kind: 'read' }
    case 'get_catalogue':
      return { line: typeof args.search === 'string' && args.search.trim() ? `Looked up "${brief(args.search, 40)}" in the catalogue` : typeof args.group === 'string' ? `Read the ${brief(args.group, 30)} shapes in the catalogue` : 'Read the catalogue of shapes', kind: 'read' }
    case 'get_view':
      return { line: 'Asked what you are looking at', kind: 'read' }
    case 'check_diagram':
      return { line: 'Checked the picture', kind: 'read' }
    case 'get_threat_model':
      return { line: 'Read the diagram as a threat model', kind: 'read' }
    case 'screenshot_diagram':
      return { line: `Looked at the diagram${args.view === '2d' ? ' from above' : ' in 3D'}${typeof args.layer === 'string' ? `, layer ${brief(args.layer, 30)}` : ''}`, kind: 'read' }
    case 'get_message_pictures':
      return { line: lookLine(args.picture), kind: 'read' }
    case 'create_diagram':
      return { line: sentenceOf([`${args.replace === true ? 'drew' : 'created'} the diagram "${brief(args.name, 40)}"${args.replace === true ? ' anew' : ''}`, ...explanationsSaid(asOps(args.ops))]), kind: 'add' }
    case 'add_shapes': {
      const count = Array.isArray(args.shapes) ? args.shapes.length : 0
      return { line: sentenceOf([`added ${plural(count, 'shape')}`, ...explanationsSaid(asOps(args.shapes, 'addShape')), ...(args.layout === true ? ['tidied the layout'] : [])]), kind: 'add' }
    }
    case 'connect_shapes': {
      const count = Array.isArray(args.connections) ? args.connections.length : 0
      return { line: sentenceOf([`added ${plural(count, 'connector')}`, ...explanationsSaid(asOps(args.connections, 'connect')), ...(args.layout === true ? ['tidied the layout'] : [])]), kind: 'add' }
    }
    case 'apply_ops': {
      const described = describeOps(args.ops, answer)
      return dry ? { line: `Tried without changing anything: ${described.line[0].toLowerCase()}${described.line.slice(1)}`, kind: 'read' } : described
    }
    case 'update_where': {
      const what = matched(args)
      return dry ? { line: `Checked what a change to ${what} would do`, kind: 'read' } : { line: `Changed ${what}`, kind: 'change' }
    }
    case 'layout_diagram':
      return dry ? { line: 'Checked what tidying the layout would do', kind: 'read' } : { line: 'Tidied the layout', kind: 'change' }
    case 'undo_change':
      return { line: 'Took back the last change', kind: 'change' }
    case STYLE_TOOL:
      return { line: STYLE_CHANGED, kind: 'change' }
    case 'delete_diagram':
      return { line: `Deleted the diagram "${brief(args.id, 40)}"`, kind: 'remove' }
    case 'export_diagram':
      return { line: `Exported the diagram as ${brief(args.format, 10) || 'a file'}`, kind: 'other' }
    case 'open_in_browser':
      return { line: 'Opened the diagram in the browser', kind: 'view' }
    case 'select': {
      const connectors = Array.isArray(args.connectors) ? args.connectors.length : 0
      const parts = [...(shapes ? [plural(shapes, 'shape')] : []), ...(connectors > 0 ? [plural(connectors, 'connector')] : [])]
      return { line: parts.length === 0 ? 'Cleared the selection' : `Selected ${listed(parts)}`, kind: 'view' }
    }
    case 'show_only':
      return { line: shapes === null ? 'Showed only part of the diagram' : `Showed only ${plural(shapes, 'shape')}`, kind: 'view' }
    case 'show_all':
      return { line: 'Showed everything again', kind: 'view' }
    case 'focus_layers': {
      const named = (list: unknown): number | null => (Array.isArray(list) ? list.length : null)
      const [layers, hide, back] = [named(args.layers), named(args.hide), named(args.show)]
      const did = [
        ...(layers === null ? [] : [layers === 0 ? 'brought every layer back into focus' : `focused ${plural(layers, 'layer')}`]),
        ...(hide === null ? [] : [hide === 0 ? 'brought back the layers it hid' : `hid ${plural(hide, 'layer')} from view`]),
        ...(back === null ? [] : [`brought ${plural(back, 'layer')} back into view`]),
      ]
      const raises = raisesAsked(args)
      // One raise or one cut alone is the form that the tool sends: its line says what became of it.
      if (raises.length === 1 && did.length === 0) return { line: raiseLine(raises[0], answer), kind: 'view' }
      const asked = [...did, ...raises.map(({ ask }) => `was asked to ${ask}`)]
      return { line: asked.length === 0 ? 'Brought every layer back into focus' : sentenceOf(asked), kind: 'view' }
    }
    case 'set_view': {
      // A window of the app: asked for at the call, and opened only once the answer says that the page did it.
      const window = windowAsked(args)
      if (window !== null) return { line: answer === undefined ? `Asked for ${window}` : windowLine(window, answer), kind: 'view' }
      // A switch of the page of the person: asked at the call, and turned only once the answer says that the page did it.
      const turns = switchAsked(args)
      if (turns !== null) return { line: raiseLine(turns, answer), kind: 'view' }
      // A burst of the data flow: the page says what became of it after the call, so the line says what was asked.
      if (args.flow === 'burst') return { line: 'Asked for a burst of the data flow', kind: 'view' }
      // Another diagram of the workspace: the id as it was given, each mark of it that no person sees written out by its number.
      // The page says what became of it after the call, so the line says what was asked.
      return { line: said(args.drawing) ? `Asked for the diagram ${showWhole(brief(args.drawing, 40))}` : viewLine(args), kind: 'view' }
    }
    case 'open_inner_diagram':
      // With `tab` the page says what became of it after the call, so the line says what was asked.
      return { line: `${args.tab === undefined ? 'Opened' : 'Asked for a tab of'} the diagram inside ${brief(args.shape ?? args.diagram ?? 'a shape', 40)}`, kind: 'view' }
    case 'close_inner_diagram':
      return { line: 'Went back out to the main diagram', kind: 'view' }
    case 'say':
      return { line: `Left a note on the stage: ${brief(args.message, 80)}`, kind: 'view' }
    case 'get_factory':
      return { line: 'Read how the diagram will run', kind: 'read' }
    case 'set_scenario': {
      // One what-if added to a scenario, or the one of that name changed ("addWhatIf", T8.2): the scenario's
      // others stay, so the line says the what-if and not that the scenario was written.
      const added = addedWhatIf(args.addWhatIf)
      if (added) return { line: `Wrote ${added.name ? `the what-if "${added.name}"` : 'a what-if'} of the scenario ${scenarioWords(args.scenario ?? args.name)}`, kind: 'change' }
      return { line: `Wrote the scenario ${scenarioWords(args.name ?? args.scenario)}`, kind: 'change' }
    }
    case 'remove_scenario':
      return { line: `Removed the scenario ${scenarioWords(args.scenario)}`, kind: 'remove' }
    case 'run_scenario':
      return runScenarioLine(args)
    case 'show_scenario':
      return showScenarioLine(args)
    case 'get_extensions':
      return { line: said(args.kind) ? `Read how ${aKind(args.kind)} is described` : said(args.id) ? `Read the extension ${extensionNamed(args.id)}` : 'Read what is added to the app', kind: 'read' }
    case 'try_extension':
      return { line: `Tried ${aKind(isRecord(args.extension) ? args.extension.kind : undefined)}`, kind: 'read' }
    case 'set_extension':
      return setExtensionLine(args)
    case 'remove_extension':
      return { line: `Took out ${extensionNamed(args.id)}`, kind: 'remove' }
    default:
      break
  }

  if (tool === 'Task' || tool === 'Agent') {
    const what = brief(args.description ?? args.prompt, 70)
    // One started in the background works on while the agent does other things; the chat says when it is done.
    const started = args.run_in_background === true ? 'Started a sub-agent in the background' : 'Started a sub-agent'
    return { line: what ? `${started}: ${what}` : started, kind: 'agent' }
  }
  // What an agent that was started in a folder of the person's does with a file there (index.ts says a path under
  // that folder from the folder).
  if (tool === 'Read') return { line: args.file_path === undefined ? 'Read a file' : `Read ${briefEnd(args.file_path, SAID_PATH)}`, kind: 'read' }
  if (tool === 'Glob') return { line: `Looked for files named ${brief(args.pattern, 80)}`, kind: 'read' }
  if (tool === 'Grep') return { line: `Searched the files for "${brief(args.pattern, 60)}"`, kind: 'read' }
  // What an agent that is given the web read of it (./web.ts), by the address it asked for: the person sees where it went.
  if (tool === 'WebFetch') return { line: said(args.url) ? `Read the page ${brief(args.url, SAID_ADDRESS)}` : 'Read a page of the web', kind: 'read' }
  if (tool === 'WebSearch') return { line: said(args.query) ? `Searched the web for "${brief(args.query, 80)}"` : 'Searched the web', kind: 'read' }
  // A tool this file does not know (a new Superglass tool, or one of a harness from the config file): its name, in words.
  return { line: `Used ${brief(tool.replace(/[_-]+/g, ' '), 50)}`, kind: 'other' }
}

/**
 * The line of a call made anew once the tool has answered, for the calls whose line says what the answer says
 * (a batch of operations counted, a window of the app opened or not, a layer raised or cut at or not); undefined for every other call, whose
 * line is the one made of the call.
 */
export function describedByAnswer(name: string, input: unknown): ((answer: string) => Activity) | undefined {
  const tool = toolName(name)
  const byAnswer = tool === 'apply_ops' || (isRecord(input) && ((tool === 'set_view' && (input.window !== undefined || switchAsked(input) !== null)) || (tool === 'focus_layers' && raisesAsked(input).length > 0)))
  return byAnswer ? (answer) => describeToolCall(name, input, answer) : undefined
}

/** The line for a tool call that failed, with the reason the tool gave. */
export function describeFailure(call: Activity, reason: string): Activity {
  const why = brief(reason, 200)
  return { line: `This did not work: ${call.line[0].toLowerCase()}${call.line.slice(1)}${why ? ` (${why})` : ''}`, kind: 'other' }
}
