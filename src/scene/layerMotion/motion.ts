import type { ID, Vec2 } from '../../model/types'
import { easeInOut } from '../../remote/glide'
import { ARRIVE_MS, easeOut, LEAVE_MS } from '../liveChanges'
import { releaseAhead, RELEASE_MS } from '../layerCarry/feel'
import type { Held } from '../layerCarry/feel'
import { DURATION } from '../stage/constants'
import { FIRST_FRAME, LONGEST_FRAME } from '../stage/rig/Motion'
import { PULSE_MS } from '../stage/sheets/pulse'
import { wallClock } from '../stage/sheets/wallClock'
import type { LayerChanges, LayersBack, LayerWent, StackChanges } from './changes'
import { fieldAt, inPlace } from './field'
import type { FieldLook } from './field'

/**
 * Shapes on their way to another layer: a shape that a shortcut sends to another layer is seen moving there.
 *
 * The document changes at once, as it always did: one undo step, and the next key is heard at once. For a third
 * of a second the EYE is shown the shape on its way. This file keeps how far from its end place each such shape
 * is drawn and which place it left, and it is the only place that knows. It draws nothing: a shape reads
 * `nodeRise` in its frame callback (scene/nodes/NodeMesh.tsx), the marks read `layersToGo` and `placeLeft`
 * (./TravelMarks.tsx), and the stage keeps frames coming while `layerMotionFrame` answers true
 * (scene/LayerSheets.tsx). The clock is the wall's and is passed in, as in scene/liveChanges.ts.
 *
 * A COURSE'S TIME BEGINS WITH THE FIRST FRAME THAT DRAWS IT, not with the act. The app's own work for a key
 * leaves the stage without a frame for a while (a twentieth of a second in a built app, a tenth and more where
 * it is served for development), and a course that ran through it was next drawn a good part of its way on:
 * at a second press, which goes on at speed, most of the way in one frame. So the first frame after an act
 * draws the shape where its course begins, and the whole course is seen.
 *
 * A FRAME IS A PICTURE OF ONE MOMENT, the one `layerMotionFrame` is told: nothing that is drawn reads a clock
 * of its own. Whoever asks while the frame is drawn and names no moment is answered for that one, so every
 * shape of an act is the same share of its way on, and the marks and the bar over the selection belong to
 * the same picture. AN ACT finds a shape that is on its way where the wall's clock has it by then, as it always
 * did: what the course covered while the app worked on the act is not drawn, and the first frame after the act
 * shows the shape that much further on. Finding it where the last frame drew it was tried and taken out: the
 * shape then stood still for a picture at every later press and crossed as much again in the next.
 * A course that keeps its place AND its speed at a later act is not built.
 *
 * WHERE THE VIEW FOLLOWS A SEND (./follow.ts) the courses of that act take the camera's own time and run its
 * curve (`WITH_THE_VIEW_MS`): the two begin with the same frame and end together, so the shape never goes back
 * on the page. This file is the one place that says how long a send takes.
 *
 * AND THE LAYERS THEMSELVES: a layer made for a shape is seen being made, as a force field forms, and a
 * layer that is removed is seen going the same way.
 * A layer that an act made FORMS: its sheet opens from a place in plan, by the one course
 * of ./field.ts (IN PLACE where the act says that the outline of the layer to be stood there: at the sheet's
 * size from its first frame). One that an act removed LEAVES: its sheet is drawn a moment longer and runs the
 * same course backwards. And every layer that stands at another height for it SLIDES there, with the shapes on it: such a
 * shape RIDES, which is a course like a travel's and joins one, but it left no place and no mark is drawn for it.
 * All of it by the same clock and the same frame's moment as the shapes; a sheet reads `sheetField` and
 * `sheetSlide` in its frame callback (scene/stage/sheets/LayerSheet.tsx), and React reads `sheetsOnTheirWay`
 * for the sheets it must draw lit or a moment longer (scene/LayerSheets.tsx).
 *
 * AND A LAYER THAT COMES BACK: one that was hidden in this window and is on the stage again comes down from over
 * the top edge of the stage (./fromTheTop.ts says from how high). Its sheet slides and the shapes on it ride, from
 * one height and by the time of a send: nothing new reads it. One return at a time: the next layer that comes
 * back finds one that is still on its way and puts it at its end at once (`landReturns`).
 *
 * AND A STACK THAT CLOSES AFTER A SEND (the last shape of a layer, sent on, "travels and
 * the emptied layer goes as it leaves"). Where the layer a shape left goes in the same act and the layer it
 * lands on comes down by as much, a course to its end place would be no way at all. So the act's shapes travel
 * in the stack as the act found it, and what closes WAITS (`waits`): it stands over its end place until the
 * courses of the act are run, and the frame that finds them run sets it out from there, from rest.
 *
 * AND WHAT A HAND HOLDS: a shape carried to another layer moves with the drag, as if it were held in jelly.
 * While the button is down the carry (scene/layerCarry/carry.ts) says at every move of the
 * pointer how far over its place in the document each carried shape is held (`holdShapes`): a hold is no course,
 * it runs by no clock, and with the hand still the stage rests. Where the held place jumps (the layer let go)
 * the shape is put on a course from where the eye has it to the new held place, and when the hand lets go
 * (`letGoOfShapes`) on a course back to its place in the document. Such a course says that it CAME FROM A HAND:
 * the carry showed where the shape came from, so no mark of a place left is drawn for it, through the act that
 * follows too. That act finds the shape where it is drawn and `setOut` sums the two: nothing plays twice.
 * WHAT IS DRAWN ON A SHAPE IN HAND AND READS NO FRAME (its connectors: scene/handles/carried.ts) hears
 * `onShapesInHand` and reads `shapesInHand`: where the last frame drew each shape a hand holds or has just let go of.
 */

