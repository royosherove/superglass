import { diagramsById, layPhases, layRemoval, noSuchPhase, phaseNamed, phasesOf, planRemovePhase, planSetPhaseOf, planSetPhases } from '../model/phases'
import type { MergeInto, PhaseInput, PhaseNewsItem, PhaseRemoval } from '../model/phases'
import type { ArchDocument, ID, NodeItem, Phase } from '../model/types'
import { LIMITS } from '../model/validate'
import { didYouMean, insideCurlyMarks, LONGEST_SHOWN, show, showBare } from './fields'
import type { Fail, Fields } from './fields'
import { nameInMarksWhole, oneLine, quoted, saidBare, textSaid } from './labelSaid'

/**
 * The operations on a drawing's phases (src/model/phases.ts): "setPhase" makes a phase or renames, moves and
 * describes one, "removePhase" takes one away, and the fields "phase" and "until" of a shape and a connector
 * say the phase it comes in with and the phase it is gone from. Thin doors on the model's plans
 * (`planSetPhases`, `planRemovePhase`, `planSetPhaseOf`), laid as the page lays them (`layPhases`,
 * `layRemoval`): what a phase is, its bounds, its order, what is there as of one and what a removal does to
 * the things that name it are the model's, and a plan that the model refuses is refused here in the model's
 * sentence.
 *
 * A PHASE's NAME IS A STRANGER's: whoever sends it may be an agent. An answer says a phase by its id and its
 * name, the name whole between curly marks that it cannot close, with every mark that nobody sees written out,
 * so that two names that look alike never pass for one another.
 */

/** What these operations are handed by the file that carries operations out: this file imports nothing of it. */
export interface PhaseDoor {
  /** The working copy of the document. */
  doc: ArchDocument
  fail: Fail
  warn: (message: string) => void
  /** The id of a new phase: p1, p2 … */
  newId: () => ID
}

/** What an operation on a phase did: the phase, whether it is new, the one answer in words, and what a removal deleted. */
export interface PhaseDone {
  id: ID
  created?: boolean
  say: string
  removedShapes?: ID[]
  removedConnectors?: ID[]
}

/** THE WAY TO A FIRST PHASE, said once: a word that names no phase is answered with it on a drawing that has none. */
export const ADD_A_PHASE = 'To add one, apply the operation setPhase with a "name".'

/** What is said of a word that is no operation and no field, and by which the phases were meant: the operation that makes them. */
export const PHASES_BY_SET_PHASE = 'A phase is made, renamed and moved by the operation setPhase, as in { "op": "setPhase", "name": "Pilot" }; a shape or a connector says its own in "phase" and "until".'

/** The word by which a door puts every phase back, as it takes a what-if off; the action itself says null. */
export const EVERY_PHASE = 'none'

/** The `phase` of a `view` action as a door heard it: null for the word that means every phase, else the name or the id as written. */
export const phaseFromOutside = (word: string): string | null => (word.trim().toLowerCase() === EVERY_PHASE ? null : word)

/** The two words that step the phase in hand, as the two arrows of the phase bar: one phase on, one phase back. */
export const PHASE_STEPS = ['next', 'back'] as const
export type PhaseStepWord = (typeof PHASE_STEPS)[number]

/** A step of the phase in hand as a `view` action carries it to a page: never a text, which there is the id of a phase. */
export interface PhaseStep {
  step: PhaseStepWord
}

/**
 * THE ONE READER OF THE TWO WORDS: the step that a word asks for, letter case and blanks at its ends aside, and
 * undefined for everything else. A phase of the drawing that bears the word as its name or its id comes first:
 * whoever holds the drawing asks `phaseNamed` before this (`phaseAsked`).
 */
export function phaseStepOf(word: unknown): PhaseStepWord | undefined {
  const said = typeof word === 'string' ? word.trim().toLowerCase() : undefined
  return PHASE_STEPS.find((step) => step === said)
}

/** The step that a page was handed, read to the letter: the form of `PhaseStep` and nothing beside it. A text is never a step here. */
export function phaseStepHanded(value: unknown): PhaseStepWord | undefined {
  if (typeof value !== 'object' || value === null || Object.keys(value).join() !== 'step') return undefined
  const { step } = value as { step: unknown }
  return PHASE_STEPS.find((one) => one === step)
}

