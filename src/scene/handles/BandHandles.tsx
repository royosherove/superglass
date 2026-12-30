import { useEffect } from 'react'
import type { ID } from '../../model/types'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { BAND_BOW, acrossFlowCursor, bandBowByDoubleClick, bandDotInSight, bandDotLook, bandDotStageNow, bandPlateSays, bandWithDot, noteBandDotInSight, startBandBowDrag, useBandBowInHand, useBandDotInSight, watchBandDotInHand } from './bandBow'
import { Grip } from './Grip'
import { draggedHandle, letGoOfBandDot, useHandleState } from './handleStore'
import { Readout } from './Readout'

export interface BandHandlesProps {
  edgeId: ID
}

/**
 * The dot at the middle of a picked band of a Sankey, beside its two end handles: pull it across the flow and
 * the band bends, as far as it keeps its width (bandBow.ts). It is the faint dot of a connector on a band that
 * is drawn straight and the solid dot of a bend point on a bent one; a plate beside it says the bend while it
 * is pulled and, on a bent band under a pointer at rest, what two clicks do. Let go after a pull the dot is in
 * hand until the band wears none that is seen: its plate then says the bend and what the keys do.
 *
 * A connector that is no band has none, neither has a band that takes no bend, and none stands before a room:
 * `bandWithDot` says where it is drawn, for the status line too. None stands while another handle is dragged,
 * and it gives way where the camera does not show it (`bandDotInSight`): each frame notes whether it does, for
 * the status line.
 */
export function BandHandles({ edgeId }: BandHandlesProps) {
  const doc = useDocApart()
  const free = useHandleState((s) => [null, BAND_BOW].includes(draggedHandle(s)))
  const restsOn = useHandleState((s) => s.pressed === null && s.hovered === BAND_BOW)
  const inHand = useBandBowInHand((s) => (s.said?.edgeId === edgeId ? s.said : null))
  const letGoInHand = useHandleState((s) => s.bandDotInHand === edgeId)
  const seen = useBandDotInSight((s) => s.seen)

  // What else decides the dot comes with the handles of the pick (Handles.tsx follows it).
  useUI((s) => s.presenting)

  const band = free ? bandWithDot(doc, edgeId, bandDotStageNow()) : null
  // What was noted of this dot is not said of the next one.
  useEffect(() => () => useBandDotInSight.setState({ seen: true }), [])
  useEffect(() => watchBandDotInHand(edgeId), [edgeId])
  const dotStands = band !== null && seen
  // The keys are of a dot that a person sees.
  useEffect(() => {
    if (!dotStands) letGoOfBandDot()
  }, [dotStands])
  if (!band) return null
  const { at, drawn } = band
  const says = bandPlateSays(inHand, restsOn, drawn, letGoInHand)

  return (
    <>
      <Grip
        id={BAND_BOW}
        at={at}
        shape="circle"
        {...bandDotLook(drawn)}
        cursor={() => acrossFlowCursor(at)}
        usable={(view) => noteBandDotInSight(inHand !== null || bandDotInSight(doc, band, view))}
        onPress={(e) => startBandBowDrag(e, edgeId, at)}
        onDoubleClick={(e) => bandBowByDoubleClick(e, edgeId)}
      />
      {says !== null && <Readout at={at} text={says} />}
    </>
  )
}
