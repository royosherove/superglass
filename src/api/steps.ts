import { readFactory } from '../factory/engine'
import type { FactoryGraph } from '../factory/engine'
import { stationAt } from '../factory/engine/toldSteps'
import { hopsInWords, nameWorn } from '../factory/story/captions'
import { namesWornAtStep, type NamesWorn } from '../factory/story/namesWorn'
import { insertSteps, removeSteps } from '../factory/story/path'
import { idSaid } from '../factory/advice/askedCall'
import { nameNow } from '../factory/words/callWaits'
import { lookWritten } from '../model/shapeDiffers'
import { STEP_REF_LISTS, type StepRefList } from '../model/stepFields'
import type { ArchDocument, ID, Scenario, ScenarioStep, WhatIf } from '../model/types'
import { FACTORY_LIMITS } from '../model/validate'
import { atStepAloneCounted, describeScenario, leftBy } from './factoryText'
import { didYouMean, insideCurlyMarks, isRecord, LONGEST_SHOWN, MOST_IDS_SHOWN, show, showLines, showSome } from './fields'
import type { Fail, Fields } from './fields'
import { statesOfLooks } from './lookStates'

/**
 * ONE step of a story added, changed, moved or removed, and ONE what-if taken away, the scenario's others left
 * alone: the fields "addStep", "setStep", "removeSteps" and "removeWhatIf" of the operation `setScenario`, as
 * "addWhatIf" stands beside "whatIfs". An agent that works beside a person no longer sends a whole story again
 * for one word, with the ids it did not send and what the person changed a moment before.
 *
 * This file FINDS (which step a number or an id means), REFUSES (in a sentence that names the count and the ids)
 * and SAYS what was done, for a model to read. It writes the list of steps only through `insertSteps` and
 * `removeSteps` of src/factory/story/path.ts, which the person's own Story commands write through, and a step
 * is read by the check a whole list of "steps" is read by (`readSteps` of ops.ts, handed in as `readStep`).
 *
 * TWO NUMBERINGS, both said. A step's NUMBER counts the stored steps, 1 the first, as the scenario's text
 * numbers them. A ROW is what the person's list in Story numbers ("Step n of m" on the stage, `beat` of the
 * view): a step with a hop and no caption is told on the row of the step before it and stands indented in the
 * scenario's text. That counting is read from the text itself (`describeScenario`), so there is one rule of it.
 */

/** Which step: its number among the stored steps (1 the first), or its id ("st7"). */
export type StepRef = number | ID

/** Steps taken away by one operation, at most. */
const MOST_REMOVED = 50

/** The four fields as an operation wrote them; what they name is found when the scenario is in hand. */
export interface OneAtATime {
  addStep?: unknown
  setStep?: Record<string, unknown>
  removeSteps?: unknown[]
  removeWhatIf?: string[]
}

/** What the laying needs of the operation it is part of. */
export interface LaidWith {
  /** The document the operation works on, its main diagram open. */
  doc: ArchDocument
  fail: Fail
  /** One step read by the check a list of "steps" is read by: `field` and `number` are how a refusal names it. */
  readStep: (raw: unknown, field: string, number: number) => ScenarioStep
  /** True when the scenario was a built-in one that this operation copied into the document first. */
  copied: boolean
  /** The whole lists the same operation gives: none of the three step fields goes with "steps", and "removeWhatIf" does not go with "whatIfs". */
  whole: { steps: boolean; whatIfs: boolean }
}

const STEP_FIELDS = ['addStep', 'setStep', 'removeSteps'] as const

/** How each field is refused beside the whole list it would fight with: in the words "addWhatIf" is refused in beside "whatIfs". */
const ONE_OF_TWO: Record<(typeof STEP_FIELDS)[number] | 'removeWhatIf', string> = {
  addStep: '"addStep" adds one step and leaves the others as they are, and "steps" gives the whole list anew: send one of the two.',
  setStep: '"setStep" changes one step and leaves the others as they are, and "steps" gives the whole list anew: send one of the two.',
  removeSteps: '"removeSteps" takes steps away and leaves the others as they are, and "steps" gives the whole list anew: send one of the two.',
  removeWhatIf: '"removeWhatIf" takes one what-if away and leaves the others as they are, and "whatIfs" gives the whole list anew: send one of the two.',
}

/** The four fields of `setScenario` as they were written; undefined when the operation has none of them. */
export function readOneAtATime(f: Fields, fail: Fail): OneAtATime | undefined {
  const asked: OneAtATime = {}
  const addStep = f.peek('addStep')
  const setStep = f.peek('setStep')
  const removed = f.peek('removeSteps')
  const whatIfs = f.peek('removeWhatIf')
  if (addStep !== undefined) {
    if (typeof addStep !== 'string' && !isRecord(addStep)) fail(`"addStep" must be one step, like { "say": "The reviewer reads the diff.", "at": "Reviewer", "after": 5 } or { "hop": "Ticket -> Coding agent" }, not ${show(addStep)}.`)
    asked.addStep = addStep
  }
  if (setStep !== undefined) {
    if (!isRecord(setStep) || setStep.step === undefined || setStep.step === null) fail(`"setStep" must name one step and the fields to replace, like { "step": "st4", "say": "CI runs again." } or { "step": 6, "after": 2 }, not ${show(setStep)}.`)
    asked.setStep = setStep as Record<string, unknown>
  }
  if (removed !== undefined) {
    if (!Array.isArray(removed) || removed.length === 0) fail(`"removeSteps" must be a list of steps, each by its number or its id, like ["st4"] or [2, 3], not ${show(removed)}.`)
    const list = removed as unknown[]
    if (list.length > MOST_REMOVED) fail(`"removeSteps" names ${list.length} steps; one operation takes ${MOST_REMOVED} away at most. To give the story anew, send "steps".`)
    asked.removeSteps = list
  }
  if (whatIfs !== undefined) {
    const list = Array.isArray(whatIfs) ? whatIfs : [whatIfs]
    if (list.length === 0 || list.some((one) => typeof one !== 'string' || one.trim() === '')) fail(`"removeWhatIf" must be the name or the id of a what-if, or a list of them, like "A second reviewer", not ${show(whatIfs)}.`)
    if (list.length > FACTORY_LIMITS.whatIfs) fail(`"removeWhatIf" names ${list.length} what-ifs; a scenario holds ${FACTORY_LIMITS.whatIfs} at most.`)
    asked.removeWhatIf = list as string[]
  }
  return Object.keys(asked).length > 0 ? asked : undefined
}

