import type { DescribedRule } from '../../factory/advice/described'

/**
 * The content of an extension of the kind "rule", contract 1, once it is read: a described rule without its
 * code and its short name, which are the extension's id and name (no second field for either).
 */
export type RuleContent = Omit<DescribedRule, 'code' | 'title'>
