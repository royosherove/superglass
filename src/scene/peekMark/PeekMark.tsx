import { Line } from '@react-three/drei'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { nodeFootprint } from '../../geometry/outline'
import { backgroundOf } from '../../model/backgroundOf'
import { selectionColor } from '../../model/colors'
import type { Color, ID, NodeItem } from '../../model/types'
import { onPeeked, peekedNow } from '../../peek/peeked'
import type { Peeked } from '../../peek/peeked'
import { useDoc } from '../../store/docStore'
import { isEdgeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { bridge, invalidate } from '../bridge'
import { stageIsAReaders } from '../readersStage'
import { stageFrame } from '../factory/frame'
import { useDrawnRoutes } from '../handles/carried'
import { NAME_ORDER } from '../names/nameRules'
import { noRaycast, ORDER } from '../nodes/constants'
import { createRing, disposeRing, litBand } from '../nodes/ring'
import type { RingMesh } from '../nodes/ring'
import { litRoutes } from './litRoute'

/**
 * THE MARK OF THE SHAPE THE SMALL MAP POINTS AT. The shape is lit strongly in the diagram, so that a person
 * sees where it is: a band round the shape, as wide as the band of a shape lit
 * while someone presents and never under 4 px of the screen, and its connectors lit (./litRoute.ts). In the
 * colour of what is in hand, over everything of the drawing, flat and in 3D. It takes no pointer and is in no
 * picture's document: it is there while the pointer asks and gone when it stops.
 */

/** The name of the band's mesh on the stage. */
export const PEEK_BAND_NAME = 'peek-band'

/** The name of every lit connector's line on the stage. */
export const PEEK_LINE_NAME = 'peek-line'

/**
 * The band is drawn over the shapes and UNDER the readable names: far out the name is how a person tells which
 * shape is ringed, and the band's lower arc lies where that name is written. The lit lines go over the
 * selection's outline, so that they are never under another mark of the stage.
 */
const BAND_ORDER = NAME_ORDER - 1
const LINE_ORDER = ORDER.outline + 1

/** A band round the footprint of `node`, drawn over everything; null for a shape with no outline. */
function bandRound(node: NodeItem, color: Color): RingMesh | null {
  const band = createRing(nodeFootprint(node), color, 1, litBand(stageFrame.width))
  if (!band) return null
  band.name = PEEK_BAND_NAME
  band.renderOrder = BAND_ORDER
  band.material.depthTest = false
  return band
}

/** The band, put into the shape's own group so that it stands and turns with the shape. */
function Band({ shape }: { shape: ID }) {
  const node = useDoc((s) => s.doc.nodes[shape])
  const color = useDoc((s) => selectionColor(backgroundOf(s.doc)))
  useEffect(() => {
    const group = node && bridge.root?.scene.getObjectByName(`node:${node.id}`)
    const band = group && bandRound(node, color)
    if (!group || !band) return
    group.add(band)
    invalidate()
    return () => {
      group.remove(band)
      disposeRing(band)
      invalidate()
    }
  }, [node, color])
  return null
}

/** The connectors of the shape pointed at, each over its drawn route. */
function Lines({ peeked }: { peeked: Peeked }) {
  const doc = useDoc((s) => s.doc)
  const routes = useDrawnRoutes(doc)
  const lit = useMemo(() => litRoutes(doc.edges, routes, peeked, isEdgeShown), [doc.edges, routes, peeked])
  const color = selectionColor(backgroundOf(doc))
  return lit.map(({ id, look, points }) => (
    <Line
      key={id}
      name={PEEK_LINE_NAME}
      points={points.map((point) => [point.x, point.y, point.z] as [number, number, number])}
      color={color}
      lineWidth={look.px}
      opacity={look.strength}
      transparent
      depthTest={false}
      depthWrite={false}
      toneMapped={false}
      renderOrder={LINE_ORDER}
      raycast={noRaycast}
    />
  ))
}

/** What the small map points at, drawn on the stage; nothing while it points at nothing. Where a map is: under AI factory, and on the stage of a reader, whose card has one. */
export function PeekMark() {
  const peeked = useSyncExternalStore(onPeeked, peekedNow)
  const factory = useUI((s) => s.appMode === 'factory')
  if (!peeked || !(factory || stageIsAReaders())) return null
  return (
    <>
      <Lines peeked={peeked} />
      <Band shape={peeked.shape} />
    </>
  )
}