/* ------------------------------------------------------------ the two numberings */

/** Where a stored step stands: its number (1 the first) and the row of the person's list it is told on; `own`: the row is its own. */
interface Place {
  id: ID
  number: number
  row: number
  own: boolean
}

/** A step's line in the scenario's own text: "    3. …"; one that is told with the step before it stands three spaces further in. */
const STEP_LINE = /^ {4}( {3})?\d+\. /

/** Every stored step with its number and its row, by the counting of the scenario's own text. */
function placesOf(doc: ArchDocument, scenario: Scenario): Place[] {
  const lines = describeScenario(doc, scenario).split('\n')
  const first = lines.indexOf('  Steps:') + 1
  const folded: boolean[] = []
  for (let at = first; first > 0 && at < lines.length && lines[at].startsWith('    '); at++) {
    const line = STEP_LINE.exec(lines[at])
    if (line) folded.push(line[1] !== undefined)
  }
  let row = 0
  return scenario.steps.map((step, index) => {
    // A text that is not one line a step (a title that holds a line break) is not counted from: every step then has its own row.
    const own = folded.length === scenario.steps.length ? !folded[index] : true
    if (own) row += 1
    return { id: step.id, number: index + 1, row, own }
  })
}

/** The row beside a number, only where the two differ: ", row 5 of the person's list". */
function rowWords(place: Place): string {
  if (place.own) return place.row === place.number ? '' : `, row ${place.row} of the person's list`
  return `, told on row ${place.row} of the person's list with the step before it`
}

const called = (place: Place): string => `step ${place.number} (${place.id}${rowWords(place)})`

const sentence = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`

/* ------------------------------------------------------------ words */

function oneLine(text: string, most = 80): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > most ? `${flat.slice(0, most)}…` : flat
}

/**
 * Words that the drawing holds, in a sentence: sixty units of them on one line between the curly marks. Every
 * mark that a reader or a terminal may obey is written out, and a curly mark among the words is said as the
 * single one: the words read as they were written, and cannot close their own quotation and go on as the app's.
 */
const quoted = (text: string): string => `“${insideCurlyMarks(nameToSay(text))}”`

/** A name as a sentence says it: one line, sixty units of it, with every mark that a reader or a terminal may obey written out. */
function nameToSay(name: string): string {
  return showLines(oneLine(name, LONGEST_SHOWN))
}

/** "5 steps are left", "1 what-if is left", "No steps are left". */
function areLeft(count: number, one: string): string {
  return count === 0 ? `No ${one}s are left` : count === 1 ? `1 ${one} is left` : `${count} ${one}s are left`
}

function listed(names: readonly string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** A shape that a sentence named by a name that it wears, with that name as the look holds it. */
interface WornShape {
  node: ID
  diagram: ID | null
  name: string
}

/** The names for the sentence of one step, and the shapes that it named by a worn name: each once, in the order in which the sentence names them. */
interface NamesSaid {
  names: NamesWorn
  worn: ReadonlyMap<string, WornShape>
}

/**
 * The names that the shapes wear on the row of a step, for the sentence of that step: the looks of the story
 * count up to the last step that is told on that row, as the caption of the row and the story as text count
 * them. `places`: where the steps of `story` stand. A drawn name has been made a name to say when the factory
 * was read (`withNamesToSay`); a worn one is made one here, once.
 */
function namesOnRow(story: Scenario, places: readonly Place[], { row }: Place): NamesSaid {
  const wornAt = namesWornAtStep(story, places.flatMap((place) => (place.row === row ? [place.id] : [])))
  const worn = new Map<string, WornShape>()
  const names: NamesWorn = (shape) => {
    const name = wornAt(shape)
    if (name === shape.label) return name
    const key = JSON.stringify([shape.diagram, shape.nodeId])
    if (!worn.has(key)) worn.set(key, { node: shape.nodeId, diagram: shape.diagram, name })
    return nameToSay(name)
  }
  return { names, worn }
}

/** A shape by its id, with its diagram where it is inside a shape: "n3", "n5 in d2". */
function shapeById(node: ID, diagram: ID | null | undefined): string {
  return `${idSaid(node)}${diagram === undefined || diagram === null ? '' : ` in ${idSaid(diagram)}`}`
}

/**
 * After the sentence of a step: which shape wears each name that the sentence said in place of a drawn one, by
 * the id of the shape, since a worn name finds no shape in the drawing. Nothing where every name is as drawn.
 */
function wornByIdSaid(worn: ReadonlyMap<string, WornShape>): string {
  if (worn.size === 0) return ''
  return ` Names worn at that step, by the id of the shape: ${showSome([...worn.values()], ({ node, diagram, name }) => `${shapeById(node, diagram)} ${quoted(name)}`, MOST_IDS_SHOWN)}.`
}

/** The sentence of a step that was added or removed, and after it the shapes that it named by a worn name. */
function stepSaid(graph: FactoryGraph, step: ScenarioStep, { names, worn }: NamesSaid): string {
  return `${stepWords(graph, step, names)}.${wornByIdSaid(worn)}`
}

/**
 * A step in a sentence: its caption with the connectors it travels and the shape it points at, and where it has
 * no caption the connectors, as the person's list calls such a step. `names`: the names that the shapes wear
 * where the step is told.
 */
function stepWords(graph: FactoryGraph, step: ScenarioStep, names: NamesWorn): string {
  const moves = hopsInWords(graph, step.hops ?? [], names)
  if (step.say.trim()) return `${quoted(step.say)}${moves ? `, along ${moves}` : ''}${step.at ? `, at ${nameWorn(stationAt(graph, step.at), names)}` : ''}`
  return moves ? `${moves}, with no caption` : 'a step with no connector and no caption'
}

/* ------------------------------------------------------------ which step */

const idsOf = (steps: readonly ScenarioStep[]): string => {
  const ids = steps.map((step) => step.id)
  return ids.length > 60 ? `${ids.slice(0, 60).join(', ')} and ${ids.length - 60} more` : ids.join(', ')
}

/** "This scenario has 6 steps (st1, st2 …): there is no step 15." Nothing is guessed and nothing clamped. */
function noSuchStep(steps: readonly ScenarioStep[], field: string, written: unknown, what: string): string {
  const has = steps.length === 0 ? 'This scenario has no steps' : `This scenario has ${steps.length} step${steps.length === 1 ? '' : 's'} (${idsOf(steps)})`
  return `"${field}" ${show(written)}: ${has}: there is no ${what}. A step is named by its number (1 the first, as the scenario's text numbers them) or by its id.`
}

