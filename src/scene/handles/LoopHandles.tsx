import { Fragment, useEffect, useState } from 'react'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { laidHomeLoops } from '../../sim/loopsPlay'
import type { ID, Vec2 } from '../../model/types'
import type { RoomBox } from '../../stageRoom/types'
import { canvasToolsFilmed } from '../../store/canvasToolsHidden'
import { useShapesShown } from '../../store/selectors'
import { useDocApart } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { useLoopArch } from '../../ui/settings/loopArchChoices'
import { sizesOf } from '../../ui/settings/textSizeChoice'
import { useTextSize } from '../../ui/settings/textSizeChoices'
import { stageOnPage, worldToScreen } from '../bridge'
import { loopsStandArched } from '../homeLoops/arched'
import { useVisuals } from '../interaction/visuals'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { pageNow } from '../stageRoom/fixedOnPage'
import { readsPage } from '../stageRoom/room'
import { Grip } from './Grip'
import { HANDLING_SAYS } from './edgeDrags'
import { HOME_LOOP_ENDS, loopEndHandle, loopEndPlaces, startLoopEndDrag } from './loopDrags'
import { handleFamily } from './handleStore'
import { useHandsDrawn } from './handsDrawn'
import { LOOP_POINT, loopDotsDrawn, loopPointDots, loopPointHandle, removeLoopPoint, startLoopPointDrag, watchLoopPointInHand } from './loopPoints'
import { loopPlateStand } from './loopPlate'
import type { AroundPlate, OnPage, PageBox, PlateStand } from './loopPlate'
import { loopLinesDrawn, loopTextPlates, loopWidthAtRest, loopWidthHandle, loopWidthSquares, plainWidthByDoubleClick, startLoopWidthDrag, useLoopWidthInHand } from './loopWidth'
import { END_REACH, END_SIZE, HIT_PAD, IN_HAND_RING, IN_HAND_SIZE, LOOP_SQUARE_OUT, MIN_SIDE_FOR_SIDE_HANDLE, PRIORITY, SIDE_SIZE, WAYPOINT_SIZE } from './metrics'
import { offsetPoint, pixelScale } from './pointer'
import { Readout } from './Readout'
import { loopWidthText } from './readoutText'
import { cursorForScreenDirection, screenLength } from './screenSpace'

/**
 * The room that the bars leave of the stage, and the bars and cards in sight that stand fixed on it and that the
 * names of shapes keep off, in pixels of the page from where it draws the origin of the plan at this height; no
 * room and no bar where there is no stage, or one of no size.
 */
function roomRoundThePlan(floor: number): Pick<AroundPlate, 'room' | 'bars'> {
  const [stage, origin] = [stageOnPage(), worldToScreen({ x: 0, y: floor, z: 0 })]
  if (!stage || !origin || !(stage.width > 0 && stage.height > 0)) return { room: null }
  const page = pageNow()
  const roundThePlan = ({ x, y, width, height }: RoomBox): PageBox => {
    const corner = stage.toPage(x, y)
    return { left: corner.x - origin.x, top: corner.y - origin.y, right: corner.x - origin.x + width, bottom: corner.y - origin.y + height }
  }
  return {
    room: roundThePlan(page?.free ?? { x: 0, y: 0, width: stage.width, height: stage.height }),
    bars: page?.fixed.filter((one) => one.inSight && one.names === 'keepOff').map((one) => roundThePlan(one.box)),
  }
}

/** Keeps the page read for as long as it is drawn: the plate of a square is told the bars of the stage also where nothing else on the stage asks for them. */
function PageRead() {
  useEffect(() => readsPage(), [])
  return null
}

export interface LoopHandlesProps {
  loopId: ID
}

