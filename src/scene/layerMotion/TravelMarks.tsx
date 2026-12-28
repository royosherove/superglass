import { Line } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Fragment, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { ComponentRef } from 'react'
import type { Group } from 'three'
import { backgroundOf } from '../../model/backgroundOf'
import { inkFor } from '../../model/colors'
import { nodeBaseY } from '../../model/geometry'
import { layerById } from '../../model/layers'
import type { ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useNodeShown } from '../../store/selectors'
import { ORDER, ringAt, uprightOf, WIDTH } from '../layerCarry/plates'
import { noRaycast } from '../stage/sheets/noRaycast'
import { sheetColors } from '../stage/sheets/palette'
import { stageView } from '../stage/viewState'
import { layersToGo, nodeRise, onLayerMotion, placeLeft, travelsNow } from './motion'
import { MOST_MARKED, RING, ringCorners, ringOut, ringSegments } from './ring'

/**
 * What marks a shape on its way to another layer (./motion.ts keeps which shapes are).
 *
 * IN THE FLAT VIEW the layers lie on one another and a shape that changes its layer does not move on the page:
 * there a ring in the colour of the layer it lands on stands round the shape and closes onto it over the last
 * layer of its way (./ring.ts says where it stands). Which shape, and by its colour which layer.
 *
 * IN 3D the shape is seen on its way, and what a room may have missed is where it came from: there the shape's
 * outline stays at the place it left, with an upright line from there to where it lands, in the look of the
 * carry's outline and upright line (../layerCarry). Both fade as the shape nears its landing place. The upright
 * line is as wide as the flat view's ring (`RING.width`, ./ring.ts), on the page at every zoom: the carry's is
 * held by a hand that looks at it, and this one is read by a room that did not know a shape would move.
 *
 * Each look is drawn by its share of the view (stage/viewState.ts). The marks are the editor's own: no pointer
 * finds them, and they are in no picture and no clip (a capture ends every travel before it draws, and a mark
 * whose shape is no longer on its way draws nothing in that frame, mounted or not). Nothing here is animated by
 * React: React mounts the marks when a travel begins, so that they are whole in the first frame, and each mark
 * places itself in its frame callback.
 */

type MarkLine = ComponentRef<typeof Line>

/** What every mark's line shares: drawn over the diagram whatever stands before it, and let through by the pointer. */
const OVER_THE_DIAGRAM = { transparent: true, depthTest: false, depthWrite: false, raycast: noRaycast, renderOrder: ORDER.outline } as const

/** The ring's four segments before its first frame places them: a line needs points to be made from. */
const UNPLACED: [number, number, number][] = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 0, 1],
  [0, 0, 1],
  [0, 0, 0],
]

/** The shape a mark is for and the height its base lands at: null for a shape that is gone or that the stage does not draw. */
function useLanding(id: ID): { node: NodeItem; height: number } | null {
  const node = useDoc((s) => s.doc.nodes[id])
  const shown = useNodeShown(id)
  const height = useDoc((s) => (s.doc.nodes[id] ? nodeBaseY(s.doc, s.doc.nodes[id]) : 0))
  return node && shown ? { node, height } : null
}

function Ring({ id }: { id: ID }) {
  const landing = useLanding(id)
  // The colour of the layer the shape lands on, as that layer's sheet wears it in hand.
  const colour = useDoc((s) => {
    const layer = layerById(s.doc, s.doc.nodes[id]?.layerId ?? '')
    return layer ? sheetColors(backgroundOf(s.doc), layer.color, true, false).border : null
  })
  const line = useRef<MarkLine>(null)

  /** Puts the ring where this moment has it, or takes it out of the picture. */
  const place = (): void => {
    const ring = line.current
    if (!ring || !landing) return
    const toGo = layersToGo(id)
    ring.visible = toGo !== 0 && stageView.flat > 0
    if (!ring.visible) return
    const ends = ring.geometry.getAttribute('instanceStart')
    ends.array.set(ringSegments(ringCorners(landing.node, ringOut(toGo, stageView.scale)), landing.height))
    // The two ends of every segment share one buffer: flagging either uploads both.
    ends.needsUpdate = true
    ring.material.opacity = stageView.flat
  }
  useFrame(place)
  // And at once when it is mounted, so that it is never drawn unplaced, whoever draws the next picture of the scene.
  useLayoutEffect(place)

  if (!landing || !colour) return null
  return (
    <Line
      ref={line}
      name="travel-ring"
      points={UNPLACED}
      color={colour}
      lineWidth={RING.width}
      // Its points move without its bounds being worked out again: culling by bounds would hide it.
      frustumCulled={false}
      {...OVER_THE_DIAGRAM}
    />
  )
}

/** The 3D view's mark: the shape's outline at the place it left, and the upright line from there to where it lands. */
function PlaceLeft({ id }: { id: ID }) {
  const landing = useLanding(id)
  // The ink of the stage, as the carry's outline wears it (../layerCarry/CarryPlate.tsx says why).
  const ink = useDoc((s) => inkFor(backgroundOf(s.doc)))
  const marks = useRef<Group>(null)
  const outlineAt = useRef<MarkLine>(null)
  const uprightAt = useRef<MarkLine>(null)
  const node = landing?.node
  // Each as it stands before its frame puts it at its height: the outline lies flat, and the line is one unit tall.
  const outline = useMemo(() => {
    if (!node) return null
    const ring = ringAt(node, 0)
    return [...ring, ring[0]]
  }, [node])
  const upright = useMemo(() => (node ? uprightOf(node, 0, 1) : null), [node])

  /** Puts the two lines where the shape left, as strong as this moment has them, or takes them out of the picture. */
  const place = (): void => {
    const group = marks.current
    const ring = outlineAt.current
    const line = uprightAt.current
    if (!group || !ring || !line || !landing) return
    const from = placeLeft(id)
    const way = from === null ? 0 : landing.height - from
    // The nearer the shape is drawn to its landing place, the fainter the place it left; none where it lands at the height it left.
    const strength = way === 0 ? 0 : Math.min(1, Math.abs(nodeRise(id) / way)) * (1 - stageView.flat)
    group.visible = strength > 0
    if (from === null || !group.visible) return
    ring.position.y = from
    // The line stands on the lower of the two places and is as tall as the way between them, for a shape that
    // goes down too. Stretched the other way round it would be mirrored, and a mirrored line is not painted:
    // three.js takes the strip a wide line is made of for the back of a surface.
    line.position.y = Math.min(from, landing.height)
    line.scale.y = Math.abs(way)
    ring.material.opacity = strength
    line.material.opacity = strength
  }
  useFrame(place)
  // And at once when they are mounted, as the ring is.
  useLayoutEffect(place)

  if (!outline || !upright) return null
  return (
    <group ref={marks}>
      <Line ref={outlineAt} name="travel-outline" points={outline} color={ink} lineWidth={WIDTH.outline} {...OVER_THE_DIAGRAM} />
      <Line ref={uprightAt} name="travel-upright" points={upright} color={ink} lineWidth={RING.width} {...OVER_THE_DIAGRAM} />
    </group>
  )
}

/** The marks of every shape that is on its way to another layer, mounted with the layers' sheets in every view. */
export function TravelMarks() {
  const ids = useSyncExternalStore(onLayerMotion, travelsNow)
  if (ids.length > MOST_MARKED) return null
  return ids.map((id) => (
    <Fragment key={id}>
      <Ring id={id} />
      <PlaceLeft id={id} />
    </Fragment>
  ))
}
