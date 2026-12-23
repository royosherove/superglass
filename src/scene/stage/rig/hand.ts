import type { ID } from '../../../model/types'
import { partFrame, wrapAngle } from '../math'
import type { StagePart, View, Viewport } from '../math'
import type { Closest } from './keep'

/**
 * Whose the camera is when the rig would frame by itself, and what the rig does about it (see
 * docs/design/ai-factory-spec.md 6.7). Pure: the rig reads the stores and asks here.
 *
 * The playback may hold the camera (`useRun.cameraHeld`): on a piece of work that is followed, or on the step
 * in hand, as Story has it from the moment it opens. Its moves are not the person's, so they leave the framing
 * as automatic as it was; and the rig moves nothing while the hold has something to follow.
 *
 * Two more rules of the automatic framing live here, for the same reason (the rig asks, a test answers): a
 * stage between two sizes is left alone (`sizeOnItsWay`), and a capture of the automatic framing is framed into
 * the whole stage (`framesForCapture`).
 */

/**
 * `free`: nobody holds the camera. `step`: the playback holds it on the step in hand and nothing plays: the
 * camera stands still until a step comes. `work`: the playback holds it on a piece of work that is followed,
 * or the run plays: the camera is on the move, or about to be.
 */
export type CameraHand = 'free' | 'step' | 'work'

/** What the playback says of its hold (`useRun`). */
export interface HoldState {
  cameraHeld: boolean
  followCase: number | null
  playing: boolean
}

/** Whose the camera is. Nobody holds it in Basic, nor in a capture: the camera is the exporter's then. Pure. */
export function cameraHand(run: HoldState, factory: boolean, exporting: boolean): CameraHand {
  if (!factory || exporting || !run.cameraHeld) return 'free'
  return run.followCase !== null || run.playing ? 'work' : 'step'
}

/** `stay`: nothing moves. `cut`: the framing is made at once. `glide`: with the fit's own gentle move. */
export type Follow = 'stay' | 'cut' | 'glide'

export interface FollowAsk {
  /** The free part of the stage is another than the one the last framing was made for: a card came, went or grew. */
  changed: boolean
  /** The camera is not where the automatic framing puts it: the hold moved it, and the framing is owed. */
  owed: boolean
  hand: CameraHand
  /** The stage has just opened, taken another document or changed size: it is still being laid out. */
  settling: boolean
  /** The page has given the stage another size and the camera does not know it yet (`sizeOnItsWay`). */
  resizing?: boolean
}

/**
 * What the automatic framing does at one look at the stage.
 *
 * - On a piece of work, or while the run plays, the camera is the playback's: nothing moves, and the look is
 *   taken again at the next turn.
 * - On the step in hand, at rest, a card that came is framed for at once, and the hold goes on from where the
 *   framing put the camera (it knows the move for the rig's by `framingsMade`). Where the hold itself put the
 *   camera, it stays: a step brought into view is not taken out of it again.
 * - With the camera free, a changed part is followed, and what the hold left owed is made: gently, or at once
 *   while the stage is still being laid out.
 * - On a stage between two sizes nothing moves, whoever has the camera: the cards stand where the new stage has
 *   them, the camera still draws the old one, and a part worked out of the two is no part of either. The
 *   resize that is on its way frames, once, with the boxes read afresh.
 * Pure.
 */
export function followFor(ask: FollowAsk): Follow {
  if (ask.resizing) return 'stay'
  if (ask.hand === 'work') return 'stay'
  if (ask.hand === 'step') return ask.changed ? 'cut' : 'stay'
  if (!ask.changed && !ask.owed) return 'stay'
  return ask.settling ? 'cut' : 'glide'
}

/**
 * Whether the page has given the stage another size than the camera knows of yet. `laid`: the box the page gives
 * the stage right now; `known`: the size the camera was last measured for. Between the two (the interface comes
 * back after presenting, a dock opens, the window is resized) there is a frame or more in which the cards of the
 * interface stand on the new stage and the camera draws the old one: the legend, 58 px above the foot of a
 * 614 px stage, reads as a column 164 px above the foot of a 720 px one. Nothing is measured against the other
 * then (`followFor`). A pixel is no difference. Pure.
 */
export function sizeOnItsWay(laid: { width: number; height: number } | null | undefined, known: Viewport): boolean {
  if (!laid || !(laid.width >= 1) || !(laid.height >= 1)) return false
  return Math.abs(laid.width - known.width) > 1 || Math.abs(laid.height - known.height) > 1
}