/** How long a shape takes to another layer, one layer or five: it lands as the sheet it lands on settles. */
export const TRAVEL_MS = PULSE_MS
/** And how long where the view follows the send: as long as the camera's least move, which runs beside it (stage/Rig.ts). */
const WITH_THE_VIEW_MS = DURATION.fit * 1000
/**
 * The camera counts the frame that first draws a move of its own as a sixtieth of a second (`step` of
 * stage/rig/Motion.ts), so a course that goes with it is that far on in its own first frame. The two are then the
 * same share of their way on in every picture: on the page a shape's place is the small difference of two large
 * moves, and a camera one frame ahead took the shape down the page before it rose.
 */
const CAMERA_FIRST_FRAME_MS = FIRST_FRAME * 1000
/**
 * And it counts no later frame as longer than a tenth of a second (the same `step`), so where frames come more
 * slowly (a machine that draws in software, a busy one) its move takes longer than its time by the wall's clock.
 * A course that goes with it waits with it: by the wall's clock alone the shape was at its end place while the
 * view was still on its way there, and came back down the page with the view.
 */
const CAMERA_FRAME_MOST_MS = LONGEST_FRAME * 1000

interface Course {
  /** How far over its end place the shape was drawn when the course began, in units of the diagram (below 0: under it). */
  rise: number
  /** The same in layers of the stack. */
  layers: number
  /**
   * The height of the place the shape left: where the eye last had it at rest, however many acts have sent it on
   * since. Null for what was sent nowhere: a shape whose layer slid under it, and a sheet.
   */
  leftAt: number | null
  /** When the stage first drew the course; null until it has. */
  at: number | null
  /** The eye had the shape on its way when the course began: it starts at speed, where a course from rest starts gently. */
  joined: boolean
  /** The view follows the send that began the course: it takes the camera's time and starts gently with it, joined or not. */
  withTheView: boolean
  /**
   * The course came from a hand: by which way (a release to another held place, or the hand's letting go), and
   * how much of a spring's swing past its place is drawn (`swingOf` of layerCarry/feel.ts). Left out for an act's.
   */
  hand?: { way: HandWay; swing: number }
  /**
   * How far over its end place what the course carries stands when the course is run, until the stack closes
   * under it (`closing` of `beginLayerMotion`). Left out where nothing waits.
   */
  waits?: number
  /** The course of a layer that comes back onto the stage, or of a shape on it: the next return puts it at its end at once. */
  returns?: true
}