/** A number as it may be written: 6, or "6" (an id never starts with a digit). */
function asNumber(written: unknown): number | undefined {
  if (typeof written === 'number') return written
  return typeof written === 'string' && /^\d+$/.test(written.trim()) ? Number(written.trim()) : undefined
}

/** The index of the step a number or an id means, in the story as it was before the operation. */
function indexOfStep(steps: readonly ScenarioStep[], written: unknown, field: string, fail: Fail): number {
  const number = asNumber(written)
  if (number !== undefined) {
    if (!Number.isInteger(number) || number < 1 || number > steps.length) fail(noSuchStep(steps, field, written, `step ${number}`))
    return number - 1
  }
  if (typeof written !== 'string') return fail(`"${field}" must be a step: its number (1 the first) or its id ("st4"), not ${show(written)}.`)
  const index = steps.findIndex((step) => step.id === written)
  if (index < 0) fail(`${noSuchStep(steps, field, written, `step with the id ${show(written)}`)}${didYouMean(written, steps.map((step) => step.id))}`)
  return index
}

/** What "after" means: the id of the step to stand after, null for "first", undefined when it was not said. */
function readAfter(steps: readonly ScenarioStep[], written: unknown, field: string, fail: Fail): ID | null | undefined {
  if (written === undefined || written === null) return undefined
  if (asNumber(written) === 0) return null
  return steps[indexOfStep(steps, written, field, fail)].id
}

/** The index a step laid after `after` gets in `steps`; after a step this operation took away there is no such place. */
function indexAfter(steps: readonly ScenarioStep[], after: ID | null | undefined, field: string, fail: Fail): number {
  if (after === undefined) return steps.length
  if (after === null) return 0
  const index = steps.findIndex((step) => step.id === after)
  if (index < 0) fail(`"${field}" names ${after}, which this same operation removes: name a step that stays, or 0 for "first".`)
  return index + 1
}

/* ------------------------------------------------------------ the three acts on steps */

/** The fields of a step as an operation writes them, by the field of the stored step each one replaces. */
const storedKey = (field: string): string => (field === 'hop' ? 'hops' : field)

/** A step's lists of shapes and connectors, as a sentence names each. */
const REF_LIST_WORDS: Record<StepRefList, string> = { shows: 'shown shapes', looks: 'looks of shapes', lights: 'lights' }

/** What a stored step keeps, as a sentence names it; "say" and "id" are said in words of their own. */
const KEPT_WORDS: Array<[key: keyof ScenarioStep, words: string]> = [
  ['hops', 'connectors'],
  ['title', 'title'],
  ['at', 'shape pointed at'],
  ['notes', 'notes'],
  ['shot', 'camera'],
  ...STEP_REF_LISTS.map((key): [key: keyof ScenarioStep, words: string] => [key, REF_LIST_WORDS[key]]),
  ['startsAgain', 'start of the work again'],
]

/** That the work starts again, the looks of shapes and the lights are named only for a step that has them before or after: nothing is named that a step never had. */
const keptWords = (was: ScenarioStep, now: ScenarioStep): typeof KEPT_WORDS => KEPT_WORDS.filter(([key]) => (key !== 'startsAgain' && key !== 'looks' && key !== 'lights') || was[key] !== undefined || now[key] !== undefined)

/**
 * Why a step may not say that the work starts again, or null: a caption travels nothing, the work starts again
 * at one shape and leaves it by one connector, and it starts again only at a shape of the main diagram.
 */
