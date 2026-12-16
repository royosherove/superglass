import type { ThreeEvent } from '@react-three/fiber'
import { create } from 'zustand'
import { crowdedHomeLoops, goesRoundItsPair, ringPoint, shownSpans } from '../../geometry/homeLoopLayout'
import type { LaidHomeLoop } from '../../geometry/homeLoopLayout'
import { HOME_LOOP_SNAP_PIXELS, homeLoopWidthByHand } from '../../geometry/homeLoopShape'
import { HOME_LOOP_TRIPS, differsByHomeLoopAlone, homeLoopLabel, homeLoopTripShown, homeLoopWide, homeLoopsOf } from '../../model/homeLoop'
import type { HomeLoopTrip } from '../../model/homeLoop'
import type { ArchDocument, ID, Vec2, Vec3 } from '../../model/types'
import { laidHomeLoops } from '../../sim/loopsPlay'
import { beforeGesture, getDoc, useDoc } from '../../store/docStore'
import { shapesShownIn } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { homeLoopTextSize } from '../homeLoops/labelPlace'
import type { LabelPlate } from '../homeLoops/labelPlace'
import { homeLoopLabelSpot, homeLoopTextBlock, plateOfBlock } from '../homeLoops/labelsDrawn'
import { beginHandleDrag } from './drag'
import { heldAt, pixelScale, planePoint } from './pointer'
import { loopWidthText } from './readoutText'
import type { LoopWidthSays } from './readoutText'
import { cursorForScreenDirection } from './screenSpace'

/**
 * The squares of a picked loop in the flat view, one outside the middle of each arch, and what dragging one does:
 * towards the middle of the loop it gets thinner, away from it rounder. Either square moves both arches.
 */

/** The family of the handles that set the width of a loop (handleStore.ts). */
export const LOOP_WIDTH = 'loopWidth'

/** The id of the square at the arch of a trip of a picked loop. */
export const loopWidthHandle = (trip: HomeLoopTrip): string => `${LOOP_WIDTH}:${trip}`

/** The angle of `ringPoint` at the middle of the arch of each trip, and whether `across` points out of the loop there. */
const MIDDLE: Record<HomeLoopTrip, { a: number; out: 1 | -1 }> = { out: { a: 1.5 * Math.PI, out: -1 }, back: { a: 2.5 * Math.PI, out: 1 } }

/** The plate of a text that a trip of the loop says, where the stage draws it: its middle and half its size on the plane. */
export interface LoopTextPlate {
  trip: HomeLoopTrip
  at: Vec2
  plate: LabelPlate
}

/** The plates of the texts that a loop of this drawing says, as the flat view draws them among the shapes that are shown. */
export function loopTextPlates(doc: ArchDocument, shownNodeIds: readonly ID[] | null, loopId: ID): LoopTextPlate[] {
  const loop = homeLoopsOf(doc).find((one) => one.id === loopId)
  if (!loop) return []
  const size = homeLoopTextSize(doc.settings)
  return HOME_LOOP_TRIPS.flatMap((trip) => {
    const text = homeLoopLabel(loop, trip)
    if (text === undefined) return []
    const plate = plateOfBlock(homeLoopTextBlock(text, size))
    const at = homeLoopLabelSpot(doc, shownNodeIds, false, loopId, trip, plate)
    return at ? [{ trip, at, plate }] : []
  })
}

/** A square of a loop on the plane of its layer. */
export interface LoopWidthSquare {
  trip: HomeLoopTrip
  /** Where the line of the loop lies at the middle of this arch. */
  onLine: Vec2
  /** The unit direction from there away from the middle of the loop. */
  outward: Vec2
  /** How far outward from the line the square starts, so that it stands beyond the text of its trip: 0 where no text lies across its place. */
  beyond: number
  /** How many times as far from the straight way between the tips of the loop the line lies there as its plain side does: 1 on a side that no point bends. */
  factor: number
}

/** A side that its points hold nearer to the straight way between the tips than this share of its plain side has no square: a small move of the hand would be a large change of the width. */
export const LEAST_SQUARE_FACTOR = 0.25

/** How far along `outward` from a point the plate of a text ends, where the plate lies across that way within `clear` of it; else 0. */
function pastPlate(from: Vec2, outward: Vec2, { at, plate }: LoopTextPlate, clear: number): number {
  const [dx, dz] = [at.x - from.x, at.z - from.z]
  const [east, south] = [Math.abs(outward.x), Math.abs(outward.z)]
  const beside = Math.abs(dz * outward.x - dx * outward.z) - (south * plate.halfWidth + east * plate.halfHeight)
  if (beside >= clear) return 0
  return Math.max(0, dx * outward.x + dz * outward.z + east * plate.halfWidth + south * plate.halfHeight)
}

