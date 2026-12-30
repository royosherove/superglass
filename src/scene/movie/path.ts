import type { Beat } from '../../factory/engine/types'
import { PACE, pastTheEye } from '../../factory/movie/pace'
import type { Fastest } from '../../factory/movie/pace'
import { beatAt, MIN_LEG, secondsOf } from '../../factory/movie/times'
import type { BeatTimes, FilmTimes } from '../../factory/movie/times'
import { scenariosOf } from '../../model/factory'
import { nodeCenter } from '../../model/geometry'
import { laidApart } from '../../model/layersApart'
import { MOVIE_DEFAULTS } from '../../model/movie'
import type { CameraMark, MarkFrame, Movie, MovieViewpoint } from '../../model/movie'
import type { ArchDocument, CameraPose, ID, Projection, ScenarioStep, StationId } from '../../model/types'
import { diagramOf, drawnIn, planShots, shapesHeld, SHOT, wholeShot } from '../factory/director'
import type { Lens, ShotAngle, ShotOptions } from '../factory/director'
import { FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_POLAR, MAX_SCALE, MIN_SCALE } from '../stage/constants'
import { clamp, cloneView, nearestTurn, poseToView, viewProjector, viewToPose } from '../stage/math'
import type { View, Viewport } from '../stage/math'
import { DEG, orbitDegrees, turnedAbout } from './orbit'
import { fastestBetween, secondsFollowed } from './pace'
import type { Drawn } from './pace'
import type { Pivot } from './orbit'

/**
 * Where the camera of a movie is at any second of its film. `planPath`
 * resolves every camera mark once, to a view of the rig (the point looked at, the heading, the tilt, the scale)
 * for the film's picture; `cameraAt` is then a pure function of the plan and a second. The page's Play and the
 * film's frames both ask `cameraAt(plan, filmSecond(…))` and nothing else: it reads no clock, no store and no
 * window, so the same second gives the same pose to the last digit.
 *
 * How the camera travels. A way in ENDS at its mark's moment and begins its length before it, no earlier than
 * the mark before. Ways in that touch are one curve through their marks, on the rig's own terms (never on
 * positions: the camera keeps its height and cannot roll), at rest only at the curve's two ends. Between a mark
 * and the next way in the camera stands, or turns slowly where the mark says `then: 'orbit'`. Where the diagram
 * on the stage changes, and where a mark says `way: 'cut'`, the camera cuts: a diagram the film comes to at a
 * moment no mark is at opens on the view of its first mark there, or on its whole.
 *
 * WHAT A BEAT SHOWS IS SEEN BEFORE THE CAMERA LEAVES. A view a person set is rested on until its beat's caption
 * has been read (`restedUntil`), and no way in takes a shape a beat lights out of the picture before that
 * beat's caption has been read (`leftUnseen`): a way in begins no earlier, and its length gives way; one that is
 * left no time arrives late rather than jumps (`latest`), and `tooFast` names it where it hurries. To the app's own view of a beat
 * the camera flies over instead (`flownOver`): back, while the beat before is read, to a view that takes in what
 * both beats light, and in from there as the beat begins.
 */

/** The share of the time its change asks for under which a way in is planned another way: the camera leaves earlier, flies over or arrives late. */
const HURRIED = 0.9

/** How many times the moment an orbit is left at is halved in on: to a millionth of a second of any film. */
const ORBIT_ROUNDS = 30

/** An eased way is this much faster at its middle than over its whole (the smooth step's steepest slope). */
const EASE_PEAK = 1.5

/** A leg of a curve keeps near its two knots' values while the slope at its end carries a value no further over the leg than this many times a change the curve makes there (three is the bound of a cubic that does not overshoot). */
const STEEPEST = 3

/** Seconds the camera rests at the least: on a view a person set, and on a beat's own view before the beat ends. */
const LEAST_REST = 2

/** Seconds the point looked at takes to glide to what a beat lights, where the camera follows the work. */
const FOLLOW_GLIDE = 0.5

/** How many moments of a way in are looked at for a shape that leaves the picture. */
const WATCHED = 24

/** A view that does not take in what it should is tried again this much further back, this many times. */
const BACK = { share: 0.8, rounds: 12 } as const

/**
 * Where a frame of shapes is seen from, for each viewpoint it may name: the rig's own four (`PRESETS` of
 * src/scene/stage/Rig.ts, which this folder may not import).
 */
const VIEWPOINTS: Record<MovieViewpoint, ShotAngle> = {
  iso: { azimuth: ISO_AZIMUTH, polar: ISO_POLAR },
  top: { azimuth: 0, polar: 0 },
  front: { azimuth: 0, polar: Math.PI / 2 },
  side: { azimuth: Math.PI / 2, polar: Math.PI / 2 },
}

/** What a path is planned for: the film's picture (`framing(…).picture`) and its time line (`filmTimes`). */
export interface PathFacts {
  picture: Viewport
  times: FilmTimes
  /** The pixels the caption takes along the bottom of the picture; left out: the director's own. Not kept free in a movie without captions. */
  captionRoom?: number
  /** How layers fade for this camera, as the director reads it (`ShotOptions.fades`); left out: its safe side. */
  fades?: ShotOptions['fades']
}

/** A view of the rig with its heading unwrapped (it may lie past a whole turn), at a second of the film. */
interface Knot {
  second: number
  view: View
  /** What the path blends: the point looked at, the heading, the tilt, the logarithm of the scale. */
  values: readonly number[]
  /** How fast each value changes as the curve passes this knot: nothing at a curve's two ends. */
  slopes: readonly number[]
}

