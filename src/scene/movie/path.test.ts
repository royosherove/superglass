import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { movieOfStory } from '../../factory/movie/auto'
import { withMarkAlone, withViewAt } from '../../factory/movie/edit'
import { toldStory } from '../../factory/movie/testkit'
import type { ToldStory } from '../../factory/movie/testkit'
import { filmTimes, MIN_LEG, secondsOf } from '../../factory/movie/times'
import type { Beat } from '../../factory/engine/types'
import type { BeatTimes } from '../../factory/movie/times'
import { nodeCenter } from '../../model/geometry'
import { laidApart } from '../../model/layersApart'
import type { CameraMark, Movie, MovieShape } from '../../model/movie'
import type { ArchDocument, CameraPose } from '../../model/types'
import { loadSample } from '../../samples'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { planShots, SHOT, wholeShot } from '../factory/director'
import type { Lens } from '../factory/director'
import { FULL_TAN, ISO_AZIMUTH, ISO_POLAR, MAX_POLAR, MAX_SCALE, MIN_SCALE } from '../stage/constants'
import { mixViews, nearestTurn, poseToView, viewProjector, viewToPose } from '../stage/math'
import type { View } from '../stage/math'
import { DEG, turnedAbout } from './orbit'
import { PACE } from '../../factory/movie/pace'
import { fastestBetween } from './pace'
import { cameraAt, legSeconds, planPath, seenByCameras, tooFast } from './path'
import type { PathPlan } from './path'
import { framing } from './views'

const STORIES = ['A chat message becomes a release', 'A routine files its own task'] as const
const ISO = { azimuth: ISO_AZIMUTH, polar: ISO_POLAR }

const story = toldStory(aiSoftwareFactory(), STORIES[0])
const onePress = movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film' })

/** The film's picture, planned the same wherever it is drawn: asked here for a stage of 1280 x 720. */
function pictureOf(shape?: MovieShape) {
  return framing(shape, { width: 1280, height: 720 }).picture
}

function lensOf(shape?: MovieShape): Lens {
  return { spatial: true, projection: 'perspective', viewport: pictureOf(shape) }
}

function filmOf(told: ToldStory, movie: Movie, doc: ArchDocument = told.doc) {
  const times = filmTimes(told.beats, movie, told.title)
  return { times, plan: planPath(movie, told.beats, doc, { picture: pictureOf(movie.shape), times }) }
}

function viewOf(pose: CameraPose, shape?: MovieShape): View {
  return { ...poseToView(pose, pictureOf(shape).height), perspective: 1, flat: 0 }
}

/** Where the middles of a document's shapes land on the film's picture for a pose; null for one behind the lens. */
function onPicture(doc: ArchDocument, pose: CameraPose, shape?: MovieShape) {
  const project = viewProjector(viewOf(pose, shape), pictureOf(shape), FULL_TAN)
  return Object.values(doc.nodes).map((node) => {
    const at = nodeCenter(doc, node)
    return project(new THREE.Vector3(at.x, at.y, at.z))
  })
}

/** How far the picture moves between two poses, as a share of its width: by the film's own measure (./pace.ts), which looks once at two views a sixtieth of a second apart. */
function pictureMoves(doc: ArchDocument, from: CameraPose, to: CameraPose): number {
  const apart = 1 / 60
  const middles = Object.values(doc.nodes).map((node) => {
    const at = nodeCenter(doc, node)
    return new THREE.Vector3(at.x, at.y, at.z)
  })
  return fastestBetween((second) => viewOf(second === 0 ? from : to), 0, apart, middles, { picture: pictureOf(), tanHalf: FULL_TAN }).widths * apart
}

/** The most the picture moves in 1/60 s anywhere in a film, looked at `moments` times, as a share of its width a second. */
function fastest(doc: ArchDocument, plan: PathPlan, moments: number): number {
  let most = 0
  for (let n = 0; n < moments; n++) {
    const second = (plan.seconds * n) / moments
    most = Math.max(most, pictureMoves(doc, cameraAt(plan, second), cameraAt(plan, second + 1 / 60)) * 60)
  }
  return most
}

function expectSamePose(pose: CameraPose, other: CameraPose, digits = 6): void {
  pose.position.forEach((n, index) => expect(n).toBeCloseTo(other.position[index], digits))
  pose.target.forEach((n, index) => expect(n).toBeCloseTo(other.target[index], digits))
  expect(pose.projection).toBe(other.projection)
}

/** How far apart the cameras of two poses stand, in the drawing's units. */
function apart(pose: CameraPose, other: CameraPose): number {
  return Math.hypot(...pose.position.map((value, axis) => value - other.position[axis]))
}

/** A pose is level by what it is (a point looked at, a heading, a tilt: the rig has no roll); inside the rig's limits is held here. */
function expectInLimits(pose: CameraPose): void {
  expect([...pose.position, ...pose.target].every(Number.isFinite)).toBe(true)
  const view = viewOf(pose)
  expect(view.polar).toBeGreaterThanOrEqual(0)
  expect(view.polar).toBeLessThanOrEqual(MAX_POLAR + 1e-9)
  expect(view.scale).toBeGreaterThanOrEqual(MIN_SCALE)
  expect(view.scale).toBeLessThanOrEqual(MAX_SCALE)
}

