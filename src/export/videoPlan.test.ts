import { describe, expect, it } from 'vitest'
import { BEAT_REST, BEAT_SECONDS, beatRest } from '../factory'
import { planPlayback, planStory, planVideo, playbackFactsOf, playbackRate, STORY_LIMITS, storyLimit, storyTooLong } from './video'
import type { PlaybackFacts, VideoContext } from './video'

/** What a clip records of the playback in the AI factory interface, and how long that makes it (core, 4.3 and 5.2). */

const IN_FACTORY: VideoContext = { viewMode: '3d', hasFlow: true, canDive: true, factory: true }

/** A told story of four steps, the first two with words, in a run of two hours. */
const STORY: PlaybackFacts = { motion: 'beats', beats: 4, captions: ['A ticket comes in.', 'The agent reads it and makes a plan for the change.'], ended: 7200, time: 0 }
/** The same run where the playback goes in time, the playhead a quarter of the way in. */
const IN_TIME: PlaybackFacts = { ...STORY, motion: 'time', time: 1800 }

const stepSeconds = (words: string | undefined, speed = 1) => BEAT_SECONDS / speed + beatRest(words === undefined ? null : { text: words }, speed)

describe('planPlayback', () => {
  it('records nothing with no run on the stage, or when the run is asked to stand still', () => {
    expect(planPlayback(undefined, null)).toBeNull()
    expect(planPlayback({ playback: 'still' }, STORY)).toBeNull()
  })

  it('records what Play shows on the stage until something else is asked: steps where the playback steps, time where it runs', () => {
    expect(planPlayback(undefined, STORY)?.kind).toBe('steps')
    expect(planPlayback(undefined, IN_TIME)?.kind).toBe('time')
    expect(planPlayback({ playback: 'time' }, STORY)?.kind).toBe('time')
    expect(planPlayback({ playback: 'steps' }, IN_TIME)?.kind).toBe('steps')
  })

  it('makes a clip in steps as long as its steps take: each glides in and is rested on for as long as its words take to read', () => {
    const plan = planPlayback(undefined, STORY)
    const expected = stepSeconds(STORY.captions?.[0]) + stepSeconds(STORY.captions?.[1]) + 2 * (BEAT_SECONDS + BEAT_REST)
    expect(plan).toMatchObject({ kind: 'steps', speed: 1, from: 0, fromPlayhead: false, steps: 4, cut: false, travels: false })
    expect(plan?.seconds).toBeCloseTo(expected, 9)
    // A step with words is rested on for longer than one without.
    expect(stepSeconds(STORY.captions?.[1])).toBeGreaterThan(BEAT_SECONDS + BEAT_REST)
  })

  it('plays the whole run in 45 seconds at speed 1 however long it is, and a shorter run in its own time', () => {
    expect(planPlayback(undefined, IN_TIME)).toMatchObject({ kind: 'time', seconds: 45, from: 0, fromPlayhead: false, steps: 0 })
    expect(planPlayback(undefined, { ...IN_TIME, ended: 366 * 86_400 })?.seconds).toBeCloseTo(45, 9)
    expect(planPlayback(undefined, { ...IN_TIME, ended: 20, time: 0 })?.seconds).toBeCloseTo(20, 9)
  })

  it('starts at the playhead when asked, and at the start when the playhead is at either end', () => {
    const rest = planPlayback({ from: 'playhead' }, IN_TIME)
    expect(rest).toMatchObject({ kind: 'time', from: 1800, fromPlayhead: true })
    // Three quarters of the run are left: three quarters of 45 seconds.
    expect(rest?.seconds).toBeCloseTo(33.75, 9)
    expect(planPlayback({ from: 'playhead' }, { ...IN_TIME, time: 7200 })).toMatchObject({ from: 0, fromPlayhead: false, seconds: 45 })
    expect(planPlayback({ from: 'playhead' }, { ...IN_TIME, time: 0 })).toMatchObject({ from: 0, fromPlayhead: false })
    // A clip in steps always starts before the first step.
    expect(planPlayback({ from: 'playhead', playback: 'steps' }, IN_TIME)).toMatchObject({ kind: 'steps', from: 0, fromPlayhead: false })
  })

  it('plays at the speed asked for, brought to one the playback has', () => {
    expect(planPlayback({ speed: 2 }, IN_TIME)).toMatchObject({ speed: 2, seconds: 22.5 })
    expect(planPlayback({ speed: 3 }, IN_TIME)?.speed).toBe(4)
    expect(planPlayback({ speed: 0 }, IN_TIME)?.speed).toBe(1)
    expect(planPlayback({ speed: Number.NaN }, IN_TIME)?.speed).toBe(1)
    const fast = planPlayback({ speed: 4 }, STORY)
    expect(fast?.seconds).toBeCloseTo(stepSeconds(STORY.captions?.[0], 4) + stepSeconds(STORY.captions?.[1], 4) + 2 * (BEAT_SECONDS / 4 + BEAT_REST), 9)
  })

  it('plays a stretch that is too long for one clip at the next speed that fits, and cuts one that fits at none', () => {
    // A quarter speed would take three minutes: half speed is the slowest that fits in two.
    expect(planPlayback({ speed: 0.25 }, IN_TIME)).toMatchObject({ speed: 0.5, seconds: 90, cut: false })
    // Seventy plain steps take 147 seconds at speed 1 and 115.5 at speed 2.
    const long = planPlayback(undefined, { motion: 'beats', beats: 70, ended: 100, time: 0 })
    expect(long).toMatchObject({ speed: 2, steps: 70, cut: false })
    expect(long?.seconds).toBeCloseTo(70 * (BEAT_SECONDS / 2 + BEAT_REST), 9)
    // Two hundred fit at no speed: the clip is as long as a clip can be and says how many steps it shows whole.
    const endless = planPlayback(undefined, { motion: 'beats', beats: 200, ended: 100, time: 0 })
    expect(endless).toMatchObject({ speed: 16, seconds: 120, cut: true })
    expect(endless?.steps).toBe(Math.floor(120 / (BEAT_SECONDS / 16 + BEAT_REST)))
  })

  it('falls back to the other way when there is nothing to play its own way, and to nothing when there is neither', () => {
    expect(planPlayback(undefined, { motion: 'beats', beats: 0, ended: 60, time: 0 })).toMatchObject({ kind: 'time', seconds: 45 })
    expect(planPlayback(undefined, { motion: 'time', beats: 3, ended: 0, time: 0 })).toMatchObject({ kind: 'steps', steps: 3 })
    expect(planPlayback(undefined, { motion: 'time', beats: 0, ended: 0, time: 0 })).toBeNull()
    expect(planPlayback(undefined, { motion: 'beats', beats: Number.NaN, ended: Number.NaN, time: Number.NaN })).toBeNull()
  })

  it('knows a story that changes diagram on its way, in steps only', () => {
    expect(planPlayback(undefined, { ...STORY, travels: true })?.travels).toBe(true)
    expect(planPlayback({ playback: 'time' }, { ...STORY, travels: true })?.travels).toBe(false)
  })
})