/** A knot before its slopes are reckoned. */
type BareKnot = Omit<Knot, 'slopes'>

/** What every pose of a path is written for, and how long the film is. */
type Frame = Pick<PathPlan, 'seconds' | 'projection' | 'height'>

/** The pivot of a stand that does not turn. */
const NO_PIVOT: Pivot = { x: 0, z: 0 }

/** Where a camera that follows the work looks from a second on: the middle of what the beat that begins then lights. */
interface Follow {
  second: number
  target: View['target']
}

/** The camera stands on a view from `from` on, or turns about a pivot at `turn` degrees a second, or follows the work with the point it looks at. */
interface Stand {
  kind: 'stand'
  from: number
  view: View
  turn: number
  pivot: Pivot
  follows?: readonly Follow[]
}

/** The camera travels along one curve through the knots, from the first knot's second to the last's. */
interface Travel {
  kind: 'travel'
  from: number
  knots: Knot[]
}

/** One way in as it was planned: the film's second it begins at, how long it takes, how long the picture's change asks for, and how fast the picture moves on it where it is fastest (nothing on a jump). */
export interface WayIn {
  mark: ID
  begins: number
  seconds: number
  needs: number
  fastest: Fastest
}

export interface PathPlan {
  /** The film's length. */
  seconds: number
  /** What every pose of the path is written for: the projection of the movie's mode, and the height of the film's picture. */
  projection: Projection
  height: number
  /** What the camera does, in the film's order: each stretch lasts until the next begins. */
  stretches: readonly (Stand | Travel)[]
  /** Every way in that is travelled, in the film's order. */
  ways: readonly WayIn[]
  /** The camera marks that are not played: their step is not told in the film, or their view cannot be resolved here. */
  leftOut: readonly ID[]
}

/** A camera mark with its moment, the diagram it is in and the view it shows. */
interface Resolved {
  mark: CameraMark
  second: number
  scope: StationId
  view: View
  /** A person set this view: a pose, a frame of shapes, or the step's own `shot`. `'whole'`, and `'step'` on a step with no shot, are the app's own framing. */
  chosen: boolean
}

/** What the camera shows where the film comes to a diagram and no camera mark is at that moment: a cut, then it stands. */
const ARRIVES: CameraMark = { id: '', at: 'start', view: 'whole', way: 'cut' }

/** Where the tilt stands among the values of a view that a path blends (`valuesOf`). */
const TILT = 4

function valuesOf(view: View): number[] {
  return [view.target.x, view.target.y, view.target.z, view.azimuth, view.polar, Math.log(view.scale)]
}

/** The view that has these values: a copy of `like` for what a path does not blend (the lens, the flat look). */
function viewOf(values: readonly number[], like: View): View {
  const view = cloneView(like)
  view.target.set(values[0], values[1], values[2])
  view.azimuth = values[3]
  view.polar = clamp(values[4], 0, MAX_POLAR)
  view.scale = clamp(Math.exp(values[5]), MIN_SCALE, MAX_SCALE)
  return view
}

/** Whether two views are one, value for value. */
function same(a: readonly number[], b: readonly number[]): boolean {
  return a.every((value, index) => value === b[index])
}

/**
 * How long the change from one view to another takes at the pace the eye follows (`PACE`), eased at both ends:
 * the picture moves by how far the point looked at travels on it, and by what a zoom, a turn and a tilt do to a
 * point at its edge (half a width for each unit of the zoom's logarithm and of an angle); the line of sight
 * turns by the heading, as far as the tilt lets it, and by the tilt.
 */
function paceSeconds(from: View, to: View, picture: Viewport): number {
  const scale = Math.sqrt(from.scale * to.scale)
  const heading = Math.abs(to.azimuth - from.azimuth)
  const tilt = Math.abs(to.polar - from.polar)
  const widths = (from.target.distanceTo(to.target) * scale) / picture.width + (Math.abs(Math.log(to.scale / from.scale)) + heading + tilt) / 2
  const degrees = Math.hypot(heading * Math.sin((from.polar + to.polar) / 2), tilt) / DEG
  return EASE_PEAK * Math.max(widths / PACE.widths, degrees / PACE.degrees)
}

/**
 * How long a way in takes when nobody set its length: long enough that the picture moves under a third of its
 * width a second and the sight turns under 30 degrees a second, and `MIN_LEG` at the least.
 */
export function legSeconds(from: View, to: View, picture: Viewport): number {
  return Math.max(MIN_LEG, paceSeconds(from, to, picture))
}

/**
 * The most a value may change a second as a curve passes a knot, `came` and `goes` being its changes over the
 * legs before and after (`lead` and `trail` seconds). A short leg beside a long one would else swing the long
 * one far past its knots: the slope is held to what the longer leg can take of the greater change. The tilt is
 * held closer, to what each leg's own change takes, and rests where it turns back: it keeps between its camera
 * marks' own, so that no way between views from above dips under the diagram.
 */
function steepest(index: number, came: number, goes: number, lead: number, trail: number): number {
  if (index !== TILT) return (STEEPEST * Math.max(Math.abs(came), Math.abs(goes))) / Math.max(lead, trail)
  return came * goes <= 0 ? 0 : STEEPEST * Math.min(Math.abs(came) / lead, Math.abs(goes) / trail)
}