/** A movie of the story with these camera marks and nothing else. */
function movieWith(marks: CameraMark[], more: Partial<Movie> = {}): Movie {
  return { id: 'mv_t', name: 'Trial', plays: { story: story.scenario.id }, marks, ...more }
}

/** A pose that looks at a point from a heading and a tilt in degrees, `far` units off. */
function poseFrom(target: [number, number, number], heading: number, tilt: number, far: number): CameraPose {
  const [a, p] = [heading * DEG, tilt * DEG]
  const position: [number, number, number] = [target[0] + far * Math.sin(p) * Math.sin(a), target[1] + far * Math.cos(p), target[2] + far * Math.sin(p) * Math.cos(a)]
  return { position, target, projection: 'perspective', zoom: 1 }
}

const WHOLE = wholeShot(story.doc, '', ISO, lensOf())?.pose as CameraPose
const NEAR = poseFrom([400, 200, 100], 25, 58, 620)
const FAR = poseFrom([-300, 0, 500], -40, 50, 3000)

describe('where the camera of the one-press movie is', () => {
  const { times, plan } = filmOf(story, onePress)
  const fourth = times.beats[3]

  it('is the same pose on every call and from a second plan, inside the rig’s limits: in the opening, as step 4 begins, half way through its rest, in the ending', () => {
    const again = filmOf(story, onePress).plan
    for (const second of [2, fourth.begins, (fourth.arrives + fourth.ends) / 2, times.seconds - 1]) {
      const pose = cameraAt(plan, second)
      expect(cameraAt(plan, second)).toEqual(pose)
      expect(cameraAt(again, second)).toEqual(pose)
      expectInLimits(pose)
    }
    expect(JSON.stringify(again)).toBe(JSON.stringify(plan))
  })

  it('opens on the whole in a slow orbit, is on each beat’s own framing the moment the beat begins, or two seconds before its caption has been read where it flies in, and ends on the whole', () => {
    expectSamePose(cameraAt(plan, 0), WHOLE)
    expectSamePose(cameraAt(plan, 2), turnedAbout(WHOLE, { x: WHOLE.target[0], z: WHOLE.target[2] }, 12))
    const shots = planShots(story.doc, story.beats, ISO, lensOf(), { through: false })
    // Beat 6 alone is flown in to: a way in that ended as it begins would have taken beat 5's shapes out of the picture while its caption was read.
    const flownInTo = times.beats.filter((beat) => apart(cameraAt(plan, beat.begins), shots[beat.index].pose) > 1e-6)
    expect(flownInTo.map((beat) => beat.index + 1)).toEqual([6])
    flownInTo.forEach((beat) => expectSamePose(cameraAt(plan, Math.max(beat.arrives, beat.ends - 2)), shots[beat.index].pose))
    expectSamePose(cameraAt(plan, times.seconds), WHOLE)
    expect(plan.leftOut).toEqual([])
  })

  it.each(STORIES)('never jumps, stays inside the rig’s limits and moves the picture under a third of its width a second: %s', (name) => {
    const told = toldStory(aiSoftwareFactory(), name)
    const film = filmOf(told, movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })).plan
    // This story stays in one diagram: where a story goes inside a shape the camera cuts, and a cut is a jump.
    expect(new Set(told.beats.map((beat) => beat.scope)).size).toBe(1)
    for (let n = 0; n <= 600; n++) expectInLimits(cameraAt(film, (film.seconds * n) / 600))
    const speed = fastest(told.doc, film, 600)
    // No jump over 1 % of the picture between two moments 1/60 s apart, and the eye's pace on top of it.
    expect(speed / 60).toBeLessThan(0.01)
    expect(speed).toBeLessThan(PACE.widths)
    // The one press is already good: no way in of it is too fast, the one that leaves the opening's orbit among them.
    expect(tooFast(film)).toEqual([])
  })

  it('leaves a view it has stood on through a beat that is held as early as the way to the next asks: square, the short story has no way in too fast', () => {
    const told = toldStory(aiSoftwareFactory(), STORIES[1])
    const square = filmOf(told, { ...movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' }), shape: '1:1' }).plan
    expect(tooFast(square)).toEqual([])
    // A beat the director holds still on has a camera mark and no way in: the camera stays.
    expect(square.ways.every((way) => way.needs > 0)).toBe(true)
  })

  it('frames for the picture it is given: upright, the whole diagram is in the picture as it is at 16:9', () => {
    for (const shape of ['16:9', '9:16'] as const) {
      const movie = { ...onePress, shape }
      const { width, height } = pictureOf(shape)
      const places = onPicture(story.doc, cameraAt(filmOf(story, movie).plan, 0), shape)
      expect(places.every((at) => at && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height)).toBe(true)
    }
  })
})

