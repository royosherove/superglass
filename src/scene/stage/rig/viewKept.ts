import { wrapAngle } from '../math'
import type { StagePart, View, Viewport } from '../math'
import type { CameraHand } from './hand'

/**
 * The view a person has, kept once and given back exactly (`CameraApi.keepView`, `giveViewBack`,
 * `forgetKeptView`): what the small map's showing where a neighbour is stands on. Pure: the rig reads its own
 * memory and the stores and asks here; a test answers.
 *
 * A pose alone is not "where I was". The rig remembers of a person's view whether its framing is the automatic
 * one, what it was made for, the size and the place the drawing comes back to, whether a hand is at work, and
 * what the zoom's read-out says; a view that is given back without them follows no shape that arrives after,
 * loses the place of a line begun on an empty stage, and says another zoom for the same picture.
 */

/** The legend, with its air, that a framing was made with (null: none stood there), and whether the drawing was framed beside it for the names of the layers. */
export interface BesideLegend {
  legend: StagePart | null
  strip: boolean
}

/** What the rig remembers of the framing a person has, beside where the camera is (the fields of `Rig` by their names). */
export interface FramingMemory {
  autoFit: boolean
  owed: boolean
  framedInto: StagePart | null
  framedBeside: BesideLegend
  askedOnGround: number
  built: View | null
  atWork: boolean
  madeRoom: boolean
}

/** A view that is kept: everything that comes back with it. */
export interface KeptView {
  /** Where the camera was going when the view was kept: where it stood, or the end of a move in the air. */
  view: View
  /** The size the stage had: on a stage of another size that view is no place (`homeIsAPlace`). */
  stage: Viewport
  memory: FramingMemory
  /** What the zoom's read-out says at that view, as a scale; null where it says the camera's own scale on arrival (`readoutAtGoal`). */
  readout: number | null
}

/** The way home of a kept view, from the call of `giveViewBack` until the camera has landed or was taken from it. */
export interface WayHome {
  landed: Promise<void>
  /** Resolves `landed`: the camera is home, or the view is somebody's again. */
  resolve: () => void
}

/** The rig's one keeper: the view that is kept, for whom, and whether it is on its way home. */
export interface Keeper {
  kept: KeptView
  /** Told once when the person takes the camera while the view is out; the newer caller's stands for the older's. */
  taken: () => void
  /** Null while the view is out: from `keepView` until `giveViewBack` is called. */
  home: WayHome | null
  /** Shapes arrived, or the stack changed, since the view was kept (`owedAtHome`). */
  arrived: boolean
}

/** A way home whose promise is still open. */
export function wayHome(): WayHome {
  let resolve = (): void => {}
  const landed = new Promise<void>((done) => {
    resolve = done
  })
  return { landed, resolve }
}

export interface KeepAsk {
  /** Whose the camera is (`cameraHand`). */
  hand: CameraHand
  /** A capture renders: the camera is the exporter's. */
  exporting: boolean
  /** A diagram is on its way onto the stage (`ui.diagramTransition`). */
  arriving: boolean
  /** A drag is in hand (`ui.gesture`). */
  dragging: boolean
  /** A turn of the wheel still glides. */
  gliding: boolean
  /** The controls still ease toward where the last drag left the camera. */
  easing: boolean
  /** How many fingers or buttons are down on the stage. */
  fingers: number
}

/**
 * Whether the view may be kept now. Not while the camera is not the person's (the playback holds it on the
 * step in hand or follows a piece of work; a capture renders), nor while a diagram is on its way onto the
 * stage or a drag is in hand; and not while the person's own move still runs: a view kept in the middle of a
 * glide is a place the person never stood at, and going out from it would cut the glide off. The caller asks
 * again at the next frame. A move the rig sent (a least move, a fit, the way home) is no refusal: its goal is
 * what is kept.
 */
export function mayKeepView(ask: KeepAsk): boolean {
  if (ask.hand !== 'free' || ask.exporting) return false
  if (ask.arriving || ask.dragging) return false
  return !ask.gliding && !ask.easing && ask.fingers === 0
}

export interface ReadoutAsk {
  /** The camera is being sent somewhere: the read-out says its own scale when it arrives (`Rig.placing`). */
  placing: boolean
  /** The view kept is a parallel one, which has one zoom: the camera's. */
  parallel: boolean
  /** A zoom from the keys or a button is in the air: the read-out moves with the camera, frame by frame. */
  zooming: boolean
  /** What the read-out says now, as a scale. */
  shown: number
  /** The camera's own scale now, and at the end of the move in the air (the same at rest). */
  scaleNow: number
  scaleGoal: number
}

/**
 * What the zoom's read-out says where the camera is going, as a scale; null where it says the camera's own
 * scale on arrival. Through the lens the read-out is not the camera's scale (`Rig.shownScale`): at rest, after
 * a pan, an orbit or a least move (whose factor is applied when it is asked for) it is what it says now; with a
 * zoom from the keys in the air it is on its way, by the factor the camera still has to go.
 */
export function readoutAtGoal(ask: ReadoutAsk): number | null {
  if (ask.placing || ask.parallel) return null
  return ask.zooming && ask.scaleNow > 0 ? ask.shown * (ask.scaleGoal / ask.scaleNow) : ask.shown
}

/** Two views have the same look (how much lens, how flat) when they are no further apart than this: `SAME_LOOK` of Rig.ts, which the capture's way back reads. */
const SAME_LOOK = 1e-6

/**
 * Whether home is still a place: the stage has the size, and the look, it had when the view was kept. On a
 * stage of another size the same view shows another picture, and from another look there is no way back to it:
 * the memory comes home, the camera does not (as after a capture, `Rig.backFromCapture`).
 */
export function homeIsAPlace(kept: Pick<KeptView, 'view' | 'stage'>, stage: Viewport, look: Pick<View, 'perspective' | 'flat'>): boolean {
  if (stage.width !== kept.stage.width || stage.height !== kept.stage.height) return false
  return Math.abs(kept.view.perspective - look.perspective) <= SAME_LOOK && Math.abs(kept.view.flat - look.flat) <= SAME_LOOK
}

export interface OwedAsk {
  /** A framing is owed already (`Rig.owed`), and the framing is the automatic one (`Rig.autoFit`): the memory that came home. */
  owed: boolean
  autoFit: boolean
  /** Shapes arrived, or the stack changed, between `keepView` and the landing at home. */
  arrived: boolean
}

/**
 * Whether a framing is owed once the view is home. What arrived while the view was kept moved nothing (the rig
 * frames nothing by itself then): where the framing that came home is the automatic one, that framing is owed,
 * and the next look at the stage makes it. A view a person placed owes nothing.
 */
export function owedAtHome(ask: OwedAsk): boolean {
  return ask.owed || (ask.arrived && ask.autoFit)
}

/** Nearer than this, in pixels on the screen, in radians and as a share of the scale, a camera stands at a view. */
const STANDS_WITHIN = 1e-9

/** Whether a camera at rest stands at a view already, whole turns apart: the way there is then no move at all. */
export function standsAt(now: View, view: View): boolean {
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= STANDS_WITHIN
  if (!near(wrapAngle(now.azimuth - view.azimuth), 0) || !near(now.polar, view.polar)) return false
  if (!near(now.perspective, view.perspective) || !near(now.flat, view.flat)) return false
  return near(now.scale / view.scale, 1) && now.target.distanceTo(view.target) * view.scale <= STANDS_WITHIN
}
