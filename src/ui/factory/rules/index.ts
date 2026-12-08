import type { Extension } from '../../../extend/format'
import { ruleOf, take as takeRule } from '../../../extend/rule/take'
import { foundSaid } from '../../../extend/rule/text'
import type { Taken } from '../../../extend/taking'
import { whatItSees } from '../../../factory/advice/described'
import { readFactory } from '../../../factory/engine'
import { useDoc } from '../../../store/docStore'
import { sayOnArrival } from '../arrival'

/**
 * The tab's part of the kind "rule", loaded with the first rule that is taken in (`lazyTaker` in
 * src/extend/start.ts): the taker, which is the pure one a server runs too, and one line that tells the person
 * what the rule found in the open drawing, in whatever view they are.
 */
export function take(extension: Extension): Taken {
  return sayOnArrival(takeRule(extension), () => {
    const rule = ruleOf(extension)
    const { doc } = useDoc.getState()
    return foundSaid(rule, whatItSees(rule, doc, readFactory(doc)))
  })
}
