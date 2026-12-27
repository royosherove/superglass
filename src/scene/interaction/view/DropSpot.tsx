import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { layerElevation } from '../../../model/layers'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { DROP_SPOT, useDropSpot } from '../../overlay/dropSpot'
import { FatLine } from './FatLine'
import { noRaycast, RENDER_ORDER } from './screen'

const HALF = { width: DROP_SPOT.width / 2, depth: DROP_SPOT.depth / 2 }
/** The square's outline round its middle, lying on its layer, as flat x, y, z triples. */
const OUTLINE = [-HALF.width, 0, -HALF.depth, HALF.width, 0, -HALF.depth, HALF.width, 0, HALF.depth, -HALF.width, 0, HALF.depth]
/** How far each arm of the cross at the square's middle reaches, in world units. */
const ARM = 10
const ACROSS = [-ARM, 0, 0, ARM, 0, 0]
const ALONG = [0, 0, -ARM, 0, 0, ARM]
/** How strongly the square is tinted inside its outline: enough to find it from afar, and what stands under it still reads. */
const TINT = 0.16

/**
 * The square that shows where files held over the stage will stand: on the active layer, under the pointer, with
 * a small cross at the point the middle of a shape lands on. It is a tint and lines, drawn over the drawing: no
 * shape, since what a file holds is not known before it is let go, and nothing a pointer can take.
 */
export function DropSpot() {
  const at = useDropSpot((s) => s.at)
  const layerId = useUI((s) => s.activeLayerId)
  const elevation = useDoc((s) => layerElevation(s.doc, layerId))
  const color = useDoc((s) => selectionColor(backgroundOf(s.doc)))
  if (!at) return null
  return (
    <group name="drop-spot" position={[at.x, elevation, at.z]}>
      <mesh rotation-x={-Math.PI / 2} raycast={noRaycast} renderOrder={RENDER_ORDER.ghost}>
        <planeGeometry args={[DROP_SPOT.width, DROP_SPOT.depth]} />
        <meshBasicMaterial color={color} transparent opacity={TINT} depthTest={false} depthWrite={false} />
      </mesh>
      <FatLine points={OUTLINE} closed color={color} width={2} renderOrder={RENDER_ORDER.ghost + 1} />
      <FatLine points={ACROSS} color={color} width={1.5} renderOrder={RENDER_ORDER.ghost + 1} />
      <FatLine points={ALONG} color={color} width={1.5} renderOrder={RENDER_ORDER.ghost + 1} />
    </group>
  )
}
