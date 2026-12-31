import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { backgroundOf } from '../../../model/backgroundOf'
import { selectionColor } from '../../../model/colors'
import { isNodeEditable } from '../../../model/layers'
import type { ID } from '../../../model/types'
import { canvasToolsFilmed, selectionDrawn, shapeWithDotsFilmed } from '../../../store/canvasToolsHidden'
import { getDoc, useDoc } from '../../../store/docStore'
import { withShapesOnStage } from '../../../store/shapeOnStage'
import { useNodeShown, useShapeInert } from '../../../store/selectors'
import { useUI } from '../../../store/uiStore'
import { nameUnderInFilm } from '../../names/nameInFilm'
import { namesUnderHandles } from '../../names'
import { nameUnderRay } from '../../names/platePress'
import { dotHover, dotPointerDown, loopUnderPointer } from '../controller'
import { DOT_RADIUS_PX, DOT_SIDES } from '../dots'
import type { DotSide } from '../dots'
import { dotsStepAside, useVisuals } from '../visuals'
import { placeDot } from './dotPlacement'
import type { NameUnder } from './dotPlacement'
import { sayHeldBack } from './dotsHeldBack'
import { askDotAtRest, dotOnAnotherShape, DOT_HALO_PX, GRAB_PX } from './dotTake'
import { dotOnText } from './dotText'
import { noRaycast, RENDER_ORDER } from './screen'
import { WallMarks } from './WallMarks'

/** A dot grows when the pointer is on it (it is about to be dragged), and when it has hold of a carried end. */
const HOT_SCALE = 1.4

/**
 * Dots are drawn over everything, so they are picked before everything: a hit is reported far in front of
 * anything a real ray test can return. The numbers follow the convention of the selection handles
 * (handles/HitArea.tsx), which are picked the same way, so that the two sort sensibly against each other when
 * they crowd together around a small shape: a dot ranks with a corner handle (of the two, the one whose centre
 * is nearer to the pointer wins) and ahead of side handles and gizmo arrows, which are longer targets with room
 * to be grabbed elsewhere.
 */
const IN_FRONT = -1e6
const PICK_PRIORITY = 1

interface DotProps {
  nodeId: ID
  side: DotSide
  hot: boolean
  color: string
  halo: string
}

/**
 * Places the group of a dot for a camera, from the drawing as the stage draws it: the dot keeps its size on
 * screen and its distance from the shape however the view is zoomed or turned. Answers whether the dot is held
 * back there, and null where the drawing does not hold its shape.
 *
 * A dot is held back where it would lie on the middle of a connector's text: the text is what is seen there
 * (dotText.ts; the text of one of this shape's own connectors keeps it away from as far as the dot reaches). A
 * dot that only touches a text's plate, or lies on its rim, is drawn as ever. And, `atRest`, where anything
 * drawn of it would be seen on the face of another shape: a press there is that shape's (`dotOnAnotherShape`).
 * `nameUnder`: where the names stand, for a picture that is no picture of the stage alone.
 */
function standFor(g: THREE.Group, nodeId: ID, side: DotSide, camera: THREE.Camera, size: { width: number; height: number }, atRest: boolean, nameUnder?: NameUnder): boolean | null {
  const doc = withShapesOnStage(getDoc())
  const node = doc.nodes[nodeId]
  if (!node) return null
  const scale = placeDot(doc, node, side, camera, size, g.position, nameUnder)
  g.scale.setScalar(scale)
  g.quaternion.copy(camera.quaternion)
  return (
    dotOnText(doc, g.position, (DOT_RADIUS_PX + DOT_HALO_PX) * scale, camera, { nodeId, reach: GRAB_PX * scale }) ||
    (atRest && dotOnAnotherShape(doc, node, g.position, scale, camera))
  )
}

const NOWHERE = new THREE.Vector3()
const sight = new THREE.Ray()

/** Whether the middle of a dot lies on the plate that a name is read on: there the name is what is seen, and what is pressed. */
function onName(centre: THREE.Vector3, camera: THREE.Camera, size: { width: number; height: number }): boolean {
  return nameUnderRay(sight.set(centre, NOWHERE), camera, size) !== null
}

/** Whether the pointer is on such a plate, or rests where a name was pressed: a dot that has come up there leaves the second press of a double click to the name. */
function onNameOrPressed(ray: THREE.Ray, camera: THREE.Camera, size: { width: number; height: number }): boolean {
  return namesUnderHandles().keepsPress(ray, camera) || nameUnderRay(ray, camera, size) !== null
}

/** What is drawn of a dot: its disc on its halo, `grow` times its size. */
function Disc({ grow, color, halo }: { grow: number; color: string; halo: string }) {
  return (
    <>
      <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.dotHalo} scale={grow}>
        <circleGeometry args={[DOT_RADIUS_PX + DOT_HALO_PX, 28]} />
        <meshBasicMaterial color={halo} transparent depthTest={false} depthWrite={false} />
      </mesh>
      <mesh raycast={noRaycast} renderOrder={RENDER_ORDER.dot} scale={grow}>
        <circleGeometry args={[DOT_RADIUS_PX, 28]} />
        <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </>
  )
}