export interface CaptureAsk {
  /** The AI factory interface. Nothing floats over Basic's stage, and its pictures are what they always were. */
  factory: boolean
  /** The framing is the automatic one… */
  autoFit: boolean
  /** …but the camera is not where it puts it: the playback's hold took it to a step or to a piece of work. */
  owed: boolean
  /** The part of the stage the framing was made for (null: the whole stage). */
  framedInto: StagePart | null
  /** The framing left a strip of that part to the legend, for the names of the layers (rig/framing.ts). */
  besideLegend?: boolean
  stage: Viewport
  /** The room the stage's framing keeps at its top and at its foot for the bars, in pixels. */
  reserve: number
}

/**
 * Whether the drawing is framed anew, into the whole stage, for as long as a capture lasts:
 * the framing is the automatic one, with the camera where it puts it, and it was made for the part of
 * the stage that a card of the interface leaves free, or beside the legend. Neither is in the picture, so a
 * single picture, a clip of the diagram and the results would show the drawing beside a hole of that size.
 *
 * Not where the framing is the whole stage's already (Build with no card, presenting, the interface hidden):
 * the picture is then the stage's own, pixel for pixel, as it always was. Not once the person has placed the
 * camera, nor where the playback's hold has taken it: a picture "as the view shows it" shows what they see. Pure.
 */
export function framesForCapture(ask: CaptureAsk): boolean {
  if (!ask.factory || !ask.autoFit || ask.owed) return false
  return ask.besideLegend === true || partFrame(ask.stage, ask.framedInto, ask.reserve) !== null
}

/** Two angles are the same when they are no further apart than this, in radians: the hold never turns the camera. */
const SAME_ANGLE = 1e-3

type Look = Pick<View, 'azimuth' | 'polar' | 'perspective' | 'flat'>

/**
 * Whether a pose handed to the rig is a move of the playback's hold and not a place the person chose: the
 * camera is held, the pose is given at once, and it looks the way the camera looks already, through the same
 * lens. The hold pans and backs off and never turns (6.7); a saved view, a way out of a shape or a move of
 * Story's directed camera comes with a glide, or from another angle. Pure.
 */
export function holdsPose(hand: CameraHand, animate: boolean, was: Look, to: Look): boolean {
  return hand !== 'free' && !animate && looksAs(was, to)
}

/**
 * Whether a view looks the way another does: from the same angle, through the same lens, as flat. Where a hand
 * left the camera is a place of such a view and of no other (`Rig.builtFrom`). Pure.
 */
export function looksAs(was: Look, to: Look): boolean {
  if (was.perspective !== to.perspective || was.flat !== to.flat) return false
  return Math.abs(wrapAngle(to.azimuth - was.azimuth)) <= SAME_ANGLE && Math.abs(to.polar - was.polar) <= SAME_ANGLE
}

export interface ClosestAsk {
  /**
   * How large the ground is drawn where the camera stands, or is going (`scaleOnGround` of rig/keep.ts). 0
   * where it stood on a stage of another size, or looked from another angle: that is no measure of this one.
   */
  stands: number
  /** The scale of the view the camera stands in, or is going to. */
  scale: number
  /**
   * The size the drawing comes back to: how large the last fit of everything that was asked for draws the
   * ground on the whole stage (`sizeOnWholeStage` of rig/framing.ts: key 1, a document that opens), or where
   * the camera stood when the first shapes of an empty stage arrived (`firstOnStage`).
   */
  asked: number
  /** The stack changed under a hand at work on the drawing: a layer was added, or the stack spread, since shapes last arrived. */
  building: boolean
}

/**
 * How close a framing that the rig makes by itself may come in the AI factory interface: for a card that came
 * or went, for a stack that changed, and for a line begun on an empty stage when the stage changes size or is
 * seen from another angle (`framingUnasked`). By itself the rig never closes in on a hand at work.
 *
 * As close as the closer of two and no closer: where the camera stands; the size the drawing comes back to
 * (`ClosestAsk.asked`). So a small drawing that opened above 100 per cent gets its size back when a view's
 * card goes, also where the fit was asked for beside that card; a stack that was spread and brought back is
 * drawn as it was; and a line begun at 78 per cent, where the empty stage stood, comes back at 78 per cent:
 * 100 per cent is no allowance of its own.
 *
 * Under a hand at work a stack that changed brings the view no closer than it stands, on the ground and at the
 * point looked at: a new layer may need the view to back off, and never to close in. Pure.
 */
export function closestByItself(ask: ClosestAsk): Closest {
  if (ask.building) return { onGround: ask.stands, scale: ask.scale }
  return { onGround: Math.max(ask.stands, ask.asked), scale: Infinity }
}

/**
 * What a framing of everything is that nobody asked for as a fit: the stage changed size (a dock, a panel, the
 * window, the interface hidden or back, the other interface, presenting), or it is seen from another angle (the
 * flat view, the 3D view, a preset).
 * `asked`: it is made and remembered like a fit that was asked for, as it always was. `keep`: the line stands
 * where the hand left the camera for as long as that view shows every shape (`FramingOptions.back`), and else
 * it comes no closer than the drawing was begun at (`closestByItself`). `fill`: it fills the stage for now, and
 * the size and the place the drawing comes back to are kept.
 */
