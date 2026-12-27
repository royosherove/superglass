import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type * as THREE from 'three'
import { homeLoopsOf } from '../../model/homeLoop'
import type { ID } from '../../model/types'
import { canvasToolsFilmed, loopDrawnPicked, selectionDrawn } from '../../store/canvasToolsHidden'
import { useDoc } from '../../store/docStore'
import { isLayerInert, isShapeAtHand } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { groupHeldOf, useGroupHeld } from '../../ui/groups/heldNow'
import { clearHandleCursors } from './cursor'
import { BandHandles } from './BandHandles'
import { cancelHandleDrag } from './drag'
import { EdgeHandles } from './EdgeHandles'
import { GroupFrame } from './GroupFrame'
import { SeveralHandles } from './SeveralHandles'
import { homeLoopReacts } from '../interaction/reach'
import { IDLE, useHandleState } from './handleStore'
import { refreshHoverSoon } from './hover'
import { LoopHandles } from './LoopHandles'
import { NodeHandles } from './NodeHandles'
import { resolveHandleTargets } from './targets'

/**
 * Notes the camera's two matrices (where it stands and looks, and its lens) in `seen`, and says whether either
 * differs from what was noted there the time before.
 */
function cameraChanged(camera: THREE.Camera, seen: Float64Array): boolean {
  // Asked before the frame is drawn: the world matrix is otherwise brought up to date only when it is.
  camera.updateMatrixWorld()
  let changed = false
  ;[camera.matrixWorld.elements, camera.projectionMatrix.elements].forEach((matrix, which) => {
    for (let i = 0; i < 16; i++) {
      if (seen[which * 16 + i] === matrix[i]) continue
      seen[which * 16 + i] = matrix[i]
      changed = true
    }
  })
  return changed
}

/**
 * The direct-manipulation handles on the selection, drawn inside the scene:
 *
 *   one shape        a frame with eight resize handles and a rotate knob (the Miro side); in the 3D view also a
 *                    handle for its height, a lift arrow and, with the gizmo on, X / Z arrows and a plane square
 *                    (the 3ds Max side), standing beside the shape, never on it. Artwork has the four corner
 *                    handles only, and they scale it as a whole unless Shift is held
 *   several shapes   in the 3D view with the gizmo on: one gizmo that moves them together
 *   one whole group  one frame with four corner handles that make its shapes larger or smaller together, and what several shapes have
 *   one connector    a handle on each end (drag it along its shape's edge, to the middle of the shape, or onto
 *                    another shape) and on each bend
 *   a band of a Sankey  its two ends and a dot at its middle (drag it across the flow to bend the band: bandBow.ts)
 *   the picked loop  a handle on each of its two ends (drag it onto another shape); in the flat view a square
 *                    outside each arch (drag it for the width)
 *
 * In the film of a recording that asked to show the tools of the canvas they are those of what the film laid as
 * selected, as it wears them at rest: one shape with the handles of its top face, one connector with its ends
 * and bends (no dot of a band), one whole group with its frame and four corners. In a picture of the 3D view one
 * shape also wears the handle of its height, the arrow that lifts and the move arrows beside it, and several
 * shapes, and a whole group beside its frame, wear the move arrows at the middle of the shapes and the one
 * handle of their heights, whatever the switch of the person says; no plate of words stands by any of them.
 * Where it laid nothing that takes them, they are those of the loop that it laid as picked: its
 * two ends, and in the flat view its squares and the dots of its points. They are a picture: none is lit,
 * takes the pointer or sets a cursor, and none reads or writes what a person has in hand (targets.ts,
 * HitArea.tsx, handsDrawn.ts).
 *
 * Handles keep a constant size on screen, are drawn over everything and are picked before everything.
 * Which of them appear is decided in targets.ts; what dragging them does, in nodeDrags.ts, edgeDrags.ts,
 * loopDrags.ts and loopWidth.ts; the drag bookkeeping they share (undo step, camera, Escape) in drag.ts.
 *
 * Handles work in world coordinates, which are the diagram's own only while the stage content stands still.
 * While a shape explodes into its diagram or a diagram collapses back, that content is scaled as one
 * (SceneCanvas), so for as long as `diagramTransition` is set there are no handles and no handle drag.
 */
