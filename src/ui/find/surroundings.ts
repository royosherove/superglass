import { currentDoc } from '../../commands/context'
import { contentBounds } from '../../model/geometry'
import type { Box3 } from '../../model/geometry'
import { neighboursOf } from '../../model/neighbours'
import type { ID } from '../../model/types'
import { bridge } from '../../scene/bridge'
import { boxCorners, shapesBox } from '../../scene/stage/bounds'
import { BAR_ROOM, FIT_PADDING } from '../../scene/stage/constants'
import { freeNow } from '../../scene/stage/freeNow'
import { fitRoom, poseToView, viewProjector } from '../../scene/stage/math'
import type { PoseView, StagePart, Viewport } from '../../scene/stage/math'
import { frameContent, shapesOnStage } from '../../scene/stage/rig/framing'
import { NAME_FLOOR } from '../../scene/names/nameRules'
import { apartOnStage } from '../../store/apartOnStage'
import { useUI } from '../../store/uiStore'
import { frameOf } from './frame'
import type { Box, Drawn, Frame } from './frame'

/**
 * A GOING BY THE FINDER FRAMES THE ITEM WITH ITS RELATED SURROUNDINGS, in the flat view and in 3D:
 * the shape gone to and the shapes its connectors join it to (`neighboursOf`, the one list the
 * small map reads), by the camera rig's own fit, in one move, the camera's angle kept. What is framed, and how
 * close, is ./frame.ts; here the picture is read for it and the rig is asked.
 *
 * A name is read where its letters are as tall as the names' own floor (`NAME_FLOOR`, the size under which a
 * name is drawn a second time).
 */

/** The picture as the view draws it now: the view itself, the stage's size, and where a box of the drawing stands in it. */
interface Picture {
  view: PoseView
  /** Whether the view is drawn through a lens: what is nearer is larger. */
  lens: boolean
  size: Viewport
  boxOf: (box: Box3) => Box
}

/**
 * The picture by the rig's own reckoning of the view, WITHOUT the lens: a box in the stage's pixels by its
 * corners. A shape behind a lens has no place on the screen, and the frame is of sizes held against each other,
 * which the rig's fit then draws through whatever lens there is. Null where there is no stage to measure.
 */
function pictureNow(): Picture | null {
  const size = bridge.root?.size
  const pose = bridge.camera?.getPose()
  if (!size || !pose || !(size.width > 0) || !(size.height > 0)) return null
  const view = poseToView(pose, size.height)
  const draws = viewProjector(view, size, null)
  return {
    view,
    lens: pose.projection === 'perspective',
    size,
    boxOf: (box) => {
      const at = boxCorners(box).flatMap((corner) => draws(corner) ?? [])
      const x = Math.min(...at.map((point) => point.x))
      const y = Math.min(...at.map((point) => point.y))
      return { x, y, width: Math.max(...at.map((point) => point.x)) - x, height: Math.max(...at.map((point) => point.y)) - y }
    },
  }
}

/**
 * Whether a frame of shapes still shows the name read once the rig's fit has drawn it THROUGH THE LENS: the fit
 * backs off until the nearest shape is held, so shapes that stand on layers far apart come out smaller than
 * the picture without a lens reckons. The fit's own reckoning is asked (`frameContent`). Without a lens the
 * frame's own reckoning is exact.
 */
function readThroughTheLens(frame: Exclude<Frame, string>, picture: Picture, readAt: number): boolean {
  if (!picture.lens) return true
  const fitted = frameContent(frame.ids, picture.view.azimuth, picture.view.polar, picture.size, { spatial: true, lens: true, into: frame.into })
  return !fitted || fitted.scale >= readAt
}

/**
 * The frame of a shape of the open diagram as the picture has it (`frameOf`). The shapes a frame counts are the
 * ones on the stage (`shapesOnStage`): a neighbour on a hidden layer is not looked for. Through a lens the
 * furthest neighbour held is let go, one at a time, until the name is read (`readThroughTheLens`). `free`: the
 * part of the stage that is free for the frame.
 */
function frameIn(picture: Picture, id: ID, free: StagePart | null): Frame {
  const doc = apartOnStage(currentDoc())
  const { viewMode, showUI } = useUI.getState()
  const spatial = viewMode === '3d'
  const onStage = shapesOnStage(doc)
  const drawn = (shape: ID): Drawn => ({ id: shape, box: picture.boxOf(shapesBox(doc, [shape], spatial)) })
  const joined = new Set(neighboursOf(doc, id).map((neighbour) => neighbour.other.id))
  const readAt = NAME_FLOOR / doc.nodes[id].style.fontSize
  const asked = {
    shape: drawn(id),
    body: picture.boxOf(contentBounds(doc, [id])),
    whole: picture.boxOf(shapesBox(doc, onStage, spatial)),
    stage: fitRoom(picture.size, free, showUI ? BAR_ROOM : 0),
    air: FIT_PADDING.selection,
    reads: readAt / picture.view.scale,
  }
  let neighbours = onStage.filter((shape) => joined.has(shape)).map(drawn)
  for (;;) {
    const frame = frameOf({ ...asked, neighbours })
    if (typeof frame === 'string' || frame.ids.length === 1 || readThroughTheLens(frame, picture, readAt)) return frame
    const furthest = frame.ids[frame.ids.length - 1]
    neighbours = neighbours.filter((neighbour) => neighbour.id !== furthest)
  }
}

/** What a going to a shape of the open diagram asks of the camera: reckoned once, and not sent before `send`. */
export interface Going {
  /** `'framed'`: the shape with what is held with it; `'whole'`: the whole drawing; `'held'`: nothing, the view holds that frame already. */
  asks: 'held' | 'whole' | 'framed'
  /** Sends the camera there, in one move of the rig's own fit; nothing where the view holds the frame. */
  send: () => void
}

/**
 * Sends the camera to a shape of the open diagram with its surroundings (`surroundingsOf`), and says what it
 * asked (`Going.asks`); null where there is no stage to measure.
 */
export function frameWithSurroundings(id: ID, room?: StagePart | null): Going['asks'] | null {
  const going = surroundingsOf(id, room)
  going?.send()
  return going?.asks ?? null
}

/**
 * The frame of a shape of the open diagram with its surroundings, as a going that is not sent yet: whoever asks
 * knows where the camera will go before it goes (./go.ts: what is selected and said is of the view the going
 * ENDS in). Null where there is no stage to measure.
 *
 * `room`: the part of the stage the caller has free for the frame (the small map's peek: beside its card, so
 * that no neighbour comes to stand under it; null: the whole stage). It stands in the place of what the bars
 * and cards leave free now, and the whole drawing is fitted INTO it: a place the caller chose, so the rig does
 * not take that fit for its automatic framing. Left out: what the interface leaves free now, and the whole
 * drawing as "Fit" frames it.
 */
export function surroundingsOf(id: ID, room?: StagePart | null): Going | null {
  const picture = pictureNow()
  if (!picture) return null
  const frame = frameIn(picture, id, room === undefined ? freeNow(true) : room)
  if (frame === 'held') return { asks: frame, send: () => {} }
  if (frame === 'whole') return { asks: frame, send: () => (room ? bridge.camera?.fit('all', { into: room }) : bridge.camera?.fit('all')) }
  return { asks: 'framed', send: () => bridge.camera?.fit(frame.ids, { into: frame.into }) }
}
