import type { KindWork } from '../kinds'
import { checkRuleContent } from './check'
import { says } from './text'
import type { RuleContent } from './types'

/**
 * The work of the kind "rule": its check and its sentence for the card that asks. Loaded with the first use of
 * the kind (`ruleWork` of ./kind.ts), never with the app's start: the check brings the filter's reader and the
 * catalogue's lists. Pure: the tab, the server and the command line run the same.
 */
export const ruleWork: KindWork<RuleContent> = {
  check: checkRuleContent,
  says,
}