describe('a step’s own camera', () => {
  const beat = story.beats[4]
  const withShot = (shot: CameraPose | 'whole'): ArchDocument => {
    const doc = structuredClone(story.doc)
    const step = doc.factory?.scenarios.find((one) => one.id === story.scenario.id)?.steps.find((one) => one.id === beat.step)
    if (step) step.shot = shot
    return doc
  }
  /** The camera in that step, `rested` of the step's rest after the step began. */
  const at = (doc: ArchDocument, rested = 0): CameraPose => {
    const { times, plan } = filmOf(story, onePress, doc)
    const told = times.beats[4]
    return cameraAt(plan, told.begins + rested * (told.ends - told.arrives))
  }
  /** A shot is a view a person set: where the step before left the way in no time the camera arrives late, half the step's rest after it began at the latest. */
  const LANDED = 0.5 + 1e-6

  it('is what the path shows at that step, read each time the path is planned: the movie holds no pose and is not edited', () => {
    const movie = JSON.stringify(onePress)
    expectSamePose(at(withShot(NEAR), LANDED), NEAR)
    expectSamePose(at(withShot(FAR), LANDED), FAR)
    expectSamePose(at(withShot('whole')), WHOLE)
    expect(JSON.stringify(onePress)).toBe(movie)
    expect(movie).not.toContain('position')
  })
})

describe('a movie with nothing to play', () => {
  it('with no camera mark shows the whole and stands', () => {
    const { plan } = filmOf(story, movieWith([]))
    for (const second of [0, 10, plan.seconds]) expectSamePose(cameraAt(plan, second), WHOLE)
    expect(plan.ways).toEqual([])
  })

  it('leaves out the camera marks whose step is gone, and with none left shows the whole and stands', () => {
    const gone: CameraMark[] = [
      { id: 'x', at: { step: 'st_gone' }, view: NEAR },
      { id: 'y', at: { step: 'st_gone_too' }, view: 'step' },
    ]
    const { plan } = filmOf(story, movieWith(gone))
    expect(plan.leftOut).toEqual(['x', 'y'])
    expectSamePose(cameraAt(plan, 5), WHOLE)
    const some = filmOf(story, movieWith([{ id: 'a', at: 'start', view: FAR }, ...gone])).plan
    expect(some.leftOut).toEqual(['x', 'y'])
    expectSamePose(cameraAt(some, 5), FAR)
  })
})

describe('a story that has no step left', () => {
  const doc = aiSoftwareFactory()
  const emptied = doc.factory?.scenarios?.find((one) => one.name === STORIES[0])
  if (emptied) emptied.steps = []
  const told = toldStory(doc, STORIES[0])
  const { times, plan } = filmOf(told, onePress)
  const wholes = new Map<string, CameraPose>()
  const wholeOf = (scope: string): CameraPose => {
    if (!wholes.has(scope)) wholes.set(scope, wholeShot(doc, scope, ISO, lensOf())?.pose as CameraPose)
    return wholes.get(scope) as CameraPose
  }

  it('plays no camera mark: the camera stands on the whole of each diagram the telling goes through', () => {
    expect(new Set(told.beats.map((beat) => beat.scope)).size).toBeGreaterThan(1)
    expect(plan.leftOut).toEqual(onePress.marks.map((mark) => mark.id))
    expect(plan.ways).toEqual([])
    expectSamePose(cameraAt(plan, 0), wholeOf(told.beats[0].scope))
    for (const beat of times.beats) {
      const whole = wholeOf(told.beats[beat.index].scope)
      expectSamePose(cameraAt(plan, beat.begins), whole)
      expectSamePose(cameraAt(plan, beat.ends - 0.01), whole)
    }
    expectSamePose(cameraAt(plan, plan.seconds), wholeOf(told.beats[told.beats.length - 1].scope))
  })
})

describe('a story that goes inside a shape', () => {
  // The beats of the story, with its fifth and sixth told inside a shape that has a diagram of its own.
  const inside = toldStory(aiSoftwareFactory(), 'A working day').beats.find((beat) => beat.scope !== '')?.scope ?? ''
  const told: ToldStory = { ...story, beats: story.beats.map((beat) => (beat.index === 4 || beat.index === 5 ? { ...beat, scope: inside } : beat)) }
  const steps = told.beats.map((beat) => beat.step as string)
  const INNER = wholeShot(story.doc, inside, ISO, lensOf())?.pose as CameraPose

  it('cuts where the diagram changes between two camera marks, on the way in and on the way out', () => {
    const { times, plan } = filmOf(told, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { step: steps[4] }, view: FAR }, { id: 'c', at: { step: steps[6] }, view: NEAR }]))
    const [goesIn, comesOut] = [times.beats[4].begins, times.beats[6].begins]
    expect(inside).not.toBe('')
    expectSamePose(cameraAt(plan, goesIn - 0.001), NEAR)
    expectSamePose(cameraAt(plan, goesIn), FAR)
    expectSamePose(cameraAt(plan, comesOut - 0.001), FAR)
    expectSamePose(cameraAt(plan, comesOut), NEAR)
    expect(plan.ways).toEqual([])
  })

  it('shows the whole of a diagram it comes to at a moment no camera mark is at, and opens it on the first mark it has there', () => {
    const { times, plan } = filmOf(told, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { step: steps[7] }, view: FAR }]))
    const [goesIn, comesOut, marked] = [times.beats[4].begins, times.beats[6].begins, times.beats[7].begins]
    expectSamePose(cameraAt(plan, goesIn - 0.001), NEAR)
    expectSamePose(cameraAt(plan, goesIn), INNER)
    expectSamePose(cameraAt(plan, comesOut - 0.001), INNER)
    expectSamePose(cameraAt(plan, comesOut), FAR)
    expectSamePose(cameraAt(plan, marked), FAR)
    expect(plan.leftOut).toEqual([])
  })
})