export function startsAgainRefused(step: Pick<ScenarioStep, 'hops' | 'startsAgain'>, field: string): string | null {
  if (!step.startsAgain) return null
  if (step.hops.length === 0) return `"${field}" says "startsAgain" and travels no connector, so nothing starts: put "startsAgain" on the step that leaves the shape.`
  if (step.hops.length > 1)
    return `"${field}" says "startsAgain" on a step of ${step.hops.length} hops, and the work starts again at one shape and leaves it by one connector: make it a step of its own, with the one connector that leaves the shape where the work starts again.`
  if (step.hops.some((hop) => hop.diagram !== undefined)) return `"${field}" says "startsAgain" on a step inside the diagram of a shape: the work starts again only at a shape of the main diagram.`
  return null
}

/** The steps of a story that say that the work starts again, each with the shape it leaves as the outline names it, by the step's id. */
export function startsAgainOf(doc: ArchDocument, steps: readonly ScenarioStep[]): Map<ID, string> {
  return new Map(steps.flatMap((step) => (step.startsAgain ? [[step.id, leftBy(doc, step) ?? 'a connector that is not in the diagram'] as const] : [])))
}

/**
 * How many steps the answer of an operation names one by one where it could name many (where the work starts
 * again, the steps that it removed, the steps that were told with a removed one); the rest are counted.
 */
const MOST_NAMED = 6

/** The room that the sentences of the removed steps keep together in one answer, in units. */
const ROOM_OF_REMOVED = 16_000

/** For the answer of an operation: where the work starts again now and did not before (`was`: `startsAgainOf` before the operation). */
export function startsAgainSaid(doc: ArchDocument, steps: readonly ScenarioStep[], was: ReadonlyMap<ID, string>): string {
  const now = startsAgainOf(doc, steps)
  const laid = steps.flatMap((step, index) => (now.has(step.id) && was.get(step.id) !== now.get(step.id) ? [`at ${now.get(step.id)} (step ${index + 1})`] : []))
  if (laid.length === 0) return ''
  const more = laid.length - MOST_NAMED
  return `The work starts again ${listed(laid.slice(0, MOST_NAMED))}${more > 0 ? `, and at ${more} more ${more === 1 ? 'step' : 'steps'}` : ''}.`
}

/** The looks of shapes that each step of a story holds, by the step's id: an empty list for a step that holds none. The lists are the story's own, not copies. */
export function looksOf(steps: readonly ScenarioStep[]): Map<ID, readonly unknown[]> {
  return new Map(steps.map((step): [ID, readonly unknown[]] => [step.id, Array.isArray(step.looks) ? step.looks : []]))
}

/**
 * A look as an operation reads one, as a text that two looks share only where they are the same look: the shape,
 * its diagram, the name and the state to the letter, and the fill without regard to capitals or the spaces
 * around it. A file keeps "#8A8F98" and an operation writes "#8a8f98": the same look. Whether the look holds at
 * its step alone (`forThisStep`) is left out: a look that is given again with that word alone turned is the
 * same look.
 */
function lookRead(look: unknown): string {
  const written = lookWritten(look)
  if (!written) return JSON.stringify(look) ?? ''
  const said = { ...written }
  delete said.forThisStep
  const fill = said.style?.fill
  return JSON.stringify(typeof fill === 'string' ? { ...said, style: { fill: fill.trim().toLowerCase() } } : said)
}

/** How many of the looks that a step held it holds no longer: each look that stood is looked for among the looks now, one for one, in any order. */
function looksGone(held: readonly unknown[], now: readonly unknown[] | undefined): number {
  if (held.length === 0) return 0
  const there = new Map<string, number>()
  for (const look of now ?? []) {
    const read = lookRead(look)
    there.set(read, (there.get(read) ?? 0) + 1)
  }
  let gone = 0
  for (const look of held) {
    const read = lookRead(look)
    const left = there.get(read) ?? 0
    if (left > 0) there.set(read, left - 1)
    else gone += 1
  }
  return gone
}

/** "1 look of a shape", "3 looks of shapes": a count and never a name, a colour or a shape. */
const looksCounted = (count: number): string => (count === 1 ? '1 look of a shape' : `${count.toLocaleString('en-US')} looks of shapes`)

/**
 * For the answer of an operation that was given "steps" whole: how many looks of shapes went with the steps that
 * it replaced, and how to keep them (`were`: `looksOf` before the operation). A step whose id a step bears now
 * is counted against that step alone (`looksGone`): one that comes without looks loses all it held, one that
 * comes with other looks loses those it does not bring. The looks of the steps whose ids no step bears now are
 * looked for together, one for one, among the looks of the steps that come under ids the story did not hold: a
 * step that comes under another id with its looks loses none. Nothing to say where no look went.
 */
export function looksWentSaid(steps: readonly ScenarioStep[], were: ReadonlyMap<ID, readonly unknown[]>): string {
  const now = looksOf(steps)
  const heldUnderIdsGone = [...were].flatMap(([id, held]) => (now.has(id) ? [] : held))
  const broughtUnderNewIds = [...now].flatMap(([id, brought]) => (were.has(id) ? [] : brought))
  let went = looksGone(heldUnderIdsGone, broughtUnderNewIds)
  for (const [id, held] of were) if (now.has(id)) went += looksGone(held, now.get(id))
  if (went === 0) return ''
  return `${looksCounted(went)} went with the steps that were replaced: to keep the looks that a step holds, give them again in its "looks", or change one step with "setStep".`
}

