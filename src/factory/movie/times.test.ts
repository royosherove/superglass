import { describe, expect, it } from 'vitest'
import { planStory, playbackFactsOf } from '../../export/video'
import { flattenToRoot } from '../../model/diagrams'
import { scenariosOf } from '../../model/factory'
import type { Movie } from '../../model/movie'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { readFactory, readRun, simulate } from '../engine'
import type { Beat } from '../engine/types'
import { captionFor } from '../story/captions'
import { STORY_PACE } from '../story/storyboard'
import { toldStory } from './testkit'
import type { ToldStory } from './testkit'
import { filmOfDrawing, filmSecond, filmTimes, secondsOf, stopsAsShown } from './times'

const STORIES: [string, () => ToldStory][] = [
  ['A chat message becomes a release', () => toldStory(aiSoftwareFactory(), 'A chat message becomes a release')],
  ['A routine files its own task', () => toldStory(aiSoftwareFactory(), 'A routine files its own task')],
  ['A ticket becomes a merged pull request', () => toldStory(ticketToPullRequest(), 'A ticket becomes a merged pull request')],
]

/** How long the app's own film of a story is: the export's plan, from the facts it reads off the stage. */
function filmOfToday(story: ToldStory, steps?: [number, number]): number {
  const facts = { ...playbackFactsOf({ ended: 0 }, 'beats', story.beats, '', 0), title: story.title }
  return planStory(steps, facts)?.seconds ?? Number.NaN
}

function plays(story: ToldStory, more: Partial<Movie> = {}): Pick<Movie, 'plays' | 'opening' | 'ending'> {
  return { plays: { story: story.scenario.id }, ...more }
}

/** A beat written out: its index, the steps told in it and its caption. */
function beat(index: number, steps: string[], say: string): Beat {
  return { index, step: steps[0], steps, title: '', say, start: index, end: index + 1, scope: '', nodes: [], edges: [], moves: [] }
}

/** A story of five steps told in three beats: the second and the third beat each fold a step in. */
const FOLDED = [beat(0, ['a'], 'One.'), beat(1, ['b', 'c'], 'Two, with a step folded into it.'), beat(2, ['d', 'e'], '')]

describe('the film of a movie as a drawing gives it', () => {
  it.each(STORIES)('lays out the stops of %s with the words the stage shows at each, for its story and for its run, and says that it is not too large', (_name, tell) => {
    const story = tell()
    const { doc, scenario } = story
    const graph = readFactory(flattenToRoot(doc))
    const run = simulate(graph, scenario, { part: 'lead' })
    const shown = stopsAsShown({ doc, graph, run, reader: readRun(run, graph), scenario }, story.beats)
    for (const movie of [plays(story, { opening: 2, ending: 3 }), { plays: { run: scenario.id }, ending: 3 }]) {
      expect(filmOfDrawing(doc, movie)).toEqual({ scenario, beats: shown, times: filmTimes(shown, movie, story.title), tooLarge: false })
    }
  })

  it('has no stop and no scenario where the scenario of the movie was removed', () => {
    const story = STORIES[0][1]()
    const movie = { plays: { run: 'sc_no_longer_there' }, ending: 3 }
    expect(filmOfDrawing(story.doc, movie)).toEqual({ beats: [], times: filmTimes([], movie, ''), tooLarge: false })
  })
})

describe('the time line of a film', () => {
  it.each(STORIES)('with no opening and no ending is to the second the film of today: %s', (_, tell) => {
    const story = tell()
    const times = filmTimes(story.beats, plays(story), story.title)
    expect(story.beats.length).toBeGreaterThan(2)
    expect(times.seconds).toBe(filmOfToday(story))
    expect(times.beats).toHaveLength(story.beats.length)
    // A film of some stops begins at rest on the stop before, with no title, as a clip of them does.
    expect(filmTimes(story.beats, { plays: { story: story.scenario.id, steps: [2, 4] } }, story.title).seconds).toBe(filmOfToday(story, [2, 4]))
  })

  it('is 71.65 s for "A ticket becomes a merged pull request", the length of the film the app made of it', () => {
    const story = STORIES[2][1]()
    expect(filmTimes(story.beats, plays(story), story.title).seconds).toBeCloseTo(71.65, 1)
  })

  it('holds the title inside the opening: the film stands for the longer of the two, and the ending comes after the last rest', () => {
    const story = STORIES[0][1]()
    const bare = filmTimes(story.beats, plays(story), story.title)
    const film = filmTimes(story.beats, plays(story, { opening: 12, ending: 3 }), story.title)
    // The title of this story takes 8.76 s to read: an opening of 6 s is inside it, one of 12 s holds it.
    expect(bare.before).toBeGreaterThan(6)
    expect(bare.before).toBeLessThan(12)
    expect(filmTimes(story.beats, plays(story, { opening: 6 }), story.title).before).toBe(bare.before)
    expect(film.before).toBe(12)
    expect(film.seconds).toBeCloseTo(bare.seconds - bare.before + 12 + 3, 9)
  })

  it('counts beats, not steps: five steps told in three beats are three stretches, and a folded step is at its beat’s moments', () => {
    const times = filmTimes(FOLDED, { plays: { story: 's' } }, '')
    expect(times.beats.map((one) => one.steps)).toEqual([['a'], ['b', 'c'], ['d', 'e']])
    const [, second, third] = times.beats
    expect(second.arrives - second.begins).toBeCloseTo(STORY_PACE.glide, 9)
    expect(third.ends - third.arrives).toBeCloseTo(STORY_PACE.rest, 9)
    expect(secondsOf(times, { step: 'c' })).toBe(second.begins)
    expect(secondsOf(times, { step: 'c', part: 1 })).toBe(second.ends)
    expect(secondsOf(times, { step: 'e', part: 0.5 })).toBe((third.begins + third.ends) / 2)
    expect(secondsOf(times, 'start')).toBe(0)
    expect(secondsOf(times, 'end')).toBe(times.seconds)
    expect(secondsOf(times, { step: 'gone' })).toBeNull()
  })

  it('gets longer when a caption does, and every camera mark keeps its place in the telling', () => {
    const longer = FOLDED.map((one) => (one.index === 1 ? { ...one, say: one.say.repeat(3) } : one))
    const was = filmTimes(FOLDED, { plays: { story: 's' } }, '')
    const is = filmTimes(longer, { plays: { story: 's' } }, '')
    expect(is.seconds).toBeGreaterThan(was.seconds)
    for (const step of ['a', 'b', 'c', 'd', 'e']) {
      const at = is.beats.find((one) => one.steps.includes(step))
      expect(secondsOf(is, { step })).toBe(at?.begins)
    }
    expect(secondsOf(is, { step: 'd' })).toBeGreaterThan(secondsOf(was, { step: 'd' }) ?? Number.NaN)
  })
})

