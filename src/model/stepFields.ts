import type { NodeRef, ScenarioStep } from './types'

/**
 * The fields of a step that no run reads: what a person tells the story with (the caption, the title, the notes),
 * the camera, which shapes come onto the stage and how shapes look. A run that was made before one of them changed still stands:
 * a field named here is left out of what a run depends on, and the record of a run says it as the step says it now.
 */
export const STEP_NO_RUN_READS = ['say', 'title', 'notes', 'shot', 'shows', 'looks'] as const satisfies readonly (keyof ScenarioStep)[]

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

/**
 * The lists of shapes of a step that `turn` changes, by their fields. `turn` answers an entry itself, a copy of it
 * that keeps whatever else it holds, or null for an entry that leaves its list.
 */
export function shapeListsTurned(step: ScenarioStep, turn: <R extends NodeRef>(ref: R) => R | null): Partial<Pick<ScenarioStep, StepShapeList>> {
  const turned: Partial<Pick<ScenarioStep, StepShapeList>> = {}
  for (const field of STEP_SHAPE_LISTS) {
    const had: NodeRef[] | undefined = step[field]
    if (!Array.isArray(had)) continue
    const now = had.flatMap((ref) => turn(ref) ?? [])
    // Each entry is what `turn` made of an entry of this same list, so the list is still a list of its field.
    if (now.length !== had.length || now.some((ref, index) => ref !== had[index])) Object.assign(turned, { [field]: now })
  }
  return turned
}