/**
 * The slopes of a curve through `knots` in time: Catmull-Rom's (at a knot, the slope of the two legs that meet
 * there, each weighed by the other's length, and held by `steepest`),
 * and nothing where the camera rests: at the curve's two ends, and
 * at a knot whose view is the view before or after it. Two knots alone are then the rig's own blend of two views
 * (`mixViews`), eased.
 */
function withSlopes(knots: readonly BareKnot[]): Knot[] {
  const still = (a: BareKnot, b: BareKnot): boolean => same(a.values, b.values)
  return knots.map((knot, at) => {
    const before = knots[at - 1]
    const after = knots[at + 1]
    if (!before || !after || still(before, knot) || still(knot, after)) return { ...knot, slopes: knot.values.map(() => 0) }
    const lead = knot.second - before.second
    const trail = after.second - knot.second
    const slopes = knot.values.map((value, index) => {
      const [came, goes] = [value - before.values[index], after.values[index] - value]
      const most = steepest(index, came, goes, lead, trail)
      return clamp(((came / lead) * trail + (goes / trail) * lead) / (lead + trail), -most, most)
    })
    return { ...knot, slopes }
  })
}

/** The view of a curve at a second between two of its knots: a cubic through both, with the slope each asks for. */
function along(travel: Travel, second: number): View {
  const { knots } = travel
  let leg = 0
  while (leg < knots.length - 2 && knots[leg + 1].second <= second) leg++
  const from = knots[leg]
  const to = knots[leg + 1]
  const length = to.second - from.second
  const u = clamp((second - from.second) / length, 0, 1)
  const [u2, u3] = [u * u, u * u * u]
  const values = from.values.map(
    (value, index) =>
      (2 * u3 - 3 * u2 + 1) * value + (u3 - 2 * u2 + u) * length * from.slopes[index] + (3 * u2 - 2 * u3) * to.values[index] + (u3 - u2) * length * to.slopes[index],
  )
  return viewOf(values, to.view)
}

/**
 * The view of a camera that follows the work, at a second: the point looked at glides, eased, to each beat's
 * place in `FOLLOW_GLIDE` from the beat's beginning; the angle and the distance stay the view's.
 */
function following(view: View, follows: readonly Follow[], second: number): View {
  const now = cloneView(view)
  for (const [index, follow] of follows.entries()) {
    if (follow.second > second) break
    const u = clamp((Math.min(second, follows[index + 1]?.second ?? second) - follow.second) / FOLLOW_GLIDE, 0, 1)
    now.target.lerp(follow.target, u * u * (3 - 2 * u))
  }
  return now
}

/** The pose of a stand at a second: the view itself, with the point it follows, or turned about its pivot for as long as it has stood. */
function standing(stand: Stand, second: number, plan: Frame): CameraPose {
  const pose = viewToPose(stand.follows ? following(stand.view, stand.follows, second) : stand.view, plan.projection, plan.height)
  return stand.turn === 0 ? pose : turnedAbout(pose, stand.pivot, orbitDegrees(second - stand.from, stand.turn))
}

/** What every view of a movie is resolved with: the picture, the angle and the planner's shots, worked out once. */
interface Resolver {
  doc: ArchDocument
  beats: readonly Beat[]
  times: FilmTimes
  steps: ReadonlyMap<ID, ScenarioStep>
  /** The movie plays a story that has no step, or that is gone: nothing of it is told, and no camera mark is played. */
  untold: boolean
  lens: Lens
  /** The pixels along the bottom of the picture that the caption's plate covers: nothing there counts as seen. */
  captionRoom: number
  /** The pose of everything in a diagram, or null when the diagram is not there. */
  whole: (scope: StationId) => CameraPose | null
  /** The pose the director frames a beat with. */
  shot: (beat: Beat) => CameraPose | null
  /** The pose that frames these shapes of a diagram, as the director frames a beat that lights them; null when none of them is there. */
  framed: (view: MarkFrame, scope: StationId) => CameraPose | null
}

function resolverOf(movie: Movie, beats: readonly Beat[], file: ArchDocument, facts: PathFacts): Resolver {
  const spatial = (movie.mode ?? MOVIE_DEFAULTS.mode) === '3d'
  // The camera of a flat film goes to where the flat view draws the shapes, whatever the stage shows while the path is planned.
  const doc = spatial ? file : laidApart(file)
  const lens: Lens = { spatial, projection: spatial ? 'perspective' : 'orthographic', viewport: facts.picture }
  const angle: ShotAngle = movie.angle ? { azimuth: movie.angle.heading * DEG, polar: movie.angle.tilt * DEG } : { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }
  const opts: ShotOptions = { through: false, captionRoom: movie.captions === false ? 0 : facts.captionRoom, fades: facts.fades }
  const plays = movie.plays
  const told = 'story' in plays ? scenariosOf(doc).find((scenario) => scenario.id === plays.story) : undefined
  const wholes = new Map<StationId, CameraPose | null>()
  let shots: ReturnType<typeof planShots> | null = null
  return {
    doc,
    beats,
    times: facts.times,
    steps: new Map((told?.steps ?? []).map((step) => [step.id, step])),
    untold: 'story' in plays && (told?.steps.length ?? 0) === 0,
    lens,
    captionRoom: opts.captionRoom ?? SHOT.captionRoom,
    whole: (scope) => {
      if (!wholes.has(scope)) wholes.set(scope, wholeShot(doc, scope, angle, lens, opts)?.pose ?? null)
      return wholes.get(scope) ?? null
    },
    shot: (beat) => {
      shots ??= planShots(doc, beats, angle, lens, opts)
      return shots[beat.index]?.pose ?? null
    },
    framed: ({ frame, viewpoint }, scope) => {
      const diagram = diagramOf(doc, scope)
      const nodes = frame.filter((id) => diagram?.nodes[id] !== undefined)
      if (nodes.length === 0) return null
      const lights: Beat = { index: 0, steps: [], title: '', say: '', start: 0, end: 0, scope, nodes, edges: [], moves: [] }
      return planShots(doc, [lights], viewpoint ? VIEWPOINTS[viewpoint] : angle, lens, opts)[0]?.pose ?? null
    },
  }
}