describe('the stops of a run with the words the stage shows at each', () => {
  /** The stops of a story as shown, with what they are read from. */
  function shown(story: ToldStory): { stops: Beat[]; words: string[] } {
    const graph = readFactory(flattenToRoot(story.doc))
    const run = simulate(graph, story.scenario, { part: 'lead' })
    const reader = readRun(run, graph)
    const stops = stopsAsShown({ doc: story.doc, graph, run, reader, scenario: story.scenario }, story.beats)
    return { stops, words: story.beats.map((one) => captionFor(story.doc, graph, run, story.scenario, one, { reader, beats: story.beats }).text) }
  }

  it.each(STORIES)('are the stops of the told story "%s" to the letter: its time line is the one its own words make', (_name, make) => {
    const story = make()
    expect(shown(story).stops).toEqual(story.beats)
  })

  it('carry the sentence that a story writes of a stop where nobody told the scenario, which is not the one the record keeps: the stop rests for the words that are read there', () => {
    const doc = ticketToPullRequest()
    if (doc.factory) doc.factory.scenarios = []
    const story = toldStory(doc, scenariosOf(doc)[0].name)
    const { stops, words } = shown(story)
    expect(stops.map((stop) => stop.say)).toEqual(words)
    expect(words).not.toEqual(story.beats.map((stop) => stop.say))
    expect(stops.map((stop) => ({ ...stop, say: '' }))).toEqual(story.beats.map((stop) => ({ ...stop, say: '' })))
    expect(filmTimes(stops, { plays: { run: story.scenario.id } }, story.title).seconds).not.toBe(filmTimes(story.beats, { plays: { run: story.scenario.id } }, story.title).seconds)
  })
})

describe('which second of the film it is', () => {
  const times = filmTimes(FOLDED, { plays: { story: 's' }, opening: 6, ending: 3 }, 'A title.')
  const [first, , last] = times.beats
  const at = (beat: number, progress: number, rested: number, stood = 0): number => filmSecond(times, { beat, progress, rested, stood })

  it('stands before the first step for as long as the caller has stood, the opening at the most', () => {
    expect([0, 2, 100].map((stood) => at(-1, 0, 0, stood))).toEqual([0, 2, 6])
  })

  it('follows the glide and then the rest of a beat, and holds at the rest’s end when the rest lasts longer than planned', () => {
    expect(at(0, 0, 0)).toBe(first.begins)
    expect(at(0, 0.5, 0)).toBe(first.begins + STORY_PACE.glide / 2)
    expect(at(0, 1, 0.4)).toBe(first.arrives + 0.4)
    expect(at(0, 1, 60)).toBe(first.ends)
    expect(at(0, 1, 60, 60)).toBe(first.ends)
  })

  it('goes on past the last rest for as long as the caller has stood there, the ending at the most', () => {
    expect(at(2, 1, 0.5)).toBe(last.arrives + 0.5)
    expect([1, 2.5, 100].map((stood) => at(2, 1, 1.2, stood))).toEqual([last.ends + 1, last.ends + 2.5, times.seconds])
    expect(times.seconds).toBe(last.ends + 3)
  })

  it('counts standing on the last beat only once its glide is done and its rest has ended', () => {
    expect(at(2, 0.5, 0, 0.5)).toBe(last.begins + STORY_PACE.glide / 2)
    expect(at(2, 1, 0, 5)).toBe(last.arrives)
    expect(at(2, 1, last.ends - last.arrives, 1)).toBeCloseTo(last.ends + 1, 9)
  })

  it('takes the caller’s word that the telling has stopped by itself: the ending plays though the playback’s rest ended a frame short', () => {
    const short = last.ends - last.arrives - 1 / 60
    expect(filmSecond(times, { beat: 2, progress: 1, rested: short, stood: 1 })).toBeCloseTo(last.ends - 1 / 60, 9)
    expect(filmSecond(times, { beat: 2, progress: 1, rested: short, stood: 1, ended: true })).toBeCloseTo(last.ends + 1, 9)
    expect(filmSecond(times, { beat: 2, progress: 1, rested: short, stood: 100, ended: true })).toBe(times.seconds)
    // The word is about the last step alone: on another the rest is held as before.
    expect(filmSecond(times, { beat: 1, progress: 1, rested: 0.5, stood: 1, ended: true })).toBe(at(1, 1, 0.5, 1))
  })

  it('is the same for the same playhead, and never past the film’s two ends', () => {
    expect(at(1, 0.3, 0)).toBe(at(1, 0.3, 0))
    expect(at(7, 0, 0)).toBe(times.seconds)
    expect(at(-3, 0, 0, Number.NaN)).toBe(0)
  })
})
