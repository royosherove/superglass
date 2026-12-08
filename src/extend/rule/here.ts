import { hasTaker, registerTaker } from '../taking'
import { ruleKind } from './kind'
import { take } from './take'

/**
 * Rules in a process that has no page (the server's, the command line's on a folder): the pure taker, registered
 * at hand, so that the list such a process answers holds an added rule's rows where the dock shows them.
 *
 * Not lazy, as a tab's taker is: the server's shelf does not wait for what is taken in. Once in a process: a
 * second call does nothing.
 */
export function takeRulesHere(): void {
  if (hasTaker(ruleKind.id)) return
  registerTaker(ruleKind.id, take)
}