/**
 * A dot in the film of a recording that asked to show the tools of the canvas: at rest, placed for the camera
 * of each picture as that picture is drawn. It takes no pointer and writes nothing.
 */
function FilmedDot({ nodeId, side, color, halo }: Omit<DotProps, 'hot'>) {
  const group = useRef<THREE.Group>(null)
  useFrame(({ camera, size }) => {
    const g = group.current
    const heldBack = g && standFor(g, nodeId, side, camera, size, true, (id) => nameUnderInFilm(id, size))
    if (g && heldBack !== null) g.visible = !heldBack
  })
  return (
    <group ref={group}>
      <Disc grow={1} color={color} halo={halo} />
    </group>
  )
}

function Dot({ nodeId, side, hot, color, halo }: DotProps) {
  const group = useRef<THREE.Group>(null)
  const get = useThree((s) => s.get)
  /** True while the pointer is within reach of this dot: the one it would take hold of. */
  const inReach = useRef(false)
  // On a piece of work of a run, and on an arrow from outside, the dot within the pointer's reach is not drawn
  // (see `ConnectionDots`): a picture is needed as the pointer comes onto one and as it leaves it.
  const aside = useVisuals(dotsStepAside)
  useEffect(() => get().invalidate(), [get, aside])

  // Placed every frame (`standFor`). The dots of a carried end say where it lands and stay on the face of
  // another shape as they are.
  useFrame(({ camera, size }) => {
    const g = group.current
    const atRest = useVisuals.getState().carriedTo === null
    const heldBack = g && standFor(g, nodeId, side, camera, size, atRest)
    if (!g || heldBack === null) return
    const held = heldBack || (atRest && onName(g.position, camera, size) ? 'under a name' : false)
    g.visible = held === false && !(inReach.current && dotsStepAside(useVisuals.getState()))
    // A nearer view brings a dot that is held back: said where the status line reads it (dotsHeldBack.ts).
    sayHeldBack(nodeId, side, held)
  })

  // The dot answers the scene's ray test itself ("is the pointer within reach of my centre?") instead of
  // offering geometry: it is always computed for the camera of that very test, never a frame behind.
  const hitTest = useMemo(() => {
    return function (this: THREE.Object3D, raycaster: THREE.Raycaster, hits: THREE.Intersection[]): void {
      const camera = raycaster.camera
      const doc = withShapesOnStage(getDoc())
      const node = doc.nodes[nodeId]
      if (!camera || !node) return
      const asked = askDotAtRest(doc, node, side, raycaster.ray, { camera, viewport: get().size, grabPx: GRAB_PX, onLoopLine: loopUnderPointer, onName: () => onNameOrPressed(raycaster.ray, camera, get().size) })
      const within = asked !== null
      if (within !== inReach.current) {
        inReach.current = within
        // Only where the dots step aside does being in reach change what is drawn of the dot.
        if (dotsStepAside(useVisuals.getState())) get().invalidate()
      }
      // On a piece of work of a run, on the text of a connector, on the face of another shape and beside its disc
      // on the line of a loop the dot steps aside, at once (`askDotAtRest`): a click on the text of a very short
      // connector is the text's, a click on a neighbour that stands under the dot's reach is the neighbour's, a
      // click on a loop's line picks the loop, and none of them adds a shape.
      if (!asked?.takes) return
      hits.push({
        distance: IN_FRONT + PICK_PRIORITY + (asked.distance / asked.reach) * 0.5,
        point: asked.centre,
        object: this,
      })
    }
  }, [get, nodeId, side])

  // A dot that goes away under the pointer gets no pointer-out of its own.
  useEffect(() => () => dotHover(nodeId, null), [nodeId])
  // Nor does it go on saying that it is held back.
  useEffect(() => () => sayHeldBack(nodeId, side, false), [nodeId, side])

  const grow = hot ? HOT_SCALE : 1
  return (
    <>
      <object3D
        raycast={hitTest}
        onPointerDown={(e) => dotPointerDown(e, nodeId, side)}
        onPointerOver={(e) => {
          // Nothing behind a dot counts as hovered while the pointer is on the dot.
          e.stopPropagation()
          dotHover(nodeId, side)
        }}
        onPointerOut={() => dotHover(nodeId, null)}
      />
      <group ref={group}>
        <Disc grow={grow} color={color} halo={halo} />
      </group>
    </>
  )
}

