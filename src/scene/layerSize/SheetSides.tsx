import { Line } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { ComponentRef } from 'react'
import * as THREE from 'three'
import type { Rect2 } from '../../model/geometry'
import { layerById } from '../../model/layers'
import type { Color, ID } from '../../model/types'
import { docOnStage } from '../../store/docOnStage'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setHoverCursor } from '../handles/cursor'
import { hotHandle, useHandleState } from '../handles/handleStore'
import { pickNode } from '../interaction/pick'
import { noRaycast } from '../stage/sheets/noRaycast'
import { nameOnRay, tabResponds } from '../stage/sheets/tabHit'
import { stageView } from '../stage/viewState'
import { beginSideDrag, sideHandleId } from './sideDrag'
import { sideGive } from './sideGive'
import { sideMet } from './sideHit'
import { outward, sideAxis, sideEnds, SIDES } from './sides'
import type { Side } from './sides'

/**
 * The sides of the sheet of the layer in hand, in the 3D view: within a few px of one the pointer becomes the
 * two-way arrow that says which way the side moves, the side is drawn wider (`sheet-side`), and a press there
 * drags it (./sideDrag.ts). Nothing of it is drawn while the pointer is elsewhere. A side takes the pointer
 * where a name tab does (stage/sheets/tabHit.ts) and the tool is the one that selects; a name, a shape and
 * whatever else stands nearer to the eye than the side keeps its press. The sides of a locked layer show nothing:
 * no arrow and no wider side, since its sheet is not sized.
 */

/**
 * How many times as wide as the border of its sheet a side is drawn while it is under the pointer or in a hand:
 * wider than the line of light along the border of the sheet in hand, so that it is told from the other three.
 */
const WIDER = 4

interface SideProps {
  layerId: ID
  /** The sheet, on the plane of its layer. */
  rect: Rect2
  side: Side
}

interface SideStripProps extends SideProps {
  /** The layer is locked: the side shows nothing under the pointer, and a press there says why (./sideDrag.ts). */
  locked: boolean
}

/** The part of a side that takes the pointer: a strip along it, as wide on the screen at every zoom. */
function SideStrip({ layerId, rect, side, locked }: SideStripProps) {
  const get = useThree((s) => s.get)
  const id = sideHandleId(layerId, side)
  /** The two-way arrow of the side as the camera saw it at the last ray that met it. */
  const cursor = useRef('ew-resize')
  // The ray test outlives renders: it reads the sheet as it is now through this.
  const latest = useRef(rect)
  useLayoutEffect(() => {
    latest.current = rect
  })

  const raycast = useMemo(() => {
    const from = new THREE.Vector3()
    const to = new THREE.Vector3()
    return function (this: THREE.Object3D, raycaster: THREE.Raycaster, hits: THREE.Intersection[]): void {
      const camera = raycaster.camera
      if (!camera || useUI.getState().tool !== 'select' || !tabResponds(layerId, stageView.flat)) return
      const [a, b] = sideEnds(latest.current, side)
      from.set(a.x, 0, a.z).applyMatrix4(this.matrixWorld)
      to.set(b.x, 0, b.z).applyMatrix4(this.matrixWorld)
      const met = sideMet(raycaster.ray, camera, get().size, from, to, sideAxis(side))
      // A name keeps its press, and so does a shape under the pointer though the side runs in front of it.
      if (!met || nameOnRay(raycaster.ray) !== null || pickNode(docOnStage(useDoc.getState().doc), raycaster.ray, () => true) !== null) return
      cursor.current = met.cursor
      hits.push({ distance: met.distance, point: met.point, object: this })
    }
  }, [get, layerId, side])

  // A side that goes away, or whose layer is locked, while the pointer is on it gets no "pointer out": its hover is cleared here.
  useEffect(
    () => () => {
      if (useHandleState.getState().hovered !== id) return
      useHandleState.setState({ hovered: null })
      setHoverCursor(null)
    },
    [id, locked],
  )

  return (
    <object3D
      raycast={raycast}
      onPointerDown={(e) => void beginSideDrag(e, layerId, side, cursor.current)}
      onPointerOver={(e) => {
        if (locked) return
        e.stopPropagation()
        useHandleState.setState({ hovered: id })
        setHoverCursor(cursor.current)
      }}
      onPointerOut={() => {
        if (useHandleState.getState().hovered !== id) return
        useHandleState.setState({ hovered: null })
        setHoverCursor(null)
      }}
    />
  )
}

interface LitSideProps extends SideProps {
  color: Color
  lineWidth: number
  renderOrder: number
}

/** The side under the pointer or in a hand, drawn wide; while it gives it stands a little inside its stop. */
function LitSide({ layerId, rect, side, color, lineWidth, renderOrder }: LitSideProps) {
  const line = useRef<ComponentRef<typeof Line>>(null)
  const points = useMemo(() => sideEnds(rect, side).map(({ x, z }): [number, number, number] => [x, 0, z]), [rect, side])
  useFrame(() => {
    if (!line.current) return
    const inward = -outward(side) * sideGive(layerId, side)
    line.current.position.set(sideAxis(side) === 'x' ? inward : 0, 0, sideAxis(side) === 'z' ? inward : 0)
    line.current.material.opacity = 1 - stageView.flat
  })
  return <Line ref={line} name="sheet-side" userData={{ side }} points={points} color={color} lineWidth={lineWidth * WIDER} transparent depthWrite={false} raycast={noRaycast} renderOrder={renderOrder} />
}

export interface SheetSidesProps {
  layerId: ID
  /** The sheet, on the plane of its layer. */
  rect: Rect2
  /** The colour and the width of the border of the sheet. */
  color: Color
  lineWidth: number
  renderOrder: number
}

/** The four sides of the sheet of the layer in hand. */
export function SheetSides({ layerId, rect, color, lineWidth, renderOrder }: SheetSidesProps) {
  const locked = useDoc((s) => layerById(s.doc, layerId)?.locked ?? false)
  const hot = useHandleState(hotHandle)
  const lit = locked ? undefined : SIDES.find((side) => sideHandleId(layerId, side) === hot)
  return (
    <>
      {SIDES.map((side) => (
        <SideStrip key={side} layerId={layerId} rect={rect} side={side} locked={locked} />
      ))}
      {lit && <LitSide layerId={layerId} rect={rect} side={lit} color={color} lineWidth={lineWidth} renderOrder={renderOrder} />}
    </>
  )
}
