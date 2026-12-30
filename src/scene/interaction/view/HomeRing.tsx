import { Line } from '@react-three/drei'
import { useMemo } from 'react'
import { nodeTopY } from '../../../model/geometry'
import type { Color, ID } from '../../../model/types'
import { hoverLaidFilmed, loopDrawnLit, loopDrawnPicked } from '../../../store/canvasToolsHidden'
import { useDoc } from '../../../store/docStore'
import { useShapesShown } from '../../../store/selectors'
import { useShapeOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { outlineOnStage } from '../footprint'
import { useVisuals } from '../visuals'
import { RING_GROW } from './ConnectionPreview'
import { HOME_RING, homeRings } from './homeRings'
import { noRaycast, RENDER_ORDER } from './screen'

/** The ring round one home: its outline a little outside it, at the height of its top, closed and dashed. */
function HomeRing({ homeId, color }: { homeId: ID; color: Color }) {
  const node = useShapeOnStage(homeId)
  const y = useDoc((s) => (s.doc.nodes[homeId] ? nodeTopY(s.doc, s.doc.nodes[homeId]) : 0))
  const points = useMemo(() => {
    const flat = node ? outlineOnStage(node, y, RING_GROW) : []
    // The outline comes back to where it began: the dashes run all the way round.
    return Array.from({ length: flat.length / 3 + (flat.length > 0 ? 1 : 0) }, (_, at): [number, number, number] => {
      const first = (at * 3) % flat.length
      return [flat[first], flat[first + 1], flat[first + 2]]
    })
  }, [node, y])
  if (points.length === 0) return null
  return (
    <Line
      name="home-ring"
      points={points}
      color={color}
      lineWidth={HOME_RING.width}
      dashed
      dashSize={HOME_RING.dash}
      gapSize={HOME_RING.gap}
      toneMapped={false}
      depthTest={false}
      depthWrite={false}
      renderOrder={RENDER_ORDER.preview}
      raycast={noRaycast}
    />
  )
}

/**
 * The dashed ring round the shape that a loop starts from, while that loop is picked or is the one that a click
 * would pick where the pointer rests (homeRings.ts says which shapes and in which colour). Where the ring of a
 * drop is solid and in the colour of the selection (`DropTarget`), this one is dashed and in the colour of its
 * loop. It is a mark of the editor, drawn over the diagram: it takes no pointer and hides nothing, and it is in
 * no picture but the film of a recording. There it stands round the home of the loop that the film laid as
 * picked, where it shows the tools of the canvas, and of the one that it laid as lit, where it shows what the
 * pointer did: what a person lights or drags is in no film.
 */
export function HomeRings() {
  const doc = useDoc((s) => s.doc)
  const shown = useShapesShown()
  const picked = useUI(loopDrawnPicked)
  const presenting = useUI((s) => s.presenting)
  const filmed = useUI(hoverLaidFilmed)
  const litByThePerson = useVisuals((s) => s.litHomeLoopId)
  const lit = useUI((s) => loopDrawnLit(s, litByThePerson))
  const dragged = useVisuals((s) => !filmed && s.homeLoopDraft !== null)
  const worn = useMemo(() => homeRings({ doc, shown, picked, lit, presenting, dragged }), [doc, shown, picked, lit, presenting, dragged])
  return worn.map(({ homeLoopId, homeId, color }) => <HomeRing key={homeLoopId} homeId={homeId} color={color} />)
}
