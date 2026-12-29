import { namerOf, saySpread } from '../../../factory/lucks'
import type { SpreadRow } from '../../../factory/lucks'
import { useDoc } from '../../../store/docStore'
import { useGraphAsDrawn } from '../../lineCard/graphAsDrawn'
import { useTallyToChoose } from './show'
import './lucks.css'

export interface LucksSpreadProps {
  /** The row of Simulate's card it stands in. A spread is said of Done, Lead time, Cost and Waits most; never of People or Escaped. */
  id: string
  /** The card's short form: no spread there. */
  short: boolean
}

const ROWS: Readonly<Record<string, SpreadRow>> = { done: 'done', leadTime: 'leadTime', cost: 'cost', waitsMost: 'waitsMost' }

/**
 * The spread of one row's number over the forty runs (the owner's feature "lucks"), with its middle: "1.7 to
 * 3.2 days typical across 40 runs; 2.2 days in the middle". One small muted line under the row's detail, in
 * the unfolded card only, and only where it matters (`saySpread`: the two ends read differently and are over a
 * tenth apart). Its root is a `dd`, the last child of the row. Nothing while no count is in.
 */
export function LucksSpread({ id, short }: LucksSpreadProps) {
  // A shape's name is read where it is said ("At Inbox on 28 of 40 runs, …"): a rename shows at once.
  useDoc((s) => s.doc)
  const graph = useGraphAsDrawn()
  const tally = useTallyToChoose()
  const row = Object.hasOwn(ROWS, id) ? ROWS[id] : undefined
  if (short || tally === null || row === undefined) return null
  const said = saySpread(tally, row, namerOf(graph))
  if (said === null) return null
  return (
    <dd className="lucks-spread" data-part="lucks-spread" data-row={row}>
      {said}
    </dd>
  )
}
