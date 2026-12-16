import type { EdgeRef, ID, NodeRef, ScenarioStep } from './types'

/**
 * The fields of a step that no run reads: what a person tells the story with (the caption, the title, the notes),
 * the camera, which shapes come onto the stage, how shapes look and which shapes and connectors take part beside
 * the work. A run that was made before one of them changed still stands:
 * a field named here is left out of what a run depends on, and the record of a run says it as the step says it now.
 */
export const STEP_NO_RUN_READS = ['say', 'title', 'notes', 'shot', 'shows', 'looks', 'lights'] as const satisfies readonly (keyof ScenarioStep)[]

export type StepNoRunReads = (typeof STEP_NO_RUN_READS)[number]

/** A copy of a step without the fields of a list; what it keeps is in the order it was in. */
export function stepWithout<K extends keyof ScenarioStep>(step: ScenarioStep, fields: readonly K[]): Omit<ScenarioStep, K> {
  const kept: Partial<ScenarioStep> = { ...step }
  for (const field of fields) delete kept[field]
  return kept as Omit<ScenarioStep, K>
}

/** The fields of a step whose value is a list of references to shapes. */
type ShapeListField = { [K in keyof ScenarioStep]-?: NonNullable<ScenarioStep[K]> extends readonly NodeRef[] ? K : never }[keyof ScenarioStep]

/**
 * The fields of a step that are lists of shapes. Whatever follows the shapes of a drawing walks every list named
 * here: a shape that is removed leaves it, a shape that goes inside another shape or comes out again is named
 * where it stands, and a step that a block brings names the shapes where the block lands. An entry may hold more
 * than the shape it names: the rest of it is kept.
 */
export const STEP_SHAPE_LISTS = ['shows', 'looks'] as const satisfies readonly ShapeListField[]

export type StepShapeList = (typeof STEP_SHAPE_LISTS)[number]

/** An entry of a list of a step that names something of the drawing: a shape or a connector. */
type ListedRef = NodeRef | EdgeRef

/** The fields of a step whose value is a list in which an entry names a shape or a connector. */
type EitherListField = Exclude<{ [K in keyof ScenarioStep]-?: NonNullable<ScenarioStep[K]> extends readonly ListedRef[] ? K : never }[keyof ScenarioStep], ShapeListField | 'hops'>

/** The fields of a step that are lists in which each entry names one shape or one connector. */
export const STEP_EITHER_LISTS = ['lights'] as const satisfies readonly EitherListField[]

/**
 * Every field of a step that is a list of things of the drawing, shapes or connectors. Whatever follows the
 * shapes and connectors of a drawing walks every list named here, as the lists of shapes are walked: what is
 * removed leaves it, what goes inside a shape or comes out again is named where it stands, and a step that a
 * block brings names its things where the block lands.
 */
export const STEP_REF_LISTS = [...STEP_SHAPE_LISTS, ...STEP_EITHER_LISTS] as const

export type StepRefList = (typeof STEP_REF_LISTS)[number]

/** Whether an entry of one of those lists names a shape; one that does not names a connector. */
export function namesShape(ref: ListedRef): ref is NodeRef {
  return 'node' in ref
}

/**
 * The shapes and the connectors of one diagram that steps name under `lights`, each once, in the order they are
 * first named. `diagram` is the id of a diagram inside a shape; null or left out for the main one. A light of
 * another diagram is not named, and neither is anything of a step whose lights are no list. Whether the drawing
 * holds what is named is for whoever asks.
 */
export function lightsOf(steps: readonly (Pick<ScenarioStep, 'lights'> | undefined)[], diagram: ID | null = null): { nodes: ID[]; edges: ID[] } {
  const nodes = new Set<ID>()
  const edges = new Set<ID>()
  for (const step of steps) {
    if (!Array.isArray(step?.lights)) continue
    for (const light of step.lights) {
      if ((light.diagram ?? null) !== diagram) continue
      if (namesShape(light)) nodes.add(light.node)
      else edges.add(light.edge)
    }
  }
  return { nodes: [...nodes], edges: [...edges] }
}

/** What is done with an entry of one of those lists, by what it names. */
interface ByWhatItNames<Shape, Link> {
  shape: Shape
  link: Link
}

/** Every entry of those lists of a step, handed on by what it names. What is no list holds no entry. */
export function eachListedRef(step: ScenarioStep, to: ByWhatItNames<(ref: NodeRef) => void, (ref: EdgeRef) => void>): void {
  for (const field of STEP_REF_LISTS) {
    const had: ListedRef[] | undefined = step[field]
    if (!Array.isArray(had)) continue
    for (const ref of had) {
      if (namesShape(ref)) to.shape(ref)
      else to.link(ref)
    }
  }
}

/**
 * The lists of a step that `turn` changes, by their fields. `turn` answers an entry itself, a copy of it that
 * keeps whatever else it holds, or null for an entry that leaves its list.
 */
export function refListsTurned(step: ScenarioStep, turn: ByWhatItNames<<R extends NodeRef>(ref: R) => R | null, <R extends EdgeRef>(ref: R) => R | null>): Partial<Pick<ScenarioStep, StepRefList>> {
  const turned: Partial<Pick<ScenarioStep, StepRefList>> = {}
  for (const field of STEP_REF_LISTS) {
    const had: ListedRef[] | undefined = step[field]
    if (!Array.isArray(had)) continue
    const now = had.flatMap((ref) => (namesShape(ref) ? turn.shape(ref) : turn.link(ref)) ?? [])
    // Each entry is what `turn` made of an entry of this same list, so the list is still a list of its field.
    if (now.length !== had.length || now.some((ref, index) => ref !== had[index])) Object.assign(turned, { [field]: now })
  }
  return turned
}