/**
 * What a door says that it was asked for by one of the two words, where it has not read the drawing: true whether
 * a step was meant or a phase that bears the word. `shown` is the word as that door shows a text.
 */
export const stepOrNamedSaid = (step: PhaseStepWord, shown: string): string => `the ${step === 'next' ? 'next phase' : 'phase before'} (or the phase named ${shown}, if the drawing has one)`

/** A phase's name as an answer says it: whole, on one line, between curly marks that it cannot close. */
const nameSaid = nameInMarksWhole

/** The phase at one place among the phases, as the phase in hand: its name and its place. */
const inHandAt = (phases: readonly Phase[], at: number): string => `the phase in hand is ${nameSaid(phases[at].name)}, phase ${at + 1} of ${phases.length}`

/**
 * THE PHASE IN HAND IN WORDS: the phase that bears the id, with its name and its place among the phases of the
 * drawing. A phase is found by its id alone, never by its name. Undefined for a drawing with no phases, for no
 * id and for an id that no phase bears.
 */
export function phaseInHandSaid(phases: readonly Phase[], id: ID | null | undefined): string | undefined {
  const at = phases.findIndex((phase) => phase.id === id)
  return at < 0 ? undefined : inHandAt(phases, at)
}

/** Where a step of the phase in hand leads: the place of the phase that is in hand after it, whether that is another than before, and what a page says of it. */
export interface PhaseStepped {
  to: number
  moved: boolean
  said: string
}

/**
 * A STEP FROM THE PHASE IN HAND (`inHand`: its id; null while every phase shows), as the arrows of the phase bar
 * go: from every phase next is the first and back is the last, and AT AN END IT STAYS: nothing goes round and no
 * phase is made. `said` names the phase now in hand with its place among the phases, or the end at which the
 * step stayed. Undefined for a drawing with no phases.
 */
export function phaseStepped(phases: readonly Phase[], inHand: ID | null, step: PhaseStepWord): PhaseStepped | undefined {
  if (phases.length === 0) return undefined
  const at = phases.findIndex((phase) => phase.id === inHand)
  const to = at < 0 ? (step === 'next' ? 0 : phases.length - 1) : at + (step === 'next' ? 1 : -1)
  if (!phases[to]) return { to: at, moved: false, said: `${nameSaid(phases[at].name)} is the ${step === 'next' ? 'last' : 'first'} phase` }
  return { to, moved: true, said: inHandAt(phases, to) }
}

/** What the server answers a step on a drawing with no phases, before anything is sent; the way to a first phase follows it. */
const NO_PHASE_TO_STEP_TO = 'This drawing has no phases, so there is none to step to.'

/** A phase as an answer names it: its id, then its name. */
export const named = (phase: Phase): string => `${saidBare(oneLine(phase.id, Number.POSITIVE_INFINITY))} ${nameSaid(phase.name)}`

/**
 * What is said of a word that names no phase: the model's sentence with the phases there are, then the names
 * and the ids that the word is near, and on a drawing with no phases how to add one. A word of more letters
 * than a message says back is said cut and is measured against no name.
 */
export function noPhaseSays(doc: Pick<ArchDocument, 'phases'>, word: string): string {
  const phases = phasesOf(doc)
  // A name that a door of the view reads as every phase names no phase there: no near word offers it, and its phase is offered by its id.
  const offered = phases.flatMap((phase) => (phaseFromOutside(phase.name) === null ? [phase.id] : [phase.name, phase.id]))
  const near = word.length > LONGEST_SHOWN ? '' : didYouMean(word, offered)
  return `${textSaid(noSuchPhase(doc, insideCurlyMarks(showBare(word))))}${near}${phases.length === 0 ? ` ${ADD_A_PHASE}` : ''}`
}

/**
 * THE ONE READER OF A WORD THAT NAMES A PHASE, for every field that takes one: the model's reader (an id first,
 * then a name, letter case aside), refused in `noPhaseSays`.
 */