describe('how the camera travels', () => {
  const smooth = (u: number): number => u * u * (3 - 2 * u)

  it('between two camera marks alone is the rig’s own blend of two views, eased, ending at the mark’s moment', () => {
    const { plan } = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { time: 8 }, view: FAR, seconds: 6 }]))
    const from = viewOf(NEAR)
    const to = { ...viewOf(FAR), azimuth: nearestTurn(from.azimuth, viewOf(FAR).azimuth) }
    expectSamePose(cameraAt(plan, 1.99), NEAR)
    for (const second of [2.5, 4, 5, 7.2]) expectSamePose(cameraAt(plan, second), viewToPose(mixViews(from, to, smooth((second - 2) / 6)), 'perspective', pictureOf().height))
    expectSamePose(cameraAt(plan, 8), FAR)
    expectSamePose(cameraAt(plan, 30), FAR)
  })

  it('never tilts past its camera marks’ own on one curve through them: a short way in after a long one does not send the camera under the diagram', () => {
    const top: CameraPose = { position: [FAR.target[0], FAR.target[1] + 900, FAR.target[2]], target: FAR.target, projection: 'perspective', zoom: 1 }
    const { plan } = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { time: 6 }, view: FAR, seconds: 4 }, { id: 'c', at: { time: 6.2 }, view: top, seconds: 0.2 }]))
    expect(plan.ways.map((way) => [way.mark, way.begins, way.seconds])).toEqual([['b', 2, 4], ['c', 6, expect.closeTo(0.2, 9)]])
    const steepest = Math.max(viewOf(NEAR).polar, viewOf(FAR).polar)
    for (let second = 2; second <= 6.2; second += 0.01) {
      const pose = cameraAt(plan, second)
      expect(viewOf(pose).polar).toBeLessThanOrEqual(steepest + 1e-9)
      expect(pose.position[1]).toBeGreaterThan(pose.target[1])
    }
  })

  it('cuts where a camera mark says so: the view before stays until the mark’s moment, then this one at once', () => {
    const { plan } = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { time: 8 }, view: FAR, way: 'cut' }]))
    expectSamePose(cameraAt(plan, 7.999), NEAR)
    expectSamePose(cameraAt(plan, 8), FAR)
    expect(plan.ways).toEqual([])
  })

  it('turns round what its view shows, or round a shape, from a mark that says "orbit" until the next way in begins', () => {
    const agent = Object.values(story.doc.nodes).find((node) => node.label === 'Coding agent')
    const middle = agent ? nodeCenter(story.doc, agent) : { x: 0, z: 0 }
    const own = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR, then: 'orbit', orbit: { degreesPerSecond: -10 } }])).plan
    expectSamePose(cameraAt(own, 3), turnedAbout(NEAR, { x: NEAR.target[0], z: NEAR.target[2] }, -30))
    const about = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR, then: 'orbit', orbit: { about: { node: agent?.id ?? '' } } }])).plan
    expectSamePose(cameraAt(about, 5), turnedAbout(NEAR, middle, 30))
    // An orbit whose shape is gone turns round the whole.
    const lost = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR, then: 'orbit', orbit: { about: { node: 'n_gone' } } }])).plan
    expectSamePose(cameraAt(lost, 5), turnedAbout(NEAR, { x: WHOLE.target[0], z: WHOLE.target[2] }, 30))
  })

  describe('through five very different views, as the trial b4 went', () => {
    const agent = Object.values(story.doc.nodes).find((node) => node.label === 'Coding agent')
    const middle = agent ? nodeCenter(story.doc, agent) : { x: 0, y: 0, z: 0 }
    const poses = [...story.doc.views.slice(0, 3).map((view) => view.pose), poseFrom([middle.x, middle.y, middle.z], 25, 58, 620), poseFrom(WHOLE.target, -40, 50, 3200)]
    const views = poses.map((pose) => viewOf(pose))
    const legs = views.slice(1).map((view, index) => legSeconds(views[index], { ...view, azimuth: nearestTurn(views[index].azimuth, view.azimuth) }, pictureOf()))
    const asked = legs.reduce((sum, leg) => sum + leg, 0)

    /** The film of the five views in `seconds`, each leg its share of what the pace asks for; and how the picture moves in it. */
    function through(seconds: number) {
      let second = 0
      const marks = poses.map((pose, index): CameraMark => {
        if (index > 0) second += (legs[index - 1] / asked) * seconds
        return index === 0 ? { id: 'm0', at: 'start', view: pose } : { id: `m${index}`, at: { time: second }, view: pose, seconds: 60 }
      })
      // The five views are a person's own path: laid in an opening long enough to hold them, before any beat is told.
      const { plan } = filmOf(story, movieWith(marks, { opening: 30 }))
      let most = 0
      let stillest = Number.POSITIVE_INFINITY
      for (let n = 1; n < seconds * 60 - 1; n++) {
        const moved = pictureMoves(story.doc, cameraAt(plan, n / 60), cameraAt(plan, (n + 1) / 60)) * 60
        most = Math.max(most, moved)
        if (n > 60 && n < (seconds - 1) * 60) stillest = Math.min(stillest, moved)
      }
      return { marks, plan, most, stillest }
    }

    it('is ONE curve through the marks that never rests between them, under a third of the width a second at the lengths the pace asks for', () => {
      expect(poses).toHaveLength(5)
      const { marks, plan, most, stillest } = through(asked)
      expect(plan.stretches.filter((stretch) => stretch.kind === 'travel')).toHaveLength(1)
      poses.forEach((pose, index) => expectSamePose(cameraAt(plan, index === 0 ? 0 : (marks[index].at as { time: number }).time), pose, 4))
      expect(tooFast(plan)).toEqual([])
      expect(most).toBeLessThan(PACE.widths)
      // Away from the curve's two ends the camera never stands: at its slowest, where every value turns back at one
      // mark, the picture still moves (measured: 0.38 % of its width a second; the trial counted under 0.6 % a rest).
      expect(stillest).toBeGreaterThan(0.002)
    })

    it('pressed into 16 s is named too fast, and the picture then moves about a third of its width a second at its fastest', () => {
      expect(asked).toBeGreaterThan(16)
      const { plan, most } = through(16)
      // By the picture's own measure one way passes the eye's pace: the others keep under a third of the width a second, though each is shorter than the safe reckoning asks.
      expect(tooFast(plan).map((way) => way.mark)).toEqual(['m3'])
      expect(plan.ways.filter((way) => way.seconds < way.needs).map((way) => way.mark)).toEqual(['m1', 'm2', 'm3', 'm4'])
      // Measured: 0.335 of the width a second (the trial's own film of 16 s, with its own shares and distances, read 0.30).
      expect(most).toBeGreaterThan(0.3)
      expect(most).toBeLessThan(0.36)
    })
  })

  it('takes as long as the picture’s change asks for where nobody set a length, the least way in at the least, and names the ways in that are too fast', () => {
    const near = viewOf(NEAR)
    expect(legSeconds(near, near, pictureOf())).toBe(MIN_LEG)
    expect(legSeconds(near, viewOf(FAR), pictureOf())).toBeGreaterThan(4)
    const calm = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { time: 20 }, view: FAR }])).plan
    expect(tooFast(calm)).toEqual([])
    expect(calm.ways[0].seconds).toBeCloseTo(legSeconds(near, { ...viewOf(FAR), azimuth: nearestTurn(near.azimuth, viewOf(FAR).azimuth) }, pictureOf()), 9)
    const rushed = filmOf(story, movieWith([{ id: 'a', at: 'start', view: NEAR }, { id: 'b', at: { time: 20 }, view: FAR, seconds: 0.3 }])).plan
    expect(tooFast(rushed)).toEqual([{ mark: 'b', begins: expect.closeTo(19.7, 9), seconds: expect.closeTo(0.3, 9), needs: expect.any(Number), fastest: { widths: expect.any(Number), degrees: expect.any(Number) } }])
    // By the picture's own measure: the shapes cross it many times faster than the eye follows.
    expect(tooFast(rushed)[0].fastest.widths).toBeGreaterThan(PACE.widths * 3)
    expect(tooFast(rushed)[0].needs).toBeGreaterThan(4)
  })
})

