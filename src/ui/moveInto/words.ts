import type { MoveIntoPlan } from '../../model/moveInto'
import type { ShapeKind } from '../../model/types'
import { outcomeName } from '../../factory/words'
import { count, listed } from '../wrap/words'

/**
 * Every sentence about moving shapes into the diagram inside a shape that the model does not say itself (its
 * refusals are `moveIntoRefusal`'s): what a move warns of, before it and after it, the message after the move
 * and the refusal of a shape that gets no diagram this way. Pure, so that a test holds each of them.
 */

/** What a person calls the three kinds a move makes no diagram in. */
const A_KIND: Partial<Record<ShapeKind, string>> = { text: 'a text', note: 'a note', image: 'a picture' }

/**
 * Why a text, a note or a picture that has no diagram inside takes no shape: `open` is what does make one there,
 * the chord of "Open the diagram inside" as the registry prints it, where the command has one.
 */
export function makesNoneIn(kind: ShapeKind, open: string | undefined): string {
  const where = `A drop makes no diagram inside ${A_KIND[kind] ?? 'this shape'}`
  return open ? `${where}: ${open} does.` : `${where}.`
}

const verb = (n: number, one: string, many: string): string => (n === 1 ? one : many)

/* ----------------------------------------------- the command and its dialog */

export const TITLE = 'Move into the diagram inside…'
export const HINT = 'The selected shapes go into the diagram inside another shape'
export const KEYWORDS = 'drag drop put place nest group inside internal sub-diagram explode exploding folder contain send into'
/** Why the command cannot run with nothing selected, as an instruction. */
export const SELECT_FIRST = 'Select a shape first'
/** Why it cannot run where the diagram has no other shape. */
export const NO_OTHER = 'There is no other shape on this diagram to move it into'

/** The dialog's title: what goes, by its name where it is one shape. */
export function dialogTitle(going: readonly string[]): string {
  return `Move ${going.length === 1 ? going[0] : count(going.length, 'shape')} into the diagram inside…`
}

/** What the search field and the list are called. */
export const SEARCH = 'Type the name of the shape to move it into'
/** What Enter does, for the line of keys under the list. */
export const ENTER_MOVES = 'Move in'
/** What a row says of a shape that can take them: it has a diagram, or it gets one. */
export const HAS_DIAGRAM = 'Has a diagram inside'
export const WILL_MAKE = 'A diagram will be made'

/** "“passed”, “failed” or “gave up”": outcomes by their names, each once, of which any one may be meant. */
function anyOutcome(names: readonly string[]): string {
  const said = [...new Set(names.map((name) => `“${outcomeName(name)}”`))]
  return said.length <= 1 ? (said[0] ?? '') : `${said.slice(0, -1).join(', ')} or ${said[said.length - 1]}`
}

/**
 * When a sentence that warns is said: before the move (`will`: the offer over the shape held over, the line
 * under the dialog's list) or after it (`did`: the message). One sentence in two tenses, never two wordings.
 */
export type Tense = 'will' | 'did'

/** The connectors between the shapes that go and the target that are removed, with the story steps that lose them. */
function goneWords(plan: MoveIntoPlan, tense: Tense): string {
  const n = plan.gone.length
  const before = tense === 'will'
  const steps = plan.storySteps > 0 ? `, and ${count(plan.storySteps, 'story step')} ${before ? 'will lose' : 'lost'} ${verb(n, 'it', 'them')}` : ''
  return `${count(n, 'connector')} between them ${before ? 'will be' : verb(n, 'was', 'were')} removed${steps}.`
}

/**
 * What a run loses where work goes inside the shape from now on: the connectors that leave it and wait for an
 * outcome nothing inside ends with yet.
 */
function stalledWords(plan: MoveIntoPlan, target: string, tense: Tense): string {
  const n = plan.stalled.length
  const carry = tense === 'will' ? 'will carry' : `now ${verb(n, 'carries', 'carry')}`
  return `${count(n, 'connector')} that ${verb(n, 'leaves', 'leave')} ${target} ${carry} no work: nothing inside ends ${anyOutcome(plan.stalled.map((one) => one.on))} yet.`
}

/**
 * What a move warns of, a sentence each, from the plan's own fields: the connectors that are removed with the
 * story steps that lose them, and, where a run is spoken of (`run`), the hand-offs that carry no work. Empty
 * where the plan warns of nothing.
 */
export function warnings(plan: MoveIntoPlan, target: string, run: boolean, tense: Tense): string[] {
  const out: string[] = []
  if (plan.gone.length > 0) out.push(goneWords(plan, tense))
  if (run && plan.stalled.length > 0) out.push(stalledWords(plan, target, tense))
  return out
}

/**
 * After a move, in one message: what went where, then each thing that became of the connectors (only what
 * applies), then what the move warns of, then the way in and the way back. Where it warns, the two sentences
 * that only confirm what the eye sees (the connectors that now end at the shape; work that now goes inside it)
 * are not said: the warning says more, and a message is read in twelve seconds. `going`: the names of the shapes
 * that went; `run`: in AI factory, a run now sends work inside the shape and did not before; `open` and `undo`:
 * the chords as the registry prints them, where the commands have one.
 */
export function movedToast(plan: MoveIntoPlan, target: string, going: readonly string[], run: boolean, open: string | undefined, undo: string | undefined): string {
  const what = going.length === 1 ? going[0] : count(going.length, 'shape')
  const out = [plan.makes ? `Made a diagram inside ${target} and moved ${what} into it.` : `Moved ${what} into the diagram inside ${target}.`]
  const warned = warnings(plan, target, run, 'did')
  const crossing = plan.crossing.length
  if (crossing > 0 && warned.length === 0) out.push(`${count(crossing, 'connector')} now ${verb(crossing, 'ends', 'end')} at ${target}.`)
  const joined = plan.joined.length
  if (joined > 0) out.push(`${count(joined, 'connector')} to ${target} now ${verb(joined, 'joins', 'join')} ${listed([...new Set(plan.joined.map((one) => one.name))])} inside.`)
  if (plan.shared > 0) out.push(`That diagram is also inside ${count(plan.shared, 'other shape')}: it shows there too.`)
  if (plan.forgot > 0) out.push(`${count(plan.forgot, 'connector')} no longer ${verb(plan.forgot, 'says', 'say')} where ${verb(plan.forgot, 'it goes', 'they go')} in or ${verb(plan.forgot, 'comes', 'come')} out.`)
  if (plan.crowded > 0) out.push(`A diagram holds no more layers, so ${count(plan.crowded, 'shape')} ${verb(plan.crowded, 'stands', 'stand')} on its ground layer.`)
  if (run && warned.length === 0) out.push(`In a run, work now goes inside ${target}.`)
  out.push(...warned)
  const back = `${undo ?? 'Undo'} puts everything back.`
  out.push(open ? `${open} opens it, ${back}` : back)
  return out.join(' ')
}