/** Layers that come back onto the stage, and the height over their places they come down from, in units of the diagram. */
export type LayersReturn = LayersBack & { height: number }

/**
 * How a shape goes where a hand's hold changes or ends. `spring`: the layer let go, or nothing is sent: quick,
 * a little past its place, and back. `plain`: a lean taken up or let go of: no wobble. `travel`: a send follows:
 * the keeper's ordinary course from rest, which that act's course is summed with.
 */
type HandWay = 'spring' | 'plain' | 'travel'

/** What a course is begun with: the moment its act finds what is under way at, and whether the view follows that act. */
interface Act {
  now: number
  withTheView: boolean
}

const courses = new Map<ID, Course>()
/** How far over its place in the document a hand holds each shape it holds: the held sheet less the shape's own, and the jelly's give. */
const holds = new Map<ID, Held>()
/** The shapes a hand holds, and those it let go of that no frame has drawn at rest since. */
const handled = new Set<ID>()
/** How far over its place the last frame drew each of them: the same object until a frame draws one elsewhere; null where there is none. */
let inHand: ReadonlyMap<ID, number> | null = null
const handListeners = new Set<() => void>()
/** The sheets on their way to another height, by layer: a sheet and the shapes that ride on it keep one course. */
const sliding = new Map<ID, Course>()

/** A sheet on the one course of the field's look (./field.ts): one that forms runs it forwards, one that leaves backwards. */
interface FieldCourse {
  /** The place in plan the field opens from or closes to. */
  origin: Vec2
  /** How much of the course the sheet had behind it when this began: 0 nothing of it, 1 the sheet whole. */
  from: number
  /** When the stage first drew it; null until it has. */
  at: number | null
}

/** The sheets that form; `inPlace` where one forms out of an outline that stood at its size (./field.ts, `inPlace`). */
const forming = new Map<ID, FieldCourse & { inPlace: boolean }>()
const leaving = new Map<ID, FieldCourse & { went: LayerWent }>()

/**
 * `moving` while a shape is on its way; `settling` from the frame that first found none until one frame more
 * has been drawn (a shape that asked before the keeper was told of that frame is drawn at rest in that one).
 */
let stage: 'rest' | 'moving' | 'settling' = 'rest'

/**
 * The moment the stage last drew a frame for: where the eye has every shape. Until a first frame no course has
 * a time, and nothing that is asked depends on the moment.
 */
let seenAt = 0

/** How much of the time the frame before that one took the camera did not count, in ms (`CAMERA_FRAME_MOST_MS`). */
let uncounted = 0

/** The shapes on their way to another layer, as React reads them: the same array until something begins or ends. */
let travelling: readonly ID[] = []

/** The sheets React draws for a motion: the ones that form, and the ones that left the document and are drawn a moment longer. */
export interface SheetsOnTheirWay {
  forming: readonly ID[]
  leaving: readonly LayerWent[]
}

let onTheirWay: SheetsOnTheirWay = { forming: [], leaving: [] }
const listeners = new Set<() => void>()

/** Tells React what began or ended: of the shapes, of the sheets, or of both in one telling. */
function tell(shapes: boolean, sheets: boolean): void {
  // A shape that only rides left no place: no mark is drawn for it, so the marks' list does not name it.
  if (shapes) travelling = [...courses].filter(([, course]) => course.leftAt !== null).map(([id]) => id)
  if (sheets) onTheirWay = { forming: [...forming.keys()], leaving: [...leaving.values()].map((course) => course.went) }
  for (const listener of [...listeners]) listener()
}