/** The two stories whose one-press movies were filmed: the example's, and the reference drawing's tour of its parts. */
function filmedStories(): ToldStory[] {
  const platform = loadSample('agent-platform-2027')
  if (!platform) throw new Error('The example "Agent platform 2027" is gone.')
  return [story, toldStory(platform, 'The platform, part by part')]
}

/** Whether the middle of every shape a beat lights is in the film's picture at a second of the film, clear of the caption's room. */
function litInPicture(told: ToldStory, plan: PathPlan, beat: BeatTimes, second: number): boolean {
  const { width } = pictureOf()
  const height = pictureOf().height - SHOT.captionRoom
  const project = viewProjector(viewOf(cameraAt(plan, second)), pictureOf(), FULL_TAN)
  return told.beats[beat.index].nodes.every((id) => {
    const middle = nodeCenter(told.doc, told.doc.nodes[id])
    const at = project(new THREE.Vector3(middle.x, middle.y, middle.z))
    return at !== null && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= height
  })
}

/** The film's seconds from one to another, twenty to a second. */
function moments(from: number, to: number): number[] {
  return Array.from({ length: Math.floor((to - from) * 20) }, (_, look) => from + look / 20)
}

describe('a film follows what a step lights beside the work', () => {
  it('"then": "follow": the point looked at is the middle of the lit shapes and of the two ends of a lit connector; a step without lights is followed as before', () => {
    const [first, ...rest] = story.beats
    const far = Object.values(story.doc.edges).find((edge) => ![edge.source.nodeId, edge.target.nodeId].some((id) => first.nodes.includes(id)))
    if (!far) throw new Error('the story has no connector away from its first step')
    const ends = [far.source.nodeId, far.target.nodeId]
    const lit: Beat = { ...first, edges: [...first.edges, far.id], lights: { nodes: [], edges: [far.id], ends: [[far.source.nodeId, far.target.nodeId]] } }
    const marks: Movie['marks'] = [{ id: 'a', at: 'start', view: 'whole', then: 'follow' }]
    const made = { ...movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film' }), marks }
    const plain = filmOf(story, made)
    const { times, plan } = filmOf({ ...story, beats: [lit, ...rest] }, made)
    const middle = (ids: readonly string[], axis: 'x' | 'y' | 'z'): number => ids.map((id) => nodeCenter(story.doc, story.doc.nodes[id])[axis]).reduce((sum, at) => sum + at, 0) / ids.length
    const held = [...first.nodes, ...ends]
    const view = viewOf(cameraAt(plan, times.beats[0].begins + 0.5))
    for (const axis of ['x', 'y', 'z'] as const) expect(view.target[axis]).toBeCloseTo(middle(held, axis), 4)
    expect(middle(held, 'x')).not.toBeCloseTo(middle(first.nodes, 'x'), 4)
    for (const beat of times.beats.slice(1)) expectSamePose(cameraAt(plan, beat.begins + 0.5), cameraAt(plain.plan, beat.begins + 0.5))
  })
})

describe('what a beat shows is seen before the camera leaves', () => {
  /** A view a person set: nothing the app would frame. */
  const MINE: CameraPose = { position: [300, 400, 500], target: [100, 0, 50], projection: 'perspective', zoom: 1 }
  const offMine = (plan: PathPlan, second: number): number => apart(cameraAt(plan, second), MINE)
  /** The last moment before a second of the film. */
  const justBefore = (second: number): number => second - 1e-3

  it.each(filmedStories())('the one-press movie of "$scenario.name": the shapes a beat lights are in the picture from the beat’s first moment until its caption has been read', (told) => {
    const { times, plan } = filmOf(told, movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' }))
    const unseen = times.beats.filter((beat) => !moments(beat.begins, beat.ends).every((second) => litInPicture(told, plan, beat, second)))
    expect(unseen.map((beat) => beat.index + 1)).toEqual([])
    // A way in that flies over takes its time, and one whose length the app chose takes what the picture's own measure asks for (./onePress.test.ts holds it on every example).
    expect(tooFast(plan)).toEqual([])
  })

  it.each([...filmedStories(), toldStory(aiSoftwareFactory(), STORIES[1])])('the one-press movie of "$scenario.name": no shape a beat lights moves faster than a third of the picture’s width a second while the beat is told, the ending counted with the last', (told) => {
    const { times, plan } = filmOf(told, movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' }))
    const { width } = pictureOf()
    let most = 0
    for (const beat of times.beats) {
      const lit = told.beats[beat.index].nodes.map((id) => nodeCenter(told.doc, told.doc.nodes[id])).map((middle) => new THREE.Vector3(middle.x, middle.y, middle.z))
      for (const second of moments(beat.begins, beat === times.beats[times.beats.length - 1] ? times.seconds : beat.ends)) {
        const [from, to] = [second, second + 1 / 20].map((at) => viewProjector(viewOf(cameraAt(plan, at)), pictureOf(), FULL_TAN))
        for (const point of lit) {
          const [was, is] = [from(point), to(point)]
          if (was && is) most = Math.max(most, (Math.hypot(is.x - was.x, is.y - was.y) * 20) / width)
        }
      }
    }
    expect(most).toBeLessThan(PACE.widths)
  })

  it.each(filmedStories())('"Add this view" in the rest of step 5 of "$scenario.name": the camera glides to that view, is on it half the step’s rest after the step began, at the second pressed, and until the step’s caption has been read', (told) => {
    const made = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
    const fifth = filmTimes(told.beats, made, told.title).beats[4]
    const pressed = (fifth.arrives + fifth.ends) / 2
    const { movie, replaced } = withViewAt(made, filmTimes(told.beats, made, told.title), pressed, MINE)
    expect(replaced).toBe(made.marks[5].id)
    const { plan } = filmOf(told, movie)
    // No time is left to the way in to it: it arrives late rather than jumps, half the step's rest after the step began at the latest.
    const landed = fifth.begins + (fifth.ends - fifth.arrives) / 2
    for (const second of [landed + 1e-6, pressed, justBefore(fifth.ends)]) expect(offMine(plan, second)).toBeLessThan(1e-6)
    expect(plan.ways.find((way) => way.mark === made.marks[5].id)?.seconds).toBeGreaterThan(0)
  })

  it.each(filmedStories())('out of a view a person set in step 5 of "$scenario.name" the camera glides to the next step’s own view: it sets out when the caption has been read, arrives after the step began, and nothing jumps', (told) => {
    const made = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
    const times = filmTimes(told.beats, made, told.title)
    const [fifth, sixth] = times.beats.slice(4)
    // What a person does in the rest: they turn the stage a quarter and come a little closer.
    const pressed = (fifth.arrives + fifth.ends) / 2
    const here = cameraAt(filmOf(told, made).plan, pressed)
    const [dx, dy, dz] = here.position.map((value, index) => value - here.target[index])
    const turned: CameraPose = { ...here, position: [here.target[0] + dz * 0.8, here.target[1] + dy * 0.8, here.target[2] - dx * 0.8] }
    const { movie } = withViewAt(made, times, pressed, turned)
    const { plan } = filmOf(told, movie)
    const out = plan.ways.find((way) => way.mark === made.marks[6].id)
    expect(out?.seconds).toBeGreaterThan(1)
    expectSamePose(cameraAt(plan, fifth.ends), turned, 4)
    const landed = fifth.ends + (out?.seconds ?? 0)
    expect(landed).toBeLessThanOrEqual(sixth.ends + 1e-9)
    const jumps: string[] = []
    for (let second = fifth.ends - 0.5; second < landed + 0.5; second += 1 / 60) {
      if (pictureMoves(told.doc, cameraAt(plan, second), cameraAt(plan, second + 1 / 60)) > 0.01) jumps.push(`at ${second.toFixed(2)} s, on a way from ${fifth.ends.toFixed(2)} to ${landed.toFixed(2)} s`)
    }
    expect(jumps).toEqual([])
  })

  it('rests two seconds at the least on a view a person set, where the step’s caption is read sooner; the way in after it gives way and is named too fast', () => {
    const quick = { ...story, beats: story.beats.map((beat, index) => (index === 4 || index === 5 ? { ...beat, say: '' } : beat)) }
    const made = movieOfStory(quick.scenario, quick.beats, { id: 'mv_1', name: 'Launch film' })
    const [fifth, sixth] = filmTimes(quick.beats, made, quick.title).beats.slice(4)
    expect(fifth.ends - fifth.arrives).toBeLessThan(2)
    const { movie } = withViewAt(made, filmTimes(quick.beats, made, quick.title), fifth.arrives + 0.5, MINE)
    const { plan } = filmOf(quick, movie)
    expect(sixth.begins).toBeLessThan(fifth.arrives + 2)
    expect(offMine(plan, justBefore(fifth.arrives + 2))).toBeLessThan(1e-6)
    expect(offMine(plan, fifth.arrives + 2.5)).toBeGreaterThan(1)
    expect(tooFast(plan).map((way) => way.mark)).toContain(made.marks[6].id)
  })

  it('"then": "follow": from the camera mark on the point looked at glides in half a second to the middle of what each step lights; the angle and the distance stay the mark’s', () => {
    const made = movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film' })
    const { times, plan } = filmOf(story, { ...made, marks: [{ id: 'a', at: 'start', view: 'whole', then: 'follow' }] })
    const whole = viewOf(cameraAt(plan, 0))
    for (const beat of times.beats) {
      const lit = story.beats[beat.index].nodes.map((id) => nodeCenter(story.doc, story.doc.nodes[id]))
      const view = viewOf(cameraAt(plan, beat.begins + 0.5))
      for (const axis of ['x', 'y', 'z'] as const) expect(view.target[axis]).toBeCloseTo(lit.reduce((sum, middle) => sum + middle[axis], 0) / lit.length, 4)
      expect([view.azimuth, view.polar, view.scale].map((value, index) => value - [whole.azimuth, whole.polar, whole.scale][index]).every((off) => Math.abs(off) < 1e-6)).toBe(true)
    }
    expectSamePose(cameraAt(plan, times.beats[0].begins), cameraAt(plan, 0))
    // A glide, never a cut: across a beat's first moment the picture does not move.
    for (const beat of times.beats) expect(pictureMoves(story.doc, cameraAt(plan, beat.begins - 5e-4), cameraAt(plan, beat.begins + 5e-4))).toBeLessThan(1e-3)
    expect(plan.leftOut).toEqual([])
  })

  it('a flat movie of a drawing whose layers lie apart goes to the shapes where the flat view draws them; one in 3D goes to where they stand', () => {
    // Every shape at the same place of its layer: seen from above the layers lie over one another.
    const stack: ArchDocument = { ...story.doc, nodes: Object.fromEntries(Object.entries(story.doc.nodes).map(([id, shape]) => [id, { ...shape, position: { x: shape.position.x, z: 0 } }])) }
    const asked: ArchDocument = { ...stack, settings: { ...stack.settings, layersApart: true } }
    const laid = laidApart(asked)
    expect(laid.nodes).not.toEqual(stack.nodes)
    for (const [mode, as] of [['2d', laid], ['3d', stack]] as const) {
      const movie = movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film', mode })
      expect(filmOf(story, movie, asked).plan).toEqual(filmOf(story, movie, as).plan)
      expect(filmOf(story, movie, laid).plan).not.toEqual(filmOf(story, movie, stack).plan)
    }
  })

  it('a movie made on a flat stage is a flat movie: it looks straight down, north up, without a lens, at every second, whatever the stage shows later', () => {
    const flat = movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film', mode: '2d' })
    expect(flat.mode).toBe('2d')
    const times = filmTimes(story.beats, flat, story.title)
    const plan = planPath(flat, story.beats, story.doc, { picture: pictureOf(), times })
    for (let second = 0; second <= times.seconds; second++) {
      const pose = cameraAt(plan, second)
      expect(pose.projection).toBe('orthographic')
      expect([pose.position[0] - pose.target[0], pose.position[2] - pose.target[2]].map((off) => Math.abs(off) < 1e-6)).toEqual([true, true])
    }
    expect(movieOfStory(story.scenario, story.beats, { id: 'mv_2', name: 'Launch film' }).mode).toBeUndefined()
  })
})

describe('a camera mark laid where a step has its own', () => {
  it('is glided to once it stands alone at its moment: the picture never steps over 1 % of its width between two frames', () => {
    const times = filmTimes(story.beats, onePress, story.title)
    const turned = turnedAbout(WHOLE, { x: WHOLE.target[0], z: WHOLE.target[2] }, 25)
    const { movie, gave } = withMarkAlone(onePress, { id: 'laid', at: { step: story.beats[3].step as string }, view: turned }, times)
    expect(gave).toHaveLength(1)
    const { plan } = filmOf(story, movie)
    let largest = 0
    for (let frame = 0; frame < times.seconds * 60; frame++) largest = Math.max(largest, pictureMoves(story.doc, cameraAt(plan, frame / 60), cameraAt(plan, (frame + 1) / 60)))
    expect(largest).toBeLessThan(0.01)
    expectSamePose(cameraAt(plan, secondsOf(times, { step: story.beats[3].step as string }) ?? 0), turned)
  })

  it('at two steps running, each a view a person set: the camera rests on the first until its caption has been read, then glides to the second and is on it half that step’s rest after it began; it never steps a tenth of the way between two frames', () => {
    const times = filmTimes(story.beats, onePress, story.title)
    const [fourth, fifth] = times.beats.slice(3)
    const first = withMarkAlone(onePress, { id: 'a', at: { step: story.beats[3].step as string }, view: NEAR }, times).movie
    const { movie } = withMarkAlone(first, { id: 'b', at: { step: story.beats[4].step as string }, view: FAR }, times)
    const { plan } = filmOf(story, movie)
    expectSamePose(cameraAt(plan, fifth.begins - 1e-3), NEAR)
    expectSamePose(cameraAt(plan, fifth.begins + (fifth.ends - fifth.arrives) / 2 + 1e-6), FAR)
    let largest = 0
    for (let second = fourth.begins - 1; second < fifth.ends; second += 1 / 60) largest = Math.max(largest, apart(cameraAt(plan, second), cameraAt(plan, second + 1 / 60)))
    expect(largest).toBeLessThan(apart(NEAR, FAR) / 10)
  })
})

describe('a view said by shapes', () => {
  const framed = story.beats[4].nodes
  const filmWith = (view: CameraMark['view'], more: Partial<Movie> = {}) => filmOf(story, movieWith([{ id: 'w', at: 'start', view: 'whole' }, { id: 'f', at: { time: 6 }, view }], more)).plan
  const inPicture = (pose: CameraPose): boolean =>
    framed.every((id) => {
      const middle = nodeCenter(story.doc, story.doc.nodes[id])
      const at = viewProjector(viewOf(pose), pictureOf(), FULL_TAN)(new THREE.Vector3(middle.x, middle.y, middle.z))
      return at !== null && at.x >= 0 && at.x <= pictureOf().width && at.y >= 0 && at.y <= pictureOf().height - SHOT.captionRoom
    })

  it('is played: the shapes are framed for the film’s picture from the movie’s angle, closer than the whole, clear of the caption’s room', () => {
    expect(framed.length).toBeGreaterThan(0)
    const plan = filmWith({ frame: [...framed] })
    expect(plan.leftOut).toEqual([])
    const view = viewOf(cameraAt(plan, 6))
    expect(inPicture(cameraAt(plan, 6))).toBe(true)
    expect(view.scale).toBeGreaterThan(viewOf(WHOLE).scale)
    expect([view.azimuth, view.polar].map((angle) => Number(angle.toFixed(6)))).toEqual([ISO_AZIMUTH, ISO_POLAR].map((angle) => Number(angle.toFixed(6))))
    const turned = viewOf(cameraAt(filmWith({ frame: [...framed] }, { angle: { heading: 80, tilt: 30 } }), 6))
    expect([turned.azimuth / DEG, turned.polar / DEG].map(Math.round)).toEqual([80, 30])
  })

  it('is seen from the viewpoint it names: from the top straight down, from the front and from the side level, a quarter turn apart', () => {
    const from = (viewpoint: 'top' | 'front' | 'side'): View => viewOf(cameraAt(filmWith({ frame: [...framed], viewpoint }), 6))
    expect(from('top').polar).toBeCloseTo(0, 6)
    expect([from('front').azimuth / DEG, from('front').polar / DEG].map(Math.round)).toEqual([0, 90])
    expect([from('side').azimuth / DEG, from('side').polar / DEG].map(Math.round)).toEqual([90, 90])
    expect(inPicture(cameraAt(filmWith({ frame: [...framed], viewpoint: 'top' }), 6))).toBe(true)
  })

  it('leaves out the shapes that are gone, and is not played when none of them is left: the camera stays where it was', () => {
    expectSamePose(cameraAt(filmWith({ frame: ['gone', ...framed] }), 6), cameraAt(filmWith({ frame: [...framed] }), 6))
    const none = filmWith({ frame: ['gone'] })
    expect(none.leftOut).toEqual(['f'])
    expectSamePose(cameraAt(none, 6), WHOLE)
  })
})

describe('what a camera mark that is a camera has in the picture', () => {
  it('lists the shapes of its diagram whose middles it shows, and none for a camera that looks where no shape is', () => {
    const away = poseFrom([90_000, 0, 90_000], 25, 58, 620)
    const movie = movieWith([{ id: 'a', at: 'start', view: WHOLE }, { id: 'b', at: { time: 2 }, view: away }, { id: 'c', at: 'end', view: 'whole' }], { opening: 6 })
    const times = filmTimes(story.beats, movie, story.title)
    const seen = seenByCameras(movie, story.beats, story.doc, { picture: pictureOf(), times })
    // The cameras alone: a camera mark on the whole is framed anew at every plan and needs no telling.
    expect([...seen.keys()]).toEqual(['a', 'b'])
    expect(seen.get('a')?.length).toBeGreaterThan(Object.keys(story.doc.nodes).length / 2)
    expect(seen.get('b')).toEqual([])
  })
})