/** The beat a camera mark is in: the one that tells its step, the one at its second, the film's first or its last; undefined in a film with no beat. */
function beatOf(at: CameraMark['at'], second: number, { beats, times }: Resolver): Beat | undefined {
  const told = times.beats
  if (told.length === 0) return undefined
  if (at === 'start') return beats[told[0].index]
  if (at === 'end') return beats[told[told.length - 1].index]
  if ('step' in at) return beats.find((beat) => beat.steps.includes(at.step))
  return beats[(beatAt(times, second) ?? told[0]).index]
}

/**
 * The pose a camera mark shows, or null when it shows none here. `'step'` is the step's own `shot` where it has
 * one and else what its beat lights, as the director frames it: read now, never copied into the movie. A frame
 * of shapes is framed for the film's picture in the diagram of its mark, from the viewpoint it names or the
 * movie's angle; the shapes of it that are gone are left out, and with none left the mark shows nothing.
 */
function poseOf(mark: CameraMark, beat: Beat | undefined, scope: StationId, r: Resolver): CameraPose | null {
  const { view, at } = mark
  if (view === 'whole') return r.whole(scope)
  if (view === 'step') {
    if (!beat || at === 'start' || at === 'end') return null
    const shot = 'step' in at ? r.steps.get(at.step)?.shot : undefined
    if (shot === 'whole') return r.whole(scope)
    return shot ?? r.shot(beat)
  }
  return 'frame' in view ? r.framed(view, scope) : view
}

/** Whether a person set the view of a camera mark (`Resolved.chosen`). */
function chosenBy({ view, at }: CameraMark, r: Resolver): boolean {
  if (view === 'whole') return false
  if (view !== 'step') return true
  return typeof at === 'object' && 'step' in at && r.steps.get(at.step)?.shot !== undefined
}

/** A pose of the film as a view of the rig, for the film's picture: in the flat view straight down and north up. */
function viewFor(pose: CameraPose, lens: Lens): View {
  const read = poseToView(pose, lens.viewport.height)
  return lens.spatial ? { ...read, perspective: 1, flat: 0 } : { ...read, azimuth: 0, polar: 0, perspective: 0, flat: 1 }
}

/** The moment of a camera mark in the film and the beat it falls in. Null and none where its step is gone. */
function markBeat({ at }: CameraMark, r: Resolver): { second: number | null; beat: Beat | undefined } {
  const second = secondsOf(r.times, at)
  return { second, beat: second === null ? undefined : beatOf(at, second, r) }
}

/** The camera marks that can be played, each with its moment, its diagram and its view, in the film's order; and the ids of the rest. */
function resolve(movie: Movie, r: Resolver): { played: Resolved[]; leftOut: ID[] } {
  const played: Resolved[] = []
  const leftOut: ID[] = []
  if (r.untold) return { played, leftOut: movie.marks.map((mark) => mark.id) }
  for (const mark of movie.marks) {
    const { second, beat } = markBeat(mark, r)
    const scope = beat?.scope ?? ''
    const pose = second === null ? null : poseOf(mark, beat, scope, r)
    if (second === null || !pose) leftOut.push(mark.id)
    else played.push({ mark, second, scope, view: viewFor(pose, r.lens), chosen: chosenBy(mark, r) })
  }
  // A sort keeps the order of marks at one moment: the later of them is the one the camera ends on.
  return { played: played.sort((a, b) => a.second - b.second), leftOut }
}

/**
 * What an orbit turns round: the point its view looks at; where it names a shape, the middle of that shape in
 * the diagram of its mark; and where that shape is gone, the middle of the whole diagram (rule 6).
 */
function pivotOf(at: Resolved, r: Resolver): Pivot {
  const about = at.mark.orbit?.about
  if (!about) return { x: at.view.target.x, z: at.view.target.z }
  const diagram = diagramOf(r.doc, at.scope)
  const node = diagram?.nodes[about.node]
  if (diagram && node) {
    const middle = nodeCenter(diagram, node)
    return { x: middle.x, z: middle.z }
  }
  const whole = r.whole(at.scope)
  return whole ? { x: whole.target[0], z: whole.target[2] } : NO_PIVOT
}

/** The camera on a mark's view from `from` on: standing or, where the mark says so, in its orbit or following the work. */
function standOn(at: Resolved, view: View, from: number, r: Resolver): Stand {
  const turn = at.mark.then === 'orbit' ? (at.mark.orbit?.degreesPerSecond ?? MOVIE_DEFAULTS.turn) : 0
  const stand: Stand = { kind: 'stand', from, view, turn, pivot: turn === 0 ? NO_PIVOT : pivotOf(at, r) }
  return at.mark.then === 'follow' ? { ...stand, follows: followsFrom(at, view, from, r) } : stand
}

