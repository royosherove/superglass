import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { homeLoopsOf } from '../../model/homeLoop'
import { layerElevation } from '../../model/layers'
import { useDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { HomeLoopMesh } from './HomeLoopMesh'

/** Loops take turns in this many depth slots, this many depth-buffer steps apart, as connectors do (edges/EdgeMesh.tsx). */
const DEPTH_SLOTS = 12
const DEPTH_STEP = 2

/**
 * The loops of the open diagram in the flat view: each an ellipse from its home to its end on the plane of its
 * home's layer, under the shapes (see geometry/homeLoopLayout.ts for where it lies and drawn.ts for its line). A
 * loop is drawn while both its shapes are shown, and takes no room among the others while it is not. The 3D view
 * draws none.
 *
 * The loops are laid out whenever the document changes; a loop that lies as it lay is not rendered again
 * (HomeLoopMesh.tsx).
 */
export function HomeLoopsView() {
  const doc = useDoc((s) => s.doc)
  const flat = useUI((s) => s.viewMode === '2d')
  const shown = useShapesShown()
  if (!flat) return null
  const { nodes } = doc
  const laid = layoutHomeLoops(doc, { shown })
  return (
    <group name="home-loops">
      {homeLoopsOf(doc).map((loop, index) => {
        const ring = laid.get(loop.id)
        if (!ring || ring.unseen) return null
        const home = nodes[loop.home]
        return (
          <HomeLoopMesh
            key={loop.id}
            laid={ring}
            home={home}
            end={nodes[loop.end]}
            color={loop.color}
            background={doc.settings.background}
            level={layerElevation(doc, home.layerId)}
            depthBias={-DEPTH_STEP * (1 + (index % DEPTH_SLOTS))}
          />
        )
      })}
    </group>
  )
}
