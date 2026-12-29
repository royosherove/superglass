import type { CameraPose } from '../model/types'
import { REST_MS, SLIP_MS } from '../peek/rule'
import { countAt, stateAt } from '../record/take'
import type { At, Take } from '../record/take'
import { strengthsAt } from '../record/takeStrength'
import { bridge } from '../scene/bridge'
import { setDiveWay, setLayersLaid } from '../scene/layerDive'
import type { DiveWay, LayerStrength } from '../scene/layerDive'
import { DURATION } from '../scene/stage/constants'

/**
 * The layers of a recording as strong as they were on the screen, for the picture that is drawn, in a video and in
 * Play alike (`layersLaid`). A recording that notes how strong each layer was (../record/takeStrength.ts) says it for
 * every moment. Of one that does not, the fade is read from the camera, and this says when the view was out:
 *
 * While a recording is made and the hand rests on a neighbour in the small map of a card, the view goes out to that
 * neighbour and comes home, and the layers stay as they stood (../scene/stage/rig/dive.ts, `keptViewBegan`). This
 * says when that was, from what the recording notes of its camera and of its card, and lays it for the picture
 * that is drawn, in a video and in Play alike: the fade of the layers is then read from where the camera stood
 * before the view went out.
 *
 * WHEN THE VIEW WAS OUT. It goes once the hand has rested on a neighbour for `REST_MS`: it is out from the first
 * pose that is noted after that. The pose before is home. It is out until the camera is at home again, which comes
 * within `HOME_MS` of the pointing. Where the camera does not come home in that time the person took it or went to
 * the neighbour: the view was theirs from the moment at which they pointed no more.
 *
 * A recording that notes neither lays nothing.
 */

/** The longest that the view is on its way home after the hand left the neighbour: the slip of the hand, the move, and a second for a page that is busy. */
const HOME_MS = SLIP_MS + DURATION.fit * 1000 + 1000

/** Two poses no further apart than this, in units of the drawing, are one place. */
const ONE_PLACE = 0.01

/** From `from` until `until`, in milliseconds of the recording. */
interface Span {
  readonly from: number
  readonly until: number
}

const isAt = (home: CameraPose, pose: CameraPose): boolean =>
  [...home.position, ...home.target].every((value, at) => Math.abs(value - [...pose.position, ...pose.target][at]) <= ONE_PLACE)

/** When a neighbour was pointed at. From one neighbour straight to another is one span. */
function pointedAt(take: Take): Span[] {
  const spans: Span[] = []
  let from: number | null = null
  for (const { ms, is } of take.card ?? []) {
    if (is?.neighbour) from ??= ms
    else if (from !== null) {
      spans.push({ from, until: ms })
      from = null
    }
  }
  return from === null ? spans : [...spans, { from, until: Infinity }]
}

/** When the view was out at a neighbour or on its way home, in the order of time. */
export function viewsOut(take: Take): Span[] {
  const out: Span[] = []
  const pointed = pointedAt(take)
  for (let at = 0; at < pointed.length; at += 1) {
    const goes = countAt(take.poses, pointed[at].from + REST_MS)
    const home = take.poses[goes - 1]?.is ?? take.pose
    const from = take.poses[goes]?.ms
    if (from === undefined || !home || from < (out.at(-1)?.until ?? 0)) continue
    /** The pose that is looked at next: each is looked at once, however often the hand comes back before the view is home. */
    let next = goes + 1
    const landsAfter = (left: number): number | undefined => {
      const last = countAt(take.poses, left + HOME_MS)
      for (next = Math.max(next, countAt(take.poses, left)); next < last; next += 1) if (isAt(home, take.poses[next].is)) return take.poses[next].ms
      return undefined
    }
    let left = pointed[at].until
    let lands = landsAfter(left)
    // The hand is on a neighbour again before the view is home: it goes out once more, from the same home.
    while (at + 1 < pointed.length && pointed[at + 1].from <= (lands ?? left + HOME_MS)) {
      at += 1
      left = pointed[at].until
      lands = landsAfter(left)
    }
    if (lands !== undefined) out.push({ from, until: lands })
    else if (from <= left) out.push({ from, until: left + HOME_MS >= take.length ? Infinity : left })
  }
  return out
}

/** The height of the camera and how far it looks down. */
function standsAs({ position, target }: CameraPose): DiveWay['stood'][number] {
  const [x, y, z] = position.map((value, axis) => target[axis] - value)
  return { y: position[1], forwardY: y / (Math.hypot(x, y, z) || 1) }
}

export interface LayersLaid {
  /** Lays what the stage draws the layers by `ms` after the press. */
  at: (ms: number) => void
  back: () => void
}

/** What lays the way of the camera of `take` for each picture that is drawn of it; null where no view went out in it. */
export function viewOutLaid(take: Take): LayersLaid | null {
  const out = viewsOut(take)
  if (!take.pose || out.length === 0) return null
  const isOut = (ms: number): boolean => out.some(({ from, until }) => ms >= from && ms < until)
  const places: At<CameraPose>[] = [{ ms: 0, is: take.pose }, ...take.poses.filter(({ ms }) => !isOut(ms))]
  const stood = places.map(({ is }) => standsAs(is))
  let laid: DiveWay | null = null
  return {
    at(ms) {
      const next = { stood, upTo: Math.max(1, countAt(places, ms)), out: isOut(ms) }
      if (laid?.upTo === next.upTo && laid.out === next.out) return
      laid = next
      setDiveWay(laid)
      bridge.root?.invalidate()
    },
    back() {
      laid = null
      setDiveWay(null)
    },
  }
}

/** A picture of Play may be drawn so long before or after the moment that was laid for it, in milliseconds. */
const FRAME_MS = 100

/**
 * What lays how strong each layer of `take` was, as the take notes it; null for a take that does not. In Play the
 * stage may change to another diagram a frame before or after its layers are laid: beside the layers of the moment
 * stand those of the diagram that was shown last and of one that comes within a frame.
 */
function strengthsLaid(take: Take): LayersLaid | null {
  if (!strengthsAt(take, 0)) return null
  let shown: { here: ReadonlySet<string>; own: readonly LayerStrength[] } = { here: new Set(), own: [] }
  let left: readonly LayerStrength[] = []
  let says = ''
  return {
    at(ms) {
      const next = take.states[countAt(take.states, ms)]
      const coming = next && next.ms - ms < FRAME_MS ? (strengthsAt(take, next.ms) ?? []) : []
      const here = new Set(stateAt(take, ms).state.layers.map(({ id }) => id))
      if (here.size !== shown.here.size || [...here].some((id) => !shown.here.has(id))) left = shown.own
      const own = (strengthsAt(take, ms) ?? []).filter(({ layer }) => here.has(layer))
      shown = { here, own }
      const elsewhere = new Map([...left, ...coming].filter(({ layer }) => !here.has(layer)).map((one) => [one.layer, one]))
      const strengths = [...own, ...elsewhere.values()]
      const said = JSON.stringify(strengths)
      if (said === says) return
      says = said
      setLayersLaid(strengths)
      bridge.root?.invalidate()
    },
    back() {
      shown = { here: new Set(), own: [] }
      left = []
      says = ''
      setLayersLaid(null)
    },
  }
}

/** What lays the layers of `take` for each picture that is drawn of it; null where the stage is left to its camera. */
export function layersLaid(take: Take): LayersLaid | null {
  return strengthsLaid(take) ?? viewOutLaid(take)
}
