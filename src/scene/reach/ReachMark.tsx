import { Line } from '@react-three/drei'
import { useMemo } from 'react'
import type { Vec3 } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { isEdgeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { reachOf } from '../../threats/reach'
import { useDrawnRoutes } from '../handles/carried'
import { noRaycast, ORDER } from '../nodes/constants'
import { BAR, litReach } from './litReach'
import { reachShownBy } from './shownReach'
import type { ReachShown } from './shownReach'
import { START_COLOR } from './startMark'
import { metUpTo } from './steps'

/**
 * THE REACH OF A SHAPE, LIT ON THE STAGE. While a view shows what can be reached from a shape, or what can
 * reach it, the flows of the reach are lit over their routes in the colour of the shape asked about, the
 * nearer the stronger, and a flow that a check stopped ends with a bar (./litReach.ts). Flat and in 3D, over
 * everything of the drawing. It takes no pointer and is in no file. Nothing is mounted, asked or drawn while
 * no reach is shown, and nothing here runs with the frames: the reading is asked when the drawing or the
 * step changes.
 */

/** The name of every lit flow's line on the stage. */
export const REACH_LINE_NAME = 'reach-line'

/** The name of every bar on the stage. */
export const REACH_BAR_NAME = 'reach-bar'

/** What every line of the mark shares: one colour, over the selection's outline, in nobody's way. */
const OVER = {
  color: START_COLOR,
  transparent: true,
  depthTest: false,
  depthWrite: false,
  toneMapped: false,
  renderOrder: ORDER.outline + 1,
  raycast: noRaycast,
} as const

const placed = (points: readonly Vec3[]): [number, number, number][] => points.map((point) => [point.x, point.y, point.z])

function Lit({ shown }: { shown: ReachShown }) {
  const doc = useDoc((s) => s.doc)
  const routes = useDrawnRoutes(doc)
  const lit = useMemo(() => {
    const reach = reachOf(doc, shown.shape, shown.way)
    return reach ? litReach(metUpTo(reach, shown.upTo), doc.edges, routes, isEdgeShown) : []
  }, [doc, routes, shown])
  return lit.flatMap(({ id, look, points, bar }) => [
    <Line key={id} name={REACH_LINE_NAME} points={placed(points)} lineWidth={look.px} opacity={look.strength} {...OVER} />,
    bar && <Line key={`${id}:bar`} name={REACH_BAR_NAME} points={placed(bar)} lineWidth={BAR.px} opacity={1} {...OVER} />,
  ])
}

/**
 * The lit reach, drawn on the stage; nothing while no reach is shown. Which reach a set shows is asked while
 * the mark is drawn, not while the store lays the set: the set is told its reach the moment after it is laid.
 */
export function ReachMark() {
  const shown = reachShownBy(useUI((s) => s.standOut))
  return shown ? <Lit shown={shown} /> : null
}