describe('playbackFactsOf', () => {
  it('reads the steps, their words and whether any of them is in another diagram than the one on the stage', () => {
    const beats = [
      { say: 'A ticket comes in.', scope: '' },
      { say: 'The agent asks a model.', scope: 'agent' },
    ]
    expect(playbackFactsOf({ ended: 90 }, 'beats', beats, '', 12)).toEqual({
      motion: 'beats',
      beats: 2,
      captions: ['A ticket comes in.', 'The agent asks a model.'],
      ended: 90,
      time: 12,
      travels: true,
    })
    expect(playbackFactsOf({ ended: 90 }, 'time', beats.slice(0, 1), '', 0).travels).toBe(false)
    expect(playbackFactsOf({ ended: 90 }, 'time', [], '', 0)).toMatchObject({ beats: 0, captions: [], travels: false })
  })
})

describe('planVideo in the AI factory interface', () => {
  const story = planPlayback(undefined, STORY)
  const run = planPlayback(undefined, IN_TIME)

  it('never plays the data flow, whatever was asked', () => {
    expect(planVideo({ format: 'mp4' }, IN_FACTORY).flow).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { flow: true } }, IN_FACTORY).flow).toBe(false)
    expect(planVideo({ format: 'mp4', motion: { flow: true } }, { ...IN_FACTORY, playback: run }).flow).toBe(false)
  })

  it('makes a clip of the playback as long as the playback takes, whatever length was asked for', () => {
    const plan = planVideo({ format: 'mp4', duration: 8 }, { ...IN_FACTORY, playback: run })
    expect(plan).toMatchObject({ duration: 45, frames: 1350, fps: 30, playback: run, run: true })
    const told = planVideo({ format: 'gif', duration: 3 }, { ...IN_FACTORY, playback: story })
    expect(told.duration).toBeGreaterThanOrEqual(story?.seconds ?? Infinity)
    expect(told.duration).toBeLessThan((story?.seconds ?? 0) + 1 / told.fps + 1e-9)
    // Rounded up: the last frame is past the end of the last step's rest.
    expect(told.frames).toBe(Math.ceil((story?.seconds ?? 0) * told.fps - 1e-6))
  })

  it('gives way on the rate, not on the length, when a long clip would have too many frames', () => {
    const long = planPlayback({ speed: 0.5 }, IN_TIME)
    const plan = planVideo({ format: 'mp4', fps: 60 }, { ...IN_FACTORY, playback: long })
    expect(plan.duration).toBe(90)
    expect(plan.fps).toBe(40)
    expect(plan.frames).toBe(3600)
  })

  it('says that rate by itself, for whoever has to tell someone what the file will be', () => {
    // A minute at 60 frames a second is all a clip holds; anything longer is recorded at fewer.
    expect(playbackRate(60, 45)).toBe(60)
    expect(playbackRate(60, 60)).toBe(60)
    expect(playbackRate(60, 76.3)).toBe(47)
    expect(playbackRate(60, 90)).toBe(40)
    expect(playbackRate(30, 120)).toBe(30)
    expect(playbackRate(60, 120)).toBe(30)
    // Never more than was asked for, never less than one, and a clip is never taken to be longer than it can be.
    expect(playbackRate(15, 90)).toBe(15)
    expect(playbackRate(60, 100000)).toBe(30)
    expect(playbackRate(1, 0)).toBe(1)
    // The same number the plan has, whatever the length and the rate asked.
    for (const speed of [0.5, 1, 2]) {
      for (const fps of [10, 24, 30, 60]) {
        const playback = planPlayback({ speed }, IN_TIME)
        expect(planVideo({ format: 'mp4', fps }, { ...IN_FACTORY, playback }).fps).toBe(playbackRate(fps, playback?.seconds ?? 0))
      }
    }
  })

  it('keeps the camera still in a clip of the playback unless a turn is asked for', () => {
    expect(planVideo({ format: 'mp4' }, { ...IN_FACTORY, playback: story }).orbit).toBe(0)
    expect(planVideo({ format: 'mp4', motion: { orbit: 90 } }, { ...IN_FACTORY, playback: story }).orbit).toBe(90)
    // With nothing of the run moving, the turn is what the clip is of, as in Basic.
    expect(planVideo({ format: 'mp4' }, IN_FACTORY).orbit).toBe(360)
  })

  it('leaves the camera and the stack to a story that changes diagram', () => {
    const travels = planPlayback(undefined, { ...STORY, travels: true })
    const plan = planVideo({ format: 'mp4', motion: { orbit: 180, spread: true, dive: true } }, { ...IN_FACTORY, playback: travels })
    expect(plan).toMatchObject({ orbit: 0, spread: false, dive: false })
  })

  it('films what plays alone where Play makes no run, planned as a clip of the data flow is: the seconds asked for, 8 where none are, and the turn in 3D; with the run left out nothing of it plays', () => {
    const alone: VideoContext = { ...IN_FACTORY, alone: true }
    expect(planVideo({ format: 'mp4' }, alone)).toMatchObject({ flow: true, playback: null, run: true, duration: 8, orbit: 360 })
    expect(planVideo({ format: 'mp4', duration: 3 }, alone)).toMatchObject({ flow: true, duration: 3, frames: 90 })
    expect(planVideo({ format: 'mp4' }, { ...alone, viewMode: '2d' })).toMatchObject({ flow: true, orbit: 0 })
    expect(planVideo({ format: 'mp4', run: false }, alone)).toMatchObject({ flow: false, run: false })
  })

  it('is never longer and never larger than a clip of a run may be, whatever is asked: two minutes and 3,600 frames at the most, and the picture of a clip of a run', () => {
    const alone: VideoContext = { ...IN_FACTORY, alone: true }
    for (const format of ['mp4', 'webm', 'gif'] as const) {
      const asked = { format, duration: 100_000, fps: 240, width: 100_000, height: 100_000 }
      const ofFlows = planVideo(asked, alone)
      const ofRun = planVideo(asked, { ...IN_FACTORY, playback: planPlayback({ playback: 'time' }, { ...IN_TIME, ended: 1e9 }, format) })
      expect([ofFlows.duration <= 120, ofFlows.frames <= 3600, ofFlows.fps <= 60], format).toEqual([true, true, true])
      expect([ofFlows.width, ofFlows.height], format).toEqual([ofRun.width, ofRun.height])
    }
  })

  it('records nothing of a run that is left out, and says the run is out', () => {
    const plan = planVideo({ format: 'mp4', run: false }, { ...IN_FACTORY, playback: run })
    expect(plan).toMatchObject({ run: false, playback: null, duration: 8, orbit: 360 })
  })

  it('is as it always was in Basic: no playback, the run never out, the data flow as asked', () => {
    const basic: VideoContext = { viewMode: '3d', hasFlow: true, canDive: true }
    expect(planVideo({ format: 'mp4', run: false }, { ...basic, playback: run })).toMatchObject({ run: true, playback: null, flow: true, duration: 8, orbit: 360 })
    expect(planVideo({ format: 'mp4', motion: { playback: 'steps', speed: 4, from: 'playhead' } }, basic)).toEqual(planVideo({ format: 'mp4' }, basic))
  })
})