/** For the answer of "setStep" that was given "looks": how many of the looks that the step held it holds no longer, after the sentence that says they are as given. */
function looksOfStepWentSaid(was: ScenarioStep, now: ScenarioStep): string {
  const went = Array.isArray(was.looks) ? looksGone(was.looks, Array.isArray(now.looks) ? now.looks : undefined) : 0
  if (went === 0) return ''
  return ` ${looksCounted(went)} that the step held went: "looks" gives the looks of a step whole, so to keep one that the step holds, send it again with the others.`
}

/** The state that the looks of a step give each shape, by the id of the shape: "n3 the state “closed”, n5 the state “tested”". Nothing where they give none. */
function statesGiven(step: ScenarioStep): string {
  const given = statesOfLooks(step.looks).flatMap(({ ref, state }) => (state === undefined ? [] : [`${shapeById(ref.node, ref.diagram)} the state ${quoted(state)}`]))
  return given.length > 0 ? showSome(given, (one) => one, MOST_IDS_SHOWN) : ''
}

/** For the answer of an operation that laid the looks of a step: the state that they give each shape. Nothing where they give none. */
function statesGivenSaid(step: ScenarioStep): string {
  const given = statesGiven(step)
  return given ? ` Its looks give ${given}.` : ''
}

/**
 * For the answer of an operation that laid the looks of a step: how many of them hold at that step alone, a
 * count and never a name, a state or a colour. Where the step held such a look before the operation (`was`) and
 * holds none now, that none does. Nothing where no look says it.
 */
export function atStepAloneSaid(now: ScenarioStep, was?: ScenarioStep): string {
  const alone = atStepAloneCounted(now.looks)
  if (alone) return ` ${sentence(alone.said)} of its looks ${alone.count === 1 ? 'holds' : 'hold'} at this step alone.`
  return was && atStepAloneCounted(was.looks) ? ' None of its looks holds at this step alone now.' : ''
}

/** The most steps whose states the answer of an operation that was given "steps" whole names one by one. */
const MOST_STEPS_WITH_STATES = 3

/**
 * For the answer of an operation that was given "steps" whole: the state that the looks of each step give each
 * shape, as the answer of "setStep" says it of its step. The first three steps whose looks give a state are
 * named by their number and id, and the rest are counted. Nothing where no step gives a state.
 */
export function statesOfStepsSaid(steps: readonly ScenarioStep[]): string {
  const said: string[] = []
  let more = 0
  steps.forEach((step, at) => {
    const given = statesGiven(step)
    if (!given) return
    if (said.length < MOST_STEPS_WITH_STATES) said.push(`The looks of step ${at + 1} (${idSaid(step.id)}) give ${given}.`)
    else more += 1
  })
  if (more > 0) said.push(`The looks of ${more === 1 ? '1 more step' : `${more.toLocaleString('en-US')} more steps`} give states.`)
  return said.join(' ')
}

const wrote = (fields: Record<string, unknown>, key: string): boolean => Object.hasOwn(fields, key) && fields[key] !== undefined

/**
 * What the check reads as a caption for a step that keeps its connectors and has none: the check wants a hop or
 * a caption of every step, and the connectors a step keeps are not handed to it again (a step whose connector
 * is gone can still be reworded). The check's answer for the caption is never kept: the caption as it was
 * written is.
 */
const CAPTION_FOR_THE_CHECK = '.'

/**
 * The stored step with ONLY the fields given replaced, each read by the check a list of "steps" is read by; a
 * field given as null is taken off. The stored step lends its caption where none is given.
 */
function withFields(stored: ScenarioStep, fields: Record<string, unknown>, number: number, readStep: LaidWith['readStep']): ScenarioStep {
  const raw: Record<string, unknown> = { ...fields }
  const namesHops = wrote(fields, 'hop') || wrote(fields, 'hops')
  if (!wrote(fields, 'say')) raw.say = stored.say
  // Only a caption that is empty or taken off is stood in for: one that is no text is refused by the check itself.
  const caption = raw.say === null ? '' : raw.say
  const standsIn = !namesHops && stored.hops.length > 0 && typeof caption === 'string' && caption.trim() === ''
  if (standsIn) raw.say = CAPTION_FOR_THE_CHECK
  const read = { ...readStep(raw, 'setStep', number), ...(standsIn ? { say: caption } : {}) } as unknown as Record<string, unknown>
  const next = { ...stored } as unknown as Record<string, unknown>
  for (const field of Object.keys(fields)) {
    const key = storedKey(field)
    if (Object.hasOwn(read, key)) next[key] = read[key]
    else delete next[key]
  }
  return next as unknown as ScenarioStep
}

/** What a change of fields did to a step, in a sentence, and what of it is as it was. */
function changedWords(was: ScenarioStep, now: ScenarioStep, fields: Record<string, unknown>, place: Place): string {
  const given = new Set(Object.keys(fields).map(storedKey))
  const parts: string[] = []
  if (given.has('say')) parts.push(now.say.trim() ? `now says: ${quoted(now.say)}` : 'has no caption now')
  const named = keptWords(was, now).filter(([key]) => given.has(key))
  // Lights that were given as null or as an empty list were taken off: "as given" would say that some stand.
  const lightsOff = now.lights === undefined && named.some(([key]) => key === 'lights')
  const replaced = named.filter(([key]) => !(lightsOff && key === 'lights')).map(([, words]) => words)
  if (replaced.length > 0) parts.push(`has its ${listed(replaced)} as given`)
  if (lightsOff) parts.push('names no lights now')
  if (given.has('id') && was.id !== now.id) parts.push(`was ${was.id} before`)
  const kept = keptWords(was, now).filter(([key]) => !given.has(key)).map(([, words]) => words)
  const said = sentence(parts.length > 0 ? `${called(place)} ${listed(parts)}.` : `${called(place)} is as it was: the fields given change nothing of it.`)
  return `${kept.length > 0 ? `${said} Its ${listed(kept)} are unchanged.` : said}${given.has('looks') ? `${statesGivenSaid(now)}${atStepAloneSaid(now, was)}${looksOfStepWentSaid(was, now)}` : ''}`
}

