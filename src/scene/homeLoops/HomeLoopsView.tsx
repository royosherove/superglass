import { useState } from 'react'
import { layoutHomeLoops } from '../../geometry/homeLoopLayout'
import { useDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { DEPTH_SLOTS } from '../edges/EdgeMesh'
import { HomeLoopSheaf } from './HomeLoopSheaf'
import { createHomeLoopSheaves, loopsToDraw } from './sheaves'

/**
 * The loops of the open diagram in the flat view: each an ellipse from its home to its end on the plane of its
 * home's layer, under the shapes (see geometry/homeLoopLayout.ts for where it lies and drawn.ts for its line). A
 * loop is drawn while both its shapes are shown, and takes no room among the others while it is not. The 3D view
 * draws none.
 *
 * However many they are, the loops are drawn by a few meshes (sheaves.ts). They are laid out whenever the document
 * changes; a loop that lies as it lay is not worked out or written again.
 */
export function HomeLoopsView() {
  const flat = useUI((s) => s.viewMode === '2d')
  return flat ? <FlatHomeLoops /> : null
}

function FlatHomeLoops() {
  const doc = useDoc((s) => s.doc)
  const shown = useShapesShown()
  const [drawn] = useState(createHomeLoopSheaves)
  // The one writer of the arrays: taking the same loops a second time writes nothing.
  drawn.take(loopsToDraw(doc, layoutHomeLoops(doc, { shown }), DEPTH_SLOTS))
  return (
    // Where each drawn loop stands hangs on the group, for whoever asks the scene what it draws.
    <group name="home-loops" userData={{ homeLoopsDrawn: drawn.standing }}>
      {[...drawn.sheaves.values()].map((sheaf) => (
        <HomeLoopSheaf key={sheaf.key} sheaf={sheaf} points={sheaf.points} written={sheaf.written} tinted={sheaf.tinted} />
      ))}
    </group>
  )
}