/** A point of a diagram, as the rig's maths takes it. */
type Point = View['target']

/** What a camera that follows the work looks at from `from` on: the middle of what each later beat of the mark's diagram lights. */
function followsFrom(at: Resolved, view: View, from: number, r: Resolver): Follow[] {
  return r.times.beats.flatMap((beat) => {
    const told = r.beats[beat.index]
    const lit = told.scope === at.scope && beat.begins >= from ? litBy(told, view, r) : []
    if (lit.length === 0) return []
    const middle = lit.reduce((sum, point) => sum.add(point), view.target.clone().set(0, 0, 0)).divideScalar(lit.length)
    return [{ second: beat.begins, target: middle }]
  })
}

/**
 * The middles of the shapes a beat lights, in the beat's diagram, and of the two ends of each connector its steps
 * light beside the work, where what they light is drawn. `like`: any view, for its kind of point.
 */
function litBy(beat: Beat, like: View, r: Resolver): Point[] {
  const diagram = diagramOf(r.doc, beat.scope)
  if (!diagram) return []
  return shapesHeld(beat, drawnIn(diagram)).flatMap((id) => {
    const node = diagram.nodes[id]
    if (!node) return []
    const middle = nodeCenter(diagram, node)
    return [like.target.clone().set(middle.x, middle.y, middle.z)]
  })
}

/** Whether a view has every one of these points in the film's picture, clear of the caption's room along its bottom. */
function shows(view: View, points: readonly Point[], { lens, captionRoom }: Resolver): boolean {
  const { width } = lens.viewport
  const height = lens.viewport.height - captionRoom
  const project = viewProjector(view, lens.viewport, lens.spatial ? FULL_TAN : null)
  return points.every((point) => {
    const at = project(point)
    return at !== null && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height
  })
}

/** A view with its heading unwrapped the short way from the view before it: a path never turns the long way round. */
function turnedFrom(before: View, view: View): View {
  return { ...view, azimuth: nearestTurn(before.azimuth, view.azimuth) }
}

function knotAt(second: number, view: View): BareKnot {
  return { second, view, values: valuesOf(view) }
}

/** The camera of a film that tells no beat and has no camera mark to play: on the whole of the main diagram, standing. */
function onTheWhole(r: Resolver): Stand {
  // A document always has its main diagram; the planner's type cannot say so.
  const whole = r.whole('') ?? { position: [0, 1, 0], target: [0, 0, 0], projection: r.lens.projection, zoom: 1 }
  return { kind: 'stand', from: 0, view: viewFor(whole, r.lens), turn: 0, pivot: NO_PIVOT }
}

/** A stretch of the film told in one diagram, from a second on. */
interface Told {
  from: number
  scope: StationId
}

/** The diagrams the film is told in, in its order: the first from the film's start, each later one from the moment its first beat begins. */
function diagramsOf(r: Resolver): Told[] {
  const told: Told[] = []
  for (const beat of r.times.beats) {
    const scope = r.beats[beat.index].scope
    if (told.length === 0) told.push({ from: 0, scope })
    else if (told[told.length - 1].scope !== scope) told.push({ from: beat.begins, scope })
  }
  return told
}

/**
 * The played camera marks, with a cut wherever the film comes to a diagram at a moment none of them is at (rule
 * 7): to the view of the first mark the film has in that diagram before it leaves it, as the film itself opens
 * on its first mark's view, or to the diagram's whole where it has none. So a view is never shown on another
 * diagram than its own, and a film with no mark to play shows the whole of each diagram it is told in.
 */
function withArrivals(played: readonly Resolved[], r: Resolver): Resolved[] {
  const told = diagramsOf(r)
  const arrivals = told.flatMap(({ from, scope }, index): Resolved[] => {
    const until = told[index + 1]?.from ?? Number.POSITIVE_INFINITY
    const first = played.find((one) => one.scope === scope && one.second >= from && one.second <= until)
    if (first && (index === 0 || first.second === from)) return []
    const whole = first ? null : r.whole(scope)
    const view = first?.view ?? (whole ? viewFor(whole, r.lens) : null)
    return view ? [{ mark: ARRIVES, second: from, scope, view, chosen: false }] : []
  })
  // A sort keeps the order of what is at one moment: the camera ends on the diagram it has come to.
  return [...played, ...arrivals].sort((a, b) => a.second - b.second)
}

/** A way of the camera from one view to another, with the view it passes through on its way where it has one: `leaves` plans it. */
interface Leaving {
  begins: number
  ends: number
  from: View
  /** The view a way that flies over passes through, at its moment. */
  over?: BareKnot
  /** How long the picture's change asks for (`WayIn.needs`). */
  needs: number
}

/** The curve of a way, as `travels` will lay it where it stands alone. */
function curveOf({ begins, ends, from, over }: Omit<Leaving, 'needs'>, to: View): Travel {
  return { kind: 'travel', from: begins, knots: withSlopes([knotAt(begins, from), ...(over ? [over] : []), knotAt(ends, to)]) }
}

/** Whether a way keeps every one of these points in the picture between two seconds: looked at `WATCHED` times. */
function keeps(way: Travel, points: readonly Point[], from: number, to: number, r: Resolver): boolean {
  for (let look = 0; look <= WATCHED; look++) {
    if (!shows(along(way, from + ((to - from) * look) / WATCHED), points, r)) return false
  }
  return true
}

