import { useEffect, useMemo } from 'react'
import { standingOutline } from '../../geometry/outline'
import { edgeAttachY, nodeTopY } from '../../model/geometry'
import { readSankeys } from '../../model/sankey'
import type { ArchDocument, ID, NodeItem, Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { bentDrawing } from './bendRemoval'
import { drawnRoutes, lineUnderShape } from './carried'
import { endsHideText } from './crowding'
import { HANDLING_SAYS, removeBend, startBendMove, startEndDrag, startLinePull } from './edgeDrags'
import { Grip } from './Grip'
import { HandleLine } from './HandleLine'
import { draggedHandle, handleFamily, useHandleState } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { overLabel, underLabel } from './labelDrag'
import { bendsAsideOf } from './laterShape'
import {
  END_REACH,
  END_SIZE,
  IN_HAND_RING,
  IN_HAND_SIZE,
  MID_SIZE,
  MIN_LEG_FOR_BEND,
  PLANE_BLIND_SINE,
  PRIORITY,
  WAYPOINT_SIZE,
} from './metrics'
import { Readout } from './Readout'
import { screenLength, sightLine } from './screenSpace'
import type { ViewInfo } from './screenSpace'
import { useHandlePalette } from './useHandlePalette'
import { bendableLegs, legAxis, nearestOnPath, placeOnPlan, planOf, pullOf, waypointWorld } from './waypointMath'

export interface EdgeHandlesProps {
  edgeId: ID
}

/** How wide, in pixels, a carried connector's plain line is drawn over the shape that hides it: about a selected connector's line. */
const OVER_SHAPE_WIDTH = 3

/** The outline of a shape's footprint at its top face, as a closed path: marks the shape a dragged end is over. */
function outlinePath(doc: ArchDocument, node: NodeItem): number[] {
  const y = nodeTopY(doc, node)
  const outline = standingOutline(node)
  const path: number[] = []
  for (const p of [...outline, outline[0]]) path.push(node.position.x + p.x, y, node.position.z + p.z)
  return path
}

/**
 * Handles on one selected connector: a round handle at each end (drag it to another point of its shape, or onto
 * another shape, see edgeDrags.ts), a solid dot on every bend point (drag to move, double-click to remove, click
 * to take it in hand: Delete then removes it) and a faint dot in the middle of every leg, which does what a pull
 * on the line does at that place (a new bend point there; on a right-angled connector the leg slides).
 *
 * The bend point in hand is larger and wears a ring, and says "Delete removes it". While a drag would give its
 * points back (they would lie on the line anyway), a hollow handle stands under the pointer and says so.
 * What a solid sheet hides from the camera has no handle and takes no press.
 *
 * The dots are those of the connector as the stage draws it. While a phase is shown in which an end stands
 * elsewhere than the file has it, the line is drawn without the bend points of the file (shapeOnStage.ts): it
 * has no dot of a bend point and no faint dot then, and a bend point in hand is let go.
 *
 * A band of a Sankey is drawn by its amount from one bar to the other and by no bend point: it wears its two end
 * handles alone, with no dot of a bend point and no faint dot.
 *
 * The connector's text is drawn under these handles, and what is seen on top takes the press. A bend point and
 * a faint dot that would lie under the text's plate are not offered (labelDrag.ts `underLabel`), and over the
 * plate every handle is grabbed only on what is drawn of it (`overLabel`). On a line too short on the screen to
 * show its text between its two end handles, the two end handles give way (crowding.ts `endsHideText`): a press
 * on that text is the text's, and an end is taken hold of once the view is nearer.
 *
 * The end handles sit on the ends of the route as it is drawn (carried.ts), which is where the router attached
 * the connector (`sideAnchor` for an end that was put somewhere by hand). While an end is dragged:
 *
 *   over nothing             the handle floats at the pointer, on the end of the connector, which is drawn to it
 *   over its other end's shape, and where its sheet is seen edge-on: the same, on the end of a plain line
 *   over its other end's shape that plain line lies under the shape: it is drawn once more here, over the shape
 *   near a shape's edge      the handle runs along the outline, at the point the end would attach to
 *   on the name under one    the handle runs along below the name, where a connector on the south side starts
 *   over a shape's middle    the whole shape lights up: the end attaches wherever suits the route
 */
/** The bend point in hand is in hand no more. */
function letGoOfBend(): void {
  if (useHandleState.getState().inHand) useHandleState.setState({ inHand: null })
}

export function EdgeHandles({ edgeId }: EdgeHandlesProps) {
  const doc = useDoc((s) => s.doc)
  const drawn = useDocWithShapesOnStage()
  const palette = useHandlePalette()
  // In a film the dots are those of a connector at rest: none is larger or ringed, and no plate of words stands.
  const dragging = useHandsDrawn((s) => handleFamily(draggedHandle(s)))
  const preview = useHandsDrawn((s) => s.endPreview)
  const inHand = useHandsDrawn((s) => (s.inHand?.edgeId === edgeId ? s.inHand.index : null))
  const givenBack = useHandsDrawn((s) => s.givenBack)
  const flat = useUI((s) => s.viewMode === '2d')

  // The bend point in hand is let go when these handles go (the selection changed, a text is typed), when
  // another hand changes the connector's bend points (an agent, another drag) and at every step back or forward.
  useEffect(() => {
    let watched = bentDrawing().edges[edgeId]?.waypoints
    const offHandles = useHandleState.subscribe((s, prev) => {
      if (s.inHand !== prev.inHand) watched = bentDrawing().edges[edgeId]?.waypoints
    })
    const offDoc = useDoc.subscribe((s, prev) => {
      if (!useHandleState.getState().inHand) return
      const stepped = s.future.length > prev.future.length || (s.future.length < prev.future.length && s.past.length > prev.past.length)
      if (stepped || bentDrawing().edges[edgeId]?.waypoints !== watched) letGoOfBend()
    })
    return () => {
      offHandles()
      offDoc()
      letGoOfBend()
    }
  }, [edgeId])

  const edge = drawn.edges[edgeId]
  const aside = edge !== undefined && bendsAsideOf(edgeId) !== undefined
  // Delete takes no bend point that is not drawn.
  useEffect(() => {
    if (aside) letGoOfBend()
  }, [aside])
  // As the connector is drawn: while no shape has its carried end it ends at the pointer (this component follows `preview`).
  const route = edge ? drawnRoutes(doc).get(edgeId) : undefined
  const over = preview?.nodeId ? doc.nodes[preview.nodeId] : undefined
  const overPath = useMemo(() => (over ? outlinePath(doc, over) : []), [doc, over])
  if (!edge || !route || route.points.length < 2) return null

  const points = route.points
  const ends: Record<'source' | 'target', Vec3> = { source: points[0], target: points[points.length - 1] }
  // An end that is being dragged and that no shape has floats at the pointer.
  const floating = preview && !over && preview.point ? preview : null
  // Over the middle of a shape the end goes wherever suits the route: the whole shape answers, not one point.
  const wholeShape = preview?.side === 'auto'
  // Over the shape at the connector's other end the shape hides the line to the pointer: a person sees it here.
  const overShape = floating && lineUnderShape(doc, edgeId) ? points.flatMap((p) => [p.x, p.y, p.z]) : null

  const idle = dragging === null
  const source = doc.nodes[edge.source.nodeId]
  const fallbackY = source ? edgeAttachY(doc, source) : points[0].y
  const band = readSankeys(doc).isBand(edge)
  const waypoints = band ? [] : (edge.waypoints ?? [])
  const path = route.samples.length >= 2 ? route.samples : points
  const squared = edge.routing === 'orthogonal'
  const plan = squared ? planOf(points) : null
  /** Seen by the camera: no solid sheet lies in front of it (always true in a drawing with no solid sheet). */
  const seen = (view: ViewInfo, at: Vec3) => !pointUnderFloor(view.camera, at.x, at.y, at.z, doc)

  return (
    <>
      {overShape && <HandleLine path={overShape} color={palette.line} width={OVER_SHAPE_WIDTH} />}
      {over && wholeShape && <HandleLine path={overPath} color={palette.line} width={8} opacity={0.28} />}
      {over && <HandleLine path={overPath} color={palette.line} width={wholeShape ? 3 : 1.25} opacity={wholeShape ? 1 : 0.6} />}

      {(idle || dragging === 'end') &&
        (['source', 'target'] as const).map((end) => {
          const mine = preview?.end === end ? preview : null
          const at = mine && floating?.point ? floating.point : (mine?.anchor ?? ends[end])
          return (
            <Grip
              key={end}
              id={`end:${end}`}
              at={at}
              shape="circle"
              size={END_SIZE}
              reach={END_REACH}
              halo
              priority={PRIORITY.point}
              cursor="grab"
              // For very short connectors: while the line is too short on the screen
              // to show its text between its two end handles, the two handles give way (crowding.ts): they are
              // not drawn and take no press, and a press on the text is the text's. A connector with no text
              // keeps them at every zoom, and so does an end while it is dragged.
              usable={(view) =>
                seen(view, at) &&
                !(
                  idle &&
                  endsHideText(view, ends.source, ends.target, route.labelAt, (place, spare) =>
                    underLabel(edge, route.labelAt, place, view.camera, spare),
                  )
                )
              }
              // For very short connectors: over the plate of the connector's text
              // an end is grabbed on what is drawn of its handle only, so a press on the text of a line so short
              // that the two handles reach over all of it is the text's. What is seen on top takes the press.
              overBody={(ray) => overLabel(edge, route.labelAt, ray)}
              onPress={(e) => startEndDrag(e, edgeId, end)}
            />
          )
        })}

      {(idle || dragging === 'waypoint') &&
        waypoints.map((w, index) => {
          const at = waypointWorld(points, w, fallbackY)
          // Bend points are dragged on their layer plane: seen edge-on, the pointer cannot be followed on it.
          const planeShows = (view: ViewInfo) =>
            Math.abs(sightLine(view.camera, at).y) > PLANE_BLIND_SINE &&
            seen(view, at) &&
            // Not under the label's plate, where a press is the label's (labelDrag.ts): the text is dragged aside
            // to get at it. The bend point that is being dragged, and the one in hand, stay.
            (!idle || inHand === index || !underLabel(edge, route.labelAt, at, view.camera, 0))
          const held = idle && inHand === index
          return (
            <Grip
              key={index}
              id={`waypoint:${index}`}
              at={at}
              shape="circle"
              size={held ? IN_HAND_SIZE : WAYPOINT_SIZE}
              ring={held ? IN_HAND_RING : undefined}
              tone="solid"
              priority={PRIORITY.point}
              cursor="move"
              usable={planeShows}
              overBody={(ray) => overLabel(edge, route.labelAt, ray)}
              onPress={(e) => startBendMove(e, edgeId, index, at)}
              onDoubleClick={(e) => {
                e.stopPropagation()
                removeBend(edgeId, index)
                useHandleState.setState({ inHand: null })
              }}
            />
          )
        })}

      {idle && inHand !== null && waypoints[inHand] && (
        <Readout at={waypointWorld(points, waypoints[inHand], fallbackY)} text={HANDLING_SAYS.inHand} />
      )}

      {dragging === 'waypoint' && givenBack && (
        <>
          <Grip id="back" at={givenBack} shape="circle" size={WAYPOINT_SIZE} priority={PRIORITY.ghost} cursor="move" onPress={() => {}} />
          <Readout at={givenBack} text={HANDLING_SAYS.givenBack} />
        </>
      )}

      {idle &&
        !aside &&
        !band &&
        bendableLegs(points).map((leg) => {
          // On a curved connector the drawn line bows away from the straight leg: keep the handle on the line.
          const at = nearestOnPath(path, leg.mid)
          // The dot does what a pull does at that place: where a pull does nothing (a first or last leg too
          // short to slide) there is no dot, and over a leg that would slide the pointer says which way.
          const place = plan ? placeOnPlan(plan, { x: leg.mid.x, z: leg.mid.z }) : null
          const pull = plan && place ? pullOf(plan, place.leg) : 'bend'
          if (pull === 'none') return null
          const axis = plan && place && pull === 'slide' ? legAxis(plan.corners[place.leg], plan.corners[place.leg + 1]) : null
          const roomy = (view: ViewInfo) =>
            Math.abs(sightLine(view.camera, at).y) > PLANE_BLIND_SINE &&
            screenLength(view.camera, view.viewportHeight, leg.from, leg.to) >= MIN_LEG_FOR_BEND &&
            seen(view, at) &&
            // Not under the label's plate: a press there is the label's (labelDrag.ts), never a pull.
            !underLabel(edge, route.labelAt, at, view.camera)
          return (
            <Grip
              key={leg.index}
              id={`mid:${leg.index}`}
              at={at}
              shape="circle"
              size={MID_SIZE}
              tone="ghost"
              priority={PRIORITY.ghost}
              cursor={!axis || !flat ? 'move' : axis === 'x' ? 'ns-resize' : 'ew-resize'}
              usable={roomy}
              // For very short connectors: beside the text's plate (a view zoomed
              // out after the text was put) the faint dot is grabbed on what is drawn of it only, as an end is.
              overBody={(ray) => overLabel(edge, route.labelAt, ray)}
              onPress={(e) => startLinePull(e, edgeId)}
            />
          )
        })}
    </>
  )
}