export function phaseMeant(doc: Pick<ArchDocument, 'phases'>, word: string, refuse: Fail): Phase {
  return phaseNamed(doc, word) ?? refuse(noPhaseSays(doc, word))
}

/**
 * THE PHASE THAT A `view` ACTION ASKS FOR, as the server reads the word: a phase of the drawing first (`phaseNamed`:
 * its id, then its name), then a step for one of the two words, which a drawing with no phases refuses with the
 * way to a first one. Every other word is refused as a word that names no phase.
 */
export function phaseAsked(doc: Pick<ArchDocument, 'phases'>, word: string, refuse: Fail): ID | PhaseStep {
  const phase = phaseNamed(doc, word)
  if (phase) return phase.id
  const step = phaseStepOf(word)
  if (step === undefined) return refuse(noPhaseSays(doc, word))
  if (phasesOf(doc).length === 0) return refuse(`${NO_PHASE_TO_STEP_TO} ${ADD_A_PHASE}`)
  return { step }
}

/** The phase that a field of an operation names. Where the word is the id of one phase and the name of another, a warning says which was meant. */
export function phaseOfField(door: PhaseDoor, field: string, word: string): Phase {
  const phase = phaseMeant(door.doc, word, (why) => door.fail(`"${field}": ${why}`))
  const other = phase.id === word ? phaseNamed({ phases: phasesOf(door.doc).filter((one) => one !== phase) }, word) : undefined
  if (other) door.warn(`"${field}" ${show(word)} is the id of ${named(phase)} and the name of ${named(other)}: an id is read first, so ${named(phase)} was meant.`)
  return phase
}

/** The two fields of a shape or a connector as an operation wrote them: a phase's id, null where the field takes the mark off, absent where it was not sent. */
export interface PhaseMarks {
  phase?: ID | null
  until?: ID | null
}

/** How a refusal names the two fields at this door. */
const FIELDS_SAID = { comes: '"phase"', goes: '"until"' }

/** Reads "phase" and "until" where an operation takes them, each the id or the name of a phase or null; null where neither was written. */
export function readPhaseMarks(f: Fields, door: PhaseDoor): PhaseMarks | null {
  const read = (key: 'phase' | 'until'): ID | null | undefined => {
    if (f.isNull(key)) return null
    const word = f.text(key, { empty: false })
    return word === undefined ? undefined : phaseOfField(door, f.path(key), word).id
  }
  const marks = { phase: read('phase'), until: read('until') }
  return marks.phase === undefined && marks.until === undefined ? null : marks
}

/** Lays the two fields on shapes and connectors of one diagram, as one plan for all of them: the first phase is never written, and a thing is gone from a later phase than the one it comes in with. */
export function layPhaseMarks(door: PhaseDoor, marks: PhaseMarks, items: { nodes: readonly ID[]; edges: readonly ID[] }, diagram: ID | null): void {
  const plan = planSetPhaseOf(door.doc, items, marks, { diagram, says: FIELDS_SAID })
  if (!plan.ok) return door.fail(textSaid(plan.why))
  layAndSay(door, () => layPhases(door.doc, plan))
}

/** What only a sticky note or a figure has, as an answer says it. (An account zone has an id of its own, and no zone changes with a phase.) */
const KEPT_BY_ITS_KIND = [
  ['pictures', 'pictures'],
  ['labelAs', '"labelAs"'],
  ['parts', 'parts'],
] as const

/** A shape that may be of another kind from its start once a change is laid: as it stands before, and under which id and in which diagram it stands after. */
export interface MaySettle {
  before: NodeItem
  id: ID
  diagram: ID | null
  nodes: Readonly<Record<ID, NodeItem>>
}

/** Every shape of the drawing, where it stands. */
const everyShape = (doc: ArchDocument): MaySettle[] => [...diagramsById(doc)].flatMap(([diagram, { nodes }]) => Object.values(nodes).map((before) => ({ before, id: before.id, diagram, nodes })))