/** What a beat lights that a view has in the picture: a shape the view never showed is not held to. */
function litIn(view: View, beat: BeatTimes, r: Resolver): Point[] {
  return litBy(r.beats[beat.index], view, r).filter((point) => shows(view, [point], r))
}

/**
 * How long the camera rests on a view a person set before it goes on to `next`: until the work has arrived and
 * the beat's caption has been read, `LEAST_REST` at the least; a later mark in the same beat is the person's
 * own word that the camera goes on, after the least rest. Before the first beat nothing is told: camera marks
 * there are a person's own path, and nothing is held. `since`: when the camera came to rest on the view.
 */
function restedUntil(after: Resolved, next: Resolved, since: number, times: FilmTimes): number {
  const beat = beatAt(times, after.second)
  if (!after.chosen || !beat) return since
  const rested = Math.max(since, beat.arrives) + LEAST_REST
  return next.second < beat.ends ? rested : Math.max(rested, beat.ends)
}

/**
 * The beat that a way in to `next` would leave unseen, if it set out from `from` at `begins`: of the beats
 * whose rest ends before the mark's moment, the last one that the way would take a lit shape out of the picture
 * of while it is still told. Each is asked of the way as it would be once it waited for the one before it.
 */
function leftUnseen(next: Resolved, begins: number, from: View, r: Resolver): BeatTimes | undefined {
  const to = turnedFrom(from, next.view)
  let left: BeatTimes | undefined
  for (const beat of r.times.beats) {
    const sets = Math.max(begins, left?.ends ?? begins)
    if (beat.ends <= sets || beat.ends > next.second || r.beats[beat.index].scope !== next.scope) continue
    const way = curveOf({ begins: sets, ends: next.second, from }, to)
    const first = Math.max(sets, beat.begins)
    if (!keeps(way, litIn(along(way, first), beat, r), first, beat.ends, r)) left = beat
  }
  return left
}

/**
 * The latest the camera comes to rest on a view it reaches after its mark's moment. On the app's own view of a
 * beat: when the work has arrived there, or `LEAST_REST` before the beat's rest ends, the later. On a view a
 * person set: half the beat's rest after the mark's moment, so that the view is rested on for the other half.
 * Never before the mark's own moment, nor past `until`, the moment of the camera mark after it.
 */
function latest(next: Resolved, until: number, times: FilmTimes): number {
  const beat = beatAt(times, next.second)
  if (!beat) return next.second
  const rests = next.chosen ? next.second + (beat.ends - beat.arrives) / 2 : Math.max(beat.arrives, beat.ends - LEAST_REST)
  return clamp(rests, next.second, until)
}

/**
 * The way in to the app's own view of a beat that flies over, from a view the camera stands on: back, while
 * the beat `left` is read, to a view half way that takes in what both beats light, which it passes as the one
 * beat ends and the other begins; and in from there, at rest by `latest`. So what the beat before lights stays
 * in the picture until its caption has been read, and what this beat lights is in it from its first moment.
 * `earliest`: when the camera may set out. Null where no view takes both in, or no time is left.
 */
function flownOver(from: View, next: Resolved, left: BeatTimes, earliest: number, until: number, r: Resolver, picture: Viewport): Leaving | null {
  const turns = left.ends
  const lands = latest(next, until, r.times)
  const told = beatAt(r.times, next.second)
  if (lands <= turns || !told) return null
  const to = turnedFrom(from, next.view)
  const [before, after] = [litIn(from, left, r), litIn(to, told, r)]
  const [a, b] = [valuesOf(from), valuesOf(to)]
  const half = a.map((value, index) => (value + b[index]) / 2)
  for (let round = 0; round < BACK.rounds; round++) {
    const scale = half[5] + round * Math.log(BACK.share)
    if (Math.exp(scale) < MIN_SCALE) break
    const view = viewOf([...half.slice(0, 5), scale], to)
    if (!shows(view, [...before, ...after], r)) continue
    const begins = Math.max(earliest, left.begins, turns - legSeconds(from, view, picture))
    if (begins >= turns) break
    const way = { begins, ends: Math.min(turns + legSeconds(view, to, picture), lands), from, over: knotAt(turns, view) }
    const curve = curveOf(way, to)
    if (keeps(curve, before, begins, turns, r) && keeps(curve, after, turns, way.ends, r)) return { ...way, needs: paceSeconds(from, view, picture) + paceSeconds(view, to, picture) }
  }
  return null
}

/** What a way in to a camera mark is measured on (./pace.ts): the middles of its diagram's shapes, and the film's picture. */
function measuredOn(to: Resolved, r: Resolver): [Point[], Drawn] {
  return [shapesAt(to, r).map(({ middle }) => middle), { picture: r.lens.viewport, tanHalf: r.lens.spatial ? FULL_TAN : null }]
}

/**
 * How long the way in to `next` takes from a view when nobody set its length: `legSeconds`, and as much longer
 * as the picture's own measure asks for along that way (`secondsFollowed`).
 */
function followedSeconds(from: View, next: Resolved, r: Resolver, picture: Viewport): number {
  const to = turnedFrom(from, next.view)
  const seconds = legSeconds(from, to, picture)
  const alone = curveOf({ begins: 0, ends: seconds, from }, to)
  return secondsFollowed(seconds, (second) => along(alone, second), ...measuredOn(next, r))
}