/** How long a course takes from the first frame that draws it. */
function takes(course: Course): number {
  if (course.hand?.way === 'spring' || course.hand?.way === 'plain') return RELEASE_MS
  return course.withTheView ? WITH_THE_VIEW_MS : TRAVEL_MS
}

/** Whether the eye still sees the course under way at `now`: one that no frame has drawn yet has all of its time before it. */
function underWay(course: Course, now: number): boolean {
  return course.at === null || now - course.at < takes(course)
}

/** The course a shape, or a sheet (`on` is the sheets' map), is seen on at `now`, if it is on its way. */
function courseOf(id: ID, now: number, on: Map<ID, Course> = courses): Course | undefined {
  const course = on.get(id)
  return course && underWay(course, now) ? course : undefined
}

/** The share of its way a course under way still has before it: 1 as it begins, towards 0 at its end. */
function ahead(course: Course, now: number): number {
  if (course.at === null) return 1
  const t = (now - course.at) / takes(course)
  if (course.hand?.way === 'spring') return releaseAhead(t, course.hand.swing)
  if (course.hand?.way === 'plain') return 1 - easeOut(t)
  return 1 - (course.joined && !course.withTheView ? easeOut(t) : easeInOut(t))
}

/**
 * Whether the eye has the shape moving on this course: a frame has drawn it on its way, or it was moving when
 * the course began. An act that comes before any frame showed the one before it finds the shape at rest still.
 */
function seenMoving(course: Course): boolean {
  return course.at !== null || course.joined
}

/**
 * How far over its end place the eye has a shape (or a sheet: `on` is the sheets' map) at `now`, in units of the
 * diagram: what is left of the course it is seen on, and what waits for that course to be run.
 */
function over(id: ID, now: number, on: Map<ID, Course> = courses): number {
  const kept = on.get(id)
  if (!kept) return 0
  return (underWay(kept, now) ? kept.rise * ahead(kept, now) : 0) + (kept.waits ?? 0)
}

/** Where the eye has a shape that a hand holds, over its place in the document: its held place, and what is left of a release toward it. */
function heldNow(id: ID, hold: Held, now: number): Held {
  const course = courseOf(id, now)
  return { units: hold.units + over(id, now), layers: hold.layers + (course ? course.layers * ahead(course, now) : 0) }
}

/**
 * How far over its end place a shape is drawn, in units of the diagram (below 0: under it): 0 for a shape that
 * is not on its way. In the frame the stage last drew, where no other moment is named. Cheap: call it every frame.
 */
export function nodeRise(id: ID, now: number = seenAt): number {
  const hold = holds.get(id)
  if (hold) return heldNow(id, hold, now).units
  return over(id, now)
}

/** The same in layers of the stack: how many the shape is still drawn from the one it lands on, at a spread of 0 too. */
export function layersToGo(id: ID, now: number = seenAt): number {
  const hold = holds.get(id)
  if (hold) return heldNow(id, hold, now).layers
  const course = courseOf(id, now)
  return course ? course.layers * ahead(course, now) : 0
}

/**
 * The height of the place a shape on its way left, in units of the diagram: where the eye last had it at rest,
 * however many acts have sent it on since (for a shape that an act sent back, the place it goes back to). Null
 * for a shape that is not on its way.
 */
export function placeLeft(id: ID, now: number = seenAt): number | null {
  return courseOf(id, now)?.leftAt ?? null
}

/** How much of the field's course a sheet that forms has behind it at `now`: 1 and more once it stands whole. */
function formed(course: FieldCourse, now: number): number {
  return course.from + (course.at === null ? 0 : (now - course.at) / ARRIVE_MS)
}

/** The same for a sheet that leaves, which runs the course backwards and quicker: 0 and less once it is gone. */
function left(course: FieldCourse, now: number): number {
  return course.from - (course.at === null ? 0 : (now - course.at) / LEAVE_MS)
}

