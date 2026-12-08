import { landingRuleNow } from './commands'

/** Where an opening lands, said where a person with one tab reads it: at the foot of a dialog that opens diagrams. */
export function LandingRule() {
  return <p className="doc-tabs-rule">{landingRuleNow()}</p>
}