/** When a way in may set out and must have ended: the camera has stood since `since`; `held` and `until` as `leaves` and `latest` say. */
interface Room {
  since: number
  held: number
  until: number
}

/**
 * The way in to `next`: when it begins and ends, and the view it leaves from. It ends at the mark's moment and
 * begins its length before it, no earlier than `since`. Where the camera turns while it stands, the way in
 * leaves from where the orbit has brought it by then, and its length depends on that view: it begins at the
 * latest moment that still leaves it the time its own view asks for. `held`: the moment of the last mark the
 * camera stayed through since it came to rest: the way in begins there, as it would from any mark, wherever
 * that is not too fast for the eye (`tooFast`), and before it only where it is. And what a beat shows is seen
 * before the camera leaves (the head of this file): the way in begins no earlier than a person's view has been
 * rested on, and where it would leave a beat unseen it flies over, or waits for the beat's rest to end. A way
 * in that the rests left no time ends after its mark's moment, by `latest`: a late arrival is a better picture
 * than a jump.
 */
function leaves(stood: Stand, after: Resolved, next: Resolved, room: Room, r: Resolver, picture: Viewport, frame: Frame): Leaving {
  const { since, held } = room
  const still = stood.turn === 0 && !stood.follows
  const fromAt = (second: number): View => (still ? stood.view : viewFor(standing(stood, second, frame), r.lens))
  let resting: number | undefined
  const followedAt = (second: number): number => (still ? (resting ??= followedSeconds(stood.view, next, r, picture)) : followedSeconds(fromAt(second), next, r, picture))
  const lengthAt = (second: number): number => next.mark.seconds ?? followedAt(second)
  const fits = (second: number): boolean => second + lengthAt(second) <= next.second
  let begins = since
  if (fits(since)) {
    begins = next.second - lengthAt(since)
    if (stood.turn !== 0) {
      let late = next.second
      begins = since
      for (let round = 0; round < ORBIT_ROUNDS; round++) {
        const between = (begins + late) / 2
        if (fits(between)) begins = between
        else late = between
      }
    }
  }
  if (begins < held && next.second - held >= HURRIED * lengthAt(held)) begins = held
  const rested = restedUntil(after, next, since, r.times)
  begins = Math.max(begins, rested)
  const left = leftUnseen(next, begins, fromAt(begins), r)
  if (left) {
    // A stand that turns or follows has no one view to fly back from; and a way that has its time after the beat's rest needs no flight.
    const flies = !next.chosen && still && next.second - left.ends < HURRIED * lengthAt(left.ends)
    const over = flies ? flownOver(stood.view, next, left, rested, room.until, r, picture) : null
    if (over) return over
    begins = left.ends
  }
  // A rest that outlasts the mark's moment (a view a person set, on a beat read in under `LEAST_REST`) carries the camera past it: it goes on then, at once.
  const reached = Math.max(next.second, Math.min(begins, room.until))
  begins = Math.min(begins, reached)
  const from = fromAt(begins)
  // A jump is worse than a late arrival: the camera glides in after the mark's moment where the rests left it no time, and out of a view a person set to the app's own where they left it too little.
  const length = lengthAt(begins)
  const late = !next.chosen && after.chosen ? reached - begins < HURRIED * length : reached <= begins
  const ends = late ? Math.max(reached, Math.min(begins + length, latest(next, room.until, r.times))) : reached
  return { begins, ends, from, needs: paceSeconds(from, turnedFrom(from, next.view), picture) }
}

/** The shapes of the diagram a camera mark is in, each with its middle: what the picture's pace is measured on. */
function shapesAt({ scope, view }: Resolved, r: Resolver): { id: ID; middle: Point }[] {
  const diagram = diagramOf(r.doc, scope)
  if (!diagram) return []
  return Object.values(diagram.nodes).map((node) => {
    const middle = nodeCenter(diagram, node)
    return { id: node.id, middle: view.target.clone().set(middle.x, middle.y, middle.z) }
  })
}

/**
 * What each played camera mark that is a camera has in the film's picture: the shapes of its diagram whose
 * middles it shows, clear of the caption's room. A camera keeps looking where it looked: after the shapes were
 * moved it may show others, or none, and whoever reads a movie back says so.
 */
export function seenByCameras(movie: Movie, beats: readonly Beat[], doc: ArchDocument, facts: PathFacts): Map<ID, ID[]> {
  const r = resolverOf(movie, beats, doc, facts)
  const cameras = resolve(movie, r).played.filter(({ mark }) => typeof mark.view === 'object' && 'position' in mark.view)
  return new Map(cameras.map((at) => [at.mark.id, shapesAt(at, r).filter(({ middle }) => shows(at.view, [middle], r)).map(({ id }) => id)]))
}

/**
 * The diagram that each camera mark is in, whether the mark is played or not: the shapes that its view and its
 * orbit name are that diagram's. Null where the diagram is there no longer.
 */
export function diagramsOfMarks(movie: Movie, beats: readonly Beat[], doc: ArchDocument, facts: PathFacts): Map<ID, ArchDocument | null> {
  const r = resolverOf(movie, beats, doc, facts)
  return new Map(movie.marks.map((mark) => [mark.id, diagramOf(doc, markBeat(mark, r).beat?.scope ?? '')]))
}