/**
 * The squares of a laid loop of this drawing. A loop that takes no width by hand has none: one that goes round its
 * two shapes, one of which nothing shows and one that has no room as it stands. A side has none where its trip
 * passes a shape: that side lies through its shape whatever the width, so a square there would move the other arch
 * alone. And none where the middle of its arch is not drawn: the loop hides that trip, or the line lies under a
 * shape or a name there. A side that points bend keeps its square, on the line where it lies, but for one that
 * they hold too near the straight way between the tips (`LEAST_SQUARE_FACTOR`). `texts`: the plates of the texts of the loop as they are drawn; `clear`: the room that a
 * square needs beside a plate, in units of the plane.
 */
export function loopWidthSquares(doc: ArchDocument, laid: LaidHomeLoop, texts: readonly LoopTextPlate[] = [], clear = 0): LoopWidthSquare[] {
  const loop = homeLoopsOf(doc).find((one) => one.id === laid.id)
  const [home, end] = [doc.nodes[laid.home], doc.nodes[laid.end]]
  if (!loop || !home || !end || laid.unseen || laid.crowded || goesRoundItsPair(home, end)) return []
  const drawn = shownSpans(laid, home, end)
  return HOME_LOOP_TRIPS.flatMap((trip) => {
    const { a, out } = MIDDLE[trip]
    const spans = trip === 'out' ? drawn.wayOut : drawn.wayBack
    const bent = (laid.bend?.[trip].length ?? 0) > 0
    if (bent || !homeLoopTripShown(loop, trip) || !spans.some((span) => span.from <= a && a <= span.to)) return []
    const onLine = ringPoint(laid, a)
    const outward = { x: out * laid.across.x, z: out * laid.across.z }
    // Read off the line where a point bends this side; a side that none bends lies as its plain side does, to the number.
    const pointsBend = laid.bend?.points?.some((point) => point.trip === trip) ?? false
    const factor = pointsBend ? ((onLine.x - laid.centre.x) * outward.x + (onLine.z - laid.centre.z) * outward.z) / laid.ry : 1
    if (!(factor >= LEAST_SQUARE_FACTOR)) return []
    const beyond = Math.max(0, ...texts.filter((text) => text.trip === trip).map((text) => pastPlate(onLine, outward, text, clear)))
    return [{ trip, onLine, outward, beyond, factor }]
  })
}

/** How far apart, in the angle of `ringPoint`, the points lie that say the line of a loop. */
const LINE_STEP = Math.PI / 24

/** The lines that the flat view draws of the laid loops of this drawing, on the plane of the plan: the points of each stretch in its order. */
export function loopLinesDrawn(doc: ArchDocument, laid: ReadonlyMap<ID, LaidHomeLoop>): Vec2[][] {
  return homeLoopsOf(doc).flatMap((loop) => {
    const lies = laid.get(loop.id)
    const home = lies && doc.nodes[lies.home]
    if (!lies || !home || lies.unseen) return []
    const spans = shownSpans(lies, home, doc.nodes[lies.end] ?? null)
    return HOME_LOOP_TRIPS.filter((trip) => homeLoopTripShown(loop, trip)).flatMap((trip) =>
      (trip === 'out' ? spans.wayOut : spans.wayBack).map(({ from, to }) => {
        const pieces = Math.max(1, Math.ceil((to - from) / LINE_STEP))
        return Array.from({ length: pieces + 1 }, (_, at) => ringPoint(lies, from + ((to - from) * at) / pieces))
      }),
    )
  })
}

/** What the plate beside the square in hand says: the width of the loop as it lies and what the drag met. */
export interface LoopWidthInHand {
  loopId: ID
  trip: HomeLoopTrip
  width: number
  says: LoopWidthSays
}

/** The square that is dragged and what it last heard; nothing while none is. */
export const useLoopWidthInHand = create<{ said: LoopWidthInHand | null }>(() => ({ said: null }))

/** Two half widths of a loop that differ by less than this are one: the loop lies as it lay. */
const LAY_SAME = 1e-9

/** A wait at a neighbour is found anew at every move and differs by less than this from move to move: the plate keeps the number that it said. */
const SAME_WAIT = 0.5