/** What a sheet that forms or leaves looks like at one moment, and the place in plan its field stands about. */
export interface SheetField extends FieldLook {
  origin: Vec2
}

/**
 * The look of a sheet that forms or leaves, in the frame the stage last drew where no other moment is named.
 * Null for a sheet at rest, and for a leaving sheet whose course is run: it draws nothing more. Call it every frame.
 */
export function sheetField(layerId: ID, now: number = seenAt): SheetField | null {
  const opens = forming.get(layerId)
  if (opens) {
    if (formed(opens, now) >= 1) return null
    const look = fieldAt(formed(opens, now))
    return { ...(opens.inPlace ? inPlace(look) : look), origin: opens.origin }
  }
  const closes = leaving.get(layerId)
  return closes && left(closes, now) > 0 ? { ...fieldAt(left(closes, now)), origin: closes.origin } : null
}

/** How far over its height a sheet is drawn while its layer slides there, in units of the diagram (below 0: under it): 0 at rest. */
export function sheetSlide(layerId: ID, now: number = seenAt): number {
  return over(layerId, now, sliding)
}

/**
 * Whether a layer is on its way to its height: its sheet slides for a change of the stack, or the layer comes back
 * onto the stage. In the frame the stage last drew, where no other moment is named; the listeners of
 * `onLayerMotion` are told in the frame that finds it landed, and find it at rest.
 */
export function layerSlides(layerId: ID, now: number = seenAt): boolean {
  return courseOf(layerId, now, sliding) !== undefined
}

/** The sheets that form and the ones that leave, for `useSyncExternalStore`: the same object until one begins or ends. */
export function sheetsOnTheirWay(): SheetsOnTheirWay {
  return onTheirWay
}

/**
 * Puts a shape (or a sheet: `on` is the sheets' map) on its way from where the eye has it to a height that is
 * `from - to` further: by `layers` layers of the stack, and from a place it left (`leftAt`) where it was sent.
 * Answers whether its course began, or ended because the act put it back where it is drawn.
 */
function setOut(id: ID, from: number, to: number, layers: number, leftAt: number | null, { now, withTheView }: Act, on: Map<ID, Course> = courses): boolean {
  const under = courseOf(id, now, on)
  const share = under ? ahead(under, now) : 0
  // What waited for a course to be run sets out with this act: nothing queues.
  const rise = over(id, now, on) + (from - to)
  const toGo = (under ? under.layers * share : 0) - layers
  // What is drawn at its end place already has no way to go.
  if (rise === 0 && toGo === 0) return on.delete(id)
  on.set(id, { rise, layers: toGo, leftAt: under?.hand ? null : (under?.leftAt ?? leftAt), at: null, joined: under !== undefined && seenMoving(under), withTheView })
  return true
}

/**
 * Lets a shape (or a sheet) stand `by` so far over its end place while the courses of this act run, and set out
 * from there when they are run (`letLand`): the stack closes under it then. Meanwhile it goes on from where the
 * eye has it on a course of this act's (one that stands still, where it was at rest), so that everything of the
 * act lands in one frame.
 */
function setOutAfter(id: ID, by: number, act: Act, on: Map<ID, Course>): void {
  setOut(id, 0, 0, 0, null, act, on)
  const course = on.get(id) ?? { rise: 0, layers: 0, leftAt: null, at: null, joined: false, withTheView: act.withTheView }
  on.set(id, { ...course, waits: by })
}

/**
 * Sets a layer that comes back (or a shape on it, where `on` is the shapes' map) out from so far over its place:
 * a slide like any other, marked so that the next return ends it. Answers as `setOut` does.
 */
function setOutBack(id: ID, height: number, act: Act, on: Map<ID, Course>): boolean {
  const began = setOut(id, height, 0, 0, null, act, on)
  const course = on.get(id)
  if (course) course.returns = true
  return began
}