export type Unasked = 'asked' | 'keep' | 'fill'

export interface UnaskedAsk {
  /** The AI factory interface. Basic fills its stage, as it always did. */
  factory: boolean
  /** The size the drawing comes back to is where its line was begun on an empty stage (`firstOnStage`), not what a fit that was asked for gave. */
  begun: boolean
  /** Presenting: the stage is the whole window, for the room. */
  presenting: boolean
}

/**
 * A line begun on an empty stage keeps the size it was begun at through a stage of another size and another
 * angle: the fit of five shapes is 102 per cent where they were built at 78, and a dock that opens and closes
 * must not bring them there. Presenting fills the stage with it, for the room, and so does Basic, whose
 * framing is what it always was: when presenting ends, and back in the AI factory interface after a look at
 * Basic, the line is as large as it was built. A drawing whose fit was asked for (it was opened, or key 1 was
 * pressed) is fitted again, in both interfaces, as it always was. Pure.
 */
export function framingUnasked(ask: UnaskedAsk): Unasked {
  if (!ask.begun) return 'asked'
  return ask.factory && !ask.presenting ? 'keep' : 'fill'
}

/**
 * Whether the shapes that arrived are the first on the stage: it was empty until now. The fit of everything
 * that was last asked for framed nothing then, and the size it gives the empty stage is no drawing's: the
 * line that begins here is built where the camera stands, and that is the size it comes back to by itself
 * (`ClosestAsk.asked`). In a large window the empty drawing stands above 100 per cent beside its start card,
 * and the line never comes closer than that. Pure.
 */
export function firstOnStage(arrived: readonly ID[], onStage: readonly ID[]): boolean {
  const came = new Set(arrived)
  return onStage.every((id) => came.has(id))
}

export interface LeftAsk {
  /** The AI factory interface. Basic keeps no such place: its framing fills the stage, as it always did. */
  factory: boolean
  /** The framing is the automatic one. A view a person placed is theirs: the line comes back to no place of it. */
  automatic: boolean
  /** A line begun on an empty stage stands on the stage: where the hand left the camera is kept (`Rig.built`). */
  begun: boolean
  /** The first shapes of an empty stage arrived (`firstOnStage`): the line begins here. */
  begins?: boolean
  /** The camera was moved into a part of the stage that its caller named: the room beside a dialog or a card. */
  into?: boolean
}

/**
 * Whether the hand's work leaves the camera where it stands, or is going: the place a line begun on an empty
 * stage comes back to by itself (`Rig.built`). The line begins where its first shapes arrive; from there every
 * arrival, every layer more, and every least move that was asked for and moved the view (a shape the hand sent
 * to another layer, out of the window) leaves the camera anew, for as long as the
 * framing is the automatic one. Where the view was left for a shape the hand sent is where the hand's work left
 * the camera.
 *
 * Not the room made beside something that hangs over the stage (`into`): that is given back when the thing
 * has gone, and the line with it. Pure.
 */
export function leftByHandHere(ask: LeftAsk): boolean {
  return ask.factory && ask.automatic && !ask.into && (ask.begins === true || ask.begun)
}

/** `frame`: the framing is made. `wait`: it is put off, and looked at again at the next turn. `leave`: it is never made: the view stays where it is. */
export type ByItself = 'frame' | 'wait' | 'leave'

export interface ByItselfAsk {
  /** A name is being typed. */
  typing: boolean
  /** A hand is at work on the drawing and a card came or went: shapes have arrived since everything was last framed. */
  atWork: boolean
  /** What changed is not drawn in the view: a stack that changed, in the flat view. */
  unseen: boolean
  /** Everything on the stage is in view where the camera stands. */
  held: boolean
}

/**
 * What becomes of a framing the rig would make by itself, for a card or a stack, in the AI factory interface.
 *
 * After an edit the view is left where it is: the first shape of an empty drawing
 * takes the start card off the stage, and the view must not glide under the hand that has begun to work, nor
 * a moment after the name is entered. So while a name is typed nothing moves; and where everything on the
 * stage is in view, a card that comes or goes while a hand is at work frames nothing, then or afterwards. Where
 * something is out of view the framing is made: once the name is entered or left, if one is being typed. And a
 * layer that is added in the flat view, where no layer is drawn, moves nothing while everything is in view. Pure.
 */
export function framingByItself(ask: ByItselfAsk): ByItself {
  if (ask.held && (ask.typing || ask.atWork || ask.unseen)) return 'leave'
  return ask.typing ? 'wait' : 'frame'
}