/* ------------------------------------------------------------------ a story (9.9) */

/** The words of a stop that takes `seconds` to read and glide in: a caption of that many characters. */
function wordsFor(seconds: number): string {
  // 0.9 s of glide, then one second and one more for every 17 characters.
  return 'x'.repeat(Math.round((seconds - BEAT_SECONDS - 1) * 17))
}

/** A story of `stops` stops, each with a caption that makes the stop about `each` seconds long, and a title. */
function told(stops: number, each = 6, title = 'Month-end close, told in twelve stops.'): PlaybackFacts {
  return { motion: 'beats', beats: stops, captions: Array.from({ length: stops }, () => wordsFor(each)), title, ended: 3600, time: 0 }
}

/** What a stop of `told()` takes, to the last decimal: its glide and the reading time of its caption (about six seconds). */
const EACH = stepSeconds(wordsFor(6))

describe('a story as a clip', () => {
  it('is as long as its title and its stops take: the title held for its reading time, each stop gliding in and rested on', () => {
    const facts = told(12)
    const plan = planPlayback({ playback: 'story' }, facts)
    const title = beatRest({ text: facts.title ?? '' })
    expect(plan).toMatchObject({ kind: 'steps', speed: 1, from: 0, fromPlayhead: false, steps: 12, cut: false, travels: false, story: { first: 1, last: 12 } })
    expect(plan?.story?.title).toBeCloseTo(title, 9)
    // Twelve stops with captions add up, and the title is on top of them.
    const stops = (facts.captions ?? []).reduce((sum, words) => sum + stepSeconds(words), 0)
    expect(plan?.seconds).toBeCloseTo(title + stops, 9)
    expect(plan?.seconds).toBeCloseTo(title + 12 * EACH, 9)
    expect(Math.abs(EACH - 6)).toBeLessThan(0.05)
    // A longer caption rests longer; one with no words rests the plain 1.2 s; a title with none is held as long.
    expect(planPlayback({ playback: 'story' }, { ...facts, captions: [] })?.seconds).toBeCloseTo(title + 12 * (BEAT_SECONDS + BEAT_REST), 9)
    expect(planPlayback({ playback: 'story' }, { ...facts, title: undefined })?.story?.title).toBe(BEAT_REST)
    expect(planStory(undefined, facts)).toEqual(plan)
  })

  it('is never sped up: whatever speed is asked for, and however long it is', () => {
    const long = told(80)
    expect(planPlayback({ playback: 'story', speed: 16 }, told(12))).toMatchObject({ speed: 1 })
    expect(planPlayback({ playback: 'story' }, long)).toMatchObject({ speed: 1, cut: false, steps: 80 })
    // The same story step by step, as another clip records it, is played faster to fit two minutes.
    expect(planPlayback({ playback: 'steps' }, long)?.speed).toBeGreaterThan(1)
  })

  it('past ten minutes says so, and holds the stops that fit, whole', () => {
    // Eleven minutes: 110 stops of six seconds and a title.
    const facts = told(110)
    const plan = planPlayback({ playback: 'story' }, facts)
    const title = beatRest({ text: facts.title ?? '' })
    const fit = Math.floor((STORY_LIMITS.seconds - title) / EACH)
    expect(fit).toBeLessThan(110)
    expect(plan).toMatchObject({ cut: true, speed: 1, steps: fit, story: { first: 1, last: fit } })
    expect(plan?.seconds).toBeCloseTo(title + fit * EACH, 6)
    expect(plan?.seconds).toBeLessThanOrEqual(STORY_LIMITS.seconds)
    // Asked for the range it offers, it is whole.
    expect(planPlayback({ playback: 'story', steps: [1, fit] }, facts)).toMatchObject({ cut: false, steps: fit, story: { first: 1, last: fit } })
    // And the rest of it is a second clip, with no title.
    expect(planPlayback({ playback: 'story', steps: [fit + 1, 110] }, facts)).toMatchObject({ cut: false, steps: 110 - fit, story: { first: fit + 1, last: 110, title: 0 } })
  })

  it('as a GIF may be a minute, where MP4 and WebM may be ten', () => {
    expect([storyLimit('mp4'), storyLimit('webm'), storyLimit('gif')]).toEqual([600, 600, 60])
    const facts = told(12)
    const title = beatRest({ text: facts.title ?? '' })
    expect(planPlayback({ playback: 'story' }, facts, 'mp4')).toMatchObject({ cut: false, steps: 12 })
    expect(planPlayback({ playback: 'story' }, facts, 'webm')).toMatchObject({ cut: false, steps: 12 })
    const gif = planPlayback({ playback: 'story' }, facts, 'gif')
    const fit = Math.floor((60 - title) / EACH)
    expect(gif).toMatchObject({ cut: true, speed: 1, steps: fit, story: { first: 1, last: fit } })
    expect(gif?.seconds).toBeLessThanOrEqual(60)
    // A story of sixty short stops does not fit a GIF either, and is not played faster to make it.
    expect(planPlayback({ playback: 'story' }, told(60, 2.1 + 1e-9), 'gif')).toMatchObject({ cut: true, speed: 1 })
  })

  it('records a range of stops from rest on the stop before, with no title', () => {
    const facts = told(12)
    const plan = planPlayback({ playback: 'story', steps: [3, 7] }, facts)
    expect(plan).toMatchObject({ steps: 5, cut: false, story: { first: 3, last: 7, title: 0 } })
    expect(plan?.seconds).toBeCloseTo(5 * EACH, 9)
    // From stop 1 the title is in it.
    expect(planPlayback({ playback: 'story', steps: [1, 2] }, facts)?.story?.title).toBeGreaterThan(0)
    // A range is kept within the stops there are, and the right way round.
    expect(planPlayback({ playback: 'story', steps: [0, 99] }, facts)?.story).toMatchObject({ first: 1, last: 12 })
    expect(planPlayback({ playback: 'story', steps: [9, 4] }, facts)?.story).toMatchObject({ first: 9, last: 9 })
    expect(planPlayback({ playback: 'story', steps: [5, 5] }, facts)).toMatchObject({ steps: 1 })
  })

  it('one that does not fit is never cut silently: the recorder says how long a clip may be and which stops fit', () => {
    const facts = told(12)
    const gif = planPlayback({ playback: 'story' }, facts, 'gif')
    if (!gif?.story) throw new Error('There is no story to record')
    expect(gif.cut).toBe(true)
    expect(storyTooLong('gif', gif.story)).toBe(`This story takes longer to tell than a GIF can be (1 minute). Steps 1 to ${gif.story.last} fit. Choose a range of its steps.`)
    expect(storyTooLong('mp4', { first: 67, last: 80 })).toBe('This story takes longer to tell than an MP4 can be (10 minutes). Steps 67 to 80 fit. Choose a range of its steps.')
    expect(storyTooLong('webm', { first: 3, last: 3 })).toBe('This story takes longer to tell than a WebM can be (10 minutes). Step 3 fits. Choose a range of its steps.')
    // A story that ran on past what its words said: no range is known.
    expect(storyTooLong('gif')).toBe('This story takes longer to tell than a GIF can be (1 minute). Choose a range of its steps.')
    // Asked for the range it names, the same story is whole.
    expect(planPlayback({ playback: 'story', steps: [1, gif.story.last] }, facts, 'gif')).toMatchObject({ cut: false, steps: gif.story.last })
  })

  it('has nothing to record of a story with no stops, and knows one that changes diagram', () => {
    expect(planPlayback({ playback: 'story' }, { ...told(3), beats: 0 })).toBeNull()
    expect(planPlayback({ playback: 'story' }, null)).toBeNull()
    expect(planPlayback({ playback: 'story' }, { ...told(3), travels: true })?.travels).toBe(true)
  })
})

