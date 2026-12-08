import { useEffect, useMemo, useState } from 'react'
import { boundMap } from '../../../aws'
import { chipAt, FRAME_YOUNG_MS } from '../../../aws/live/chip'
import { useAwsLive } from '../../../aws/live/store'
import { CHIP_HELP, chipWith, noShapeWords, ZOOM_IN } from '../../../aws/live/words'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { Tooltip } from '../../kit'
import './awsBar.css'

/**
 * The chip of the connection to AWS, in the status bar (docs/live-aws.md, "Routing"): a recorded request, the
 * account by its last four digits with how far behind the drawing is, that the connection stopped and when, or,
 * on a drawing with a bound shape, that nothing is connected. In Basic it shows only once something has come
 * from AWS: a drawing that merely holds a binding looks there as it always did. WHILE THE MARKS OF A PLAY STAND it
 * says beside that, once, which hops had no shape on the drawing and that the plates are too small for a room.
 */
export function AwsChip() {
  const source = useAwsLive((s) => s.source)
  const held = useAwsLive((s) => s.held)
  const marked = useAwsLive((s) => s.plates.length + s.rings.length + s.undrawn.length > 0)
  const noShape = useAwsLive((s) => s.noShape)
  const small = useAwsLive((s) => s.small)
  const doc = useDoc((s) => s.doc)
  const factory = useUI((s) => s.appMode === 'factory')
  const bound = useMemo(() => boundMap(doc).labels.size > 0, [doc])
  const now = useNowAfter(source === null ? null : source.at + FRAME_YOUNG_MS)
  const chip = chipAt(source, held, bound && factory, now)
  if (chip === null) return null
  return (
    <Tooltip content={CHIP_HELP}>
      <span className="chrome-status__fact aws-chip" data-state={chip.state} data-testid="aws-chip">
        {chipWith(chip.words, marked ? [noShapeWords(noShape), small ? ZOOM_IN : null] : [])}
      </span>
    </Tooltip>
  )
}

/** The moment, brought up to date once `until` has passed: a connection stops by the clock and by no event. */
function useNowAfter(until: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until === null) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 16)
    return () => clearTimeout(timer)
  }, [until])
  // Until the timer comes an older moment answers the same: a frame that came after it is young.
  return now
}
