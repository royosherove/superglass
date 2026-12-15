import { Fragment } from 'react'
import type { HomeLoopTrip } from '../../model/homeLoop'
import { laidHomeLoops } from '../../sim/loopsPlay'
import type { ID, Vec2 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useShapesShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { useLoopArch } from '../../ui/settings/loopArchChoices'
import { loopsStandArched } from '../homeLoops/arched'
import { useVisuals } from '../interaction/visuals'
import { pointUnderFloor } from '../stage/sheets/floorView'
import { Grip } from './Grip'
import { HOME_LOOP_ENDS, loopEndHandle, loopEndPlaces, startLoopEndDrag } from './loopDrags'
import { useHandleState } from './handleStore'
import { loopTextPlates, loopWidthAtRest, loopWidthHandle, loopWidthSquares, plainWidthByDoubleClick, startLoopWidthDrag, useLoopWidthInHand } from './loopWidth'
import { END_REACH, END_SIZE, HIT_PAD, LOOP_SQUARE_OUT, MIN_SIDE_FOR_SIDE_HANDLE, PLATE_LINE, PRIORITY, SIDE_SIZE } from './metrics'
import { offsetPoint, pixelScale } from './pointer'
import { Readout } from './Readout'
import type { ReadoutPlace } from './Readout'
import { loopWidthText } from './readoutText'
import { cursorForScreenDirection, screenLength } from './screenSpace'

/**
 * Where the plate of a square stands for the way that leads out of the loop there, on the plan (east, south): on
 * the far side of the square from the loop, so that it covers neither the line nor the other square. `out`: how
 * many pixels farther out than the square the plate is hung, where it stands straight beside its point.
 */
function plateStand({ x, z }: Vec2): { place: ReadoutPlace; out: number } {
  if (z < 0 && -z >= Math.abs(x)) return { place: 'above', out: 0 }
  return x < 0 ? { place: 'aboveLeft', out: 0 } : { place: 'beside', out: 2 * PLATE_LINE * Math.abs(z) }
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
 */
export function LoopHandles({ loopId }: LoopHandlesProps) {
  const doc = useDoc((s) => s.doc)
  const shown = useShapesShown()
  const arched = useUI((s) => loopsStandArched(s.viewMode))
  const trip = useLoopArch()
  const carried = useVisuals((s) => (s.homeLoopDraft?.carried?.loopId === loopId ? s.homeLoopDraft.carried : null))

  const shownNodeIds = useUI((s) => s.shownNodeIds)
  const inHand = useLoopWidthInHand((s) => (s.said?.loopId === loopId ? s.said : null))
  /** The handle under a pointer that presses nothing. */
  const restsOn = useHandleState((s) => (s.pressed === null ? s.hovered : null))

  const laid = laidHomeLoops(doc, shown).get(loopId)
  const places = laid ? loopEndPlaces(doc, laid, arched ? trip : null) : null
  if (!laid || !places) return null

  const floor = places.home.y
  const tips = [laid.homeTip, laid.endTip].map(({ x, z }) => ({ x, y: floor, z }))
  /** The room that a square needs beside the plate of a text: half of it and what takes a press round it, in units of the plane. */
  const room = (SIDE_SIZE / 2 + HIT_PAD) * pixelScale(tips[0])
  const squares = arched || carried?.at ? [] : loopWidthSquares(doc, laid, loopTextPlates(doc, shownNodeIds, loopId), room)
  /** What the plate of each square says: of the one in hand what the drag met, of the one under a pointer at rest what it does. */
  const says: Partial<Record<HomeLoopTrip, string>> = inHand
    ? { [inHand.trip]: loopWidthText(inHand.width, inHand.says) }
    : Object.fromEntries(squares.filter((square) => restsOn === loopWidthHandle(square.trip)).map((square) => [square.trip, loopWidthAtRest(doc, laid)]))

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
      {squares.map((square) => {
        const { trip: side, onLine, outward, beyond } = square
        const at = { x: onLine.x + outward.x * beyond, y: floor, z: onLine.z + outward.z * beyond }
        const out = (pixels: number) => ({ x: outward.x * pixels, y: 0, z: outward.z * pixels })
        const plate = plateStand(outward)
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
            {said !== undefined && <Readout at={offsetPoint(at, out(LOOP_SQUARE_OUT + plate.out))} text={said} place={plate.place} />}
          </Fragment>
        )
      })}
    </>
  )
}