/**
 * Drags a square of a picked loop. At every move the travel of the pointer across the loop since the press, on the
 * plane of its layer, is added to the half width at which the loop lay at the press, so that the line stays under
 * the hand: on a side that points bend, the travel divided by how many times as far out the line lies there as the
 * plain side does (`factor`). What a hand may have is asked once a move (`homeLoopWidthByHand`), and the width that the answer says
 * is written; the plate says what the answer laid. Travel along the loop does nothing.
 *
 * Let go, it is one undo step with the loop still picked; a window that loses focus ends the drag as letting go
 * there does. Where the loop then lies as wide as at the press it lays no step: the document is the one of before
 * or, where something else of it was written meanwhile, the document as it stands with the loop saying the width
 * that it said before. On Escape the document is the one of before. A press that does not travel changes nothing.
 * A loop that is gone meanwhile, or that takes no width as the drawing then stands, is written no more.
 *
 * `pickedUpAt` is where the square stands: the pointer keeps its place on it. Returns true when it took the press.
 */
export function startLoopWidthDrag(e: ThreeEvent<PointerEvent>, loopId: ID, { trip, outward, factor }: LoopWidthSquare, pickedUpAt: Vec3): boolean {
  const shownIn = (doc: ArchDocument): ReadonlySet<ID> => shapesShownIn(doc, useUI.getState().shownNodeIds)
  const liesIn = (doc: ArchDocument): LaidHomeLoop | undefined => laidHomeLoops(doc, shownIn(doc)).get(loopId)
  const before = getDoc()
  const lay = liesIn(before)
  if (!lay) return false
  /** The loops that had no room when the square was pressed: they bar no width that takes no room from another. */
  const crowdedBefore = crowdedHomeLoops(laidHomeLoops(before, shownIn(before)))
  const reach = HOME_LOOP_SNAP_PIXELS * pixelScale(pickedUpAt)
  const { put } = heldAt(e, pickedUpAt)

  return beginHandleDrag(e, {
    handleId: loopWidthHandle(trip),
    gesture: 'resize',
    cursor: cursorForScreenDirection(outward.x, outward.z),
    update: (input) => {
      const { x, y } = put(input)
      const hit = planePoint(x, y, pickedUpAt.y)
      // Where the plane of the layer cannot be followed (seen edge-on), the loop stays as the last move left it.
      if (!hit) return
      const travel = ((hit.x - pickedUpAt.x) * outward.x + (hit.z - pickedUpAt.z) * outward.z) / factor
      const doc = getDoc()
      const answer = homeLoopWidthByHand(doc, loopId, lay.ry + travel, shownIn(doc), reach, crowdedBefore)
      if (answer.why !== null) return useLoopWidthInHand.setState({ said: null })
      // What stopped the hand comes first: a plain loop that a neighbour holds says the neighbour.
      const says = answer.stopped ?? (answer.wide === null ? 'plain' : 'dragged')
      const last = useLoopWidthInHand.getState().said
      const width = 2 * answer.laid.ry
      const waitsOn = says === 'neighbour' && last?.says === 'neighbour' && Math.abs(width - last.width) < SAME_WAIT
      useLoopWidthInHand.setState({ said: { loopId, trip, width: waitsOn ? last.width : width, says } })
      useDoc.getState().updateHomeLoop(loopId, { wide: answer.wide })
    },
    release: () => {
      const doc = getDoc()
      const lies = homeLoopsOf(doc).some((one) => one.id === loopId) ? liesIn(doc) : undefined
      if (!lies || Math.abs(lies.ry - lay.ry) >= LAY_SAME) return 'commit'
      const begun = beforeGesture()
      if (!begun || differsByHomeLoopAlone(doc, begun, loopId)) return 'cancel'
      // Something else was written since the drag began, and stays. The loop says the width again that it said
      // then, and the step begins on the document as it stands now: nothing of the drag is left to take back.
      const said = homeLoopsOf(begun).find((one) => one.id === loopId)
      const store = useDoc.getState()
      if (said && store.updateHomeLoop(loopId, { wide: homeLoopWide(said) ?? null })) store.rebaseGesture(getDoc())
      return 'commit'
    },
    releasesAtLostWindow: true,
    done: () => useLoopWidthInHand.setState({ said: null }),
  })
}

/** What the plate of a square says while the pointer rests on it: the width of the loop as it lies, what a drag does and, on a loop that says a width, what a double click does. */
export function loopWidthAtRest(doc: ArchDocument, laid: LaidHomeLoop): string {
  const loop = homeLoopsOf(doc).find((one) => one.id === laid.id)
  return loopWidthText(2 * laid.ry, loop && homeLoopWide(loop) !== undefined ? 'atRestShaped' : 'atRest')
}

/** A double click on a square: the loop has the width again that it has by itself, in one undo step; a loop that says no width stays as it is. The stage hears nothing of the click. */
export function plainWidthByDoubleClick(e: ThreeEvent<MouseEvent>, loopId: ID): void {
  e.stopPropagation()
  useDoc.getState().updateHomeLoop(loopId, { wide: null })
}
