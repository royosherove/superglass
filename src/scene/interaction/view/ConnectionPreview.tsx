import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { nodeTopY } from '../../../model/geometry'
import type { ID, Vec3 } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useShapeOnStage } from '../../../store/shapeOnStage'
import { useUI } from '../../../store/uiStore'
import { EdgeMesh } from '../../edges/EdgeMesh'
import { edgeLayers } from '../../edges/rules'
import { visibleElevations } from '../../stage/bounds'
import { outlineOnStage } from '../footprint'
import { useVisuals } from '../visuals'
import type { PulledConnector } from '../visuals'
import { FatLine } from './FatLine'
import { noRaycast, RENDER_ORDER, unitsPerPixel } from './screen'

/** How far outside a shape's outline a ring round it is drawn, in world units: the ring of a drop and the ring of a home. */
export const RING_GROW = 5
const END_RADIUS_PX = 4
/** The end grows when it sits on the spot of a shape's edge where the connector would attach. */
const END_ON_EDGE_SCALE = 1.5

const point = new THREE.Vector3()

/** The loose end of the line: a small disc that keeps its size on screen and faces the camera. */
function EndDot({ at, color, grow = 1 }: { at: Vec3; color: string; grow?: number }) {
  const mesh = useRef<THREE.Mesh>(null)
  useFrame(({ camera, size }) => {
    const m = mesh.current
    if (!m) return
    m.quaternion.copy(camera.quaternion)
    m.scale.setScalar(grow * unitsPerPixel(camera, size.height, point.set(at.x, at.y, at.z)))
  })
  return (
    // The position is a prop, not set in the frame callback: a changed prop is what asks the canvas for a frame.
    <mesh ref={mesh} position={[at.x, at.y, at.z]} raycast={noRaycast} renderOrder={RENDER_ORDER.preview + 1}>
      <circleGeometry args={[END_RADIUS_PX, 20]} />
      <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
    </mesh>
  )
}

/** A ring around the shape the connection will land on, following its real outline at the height of its top. */
export function DropTarget({ nodeId, color }: { nodeId: ID; color: string }) {
  const node = useShapeOnStage(nodeId)
  const y = useDoc((s) => (s.doc.nodes[nodeId] ? nodeTopY(s.doc, s.doc.nodes[nodeId]) : 0))
  // The shape's own outline (for artwork, the outline around the picture), drawn a little larger.
  const points = useMemo(() => (node ? outlineOnStage(node, y, RING_GROW) : []), [node, y])
  if (!node) return null
  return <FatLine points={points} closed color={color} width={3} renderOrder={RENDER_ORDER.preview} />
}

/**
 * A connector that is being pulled out of a dot, drawn as the connector it will be: the stage's own drawing of
 * a connector (line, arrowheads, dash, width), in the connector's own colour, with nothing to point at.
 */
function Pulled({ edge, route }: PulledConnector) {
  const doc = useDoc((s) => s.doc)
  const flat = useUI((s) => s.viewMode === '2d')
  const factory = useUI((s) => s.appMode === 'factory')
  const layers = edgeLayers(doc, edge)
  if (!layers) return null
  return (
    <EdgeMesh
      edge={edge}
      route={route}
      background={backgroundOf(doc)}
      sheets={visibleElevations(doc)}
      sourceLayerId={layers.source}
      targetLayerId={layers.target}
      flat={flat}
      interactive={false}
      plain
      factory={factory}
      order={Object.keys(doc.edges).length}
    />
  )
}

/**
 * What is drawn while a connection is being pulled out of a shape: from a dot the connector as it will be
 * (`Pulled`), else a plain line; the loose end under the pointer, and the highlight on the shape it would reach.
 */
export function ConnectionPreview() {
  const connection = useVisuals((s) => s.connection)
  const pulled = useVisuals((s) => s.pulled)
  const background = useDoc((s) => backgroundOf(s.doc))
  const points = useMemo(
    () =>
      connection
        ? [connection.from.x, connection.from.y, connection.from.z, connection.to.x, connection.to.y, connection.to.z]
        : [],
    [connection],
  )
  if (!connection) return null
  const color = selectionColor(background)
  // The loose end stands on the end of the line that is drawn: the connector's own, where it is drawn as it will be.
  const end = pulled ? pulled.route.points[pulled.route.points.length - 1] : connection.to
  return (
    <>
      {pulled ? <Pulled edge={pulled.edge} route={pulled.route} /> : <FatLine points={points} color={color} width={2} renderOrder={RENDER_ORDER.preview} />}
      <EndDot at={end} color={color} grow={connection.onEdge ? END_ON_EDGE_SCALE : 1} />
      {/* Over the middle of a shape the whole shape lights up: the connector attaches wherever suits it best. */}
      {connection.targetId && !connection.onEdge && <DropTarget nodeId={connection.targetId} color={color} />}
    </>
  )
}