/** Puts what an earlier return still has on its way at its end at once. Answers whether anything was. */
function landReturns(on: Map<ID, Course>): boolean {
  let landed = false
  for (const [id, course] of on) if (course.returns) landed = on.delete(id)
  return landed
}

/** Puts a shape on a course that came from a hand, from so far over where it is bound; none where it is drawn there already. */
function setOutFromHand(id: ID, over: Held, way: HandWay | 'at once', swing: number): void {
  courses.delete(id)
  if (way === 'at once' || (over.units === 0 && over.layers === 0)) return
  courses.set(id, { rise: over.units, layers: over.layers, leftAt: null, at: null, joined: false, withTheView: false, hand: { way, swing } })
  stage = 'moving'
}

/**
 * Says for the frame of `now` where the shapes of a hand are drawn, and tells whoever listens where one is drawn
 * elsewhere than in the frame before: what is drawn ON a shape in hand and has no frame callback of its own (its
 * connectors) is drawn again by it. A shape that the hand let go of is one of them until a frame draws it at rest.
 * An act says it too (`beginLayerMotion`): what was noted is over the shape's place in the document BEFORE the act,
 * and the connectors of the new document are drawn before the next frame.
 */
function noteShapesInHand(now: number): void {
  if (handled.size === 0 && inHand === null) return
  for (const id of handled) if (!holds.has(id) && !courseOf(id, now)) handled.delete(id)
  const drawn = new Map([...handled].map((id): [ID, number] => [id, nodeRise(id, now)]))
  const asBefore = inHand !== null && drawn.size === inHand.size && [...drawn].every(([id, rise]) => inHand?.get(id) === rise)
  if (asBefore || (drawn.size === 0 && inHand === null)) return
  inHand = drawn.size > 0 ? drawn : null
  for (const listener of [...handListeners]) listener()
}

/**
 * For each shape a hand holds, or let go of and not yet at rest, how far over its place in the document the last
 * frame drew it, in units of the diagram; null where there is none. For `useSyncExternalStore`: the same object
 * until a frame draws one of them elsewhere, or an act moves its place under it.
 */
export function shapesInHand(): ReadonlyMap<ID, number> | null {
  return inHand
}

/** Hears whenever a frame has drawn a shape of a hand elsewhere, or the last of them at rest. Returns the call that stops listening. */
export function onShapesInHand(listener: () => void): () => void {
  handListeners.add(listener)
  return () => {
    handListeners.delete(listener)
  }
}

/**
 * A hand holds these shapes so far over their places in the document, from now on and until it lets go.
 * `jump` null: the held places moved with the hand, and so do the shapes (a release that runs goes on toward
 * them). Otherwise the held places are other ones (another layer holds the shapes, or a hold begins): each shape
 * goes there from where the eye has it, by that way, or `at once`. `swing`: how much of a spring's way past its
 * place is drawn (a long flight swings less). Whoever calls asks the stage for a frame.
 */
export function holdShapes(held: ReadonlyMap<ID, Held>, jump: Exclude<HandWay, 'travel'> | 'at once' | null, now: number = wallClock(), swing: number = 1): void {
  for (const [id, hold] of held) {
    const seen = heldNow(id, holds.get(id) ?? { units: 0, layers: 0 }, now)
    holds.set(id, hold)
    handled.add(id)
    if (jump !== null) setOutFromHand(id, { units: seen.units - hold.units, layers: seen.layers - hold.layers }, jump, swing)
  }
}

/**
 * The hand lets go of these shapes: each goes back to its place in the document from where the eye has it, by
 * that way (`travel` where a send follows: the act then finds it on its way and goes on from there), or is
 * there `at once`. `swing` as for `holdShapes`. A shape that no hand holds is left as it is.
 */
