import { useMemo } from 'react'
import { namerOf, pairOf, sayFilling, sayPair } from '../../../factory/lucks'
import { useLucks } from '../../../factory/lucks/live'
import { useDoc } from '../../../store/docStore'
import { useGraphAsDrawn } from '../../lineCard/graphAsDrawn'
import './lucks.css'

/**
 * A what-if beside "No what-if" over the same forty runs (the owner's feature "lucks"), one sentence after the
 * count's own in the unfolded card: "With no what-if it keeps up on 37 of 40 runs." · "Shorter lead time than
 * with no what-if on all 40 runs." A luck against itself, one named number, never "better". While the forty
 * with no what-if are worked out its place says how far they are, so that the card shows that more is coming.
 * `LucksLine` draws it only while a what-if is on the stage and its own count is in.
 */
export function LucksPair() {
  // A shape's name is read where it is said: a rename shows at once.
  useDoc((s) => s.doc)
  const graph = useGraphAsDrawn()
  const tally = useLucks((s) => s.tally)
  const without = useLucks((s) => s.without)
  const withoutDone = useLucks((s) => s.withoutDone)
  const of = useLucks((s) => s.of)
  const pair = useMemo(() => (tally && without ? pairOf(tally, without) : null), [tally, without])
  if (!tally || tally.same || tally.of === 0) return null
  if (!without) {
    return (
      <p className="lucks-pair lucks-pair--filling" data-part="lucks-pair" data-lucks="filling" aria-hidden="true">
        With no what-if: {sayFilling(withoutDone, of)}
      </p>
    )
  }
  const said = pair === null ? null : sayPair(pair, without, namerOf(graph))
  if (said === null) return null
  return (
    <p className="lucks-pair" data-part="lucks-pair" data-lucks="in" data-row={pair?.row}>
      {said}
    </p>
  )
}
