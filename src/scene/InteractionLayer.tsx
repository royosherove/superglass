import { useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { canvasToolsFilmed } from '../store/canvasToolsHidden'
import { useUI } from '../store/uiStore'
import { Handles } from './handles/Handles'
import { attachInteraction } from './interaction/controller'
import { AlignmentGuides } from './interaction/view/AlignmentGuides'
import { ConnectionDots } from './interaction/view/ConnectionDots'
import { ConnectionPreview } from './interaction/view/ConnectionPreview'
import { DropSpot } from './interaction/view/DropSpot'
import { EndHint } from './interaction/view/EndHint'
import { HomeLoopDraft } from './interaction/view/HomeLoopDraft'
import { HomeRings } from './interaction/view/HomeRing'
import { PlacementGhost } from './interaction/view/PlacementGhost'
import { useCameraWatch } from './interaction/view/useCameraWatch'
import { useStageCursor } from './interaction/view/useStageCursor'
import { DropIntoPlate } from './dropInto/DropIntoPlate'
import { CarryPlate } from './layerCarry/CarryPlate'
import { DragCard } from './layerRaise/DragCard'

/**
 * In-scene editor visuals owned by the interaction module (alignment guides, placement ghost, connection dots,
 * connection preview with its drop-target ring, the ring on a connector's end that can be grabbed), plus the
 * selection handles, which belong to the handles module. A capture has none of the editor's visuals, but for
 * the film of a recording that asked for the tools of the canvas: it has the two that draw what the film laid.
 *
 * Mounting this is also what switches pointer interaction on: it connects the interaction controller to the
 * stage element the canvas lives in.
 */
export function InteractionLayer() {
  const canvas = useThree((s) => s.gl.domElement)
  const exporting = useUI((s) => s.exporting)
  const filmed = useUI(canvasToolsFilmed)
  const stage = useMemo(
    () => canvas.closest<HTMLElement>('[data-testid="stage"]') ?? canvas.parentElement,
    [canvas],
  )

  // Declared before the cursor hook: effects run in order, and the cursor needs the stage the controller holds.
  useEffect(() => (stage ? attachInteraction(stage) : undefined), [stage])
  useStageCursor()
  useCameraWatch()

  return (
    <>
      <Handles />
      {/* Editor-only visuals stay out of anything that is being captured. */}
      {!exporting && (
        <>
          <AlignmentGuides />
          <PlacementGhost />
          <DropSpot />
          <ConnectionPreview />
          <HomeLoopDraft />
          <HomeRings />
          <ConnectionDots />
          <EndHint />
          <CarryPlate />
          <DragCard />
          <DropIntoPlate />
        </>
      )}
      {/* The film of a recording that asked for the tools of the canvas shows the ring of the loop that it laid as picked or as lit and the connection dots of the shapes that it laid, and no other of these. */}
      {filmed && (
        <>
          <HomeRings />
          <ConnectionDots />
        </>
      )}
    </>
  )
}