export function Handles() {
  const doc = useDoc((s) => s.doc)
  const tool = useUI((s) => s.tool)
  const exporting = useUI((s) => s.exporting)
  const diagramTransition = useUI((s) => s.diagramTransition)
  const editing = useUI((s) => s.editing)
  const gesture = useUI((s) => s.gesture)
  const selection = useUI(selectionDrawn)
  const viewMode = useUI((s) => s.viewMode)
  const gizmo = useUI((s) => s.gizmo)
  const ownDrag = useHandleState((s) => s.pressed !== null)
  // In the film of a recording that asked to show the tools of the canvas the selection is what the film laid,
  // and whether it is one whole group is asked of it: the group that the person holds is in no film.
  const filmed = useUI(canvasToolsFilmed)
  const heldByPerson = useGroupHeld()
  const wholeGroup = (filmed ? groupHeldOf(selection) : heldByPerson)?.kind === 'whole'
  // In front of a room the picked loop is drawn as every loop: it has no handles there.
  const pickedLoop = useUI((s) => (s.presenting ? null : s.pickedHomeLoopId))
  // The loop that the film laid as picked for the picture that it draws: the pick of the person is in no film.
  const filmLoop = useUI((s) => (canvasToolsFilmed(s) ? loopDrawnPicked(s) : null))
  /** The loop of this id where the drawing on the stage holds it and it is there for the pointer: only such a loop has handles. */
  const loopAtHand = (id: ID | null): ID | null => (homeLoopsOf(doc).some((one) => one.id === id && homeLoopReacts(doc, one)) ? id : null)
  // `isLayerInert` answers from the layers in focus and the layers the dive has ghosted. Following both lists
  // is what takes the handles away and brings them back as focus moves and as the camera passes through a layer.
  useUI((s) => s.focusLayerIds)
  useUI((s) => s.ghostLayerIds)
  // Likewise for "show only": what it takes off the stage loses its handles, and gets them back when shown again.
  useUI((s) => s.shownNodeIds)
  // And for what stands out for a while: a selected shape that stands back has no handles until that ends.
  useUI((s) => s.standOut)

  const targets = resolveHandleTargets(doc, {
    tool,
    exporting,
    diagramTransition,
    editing,
    gesture,
    selection,
    viewMode,
    gizmo,
    layerInert: isLayerInert,
    shown: isShapeAtHand,
    ownDrag,
    wholeGroup,
    pickedLoopId: loopAtHand(pickedLoop),
    filmLoopId: loopAtHand(filmLoop),
    filmed,
  })

  // A drag must not outlive the diagram it started in: when the stage starts swapping to another one, the
  // document goes back to how it was before the drag, as it does on Escape.
  useEffect(() => {
    if (diagramTransition) cancelHandleDrag()
  }, [diagramTransition])

  // A change that is not made with the pointer (undo, redo, a nudge from the keyboard) can take a handle away
  // from under a pointer at rest, or bring one there: neither gets a "pointer out" or a "pointer over", so the
  // scene is asked to look again. Not during a handle's own drag, which changes the document on every move.
  // And not of the handles of a film, which are drawn and take no pointer (HitArea.tsx).
  const shown = targets.kind !== 'none' && !filmed
  useEffect(() => {
    if (shown && useHandleState.getState().pressed === null) refreshHoverSoon()
  }, [doc, shown])

  // So can the camera, when it travels with no pointer moving it (a view that Undo puts back, a framing on its
  // way, the wheel): a handle that passes under the pointer at rest meanwhile would stay lit, with its cursor,
  // after it has gone on. The same look is asked after every frame in which the camera stands or looks
  // otherwise than in the frame before (once a frame at the most, and only of a pointer at rest: hover.ts).
  const seenCamera = useRef(new Float64Array(32))
  useFrame(({ camera }) => {
    if (shown && cameraChanged(camera, seenCamera.current) && useHandleState.getState().pressed === null) refreshHoverSoon()
  })

  // Whatever is going on when the scene goes away, leave nothing behind: no half-done drag, no stuck cursor.
  useEffect(
    () => () => {
      cancelHandleDrag()
      clearHandleCursors()
      useHandleState.setState({ ...IDLE })
    },
    [],
  )

  switch (targets.kind) {
    case 'node':
      return <NodeHandles key={targets.nodeId} nodeId={targets.nodeId} vertical={targets.vertical} gizmo={targets.gizmo} />
    case 'several':
      return <SeveralHandles nodeIds={targets.nodeIds} />
    case 'group':
      return <GroupFrame nodeIds={targets.nodeIds} several={targets.several} />
    case 'edge':
      return (
        <>
          <EdgeHandles key={targets.edgeId} edgeId={targets.edgeId} />
          {/* The dot of a band is there for the hand: a film draws the two ends alone. */}
          {!filmed && <BandHandles key={`band:${targets.edgeId}`} edgeId={targets.edgeId} />}
        </>
      )
    case 'homeLoop':
      return <LoopHandles key={targets.loopId} loopId={targets.loopId} />
    default:
      return null
  }
}
