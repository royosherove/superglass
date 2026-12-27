import { useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { THRESHOLDS } from '../../factory/findings'
import { stageTies } from '../../factory/stage'
import type { StageTie } from '../../factory/stage'
import { getRoutes } from '../../geometry/routing'
import { backgroundOf } from '../../model/backgroundOf'
import type { ArchDocument, Color, ID, Vec3 } from '../../model/types'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { invalidate } from '../bridge'
import { TieLine } from '../edges/EdgeLine'
import type { EdgeLineTie, SeeOnStage } from '../edges/EdgeLine'
import { MIN_LINE_PX, TIE_PX, tieInk } from '../edges/look'
import type { EdgeTie } from '../edges/run'
import { diagramAsDrawn } from '../stage/drawn'
import { nodeUnderFloor } from '../stage/sheets/floorView'
import { STUB_PX, stubPlacePx, tiesToDraw, tieWays } from './plateLayout'
import type { TieWay } from './plateLayout'
import { signPlace } from './waitSource'

/**
 * The ties of what work waits for that no connector carries (ai-factory-toc.md, T2.4 and T9.3): the runtime's
 * `stageTies()` says which. Where no connector ties the shape that waits to what holds its work up, an **arc**
 * of the same dashes a tie on a connector has: from the one shape to the other, bowed sideways on the sheet by
 * a tenth of its length in the flat view and upward by a sixth in 3D, ending in the bar or the dot. Where the
 * other end is not on the stage (a hidden layer, left out by "show only", inside a shape), a **stub** of 24 px
 * toward it, ending in a chevron: along the connector that leads there where the diagram has one, which is then
 * not drawn itself, or toward a hidden layer only as the line that fades from this shape (`half` of
 * scene/edges); the card says where the other end is, in words.
 *
 * They are the line a connector's tie is (`TieLine` of scene/edges): in the diagram's ink, 10 px wide at every
 * zoom, in chevrons that point at what holds the work up, in the tone "bad" for a wait that never ends. They
 * test no depth and are not pointed at (their two shapes are). Nothing is drawn at a shape that is not on the
 * stage, on a layer that is hidden, a ghost or not revealed, nor where a layer's sheet that is a floor hides the
 * shape; they fade with their layers as the work does. They are the first thing to give way (`tiesToDraw`), and
 * every plate of the run is drawn over them.
 */

const NO_TIES: readonly StageTie[] = Object.freeze([])

/**
 * The way of the connector between two shapes of the diagram, from the first toward the second, whichever way
 * the connector itself runs; null where none ties them or it cannot be routed. A connector whose other end is on
 * a hidden layer is routed all the same: a stub sets out as it would.
 */
function connectorWay(doc: ArchDocument, from: ID, to: ID): readonly Vec3[] | null {
  try {
    const routes = getRoutes(doc)
    for (const id in doc.edges) {
      const edge = doc.edges[id]
      const forward = edge.source.nodeId === from && edge.target.nodeId === to
      if (!forward && !(edge.source.nodeId === to && edge.target.nodeId === from)) continue
      const samples = routes.get(id)?.samples
      if (!samples || samples.length < 2) continue
      return forward ? samples : samples.slice().reverse()
    }
  } catch {
    // A diagram whose connectors cannot be routed has no way to follow: the stub points straight at the other end.
  }
  return null
}

/** The stage's ties this frame; a contract that fails has none, and the drawing stays whole. */
function tiesNow(): readonly StageTie[] {
  try {
    const ties: unknown = stageTies()
    return Array.isArray(ties) ? (ties as readonly StageTie[]) : NO_TIES
  } catch {
    return NO_TIES
  }
}

/** What of a tie makes its way: the same words while it is the same line. */
function wayKey(ties: readonly StageTie[]): string {
  let key = ''
  for (const tie of ties) key += `${tie.id}\u0001${tie.from}\u0001${tie.to ?? ''}\u0001${tie.end}\u0001${tie.never ? 1 : 0}\u0000`
  return key
}

/**
 * How far the dashes of a tie of the stage have travelled this frame, in dashes (`StageTie.travel`: 0 where the
 * stage writes none, and its chevrons then point and stand still); null when the stage no longer hands that tie
 * over among those that are drawn. The lines are made through React, a frame after the stage's list changes, so
 * each line asks for itself: a tie that has gone is not in the very next picture. A picture taken without the
 * run (`hideRun`) is drawn at once, before React has taken the lines away, and has none of them.
 */
function travelNow(id: string): number | null {
  for (const tie of tiesToDraw(tiesNow(), THRESHOLDS.ties)) {
    if (tie.id !== id) continue
    const travel: unknown = (tie as { travel?: unknown }).travel
    return typeof travel === 'number' && Number.isFinite(travel) ? travel : 0
  }
  return null
}

const stubStart = { x: 0, y: 0 }
const stubEnd = { x: 0, y: 0 }
const stubPiece = { a: stubStart, b: stubEnd }

/**
 * Where a stub begins, as a shift from the start of its way in world units, written into `shift`. It stands at
 * its shape (T2.4): where its way leaves the shape, and moved only to come clear of the shape's sign and of the
 * words beside it (as the signs' seat laid them out in the last drawing): along its way, or a few pixels to the
 * side of it on the sheet, never further than the stub is long (`stubPlacePx`). No shift where the shape wears no
 * sign and where the stub is clear as it is.
 */
function stubBegins(way: TieWay, see: SeeOnStage, pixel: number, shift: { x: number; y: number; z: number }): void {
  let sign: ReturnType<typeof signPlace> = null
  try {
    sign = signPlace(way.nodes[0])
  } catch {
    return
  }
  if (!sign || !(pixel > 0)) return
  const [a, b] = way.way
  const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  if (!(far > 1e-9)) return
  const ux = (b.x - a.x) / far
  const uy = (b.y - a.y) / far
  const uz = (b.z - a.z) / far
  // To the side of its way on the sheet: to the right of the way it runs, seen from above; east for a way that is upright.
  const level = Math.hypot(ux, uz)
  const sx = level > 1e-6 ? -uz / level : 1
  const sz = level > 1e-6 ? ux / level : 0
  // How a step along the way and a step to its side are seen on the stage, in pixels: a sheet seen at a slant
  // shortens and skews the step to the side, so a place so many pixels beside the way is worked out from both.
  const long = STUB_PX * pixel
  if (!see(a.x, a.y, a.z, stubStart)) return
  const ox = stubStart.x
  const oy = stubStart.y
  if (!see(a.x + ux * long, a.y + uy * long, a.z + uz * long, stubEnd)) return
  const ax = (stubEnd.x - ox) / STUB_PX
  const ay = (stubEnd.y - oy) / STUB_PX
  if (!see(a.x + sx * long, a.y, a.z + sz * long, stubEnd)) return
  const bx = (stubEnd.x - ox) / STUB_PX
  const by = (stubEnd.y - oy) / STUB_PX
  const along = Math.hypot(ax, ay)
  if (!(along > 1e-6)) return
  const dx = ax / along
  const dy = ay / along
  const det = ax * by - ay * bx
  // The shift in the world, in pixels' worth, that is seen as `begins` px along the way and `aside` px to its right.
  const worldOf = (begins: number, aside: number): { along: number; side: number } => {
    if (Math.abs(det) < 1e-6) return { along: begins / along, side: 0 }
    const wx = begins * dx - aside * dy
    const wy = begins * dy + aside * dx
    return { along: (wx * by - wy * bx) / det, side: (ax * wy - ay * wx) / det }
  }
  const piece = (begins: number, aside: number): typeof stubPiece | null => {
    const at = worldOf(begins, aside)
    const x = a.x + (ux * at.along + sx * at.side) * pixel
    const y = a.y + uy * at.along * pixel
    const z = a.z + (uz * at.along + sz * at.side) * pixel
    if (!see(x, y, z, stubStart)) return null
    if (!see(x + ux * long, y + uy * long, z + uz * long, stubEnd)) return null
    return stubPiece
  }
  const place = stubPlacePx(piece, TIE_PX / 2, sign)
  const at = worldOf(place.begins, place.aside)
  shift.x = (ux * at.along + sx * at.side) * pixel
  shift.y = uy * at.along * pixel
  shift.z = (uz * at.along + sz * at.side) * pixel
}

function StageTieLine({ way, ink }: { way: TieWay; ink: { ink: Color; never: Color } }) {
  const tie = useMemo<EdgeLineTie>(() => {
    const tied: EdgeTie = { toward: 'to', travel: 0, end: way.end, never: way.never }
    return {
      now: () => {
        // Only for as long as the stage hands it over: this frame's list, not the one the line was made from.
        const travel = travelNow(way.id)
        if (travel === null) return null
        const doc = diagramAsDrawn()
        // Drawn over everything, it asks what the depth buffer cannot: whether a floor hides its shape.
        for (const id of way.nodes) {
          const node = doc.nodes[id]
          if (!node || nodeUnderFloor(doc, node)) return null
        }
        tied.travel = travel
        return tied
      },
      way: way.way,
      ink,
      fade: { layers: way.layers, opacity: 1 },
      id: way.id,
    }
  }, [way, ink])
  const stubFrom = useCallback((see: SeeOnStage, pixel: number, shift: { x: number; y: number; z: number }) => stubBegins(way, see, pixel, shift), [way])
  const stub = way.kind === 'stub'
  return <TieLine tie={tie} width={0} least={MIN_LINE_PX} anchor={way.way[0]} over stub={stub ? STUB_PX : undefined} stubFrom={stub ? stubFrom : undefined} />
}

export function WaitTies() {
  const doc = useDocWithShapesOnStage()
  const flat = useUI((s) => s.viewMode === '2d')
  const shownOnly = useUI((s) => s.shownNodeIds)
  const [ties, setTies] = useState<readonly StageTie[]>(NO_TIES)
  const held = useRef('')
  // After the playback has been advanced: the ties of this frame's picture. Which there are changes with the
  // run, not through React, so the list is looked at every frame and kept only when it has changed.
  useFrame(() => {
    const now = tiesToDraw(tiesNow(), THRESHOLDS.ties)
    const key = wayKey(now)
    if (key === held.current) return
    held.current = key
    setTies(now.length === 0 ? NO_TIES : now.slice())
  })
  const background = backgroundOf(doc)
  const ink = useMemo(() => ({ ink: tieInk(background, false), never: tieInk(background, true) }), [background])
  const ways = useMemo(
    () => (ties.length === 0 ? [] : tieWays(ties, doc, flat, (id) => shownOnly === null || shownOnly.includes(id), (from, to) => connectorWay(doc, from, to))),
    [ties, doc, flat, shownOnly],
  )
  // Lines that are made while the stage is at rest (a shape selected, a layer hidden) are drawn on a frame of their own.
  useEffect(() => {
    invalidate()
  }, [ways])
  return (
    <group name="wait-ties">
      {ways.map((way) => (
        <StageTieLine key={`${way.kind}:${way.id}`} way={way} ink={ink} />
      ))}
    </group>
  )
}
