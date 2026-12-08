import { GROUP_WORDS } from '../../factory/advice/advice'
import { SAY_PLACES } from '../../factory/advice/described'
import type { RuleContent } from './types'

/**
 * The words of contract 1 of the kind "rule": the lists that the check and every sentence about a rule are made
 * from. How a rule says "which shapes" is the one list of ../shapes/fields.ts.
 */

/** The levels a rule may have. Never 'error': only the engine knows that a drawing will not run. */
export const RULE_LEVELS: readonly RuleContent['level'][] = ['warning', 'hint']

/** The heading of Build's list that a rule of a level stands under: "Worth fixing", "Ideas". */
export function headingOf(level: RuleContent['level']): string {
  return GROUP_WORDS[level]
}

/** The fields of a rule's content, in the order they are read and kept. */
export const RULE_FIELDS: readonly (keyof RuleContent)[] = ['level', 'shapes', 'reaches', 'without', 'say']

/** The places of a rule's sentence as a sentence names them: "{name}, {to}". */
export function placesSaid(): string {
  return SAY_PLACES.map((place) => `{${place}}`).join(', ')
}

export const RULE_LIMITS = {
  /** Characters of a rule's sentence. */
  say: 200,
} as const
