import { SHIPPED_RULE_TITLES } from '../../factory/advice/shipped'
import type { KindRow, KindWork } from '../kinds'
import type { RuleContent } from './types'

/**
 * The kind "rule": a rule of a drawing, which Build's list "To fix" runs beside the six rules the app ships.
 * `src/extend/builtInKinds.ts` registers the kind from two names of this file and nothing else of it:
 *
 *   `ruleKind`: the row. Small, and in the first download: it names the six rules the app ships from the leaf
 *               that says them (src/factory/advice/shipped.ts) and loads its examples (./examples) and its
 *               contract's text (./contract) only when one is asked for.
 *   `ruleWork`: what loads the work (./work.ts: the check and the sentence for the card). The filter's reader
 *               and the reader of a described rule come with the first rule, never with the app's start.
 *
 * The contract of a rule's content, number 1 (./check.ts holds every word of it):
 *
 *     "content": {
 *       "level": "warning",
 *       "shapes": { "does": "agent", "not": { "family": "Agent processes" } },
 *       "reaches": { "concept": ["production", "deploy", "release"] },
 *       "without": { "concept": "approval-gate" },
 *       "say": "{name} can write to {to} with no gate before it." }
 *
 * A rule flags every shape that takes part in a run and that `shapes` names; with `reaches`, only those from
 * which a way leads to a shape it names (along hand-offs, the last step a hand-off or a call); with `without`,
 * only where such a way passes no shape it names. The rule's short name is the extension's name and its code
 * the extension's id.
 */
export const ruleKind: KindRow = {
  id: 'rule',
  name: 'Rule',
  plural: 'Rules',
  contract: 1,
  about: 'A check of your own: each shape that breaks it is marked on the drawing and listed in Build under “To fix”.',
  ask: 'flag every ... that ...',
  keeps: 10,
  builtIn: () => Object.entries(SHIPPED_RULE_TITLES).map(([id, name]) => ({ id, name })),
  examples: () => import('./examples').then((module) => module.ruleExamples()),
  contractText: () => import('./contract').then((module) => module.ruleContractText()),
}

/** Loads the work of the kind: its check and its sentence. */
export function ruleWork(): Promise<KindWork<RuleContent>> {
  return import('./work').then((module) => module.ruleWork)
}