/** The next free id of the form st<number>: one past the highest the story has. */
function freshId(steps: readonly ScenarioStep[]): ID {
  let highest = 0
  for (const step of steps) {
    const number = /^st(\d+)$/.exec(step.id)
    if (number) highest = Math.max(highest, Number(number[1]))
  }
  return `st${highest + 1}`
}

/* ------------------------------------------------------------ one what-if taken away */

const sameName = (a: string, b: string): boolean => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()

/** The what-if an id or a name means, or a name the app gave it before. */
function whatIfMeant(all: readonly WhatIf[], reference: string): WhatIf | undefined {
  return all.find((one) => one.id === reference) ?? all.find((one) => sameName(one.name, reference)) ?? all.find((one) => sameName(one.name, nameNow(reference)))
}

/** Takes the what-ifs named out of a scenario, all found or none removed, and says which went and how many are left. */
function removeWhatIfs(scenario: Scenario, named: readonly string[], scenarioName: string, fail: Fail): string {
  const all = scenario.whatIfs ?? []
  const gone = named.map((reference) => {
    const found = whatIfMeant(all, reference)
    if (found) return found
    const has = all.length > 0 ? `Its what-ifs: ${all.map((one) => `${show(oneLine(one.name))} (${one.id})`).join(', ')}.` : 'It has no what-ifs.'
    return fail(`"removeWhatIf" ${show(reference)} is not the id or the name of a what-if of ${scenarioName}.${didYouMean(reference, all.flatMap((one) => [one.name, one.id]))} ${has} Nothing was removed.`)
  })
  const left = all.filter((one) => !gone.includes(one))
  // A scenario that has no what-ifs has no list of them, as the app leaves it when its last one is deleted.
  if (left.length > 0) scenario.whatIfs = left
  else delete scenario.whatIfs
  const names = [...new Set(gone)].map((one) => quoted(one.name))
  return `Removed the what-if${names.length === 1 ? '' : 's'} ${listed(names)}. ${areLeft(left.length, 'what-if')}.`
}

/* ------------------------------------------------------------ laying */

/**
 * Carries the four fields out on a scenario, in this order whatever the order they were written in: steps
 * removed, one step changed (and moved), one step added, what-ifs removed. Every number means the story as it
 * was BEFORE the operation. Returns what was done, written for a model: each act in the story's own numbers
 * after the change, with the id and the words, then the ids of all steps in order.
 */
export function layOneAtATime(scenario: Scenario, asked: OneAtATime, there: LaidWith): string {
  const { fail, whole } = there
  if (whole.steps) for (const field of STEP_FIELDS) if (asked[field] !== undefined) fail(ONE_OF_TWO[field])
  if (whole.whatIfs && asked.removeWhatIf) fail(ONE_OF_TWO.removeWhatIf)
  const scenarioName = `${show(oneLine(scenario.name, 48))} (${scenario.id})`
  const said: string[] = there.copied ? [`${quoted(scenario.name)} is built in: it was copied into this diagram first, as ${scenario.id}.`] : []
  if (asked.addStep !== undefined || asked.setStep || asked.removeSteps) said.push(...laySteps(scenario, asked, there))
  if (asked.removeWhatIf) said.push(removeWhatIfs(scenario, asked.removeWhatIf, scenarioName, fail))
  return said.join(' ')
}

/** What one operation names of a story, found in the story as it was before the operation. */
interface Named {
  /** The ids of the steps to take away, each once. */
  removed: ID[]
  change?: { step: ScenarioStep; fields: Record<string, unknown>; after: ID | null | undefined }
  /** The step to add as it was written (a text alone is a hop, read as a text is read in "steps") and where it goes. */
  add?: { step: unknown; after: ID | null | undefined }
}

/** Everything named is found before anything is written: all found, or nothing done. */
function findNamed(was: readonly ScenarioStep[], asked: OneAtATime, fail: Fail): Named {
  const removed = [...new Set((asked.removeSteps ?? []).map((written, index) => was[indexOfStep(was, written, `removeSteps[${index}]`, fail)].id))]
  const { step: changing, after: movedAfter, ...fields } = asked.setStep ?? {}
  const change = asked.setStep ? { step: was[indexOfStep(was, changing, 'setStep.step', fail)], fields, after: readAfter(was, movedAfter, 'setStep.after', fail) } : undefined
  // Only a step written out can say where it goes.
  const { after: addedAfter, ...addedFields } = isRecord(asked.addStep) ? asked.addStep : {}
  const add = asked.addStep === undefined ? undefined : { step: isRecord(asked.addStep) ? addedFields : asked.addStep, after: readAfter(was, addedAfter, 'addStep.after', fail) }
  if (change && removed.includes(change.step.id)) fail(`"setStep.step" names ${change.step.id}, which this same operation removes: change it or remove it, not both.`)
  if (change && change.after === change.step.id) fail(`"setStep.after" names the step itself (${change.step.id}): a step cannot stand after itself. Name the step it should follow, or 0 for "first".`)
  if (change && Object.keys(fields).length === 0 && change.after === undefined) fail(`"setStep" names ${change.step.id} and says nothing to change: give the fields to replace ("say", "hop", "notes" …), or "after" to move it.`)
  return { removed, change, add }
}

