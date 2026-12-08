import { useLayoutEffect } from 'react'
import { sayMet } from '../../../factory/lucks'
import { useLucks, wantLucks } from '../../../factory/lucks/live'
import { tabInSight, useTabInSight } from './tabSight'
import './lucks.css'

export interface LucksMetProps {
  /** The expectation's place among the scenario's own (`scenario.expects`). */
  index: number
  /** Where it stands: under an expectation in the Simulate tab, or on the card under a finding "Expected: …". */
  where?: 'tab' | 'card'
}

/**
 * Under an expectation in the Simulate tab: on how many of the forty runs it is met ("Met on 38 of 40 runs
 * (not on 19, 32)."), and with a what-if on the stage and its count in, on how many with none ("…; with no
 * what-if on 38."). One small muted line whose root is a `span` that the folder's own CSS makes a block, so
 * that it stands under the row's sentence and clear of the tick. Nothing until a tally is in; while the next
 * count is on its way the last line stands, muted. Nothing where every luck gives the same totals.
 */
export function LucksMet({ index, where = 'tab' }: LucksMetProps) {
  // Before the first paint: what the store held for another scenario is put right before anything of it is drawn.
  // In the tab it asks for a count only while the tab is in sight: under another tab of the side panel it shows none.
  const inSight = useTabInSight()
  const asks = where === 'card' || inSight
  useLayoutEffect(() => (asks ? wantLucks(where === 'card' ? undefined : tabInSight) : undefined), [asks, where])
  const state = useLucks((s) => s.state)
  const tally = useLucks((s) => s.tally)
  const last = useLucks((s) => s.last)
  const without = useLucks((s) => s.without)
  if (state === 'none') return null
  const shown = state === 'in' ? tally : last
  const text = shown ? sayMet(shown, index, state === 'in' ? without : null) : null
  if (text === null) return null
  return (
    <span className="lucks-met" data-part="lucks-met" data-lucks={state} data-where={where}>
      {text}
    </span>
  )
}
