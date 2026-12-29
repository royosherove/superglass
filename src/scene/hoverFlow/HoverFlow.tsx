import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { runIsMoving } from '../../factory/stage'
import { pageFlow } from '../../ui/neighbours/flowPlace'
import { createFlowMesh } from './dotMesh'
import { flowFrames } from './frames'
import { PAGE_READS } from './reads'

/**
 * WHICH WAY THE CONNECTORS OF A SHAPE CARRY, SHOWN ON THE DRAWING. While the card of a shape is up, a row of
 * small dots moves along each of its connectors that carries, from the shape it leaves to the shape it arrives
 * at, in step with the dots in the card. Where less motion is asked, and on a large drawing, one small arrowhead stands still at the
 * middle of each of those connectors instead and points the same way. A band of a Sankey gets neither: its fade says its
 * flow. It judges nothing: which connectors carry is the rule's
 * (src/hoverFlow/rule.ts), for which shape and since when the place of the page says
 * (src/ui/neighbours/flowPlace.ts), and how far the beat has gone its pace (src/hoverFlow/pace.ts). It tells
 * the place whether the run moves, so that the dots here and the marks of the card are gone meanwhile. One
 * mesh (./dotMesh.ts): while no card is up it is not visible, and it asks for no frame while none is up or
 * while arrowheads stand still (./frames.ts). In both interfaces, and in a saved picture only where the film of
 * a recording shows what the pointer did (./reads.ts, src/export/hoverLaid.ts).
 */

export function HoverFlow() {
  const invalidate = useThree((state) => state.invalidate)
  const dots = useMemo(() => createFlowMesh(PAGE_READS), [])
  const frames = useMemo(() => flowFrames(pageFlow, dots), [dots])
  useEffect(
    () => () => {
      frames.end()
      dots.dispose()
    },
    [dots, frames],
  )
  // The stage draws on demand: an answer of the place is given the frame that shows or hides its marks.
  // Heard outside React: the place is told while a card is laid on the page, and nothing here is drawn again for it.
  useEffect(() => frames.listen(invalidate), [frames, invalidate])
  // After the playhead has moved in this frame (RunDriver, priority -2).
  useFrame((state) => {
    if (frames.frame(runIsMoving(), state.camera, state.size.height)) state.invalidate()
  })
  return <primitive object={dots.mesh} />
}