/**
 * Lays a change of what is there in which phase. A shape whose change from a phase on becomes its own by it may be
 * of another kind from its start, and what only its old kind has goes from it (`settleShape`): the answer says so,
 * a sentence for each of them. `shapes`: those that the change may settle, where it is not every one.
 */
export function layAndSay(door: PhaseDoor, lay: () => void, shapes: readonly MaySettle[] = everyShape(door.doc)): void {
  const had = shapes
    .filter(({ before }) => before.later !== undefined)
    .flatMap(({ before, id, diagram, nodes }) => KEPT_BY_ITS_KIND.filter(([key]) => before[key] !== undefined).map(([key]) => ({ key, nodes, item: { id, name: before.label, diagram } })))
  lay()
  for (const [key, word] of KEPT_BY_ITS_KIND) {
    const lost = had.filter((one) => one.key === key && Object.hasOwn(one.nodes, one.item.id) && one.nodes[one.item.id][key] === undefined)
    if (lost.length === 0) continue
    const { named: which, more } = firstSaid(lost.map(({ item }) => item))
    door.warn(`${lost.length === 1 ? 'A shape is' : `${lost.length} shapes are`} of another kind from the start now, which has no ${word}: gone from ${which}${more > 0 ? ` and ${more} more` : ''}.`)
  }
}

/** Makes a phase, or changes the one that "phase" names, or that "name" finds: a field that is left out stays. */
export function setPhase(f: Fields, door: PhaseDoor): PhaseDone {
  const reference = f.text('phase', { empty: false })
  const name = f.text('name')
  const index = f.integer('index', 0, LIMITS.phases - 1)
  const about = f.text('about')
  f.finish()
  const target = reference === undefined ? undefined : phaseOfField(door, f.path('phase'), reference)
  if (!target && name === undefined) door.fail(`"${f.path('name')}" is required: the name of the new phase, as in { "op": "setPhase", "name": "Pilot" }. To change a phase that is there, name it in "phase" by its id or its name.`)
  if (target && name === undefined && index === undefined && about === undefined) door.fail(`"${f.path('phase')}" names ${named(target)} and nothing of it is changed: give "name", "index" or "about".`)

  const before = phasesOf(door.doc)
  const input: PhaseInput = { id: target?.id, name, index, about }
  const plan = planSetPhases(door.doc, [input], door.newId)
  if (!plan.ok) return door.fail(textSaid(plan.why))
  layAndSay(door, () => layPhases(door.doc, plan))

  const [id] = plan.ids
  const was = before.find((phase) => phase.id === id)
  const at = plan.phases.findIndex((phase) => phase.id === id)
  const now = plan.phases[at]
  const place = `phase ${at + 1} of ${plan.phases.length}`
  if (!was) return { id, created: true, say: `Added the phase ${named(now)}: it is ${place}.` }
  if (JSON.stringify(before) === JSON.stringify(plan.phases)) return { id, created: false, say: `The phase ${named(now)} is there already, as ${place}: nothing is changed.` }
  return { id, created: false, say: `Changed the phase ${named(now)}: it is ${place}${was.name === now.name ? '' : `, and was called ${nameSaid(was.name)}`}.` }
}

/** The two ways of the page's question: merged into the phase before, or into the phase after. */
const WAYS: readonly MergeInto[] = ['before', 'after']

/** The most deleted things that an answer names one by one; every id is in the answer's lists. */
const DELETED_NAMED = 12

/** "1 shape or connector", "3 shapes and connectors": the model counts the two together. */
const things = (count: number): string => (count === 1 ? '1 shape or connector' : `${count} shapes and connectors`)

/** A shape or connector as an answer names it: its id, its name as a sentence says one, and its diagram where that is not the main one. */
const itemSaid = (item: PhaseNewsItem): string => `${item.id} ${quoted(item.name)}${item.diagram === null ? '' : ` in ${item.diagram}`}`

/** The first of a list that an answer names one by one, and how many it leaves unnamed. */
const firstSaid = (items: readonly PhaseNewsItem[]): { named: string; more: number } => ({ named: items.slice(0, DELETED_NAMED).map(itemSaid).join(', '), more: Math.max(0, items.length - DELETED_NAMED) })