describe('planVideo for a story', () => {
  const plan = (facts: PlaybackFacts, options: Parameters<typeof planVideo>[0], motion: Parameters<typeof planPlayback>[0] = { playback: 'story' }) =>
    planVideo({ ...options, motion }, { ...IN_FACTORY, playback: planPlayback(motion, facts, options.format) })

  it('is 1920 × 1080 at 30 frames a second unless said, with the camera still', () => {
    const made = plan(told(12), { format: 'mp4' })
    expect(made).toMatchObject({ width: 1920, height: 1080, fps: 30, orbit: 0, spread: false, dive: false, flow: false, run: true })
    expect(made.duration).toBeCloseTo(made.playback?.seconds ?? 0, 1)
    // A turn, a dive and an unfolding stack are there when asked for.
    expect(plan(told(12), { format: 'mp4' }, { playback: 'story', orbit: 90 }).orbit).toBe(90)
    expect(plan(told(12), { format: 'mp4' }, { playback: 'story', spread: true }).spread).toBe(true)
  })

  it('may run to ten minutes and 18,000 frames, where another clip stops at two minutes and 3,600', () => {
    const facts = told(99)
    const story = plan(facts, { format: 'mp4' })
    expect(story.playback).toMatchObject({ cut: false, steps: 99, speed: 1 })
    expect(story.duration).toBeGreaterThan(590)
    expect(story.duration).toBeLessThanOrEqual(600)
    expect(story.fps).toBe(30)
    expect(story.frames).toBe(Math.ceil((story.playback?.seconds ?? 0) * 30 - 1e-6))
    expect(story.frames).toBeLessThanOrEqual(STORY_LIMITS.frames)
    // Asked at 60 frames a second, the rate gives way, not the length.
    const fast = plan(facts, { format: 'mp4', fps: 60 })
    expect(fast.fps).toBeLessThan(60)
    expect(fast.frames).toBeLessThanOrEqual(STORY_LIMITS.frames)
    expect(fast.duration).toBeGreaterThan(590)
    // The same steps as another clip records them: two minutes and 3,600 frames at most, as before.
    const steps = plan(facts, { format: 'mp4' }, { playback: 'steps' })
    expect(steps.duration).toBeLessThanOrEqual(120)
    expect(steps.frames).toBeLessThanOrEqual(3600)
  })

  it('as a GIF keeps a GIF\'s size and rate, and its one minute', () => {
    const gif = plan(told(12), { format: 'gif' })
    expect(gif).toMatchObject({ width: 960, height: 540, fps: 15 })
    expect(gif.playback).toMatchObject({ cut: true, speed: 1 })
    expect(gif.duration).toBeLessThanOrEqual(60)
    expect(gif.frames).toBeLessThanOrEqual(3600)
  })

  it('is not recorded with the run left out', () => {
    const facts = told(12)
    const bare = planVideo({ format: 'mp4', run: false, motion: { playback: 'story' } }, { ...IN_FACTORY, playback: planPlayback({ playback: 'story' }, facts) })
    expect(bare.playback).toBeNull()
    expect(bare.duration).toBe(8)
  })
})
