import { registerRule } from '../../factory/advice'
import { describedRule } from '../../factory/advice/described'
import type { DescribedRule } from '../../factory/advice/described'
import type { Extension } from '../format'
import type { Taken } from '../taking'
import type { RuleContent } from './types'

/**
 * The taker of the kind "rule": puts a described rule in force and answers how to give it back.
 *
 * Pure (no React, no DOM): it runs in the tab and in a process with no page, so that the list a script reads is
 * the list the dock shows. The rule comes in through the one call every rule comes through (`registerRule` of
 * the rulebook), under the extension's id, and whoever shows the list is told by the rulebook.
 *
 * No `change`: a change is give back and take in, in one tick. The content was read by the kind's check at the
 * door (./check.ts); nothing is looked at here.
 */

/** The rule an extension describes: its content, named by the extension's id and name. */
export function ruleOf(extension: Extension): DescribedRule {
  return { ...(extension.content as RuleContent), code: extension.id, title: extension.name }
}

export function take(extension: Extension): Taken {
  return { giveBack: registerRule(describedRule(ruleOf(extension))) }
}
