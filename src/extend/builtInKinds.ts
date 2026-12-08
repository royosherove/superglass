import { kindOf, registerKind } from './kinds'
import { iconsKind, iconsWork } from './icons/kind'
import { ruleKind, ruleWork } from './rule/kind'
import { viewKind, viewWork } from './view/kind'

/**
 * The kinds this build reads, registered once in each process (the tab's start, the server's, the command
 * line's). One line a kind, added by the kind's own seat at its own cut: until a kind's line is here no word of
 * the app offers it. Each line names a small row and what loads the work: nothing that reads a member's content
 * is imported here.
 */
export function registerBuiltInKinds(): void {
  if (!kindOf(viewKind.id)) registerKind(viewKind, viewWork)
  if (!kindOf(iconsKind.id)) registerKind(iconsKind, iconsWork)
  if (!kindOf(ruleKind.id)) registerKind(ruleKind, ruleWork)
}
