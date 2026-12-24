import { IMPORT_LIMITS } from '../limits'

/** The first line of every definition file that the app saves: the form that it is written in. */
export const FIRST_LINE = 'definition: 1'

/** What the name of a saved definition file ends in. */
export const ENDING = '.definition.yaml'

/** The types that a system gives a YAML file: the registered one and the three that came before it. */
export const YAML_TYPES: readonly string[] = ['application/yaml', 'application/x-yaml', 'text/yaml', 'text/x-yaml']

/**
 * The bytes of a definition file: the most letters that the app writes into one, at three bytes a letter, fit.
 * Every other bound of such a file is the reader's (`READ_BOUNDS` of src/definition/definitionText.ts).
 */
export const DEFINITION_BOUNDS = { fileBytes: 6 * IMPORT_LIMITS.megabyte } as const