/**
 * Handles on the picked loop: a round handle on each of its two ends, the handle that a selected connector has on
 * its ends. Drag one onto another shape and that end of the loop moves there (loopDrags.ts).
 *
 * In the flat view they stand on the line of the loop, where it leaves the shape that it starts at and where it
 * lands on the shape that it ends at; in the 3D view at the two feet of the trip that stands as its arch
 * (`loopEndPlaces`). A loop of which nothing is drawn has none, and what a solid sheet hides from the camera has
 * no handle and takes no press.
 *
 * While an end is carried away from where it was, the loop as it stood is not drawn: the handle in hand is under
 * the pointer, on the end of the ghost, and the other one is away until the release.
 *
 * In the flat view the loop also wears a small hollow square outside the middle of each arch: drag one towards
 * the middle of the loop and it gets thinner, away from it and it gets rounder (loopWidth.ts). A loop that is
 * too short on the screen for them has none, and none stands while an end is carried.
 *
 * Where the squares stand, each point that bends a side wears a solid round dot on the line, the dot of a bend
 * point of a connector: drag it and the side bends through it; pulled back onto the line, a hollow handle says
 * that letting go removes it; a double click takes the point off (loopPoints.ts). The point in hand wears the
 * larger dot and the ring of a bend point in hand, with the same words beside it.
 *
 * In the film of a recording that asked to show the tools of the canvas the loop is the one that the film laid as
 * picked, and it wears all of these at rest: no carried end, no square, point or hollow handle in hand, none lit
 * and no plate. A recording holds no hand, so none is read here, and nothing of the person is written or let go of.
 */