/** How fast a way in moves the picture where it is fastest, measured along the curve it is part of; nothing on a jump. */
function fastestOn({ begins, seconds }: Omit<WayIn, 'fastest'>, stretches: readonly (Stand | Travel)[], to: Resolved, r: Resolver): Fastest {
  const curve = stretches.filter((stretch): stretch is Travel => stretch.kind === 'travel' && stretch.from <= begins).pop()
  if (!curve || seconds <= 0) return { widths: 0, degrees: 0 }
  return fastestBetween((second) => along(curve, second), begins, begins + seconds, ...measuredOn(to, r))
}

/**
 * What the camera does from mark to mark (the head of this file says the rule). The film opens on its first
 * mark's view, however late that mark is. Ways in that touch share one curve; a rest, a cut and a change of
 * diagram end it. A mark that shows the view the camera stands on already (a beat the director holds still on)
 * moves nothing: the camera stays, and the way in to the mark after it begins before it where it must (`leaves`).
 * A way in that is left no time even after its mark's moment (the next camera mark is at that moment, or the
 * film ends there) is a jump, and is listed with no seconds.
 */
function travels(played: readonly Resolved[], r: Resolver, picture: Viewport, frame: Frame): Pick<PathPlan, 'stretches' | 'ways'> {
  const first = played[0]
  const stretches: (Stand | Travel)[] = first.second > 0 ? [{ kind: 'stand', from: 0, view: first.view, turn: 0, pivot: NO_PIVOT }] : []
  const ways: { way: Omit<WayIn, 'fastest'>; to: Resolved }[] = []
  /** The mark the camera is on, the view it has there, and since when it has been at rest on it. */
  let [after, view, since] = [first, first.view, first.second]
  let held = since
  /** The curve that ended at `since`, while the camera has not rested since. */
  let curve: { travel: Travel; knots: BareKnot[] } | null = null
  for (const [index, next] of played.entries()) {
    if (index === 0) continue
    const cut = next.mark.way === 'cut' || next.scope !== after.scope || next.second <= after.second
    const stays = !cut && !after.mark.then && !next.mark.then && same(valuesOf(view), valuesOf(turnedFrom(view, next.view)))
    if (stays) {
      held = next.second
      continue
    }
    const stood = standOn(after, view, since, r)
    const room: Room = { since, held, until: played[index + 1]?.second ?? frame.seconds }
    const way: Leaving = cut ? { begins: next.second, ends: next.second, from: view, needs: 0 } : leaves(stood, after, next, room, r, picture, frame)
    const { begins, ends, from } = way
    if (begins > since) {
      stretches.push(stood)
      curve = null
    }
    const jumps = ends <= begins
    const to = jumps ? next.view : turnedFrom(from, next.view)
    if (!cut) ways.push({ way: { mark: next.mark.id, begins, seconds: ends - begins, needs: way.needs }, to: next })
    if (jumps) curve = null
    else {
      if (!curve) {
        curve = { travel: { kind: 'travel', from: begins, knots: [] }, knots: [knotAt(begins, from)] }
        stretches.push(curve.travel)
      }
      if (way.over) curve.knots.push(way.over)
      curve.knots.push(knotAt(ends, to))
      curve.travel.knots = withSlopes(curve.knots)
    }
    ;[after, view, since] = [next, to, ends]
    held = since
  }
  if (since < frame.seconds || stretches.length === 0) stretches.push(standOn(after, view, since, r))
  // Measured last: a curve through several camera marks has its shape only when its last knot is laid.
  return { stretches, ways: ways.map(({ way, to }) => ({ ...way, fastest: fastestOn(way, stretches, to, r) })) }
}

/**
 * The path of a movie's camera: every camera mark resolved, and what the camera does between them. A movie with
 * no mark, or with none that can be played, shows the whole diagram and stands; so does a movie of a story that
 * has no step left, whatever its marks.
 */
export function planPath(movie: Movie, beats: readonly Beat[], doc: ArchDocument, facts: PathFacts): PathPlan {
  const r = resolverOf(movie, beats, doc, facts)
  const { played, leftOut } = resolve(movie, r)
  const shown = withArrivals(played, r)
  const frame: Frame = { seconds: facts.times.seconds, projection: r.lens.projection, height: facts.picture.height }
  const { stretches, ways } = shown.length > 0 ? travels(shown, r, facts.picture, frame) : { stretches: [onTheWhole(r)], ways: [] }
  return { ...frame, stretches, ways, leftOut }
}

/** The pose of the film's camera at a second of the film: a second before its start is its start, one past its end its end. */
export function cameraAt(plan: PathPlan, second: number): CameraPose {
  const at = clamp(Number.isFinite(second) ? second : 0, 0, plan.seconds)
  let stretch = plan.stretches[0]
  for (const next of plan.stretches) {
    if (next.from > at) break
    stretch = next
  }
  return stretch.kind === 'stand' ? standing(stretch, at, plan) : viewToPose(along(stretch, at), plan.projection, plan.height)
}

/**
 * The ways in that are faster than the eye follows (`PACE`), by the measure of the picture itself (./pace.ts):
 * the shapes in the picture move over a third of its width a second, or the sight turns over 30 degrees a
 * second, somewhere on the way; and a way in that was left no time at all, which is a jump.
 */
export function tooFast(plan: PathPlan): WayIn[] {
  return plan.ways.filter((way) => (way.seconds > 0 ? pastTheEye(way.fastest) : way.needs > 0))
}
