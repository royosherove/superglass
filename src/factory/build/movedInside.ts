import { nameInMarksWhole } from '../../api/labelSaid'
import type { MoveIntoPlan } from '../../model/moveInto'
import type { ID, ShapeKind } from '../../model/types'
import type { FactoryGraph } from '../engine'
import { countOf, listWords } from '../findings/sentences'
import { outcomeName } from '../words'

/**
 * What is said of a move of shapes into the diagram inside a shape that is there (model/moveInto.ts), but for its
 * refusals, which are the model's: what a move warns of, before it and after it, what became of the connectors,
 * and why a shape gets no diagram this way. One place for the message of a person and the answer of an operation.
 */

/** What a person calls the three kinds a move makes no diagram in. */
const A_KIND: Partial<Record<ShapeKind, string>> = { text: 'a text', note: 'a note', image: 'a picture' }

/**
 * Why a text, a note or a picture that has no diagram inside takes no shape: `open` is what does make one there,
 * where there is such a way, and `by` what the move is called where it is made.
 */
export function makesNoneIn(kind: ShapeKind, open: string | undefined, by = 'A drop'): string {
  const where = `${by} makes no diagram inside ${A_KIND[kind] ?? 'this shape'}`
  return open ? `${where}: ${open} does.` : `${where}.`
}

const verb = (n: number, one: string, many: string): string => (n === 1 ? one : many)

/** Whether a run sends work inside this shape of that diagram (null: the main one), as the engine reads the drawing. */
export function worksInside(graph: FactoryGraph, diagram: ID | null, shapeId: ID): boolean {
  return [...graph.stations.values()].some((one) => one.nodeId === shapeId && one.diagram === diagram && one.inner !== undefined)
}

/** "“passed”, “failed” or “gave up”": outcomes by their names, each once, of which any one may be meant. */
function anyOutcome(names: readonly string[]): string {
  const said = [...new Set(names.map((name) => nameInMarksWhole(outcomeName(name))))]
  return said.length <= 1 ? (said[0] ?? '') : `${said.slice(0, -1).join(', ')} or ${said[said.length - 1]}`
}

/**
 * When a sentence that warns is said: before the move (`will`: the offer over the shape held over, the line
 * under the dialog's list) or after it (`did`: the message). One sentence in two tenses, never two wordings.
 */
export type Tense = 'will' | 'did'

/** How a sentence names what it speaks of. */
export interface Naming {
  /** Said behind a count of connectors: which they are. */
  which(connectors: readonly ID[]): string
  /** The shape inside that a connector joins. */
  joins(one: MoveIntoPlan['joined'][number]): string
  /**
   * True where everything that applies is said. False for a message that goes by itself: where it warns, it leaves
   * out what only confirms what the eye sees.
   */
  whole: boolean
}

/** For a person, who sees the connectors: they are counted. */
const BY_EYE: Naming = { which: () => '', joins: (one) => one.name, whole: false }

const connectors = (ids: readonly ID[], naming: Naming): string => `${countOf(ids.length, 'connector', 'connectors')}${naming.which(ids)}`

/** The connectors between the shapes that go and the target that are removed, with the story steps that lose them. */
function goneWords(plan: MoveIntoPlan, tense: Tense, naming: Naming): string {
  const n = plan.gone.length
  const before = tense === 'will'
  const steps = plan.storySteps > 0 ? `, and ${countOf(plan.storySteps, 'story step', 'story steps')} ${before ? 'will lose' : 'lost'} ${verb(n, 'it', 'them')}` : ''
  return `${connectors(plan.gone, naming)} between them ${before ? 'will be' : verb(n, 'was', 'were')} removed${steps}.`
}

/**
 * What a run loses where work goes inside the shape from now on: the connectors that leave it and wait for an
 * outcome nothing inside ends with yet.
 */
function stalledWords(plan: MoveIntoPlan, target: string, tense: Tense, naming: Naming): string {
  const n = plan.stalled.length
  const carry = tense === 'will' ? 'will carry' : `now ${verb(n, 'carries', 'carry')}`
  return `${connectors(plan.stalled.map((one) => one.edge), naming)} that ${verb(n, 'leaves', 'leave')} ${target} ${carry} no work: nothing inside ends ${anyOutcome(plan.stalled.map((one) => one.on))} yet.`
}

/**
 * What a move warns of, a sentence each, from the plan's own fields: the connectors that are removed with the
 * story steps that lose them, and, where a run is spoken of (`run`), the hand-offs that carry no work. Empty
 * where the plan warns of nothing.
 */
export function warnings(plan: MoveIntoPlan, target: string, run: boolean, tense: Tense, naming = BY_EYE): string[] {
  const out: string[] = []
  if (plan.gone.length > 0) out.push(goneWords(plan, tense, naming))
  if (run && plan.stalled.length > 0) out.push(stalledWords(plan, target, tense, naming))
  return out
}

/**
 * What a move did, a sentence each: what went where, then each thing that became of the connectors (only what
 * applies), then what the move warns of. `going`: the names of the shapes that went; `run`: in AI factory, a run
 * now sends work inside the shape and did not before.
 */
export function movedWords(plan: MoveIntoPlan, target: string, going: readonly string[], run: boolean, naming = BY_EYE): string[] {
  const what = going.length === 1 ? going[0] : countOf(going.length, 'shape', 'shapes')
  const out = [plan.makes ? `Made a diagram inside ${target} and moved ${what} into it.` : `Moved ${what} into the diagram inside ${target}.`]
  const warned = warnings(plan, target, run, 'did', naming)
  const confirms = naming.whole || warned.length === 0
  if (plan.crossing.length > 0 && confirms) out.push(`${connectors(plan.crossing, naming)} now ${verb(plan.crossing.length, 'ends', 'end')} at ${target}.`)
  if (plan.joined.length > 0) out.push(`${connectors(plan.joined.map((one) => one.edge), naming)} to ${target} now ${verb(plan.joined.length, 'joins', 'join')} ${listWords([...new Set(plan.joined.map(naming.joins))])} inside.`)
  if (plan.shared > 0) out.push(`That diagram is also inside ${countOf(plan.shared, 'other shape', 'other shapes')}: it shows there too.`)
  if (plan.forgot > 0) out.push(`${countOf(plan.forgot, 'connector', 'connectors')} no longer ${verb(plan.forgot, 'says', 'say')} where ${verb(plan.forgot, 'it goes', 'they go')} in or ${verb(plan.forgot, 'comes', 'come')} out.`)
  if (plan.crowded > 0) out.push(`A diagram holds no more layers, so ${countOf(plan.crowded, 'shape', 'shapes')} ${verb(plan.crowded, 'stands', 'stand')} on its ground layer.`)
  if (run && confirms) out.push(`In a run, work now goes inside ${target}.`)
  return [...out, ...warned]
}