export function LoopHandles({ loopId }: LoopHandlesProps) {
  const doc = useDocApart()
  const shown = useShapesShown()
  const arched = useUI((s) => loopsStandArched(s.viewMode))
  const trip = useLoopArch()
  /** How large the words of a plate are at the text size in use: a plate in sight is placed anew when the choice turns. */
  const plateType = sizesOf(useTextSize().step).sm
  /** Whether these are drawn for a film: every hand below is then read at rest. */
  const filmed = useUI(canvasToolsFilmed)
  const carried = useVisuals((s) => (!filmed && s.homeLoopDraft?.carried?.loopId === loopId ? s.homeLoopDraft.carried : null))

  const shownNodeIds = useUI((s) => s.shownNodeIds)
  const inHand = useLoopWidthInHand((s) => (!filmed && s.said?.loopId === loopId ? s.said : null))
  /** Where the hollow handle stands while a dragged point of this loop would go back to the line. */
  const givenBack = useHandsDrawn((s) => (s.dragging && handleFamily(s.pressed) === LOOP_POINT ? s.givenBack : null))
  /** The point of this loop in hand, while nothing is dragged. */
  const pointInHand = useHandsDrawn((s) => (!s.dragging && s.loopPointInHand?.loopId === loopId ? s.loopPointInHand : null))
  // The watch names the loop for the keys and lets go of the point that a person has in hand: a film starts none.
  useEffect(() => (filmed ? undefined : watchLoopPointInHand(loopId)), [loopId, filmed])
  /** The handle under a pointer that presses nothing. */
  const restsOn = useHandsDrawn((s) => (s.pressed === null ? s.hovered : null))

  /** The stand of the plate of the square in hand, which it keeps through the drag for as long as it is free there. */
  const [stood, setStood] = useState<PlateStand | null>(null)

  const loopsLaid = laidHomeLoops(doc, shown)
  const laid = loopsLaid.get(loopId)
  const places = laid ? loopEndPlaces(doc, laid, arched ? trip : null) : null
  if (!laid || !places) return null

  const floor = places.home.y
  const tips = [laid.homeTip, laid.endTip].map(({ x, z }) => ({ x, y: floor, z }))
  /** The room that a square needs beside the plate of a text: half of it and what takes a press round it, in units of the plane. */
  const unitsAPixel = pixelScale(tips[0])
  const room = (SIDE_SIZE / 2 + HIT_PAD) * unitsAPixel
  const squares = arched || carried?.at ? [] : loopWidthSquares(doc, laid, loopTextPlates(doc, shownNodeIds, loopId), room)
  // At work the dots are those that the stage draws now, which go while an end is carried; a film reads the laid loop alone.
  const dots = !filmed ? loopDotsDrawn(loopId) : arched ? [] : loopPointDots(doc, laid)
  /** What the plate of each square says: of the one in hand what the drag met, of the one under a pointer at rest what it does. */
  const says: Partial<Record<HomeLoopTrip, string>> = inHand
    ? { [inHand.trip]: loopWidthText(inHand.width, inHand.says) }
    : Object.fromEntries(squares.filter((square) => restsOn === loopWidthHandle(square.trip)).map((square) => [square.trip, loopWidthAtRest(doc, laid)]))

  // The flat view never turns: a point of the plan is drawn so many pixels east and south of the plan's origin.
  const onPage = ({ x, z }: Vec2): OnPage => ({ x: x / unitsAPixel, y: z / unitsAPixel })
  const squaresOnPage = squares.map(({ onLine, outward, beyond }) => {
    const line = onPage(onLine)
    return { x: line.x + outward.x * (beyond / unitsAPixel + LOOP_SQUARE_OUT), y: line.y + outward.z * (beyond / unitsAPixel + LOOP_SQUARE_OUT) }
  })
  const linesOnPage = (these: typeof loopsLaid) => loopLinesDrawn(doc, these).map((line) => line.map(onPage))
  const speaks = squares.findIndex((square) => says[square.trip] !== undefined)
  const stand =
    speaks < 0
      ? null
      : loopPlateStand(
          squaresOnPage[speaks],
          squares[speaks].outward,
          says[squares[speaks].trip] as string,
          { lines: linesOnPage(loopsLaid), own: linesOnPage(new Map([[loopId, laid]])), squares: squaresOnPage, ...roomRoundThePlan(floor) },
          inHand ? stood : null,
          inHand !== null,
          plateType,
        )
  const keeps = inHand ? stand : null
  if (keeps?.place !== stood?.place || keeps?.out !== stood?.out) setStood(keeps)

  return (
    <>
      {HOME_LOOP_ENDS.map((end) => {
        if (carried?.at && carried.end !== end) return null
        const at = carried?.at ?? places[end]
        return (
          <Grip
            key={end}
            id={loopEndHandle(end)}
            at={at}
            shape="circle"
            size={END_SIZE}
            reach={END_REACH}
            halo
            priority={PRIORITY.point}
            cursor="grab"
            usable={(view) => !pointUnderFloor(view.camera, at.x, at.y, at.z, doc)}
            onPress={(e) => startLoopEndDrag(e, loopId, end, places[end])}
          />
        )
      })}
      {dots.map(({ trip: side, place, at: { x, z } }) => {
        const at = { x, y: floor, z }
        const held = pointInHand?.trip === side && pointInHand.place === place
        return (
          <Fragment key={loopPointHandle(side, place)}>
            <Grip
              id={loopPointHandle(side, place)}
              at={at}
              shape="circle"
              size={held ? IN_HAND_SIZE : WAYPOINT_SIZE}
              ring={held ? IN_HAND_RING : undefined}
              tone="solid"
              priority={PRIORITY.point}
              cursor="move"
              usable={(view) => !pointUnderFloor(view.camera, at.x, at.y, at.z, doc)}
              onPress={(e) => startLoopPointDrag(e, loopId, side, at, place)}
              onDoubleClick={(e) => removeLoopPoint(e, loopId, side, place)}
            />
            {held && <Readout at={at} text={HANDLING_SAYS.inHand} />}
          </Fragment>
        )
      })}
      {givenBack && (
        <>
          <Grip id="back" at={givenBack} shape="circle" size={WAYPOINT_SIZE} priority={PRIORITY.ghost} cursor="move" onPress={() => {}} />
          <Readout at={givenBack} text={HANDLING_SAYS.givenBack} />
        </>
      )}
      {squares.length > 0 && !filmed && <PageRead />}
      {squares.map((square) => {
        const { trip: side, onLine, outward, beyond } = square
        const at = { x: onLine.x + outward.x * beyond, y: floor, z: onLine.z + outward.z * beyond }
        const out = (pixels: number) => ({ x: outward.x * pixels, y: 0, z: outward.z * pixels })
        const said = says[side]
        return (
          <Fragment key={side}>
            <Grip
              id={loopWidthHandle(side)}
              at={at}
              offset={out(LOOP_SQUARE_OUT)}
              shape="square"
              size={SIDE_SIZE}
              priority={PRIORITY.side}
              cursor={() => cursorForScreenDirection(outward.x, outward.z)}
              usable={(view) => screenLength(view.camera, view.viewportHeight, tips[0], tips[1]) >= MIN_SIDE_FOR_SIDE_HANDLE && !pointUnderFloor(view.camera, at.x, at.y, at.z, doc)}
              onPress={(e) => startLoopWidthDrag(e, loopId, square, offsetPoint(at, out(LOOP_SQUARE_OUT)))}
              onDoubleClick={(e) => plainWidthByDoubleClick(e, loopId)}
            />
            {said !== undefined && stand && <Readout at={offsetPoint(at, out(LOOP_SQUARE_OUT + stand.out))} text={said} place={stand.place} />}
          </Fragment>
        )
      })}
    </>
  )
}