/** The four dots of a shape that takes connections; `filmed`: those of a film, at rest, with no wall under them. */
function ShapeDots({ nodeId, filmed = false }: { nodeId: ID; filmed?: boolean }) {
  const layerId = useDoc((s) => s.doc.nodes[nodeId]?.layerId)
  // Dots invite a connection, and a shape that is faint or on a layer ghosted by the dive takes none:
  // a selected shape loses its dots the moment it steps back.
  const inert = useShapeInert(nodeId, layerId ?? '')
  const editable = useDoc((s) => {
    const node = s.doc.nodes[nodeId]
    return !!node && isNodeEditable(s.doc, node)
  })
  const background = useDoc((s) => backgroundOf(s.doc))
  // Nor does a shape that "show only" has taken off the stage, selected though it may still be.
  const shown = useNodeShown(nodeId)
  // The dot that stands out: the one that has hold of a carried end, else the one under the pointer.
  const hotSide = useVisuals((s) => {
    if (s.carriedTo) return s.carriedTo.nodeId === nodeId ? s.carriedTo.dot : null
    return s.hotDot?.nodeId === nodeId ? s.hotDot.side : null
  })
  if (!editable || inert || !shown) return null
  const color = selectionColor(background)
  if (filmed) {
    return (
      <>
        {DOT_SIDES.map((side) => (
          <FilmedDot key={side} nodeId={nodeId} side={side} color={color} halo={background} />
        ))}
      </>
    )
  }
  return (
    <>
      {DOT_SIDES.map((side) => (
        <Dot key={side} nodeId={nodeId} side={side} hot={hotSide === side} color={color} halo={background} />
      ))}
      <WallMarks nodeId={nodeId} color={color} halo={background} />
    </>
  )
}

/**
 * The four connection dots of the shape under the pointer and of the only selected shape.
 * Drag one to another shape to connect them, drop it on empty space to choose the shape that goes there, or click
 * it to add a shape like its own right beside the shape. The only editor visual in this module that takes pointer events.
 *
 * While a name is being typed on the stage the dots are offered as ever, round the shape being named too: a
 * press on one ends the typing, the name kept as it stands in its field, and that same press pulls the connector
 * (`dotPointerDown`).
 *
 * While a connector's end is carried (a moved end, a new connector pulled out of a dot) the dots of the shape it
 * has found are up instead, drawn the same way, and the one that has hold of the end is drawn larger
 * (`carriedTo`). They are a sign there, not a control: a press on one starts nothing until the end is let go.
 * And while that end is on a wall of a shape that stands tall, the wall shows its nine places under the dots,
 * the one that will hold the end lit (WallMarks.tsx).
 *
 * While the pointer is on a piece of work of a run the work is what is pointed at. No shape shows dots because
 * the pointer is there (the controller names no host), no dot is hit, and of the selected shape's dots the one
 * within the pointer's reach is not drawn, so that the work is seen and not a dot that would not answer. The
 * selection's other dots stay as they are: work crossing the stage somewhere else is no reason for them to blink.
 * So it is on the line of an arrow that reaches an open diagram from outside, which ends just where a dot of its
 * shape stands: a press there takes the arrow (`dotsStepAside`).
 *
 * And a dot gives way to the text of a connector (dotText.ts): one that would be drawn over the middle of a
 * text is not offered, and over a text's plate a dot is grabbed only on what is drawn of it. A connector so short
 * on the screen that its text stands where a dot does keeps its text to be seen and clicked; an ordinary
 * connector with an ordinary text keeps its shapes' four dots.
 *
 * And to the face of another shape, at rest: where shapes stand so close on the screen that anything drawn of a
 * dot would be seen on the neighbour, that dot is not offered (not drawn, not lit, no press) until a nearer view
 * or a move has the whole of it stand clear. So a dot that is drawn is drawn on no shape's face and is grabbed
 * anywhere on its disc; only its wider reach may lie on the neighbour, and a press there is the neighbour's.
 *
 * A dot that either of those two rules holds back says so (dotsHeldBack.ts): while the pointer rests on its
 * shape the status line tells the person that zooming in brings it.
 *
 * In the film of a recording that asked to show the tools of the canvas the dots stand at rest round the shape
 * that the film laid as selected alone and round the shape that it laid as under the pointer, whatever the
 * person has in hand: no dot is lit or larger, no wall shows its places, none takes the pointer and nothing is
 * written. They give way to a text and to the face of another shape as at work.
 */
export function ConnectionDots() {
  const filmed = useUI(canvasToolsFilmed)
  return filmed ? <DotsOfFilm /> : <DotsAtWork />
}

function DotsOfFilm() {
  const selectedId = useUI((s) => (selectionDrawn(s).nodeIds.length === 1 ? selectionDrawn(s).nodeIds[0] : null))
  const hoveredId = useUI(shapeWithDotsFilmed)
  const ids = [...new Set([hoveredId, selectedId].filter((id): id is ID => id !== null))]
  return (
    <>
      {ids.map((id) => (
        <ShapeDots key={id} nodeId={id} filmed />
      ))}
    </>
  )
}

function DotsAtWork() {
  const hostId = useVisuals((s) => s.dotHostId)
  const carriedId = useVisuals((s) => s.carriedTo?.nodeId ?? null)
  const selectedId = useUI((s) => (s.selection.nodeIds.length === 1 ? s.selection.nodeIds[0] : null))
  const atRest = useUI((s) => s.tool === 'select' && s.gesture === null && s.diagramTransition === null)
  if (!atRest && !carriedId) return null
  const atHandOrSelected = [hostId, selectedId].filter((id): id is ID => id !== null)
  const ids = carriedId ? [carriedId] : [...new Set(atHandOrSelected)]
  return (
    <>
      {ids.map((id) => (
        <ShapeDots key={id} nodeId={id} />
      ))}
    </>
  )
}