/** One step as it was and as it is, with its index among the steps that stay before and after its move. */
interface Changed {
  was: ScenarioStep
  now: ScenarioStep
  from: number
  to: number
}

/** The story with one step changed, moved or both: taken out and laid in again, the stored step itself where no field was given. */
function changeOne(story: Scenario, { step, fields, after }: NonNullable<Named['change']>, { fail, readStep }: LaidWith): { story: Scenario; changed: Changed } {
  const from = story.steps.findIndex((one) => one.id === step.id)
  const without = removeSteps(story, [step.id])
  const to = after === undefined ? from : indexAfter(without.steps, after, 'setStep.after', fail)
  const now = Object.keys(fields).length > 0 ? withFields(step, fields, to + 1, readStep) : step
  // Held only where this operation says the field or the connectors: a step that a file brought stays one that can be reworded.
  const refused = ['startsAgain', 'hop', 'hops'].some((key) => Object.hasOwn(fields, key)) ? startsAgainRefused(now, 'setStep') : null
  if (refused) fail(refused)
  if (now.id !== step.id && without.steps.some((one) => one.id === now.id)) fail(`"setStep.id" ${show(now.id)} is the id of another step of this scenario: step ids are unique within a scenario.`)
  return { story: insertSteps(without, to - 1, [now]), changed: { was: step, now, from, to } }
}

/** The story with one step more, under the id given or a fresh one. */
function addOne(story: Scenario, was: readonly ScenarioStep[], { step, after }: NonNullable<Named['add']>, { fail, readStep }: LaidWith): { story: Scenario; id: ID } {
  const at = indexAfter(story.steps, after, 'addStep.after', fail)
  if (story.steps.length >= FACTORY_LIMITS.steps) fail(`"addStep" would bring this scenario to ${story.steps.length + 1} steps; a scenario takes ${FACTORY_LIMITS.steps} at most. Tell a longer story as several scenarios.`)
  const read = readStep(step, 'addStep', at + 1)
  const refused = startsAgainRefused(read, 'addStep')
  if (refused) fail(refused)
  // Never the id of a step this same operation took away: an agent that holds an id must not find another step under it.
  const id = isRecord(step) && wrote(step, 'id') ? read.id : freshId([...was, ...story.steps])
  if (story.steps.some((one) => one.id === id)) fail(`"addStep.id" ${show(id)} is the id of a step of this scenario: step ids are unique within a scenario. Leave "id" out to get a fresh one, or change that step with "setStep".`)
  return { story: insertSteps(story, at - 1, [{ ...read, id }]), id }
}

/** What the three acts left, and of each what its sentence needs. */
interface Written {
  steps: readonly ScenarioStep[]
  /** How many steps the removal left, before one was added. */
  leftByRemoval: number
  changed?: Changed
  addedId?: ID
}

/** The three acts in their order: remove, change, add. */
function writeSteps(scenario: Scenario, was: readonly ScenarioStep[], named: Named, there: LaidWith): Written {
  const removed = removeSteps({ ...scenario, steps: [...was] }, named.removed)
  const changed = named.change ? changeOne(removed, named.change, there) : undefined
  const added = named.add ? addOne(changed?.story ?? removed, was, named.add, there) : undefined
  return { steps: (added ?? changed ?? { story: removed }).story.steps, leftByRemoval: removed.steps.length, changed: changed?.changed, addedId: added?.id }
}

/**
 * The steps that an operation removed without describing them, in numbers and fixed words alone: how many, and
 * how many looks of shapes they held. `described`: how many removed steps the answer describes before them.
 */
function removedCountedWords(counted: number, described: number, looks: number): string {
  const steps = `${counted}${described > 0 ? ' more' : ''} ${counted === 1 ? 'step' : 'steps'}`
  const held = looks > 0 ? `, which held ${looksCounted(looks)},` : ''
  return `Removed ${steps}${held} without describing ${counted === 1 ? 'it' : 'them'}: one answer describes ${MOST_NAMED} removed steps at the most, within ${ROOM_OF_REMOVED.toLocaleString('en-US')} characters.`
}

/**
 * The steps that went, in the order in which they were named: each in a sentence of its own, with how many
 * looks of shapes went with it, while they are six at the most and their sentences keep within the room
 * together. The first step whose sentence does not fit and every step after it are counted in one sentence:
 * no sentence is cut, and none is made of a step after the first that did not fit.
 */
function removedWords(graph: FactoryGraph, storyWas: Scenario, placesWas: readonly Place[], removed: readonly ID[]): string[] {
  const held = looksOf(storyWas.steps)
  const said: string[] = []
  let room = ROOM_OF_REMOVED
  let counted = 0
  let looksOfCounted = 0
  for (const id of removed) {
    const looks = held.get(id)?.length ?? 0
    if (counted === 0 && said.length < MOST_NAMED) {
      const place = placesWas.find((one) => one.id === id) as Place
      const words = `Removed ${called(place)}: ${stepSaid(graph, storyWas.steps[place.number - 1], namesOnRow(storyWas, placesWas, place))}${looks > 0 ? ` ${looksCounted(looks)} went with it.` : ''}`
      if (words.length <= room) {
        said.push(words)
        room -= words.length
        continue
      }
    }
    counted += 1
    looksOfCounted += looks
  }
  if (counted > 0) said.push(removedCountedWords(counted, said.length, looksOfCounted))
  return said
}

