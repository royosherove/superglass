import type { ShapeFilter } from '../../model/shapeFilter'

/**
 * How an extension says "which shapes": the fields of the app's one filter (src/model/shapeFilter.ts) that
 * something added may use, each with its one line of words, and the fields it may not use, each with why. The
 * kinds' contract texts are made from these two lists, and `checkShapes` (./check.ts) holds a written filter to
 * them. Together they are the filter's fields: the compiler holds that.
 *
 * What is added reads every drawing of a workspace at every change of one, in the tab: so no regular expression
 * of a caller's, a label that is bounded, and nothing that names the shapes of one drawing.
 */

type Withheld = 'labelMatches' | 'fill' | 'locked' | 'state' | 'among'

export const EXTENSION_SHAPE_FIELDS: Readonly<Record<Exclude<keyof ShapeFilter, Withheld>, string>> = {
  concept: 'what the shape is, by the catalogue\'s id or name, one or a list: "production", ["deploy", "release"]',
  kind: 'how the shape is drawn, one or a list: "cylinder"',
  family: 'the section of the catalogue the shape is of, one or a list: "Agents", "Context"',
  does: 'who does the work at the shape, one or a list: "agent", "code", "person", "system"',
  layer: 'the layer the shape stands on, by its name, one or a list; a drawing with no such layer has no such shape',
  label: 'the shape\'s whole name, case ignored, with * for any run of characters and ? for one: "*production*"',
  in: 'the zone the shape stands in, by its name; a drawing with no such zone has no such shape',
  connected: 'true for shapes with a connector, false for shapes with none',
  hasSubDiagram: 'true for shapes with a diagram inside, false for shapes with none',
  not: 'a filter again: the shapes it names are left out',
}

/** Why each of the filter's other fields is not for an extension: the end of the sentence that refuses it. */
export const WITHHELD_SHAPE_FIELDS: Readonly<Record<Withheld, string>> = {
  labelMatches: 'use "label" with * (it is read at every change of a drawing).',
  fill: 'what is added is not asked again when a colour changes.',
  locked: 'what is added is not asked again when a shape is locked.',
  state: 'what is added is not asked again when a state changes.',
  among: 'it names shapes of one drawing, and what is added reads every drawing.',
}

/** The bounds of an extension's filter: what is read at every change of every drawing stays small. */
export const EXTENSION_SHAPE_LIMITS = {
  /** `*` and `?` in a label: each `*` is a run of any length, and many of them against one name take very long. */
  wildcards: 3,
  /** Characters of a label. */
  label: 80,
  /** Values of a list in one field. */
  values: 20,
  /** How deep `not` nests. */
  nots: 2,
} as const
