import { useLayoutEffect } from 'react'
import { useRun } from '../../../factory'
import { saySample, sayStanding } from '../../../factory/lucks'
import { wantLucks } from '../../../factory/lucks/live'
import { LuckChooser } from './LuckChooser'
import { useTallyToChoose } from './show'
import { tabInSight, useTabInSight } from './tabSight'
import './lucks.css'

export interface LuckStandingProps {
  /**
   * Where it stands: under the unfolded card's last line ("A model, not a forecast. Run 1"), or in the foot of
   * the Simulate tab under the same sentence, where it also says that forty runs are a sample.
   */
  where?: 'card' | 'tab'
}

/**
 * How the luck on the stage stands among the forty (the owner's feature "lucks"): "Run 1: better than 30 of
 * the 40 runs, by how long the run takes (3.3 days).", then a button "Choose a run" that opens the chooser.
 * Nothing while no count is in, and where every luck gives the same run: the card and the tab are then as they
 * were.
 */
export function LuckStanding({ where = 'card' }: LuckStandingProps) {
  // The tab may be open where the card shows no count (its short form with a what-if on the stage): the standing
  // asks for one, while the tab is in sight. Under another tab of the side panel it shows none and asks for none.
  const asks = useTabInSight() && where === 'tab'
  useLayoutEffect(() => (asks ? wantLucks(tabInSight) : undefined), [asks])
  const tally = useTallyToChoose()
  const stage = useRun((s) => s.run?.seed ?? null)
  if (tally === null || stage === null) return null
  return (
    <div className="lucks-standing" data-part="lucks-standing" data-where={where}>
      <p className="lucks-standing-say">{sayStanding(tally, stage)}</p>
      <LuckChooser label="Choose a run" look="button" />
      {where === 'tab' && <p className="lucks-sample">{saySample()}</p>}
    </div>
  )
}