/** What was told with a step that went: on which row it is told now. The first six are said, and one sentence of fixed words counts the others. */
function retoldWords(placesWas: readonly Place[], places: readonly Place[], removed: readonly ID[]): string[] {
  const said: string[] = []
  let more = 0
  for (const place of placesWas) {
    if (place.own || removed.includes(place.id)) continue
    const head = [...placesWas].reverse().find((one) => one.own && one.number < place.number)
    const now = places.find((one) => one.id === place.id)
    if (!head || !now || !removed.includes(head.id)) continue
    if (said.length < MOST_NAMED) said.push(now.own ? `${place.id}, which was told with ${head.id}, has a row of its own now (step ${now.number}).` : `${place.id}, which was told with ${head.id}, is now told with step ${places.filter((one) => one.own && one.number < now.number).pop()?.number}.`)
    else more += 1
  }
  if (more > 0) said.push(`${more.toLocaleString('en-US')} more ${more === 1 ? 'step was' : 'steps were'} told with a removed step: "Steps now" says where ${more === 1 ? 'it' : 'each'} is told.`)
  return said
}

/** What the change of one step did, and where the step stands now if it was to move. */
function changedAndMovedWords({ was, now, from, to }: Changed, { fields, after }: NonNullable<Named['change']>, numberWas: number, place: Place): string {
  const words = Object.keys(fields).length > 0 ? [changedWords(was, now, fields, place)] : []
  if (after !== undefined) words.push(to === from ? sentence(`${called(place)} already stands there: nothing moved.`) : `Step ${numberWas} (${now.id}) is step ${place.number} now${rowWords(place)}.`)
  return words.join(' ')
}

function addedWords(graph: FactoryGraph, story: Scenario, places: readonly Place[], place: Place): string {
  const { steps } = story
  const before = place.number > 1 ? steps[place.number - 2] : undefined
  const where = before ? `after ${before.say.trim() ? quoted(before.say) : `step ${place.number - 1} (${before.id})`}` : steps.length === 1 ? 'as the first step' : 'first'
  return `Step ${place.number} of ${steps.length} (${place.id}${rowWords(place)}) added ${where}: ${stepSaid(graph, steps[place.number - 1], namesOnRow(story, places, place))}${statesGivenSaid(steps[place.number - 1])}${atStepAloneSaid(steps[place.number - 1])}`
}

/** The ids of all steps in order, which is how an agent learns them, and what a row is where one step has none of its own. */
function stepsNowWords(places: readonly Place[]): string[] {
  if (places.length === 0) return []
  const said = [`Steps now: ${places.map((place) => `${place.number} ${place.id}${place.own ? (place.row === place.number ? '' : ` (row ${place.row})`) : ` (on row ${place.row})`}`).join(', ')}.`]
  if (places.some((place) => !place.own)) said.push("A row is what the person's list numbers: a step that only moves the work is told on the row of the step before it.")
  return said
}

/** The story as it was and as it is, each with where its steps stand. */
interface Told {
  storyWas: Scenario
  placesWas: readonly Place[]
  story: Scenario
  places: readonly Place[]
}

/**
 * Each act in a sentence, in the story's numbers after the change: what went (with how many looks of shapes,
 * where a step held some), what changed, what was added, then the ids of all. A step that went is said with the
 * names that the shapes wore at it in the story as it was, a step that was added with those of the story as it is.
 */
function saySteps(graph: FactoryGraph, { storyWas, placesWas, story, places }: Told, named: Named, written: Written): string[] {
  const placeWas = (id: ID): Place => placesWas.find((one) => one.id === id) as Place
  const placeNow = (id: ID): Place => places.find((one) => one.id === id) as Place
  const said = removedWords(graph, storyWas, placesWas, named.removed)
  said.push(...retoldWords(placesWas, places, named.removed))
  if (named.removed.length > 0) said.push(written.leftByRemoval === 0 ? 'No steps are left: the work finds its own way by the rules of the shapes.' : `${areLeft(written.leftByRemoval, 'step')}.`)
  if (named.change && written.changed) said.push(changedAndMovedWords(written.changed, named.change, placeWas(written.changed.was.id).number, placeNow(written.changed.now.id)))
  if (written.addedId !== undefined) said.push(addedWords(graph, story, places, placeNow(written.addedId)))
  said.push(...stepsNowWords(places))
  return said
}

/**
 * The factory as a sentence of an operation names its shapes: each label on one line, sixty units of it, with
 * every mark that a reader or a terminal may obey written out. For the sentences that the app says too, which
 * name a shape by its label as it is drawn.
 */
export function withNamesToSay(graph: FactoryGraph): FactoryGraph {
  return { ...graph, stations: new Map([...graph.stations].map(([id, station]) => [id, { ...station, label: nameToSay(station.label) }])) }
}

function laySteps(scenario: Scenario, asked: OneAtATime, there: LaidWith): string[] {
  const { doc, fail } = there
  const graph = withNamesToSay(readFactory(doc))
  const was = [...(scenario.steps ?? [])]
  const storyWas = { ...scenario, steps: was }
  const placesWas = placesOf(doc, storyWas)
  const named = findNamed(was, asked, fail)
  const written = writeSteps(scenario, was, named, there)
  scenario.steps = [...written.steps]
  return saySteps(graph, { storyWas, placesWas, story: scenario, places: placesOf(doc, scenario) }, named, written)
}