export function letGoOfShapes(ids: readonly ID[], way: HandWay | 'at once', now: number = wallClock(), swing: number = 1): void {
  for (const id of ids) {
    const hold = holds.get(id)
    if (!hold) continue
    const seen = heldNow(id, hold, now)
    holds.delete(id)
    setOutFromHand(id, seen, way, swing)
  }
}

/**
 * Opens the fields of the layers an act made (`atTheirSize`: in place, out of an outline that stood there) and closes
 * those of the ones it removed. A layer that goes while it forms leaves from as far as it had formed, and one
 * that comes back while it leaves forms from as far as it had gone: the eye has it where the last frame drew
 * it. Answers whether a sheet began to form or to leave.
 */
function openAndClose({ came, gone }: StackChanges, atTheirSize: boolean, now: number): boolean {
  for (const { id, origin } of came) {
    const closing = leaving.get(id)
    leaving.delete(id)
    forming.set(id, { origin, from: closing ? Math.max(0, left(closing, now)) : 0, at: null, inPlace: atTheirSize })
  }
  for (const went of gone) {
    const opening = forming.get(went.layer.id)
    forming.delete(went.layer.id)
    const from = opening ? Math.min(1, formed(opening, now)) : 1
    // A sheet that no frame has drawn anything of has nothing to close.
    if (from > 0) leaving.set(went.layer.id, { origin: went.origin, from, at: null, went })
  }
  return came.length > 0 || gone.length > 0
}

/**
 * Puts on their way what an act changed about the layers, all of it by one clock, which starts with the next
 * frame the stage draws: the shapes it sent to another layer and, where it changed the stack itself, the sheets
 * that form, leave and slide and the shapes that ride on a layer that slides. What is on its way already goes
 * on from where the wall's clock has it, at speed: nothing queues, and an act the other way turns it round from
 * there (`now` is the wall's clock as the act is told, where no other moment is named). `inPlace`: the layers
 * the act made form at their size, out of the outline of a layer to be that stood on the stage when the act
 * came. `withTheView`: the view follows the act, and its courses take the camera's time. `closing`: how the
 * stack closes once the shapes of this act have landed: its layers and the shapes on them stand where the act
 * found them until then (`setOutAfter`). `returns`: layers that were hidden in this window are on the stage
 * again: they and the shapes on them come down from that height, and what an earlier return still has on its way
 * stands at its end. Returns whether anything began, or ended because the act put it back.
 */
export function beginLayerMotion(
  changes: LayerChanges & {
    stack?: StackChanges | null
    inPlace?: boolean
    withTheView?: boolean
    closing?: Pick<StackChanges, 'slides' | 'rides'> | null
    returns?: LayersReturn | null
  },
  now: number = wallClock(),
): boolean {
  let shapes = false
  let sheets = false
  let slid = false
  const act: Act = { now, withTheView: changes.withTheView === true }
  for (const { id, from, to, layers } of changes.travels) shapes = setOut(id, from, to, layers, from, act) || shapes
  const stack = changes.stack
  if (stack) {
    for (const { id, from, to } of stack.rides) shapes = setOut(id, from, to, 0, null, act) || shapes
    for (const { id, from, to } of stack.slides) slid = setOut(id, from, to, 0, null, act, sliding) || slid
    sheets = openAndClose(stack, changes.inPlace === true, now)
  }
  const closing = changes.closing
  if (closing) {
    for (const { id, from, to } of closing.rides) setOutAfter(id, from - to, act, courses)
    for (const { id, from, to } of closing.slides) setOutAfter(id, from - to, act, sliding)
    slid = slid || closing.rides.length + closing.slides.length > 0
  }
  const returns = changes.returns
  if (returns) {
    shapes = landReturns(courses) || shapes
    slid = landReturns(sliding) || slid
    for (const id of returns.shapes) shapes = setOutBack(id, returns.height, act, courses) || shapes
    for (const id of returns.layers) slid = setOutBack(id, returns.height, act, sliding) || slid
  }
  // The act moved the place under a shape a hand let go of: how far over its NEW place it is drawn is said with the act, not by the next frame.
  noteShapesInHand(now)
  if (!shapes && !sheets && !slid) return false
  stage = 'moving'
  if (shapes || sheets) tell(shapes, sheets)
  return true
}

