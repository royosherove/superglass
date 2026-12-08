import type { ID } from '../../model/types'
import { factsNow } from './facts'
import { whatIsFor } from './when'

/**
 * The connector whose card the pointer has asked for at this moment, where that card shows its two ends (AI
 * factory: each tile says where its end leads, "Goes in at PR event"); null where no such card comes. The card's
 * own one question (`whatIsFor`), so that who asks follows every rule of when a card comes: the stage asks
 * before it says the same words of an end itself, in the canvas's own tooltip (src/scene/inside/EndMarks.tsx).
 */
export function lineCardWanted(): ID | null {
  const facts = factsNow()
  const at = facts.factory ? whatIsFor(facts) : null
  return at !== null && 'connector' in at ? at.connector : null
}