/**
 * What came of a removal, of the plan's own counts: what now comes in with or is gone from which phase, how
 * many changed numbers were lost, which changes of shape went, and what was deleted, by name. The page asks before (its question says what
 * will happen, by the names of the phase's news) and counts after; an answer here is read by whoever sees no
 * page, so it says each phase by its id and names what went.
 */
function removalSaid(removed: Phase, plan: PhaseRemoval, around: { before?: Phase; after?: Phase }, into: MergeInto | undefined, left: number): string {
  const says = [`Removed the phase ${named(removed)}.`]
  if (left === 0) says.push('The drawing has no phases now.')
  if (into !== undefined && !around[into]) says.push(`There is no phase ${into} it: nothing was merged.`)
  if (into !== undefined && around[into]) says.push(`It was merged into ${named(around[into])}.`)
  const moved = (count: number, came: boolean, heir: Phase | undefined): void => {
    if (count === 0 || !heir) return
    const one = count === 1
    says.push(came ? `${things(count)} that came in with it ${one ? 'comes' : 'come'} in with ${named(heir)} now.` : `${things(count)} that ${one ? 'was' : 'were'} gone from it ${one ? 'is' : 'are'} gone from ${named(heir)} now.`)
  }
  moved(plan.comeLater, true, around.after)
  moved(plan.comeSooner, true, around.before)
  moved(plan.leaveLater, false, around.after)
  moved(plan.leaveSooner, false, around.before)
  if (plan.noLongerLeave > 0) says.push(`${things(plan.noLongerLeave)} ${plan.noLongerLeave === 1 ? 'is' : 'are'} gone from no phase any more.`)
  if (plan.changesGone > 0) says.push(`${plan.changesGone} changed ${plan.changesGone === 1 ? 'number of it was' : 'numbers of it were'} lost.`)
  const { changes, shapes } = plan.shapeChangesGone
  if (changes > 0) {
    const { named, more } = firstSaid(shapes)
    says.push(`${changes} ${changes === 1 ? 'change of shape' : 'changes of shape'} went with it: ${named}${more > 0 ? ` and ${more} more` : ''}.`)
  }
  const { places, shapes: stoodElsewhere } = plan.placesGone
  if (places > 0) {
    const { named, more } = firstSaid(stoodElsewhere)
    says.push(`${places} ${places === 1 ? 'move' : 'moves'} from a phase on went with it: ${named}${more > 0 ? ` and ${more} more` : ''}.`)
  }
  const deleted = [...plan.deleted.shapes, ...plan.deleted.connectors]
  if (deleted.length === 0) says.push('Nothing was deleted.')
  else {
    const { named, more } = firstSaid(deleted)
    says.push(`Deleted with it, being in no other phase: ${named}${more > 0 ? ` and ${more} more (every id is in "removedShapes" and "removedConnectors")` : ''}.`)
  }
  return says.join(' ')
}

/**
 * Takes the phase that "phase" names away. With no "into" nothing of the drawing is ever deleted (the model's
 * plan with no way); with "into" it is removed as the page's question removes it, merged into that neighbour,
 * and what is then in no phase at all is deleted and named.
 */
export function removePhase(f: Fields, door: PhaseDoor): PhaseDone {
  const reference = f.requiredText('phase', 'the id or the name of the phase to remove')
  const into = f.oneOf('into', WAYS)
  f.finish()
  const removed = phaseOfField(door, f.path('phase'), reference)
  const phases = phasesOf(door.doc)
  const at = phases.indexOf(removed)
  const around = { before: phases[at - 1], after: phases[at + 1] }
  const plan = planRemovePhase(door.doc, removed.id, into)
  if (!plan.ok) return door.fail(textSaid(plan.why))
  layAndSay(door, () => layRemoval(door.doc, plan))
  const gone = { removedShapes: plan.deleted.shapes.map((shape) => shape.id), removedConnectors: plan.deleted.connectors.map((connector) => connector.id) }
  return { id: removed.id, say: removalSaid(removed, plan, around, into, plan.phases.length), ...(gone.removedShapes.length + gone.removedConnectors.length > 0 ? gone : {}) }
}