/** Starts the time of the courses this frame is the first to draw and lets go of the ones that are run. Answers whether one was. */
function letLand(on: Map<ID, Course>, now: number): boolean {
  let landed = false
  for (const [id, course] of on) {
    if (course.at === null) course.at = now - (course.withTheView ? CAMERA_FIRST_FRAME_MS : 0)
    else if (course.withTheView) course.at += uncounted
    if (underWay(course, now)) continue
    // What waited for this course to be run sets out in this frame, from rest: the stack closes under what has landed.
    if (course.waits) on.set(id, { rise: course.waits, layers: 0, leftAt: null, at: now, joined: false, withTheView: false })
    else on.delete(id)
    landed = true
  }
  return landed
}

/** The same for the sheets that form and leave: one that stands whole is at rest, and one that is gone is let go of. */
function letSettle(now: number): boolean {
  let settled = false
  for (const [id, course] of forming) {
    course.at ??= now
    if (formed(course, now) < 1) continue
    forming.delete(id)
    settled = true
  }
  for (const [id, course] of leaving) {
    course.at ??= now
    if (left(course, now) > 0) continue
    leaving.delete(id)
    settled = true
  }
  return settled
}

/**
 * Once in every frame the stage draws, before its shapes are drawn (the sheets, which call it, are mounted
 * before the shapes: a shape that asked first would be drawn for the frame before): `now` is the moment the
 * frame is a picture of, and `took` how long the frame before it took as the stage's loop tells its callbacks, the
 * camera's among them, in ms (0 where nobody says). Answers whether another frame is wanted. It is while a shape or a sheet is on its
 * way, and once more after. The time of a course that this frame is the first to draw begins here. The frame
 * that first finds a shape landed, or a sheet whole or gone, lets go of it and tells the listeners: React takes
 * a sheet that has left off the stage before the frame at rest is drawn.
 */
export function layerMotionFrame(now: number = wallClock(), took: number = 0): boolean {
  seenAt = now
  uncounted = Math.max(0, took - CAMERA_FRAME_MOST_MS)
  // Where courses run, once their times are this frame's (below): what is noted is what the frame draws.
  if (stage !== 'moving') noteShapesInHand(now)
  if (stage === 'rest') return false
  if (stage === 'settling') {
    stage = 'rest'
    return false
  }
  const landed = letLand(courses, now)
  noteShapesInHand(now)
  letLand(sliding, now)
  const settled = letSettle(now)
  if (landed || settled) tell(landed, settled)
  if (courses.size + sliding.size + forming.size + leaving.size === 0) stage = 'settling'
  return true
}

/**
 * True from the moment a shape or a sheet was put on its way until the stage has drawn a frame with every one
 * at rest and no leaving sheet in the scene: never by the clock alone. Whoever reads or pictures the stage
 * after a move waits for it to be false.
 */
export function layerMotionActive(): boolean {
  return stage !== 'rest'
}

/** Every shape and every sheet is where the document has it, at once, and no sheet that left is drawn. */
export function resetLayerMotion(): void {
  stage = 'rest'
  const shapes = courses.size > 0
  const sheets = forming.size + leaving.size > 0
  for (const kept of [courses, sliding, forming, leaving]) kept.clear()
  holds.clear()
  noteShapesInHand(seenAt)
  if (shapes || sheets) tell(shapes, sheets)
}

/** The shapes on their way to another layer, for `useSyncExternalStore`: the same array until something begins or ends. */
export function travelsNow(): readonly ID[] {
  return travelling
}

/** Hears whenever a shape or a sheet is put on its way or has come to rest. Returns the call that stops listening. */
export function onLayerMotion(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
