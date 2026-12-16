import { describe, expect, it } from 'vitest'
import { readFactory, readRun, simulate } from '../factory/engine'
import { movieOfRun, movieOfStory } from '../factory/movie/auto'
import { nothingRuns, storyOfNoStep, toldStory } from '../factory/movie/testkit'
import { filmStops, filmTimes, stopsAsShown } from '../factory/movie/times'
import { homelessWords } from '../factory/movie/words'
import { flattenToRoot } from '../model/diagrams'
import { scenariosOf } from '../model/factory'
import type { Movie } from '../model/movie'
import type { ArchDocument } from '../model/types'
import { ticketToPullRequest } from '../samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import { EXPORT_WHAT, exportsAs, exportText } from './index'
import { filmName, filmOf, filmParts, filmRefusal, filmSize, filmSizes, filmTimesOf, filmTooLong, filmWeighsAtMost, filmWeight, moviesOf, stopsThatFit } from './movie'
import { STORY_LIMITS } from './video'

const told = toldStory(aiSoftwareFactory(), 'A chat message becomes a release')
const launch = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
const routine = toldStory(aiSoftwareFactory(), 'A routine files its own task')
const second = movieOfStory(routine.scenario, routine.beats, { id: 'mv_2', name: 'The routine' })

/** The example with these movies in it. */
function holding(movies: Movie[]): ArchDocument {
  const doc = structuredClone(told.doc)
  if (doc.factory) doc.factory.movies = movies
  return doc
}

describe('which film a movie is', () => {
  it('is of the document\'s first movie when nothing is asked, and of the one asked for by its id or by its name', () => {
    const doc = holding([launch, second])
    expect(moviesOf(doc)).toEqual([launch, second])
    expect(filmOf(doc)).toEqual({ movie: launch, scenario: told.scenario.id, mode: '3d' })
    expect(filmOf(doc, 'mv_2')).toEqual({ movie: second, scenario: routine.scenario.id, mode: '3d' })
    expect(filmOf(doc, 'The routine')).toEqual(filmOf(doc, 'mv_2'))
    expect(filmName(doc, 'mv_2')).toBe('The routine')
  })

  it('says, as data, the stops and the view mode the movie plays in', () => {
    const flat: Movie = { ...launch, mode: '2d', plays: { story: told.scenario.id, steps: [2, 4] } }
    expect(filmOf(holding([flat]))).toEqual({ movie: flat, scenario: told.scenario.id, mode: '2d', steps: [2, 4] })
  })

  it('refuses a movie that is not there in one sentence that names the movies there are', () => {
    expect(filmOf(told.doc)).toEqual({ refused: 'This diagram has no movie yet. Make one in the Movie view, then export it.' })
    expect(filmOf(holding([launch]), 'Trailer')).toEqual({ refused: 'There is no movie "Trailer" in this diagram. Its movie is "Launch film".' })
    expect(filmOf(holding([launch, second]), 'Trailer')).toEqual({ refused: 'There is no movie "Trailer" in this diagram. Its movies are "Launch film" and "The routine".' })
    expect(filmName(holding([launch]), 'Trailer')).toBeNull()
  })

  it('refuses a movie whose story was removed in the sentence the Movie view says of it', () => {
    const gone: Movie = { ...launch, plays: { story: 'sc_no_longer_there' } }
    expect(filmOf(holding([gone]))).toEqual({ refused: homelessWords({ story: true, marks: [] }) })
  })

  it('is, for a movie of a run, of the scenario that the movie names, played as a run', () => {
    const run = movieOfRun(told.scenario, { id: 'mv_3', name: 'A day' })
    expect(filmOf(holding([run]))).toEqual({ movie: run, run: true, scenario: told.scenario.id, mode: '3d' })
    expect(filmOf(holding([launch]))).not.toHaveProperty('run')
    expect(filmName(holding([run]))).toBe('A day')
  })

  it('refuses a movie of a run whose scenario was removed in a sentence that names no story', () => {
    const gone = movieOfRun({ ...told.scenario, id: 'sc_no_longer_there' }, { id: 'mv_3', name: 'A day' })
    expect(filmOf(holding([gone]))).toEqual({ refused: 'The scenario of this movie was removed: the movie is kept and is not played.' })
  })

  it('is still of the built-in scenario once the drawing holds a copy of that scenario: every drawing keeps the built-in one', () => {
    const { doc, scenario } = untold()
    const run = movieOfRun(scenario, { id: 'mv_3', name: 'A day' })
    if (doc.factory) Object.assign(doc.factory, { scenarios: [{ ...structuredClone(scenario), id: 'sc_copy' }], movies: [run] })
    const film = filmOf(doc)
    expect(film).toEqual({ movie: run, run: true, scenario: scenario.id, mode: '3d' })
    if ('refused' in film) throw new Error(film.refused)
    expect(filmStops(filmTimesOf(doc, film)).count).toBeGreaterThan(1)
  })
})

/** The example "A ticket becomes a merged pull request" with no scenario of its own: its work runs, and nobody told a story of it. */
function untold(): { doc: ArchDocument; scenario: ReturnType<typeof scenariosOf>[number] } {
  const doc = ticketToPullRequest()
  if (doc.factory) doc.factory.scenarios = []
  return { doc, scenario: scenariosOf(doc)[0] }
}

/** Why the film of the first movie of a drawing cannot be made in a format, by the time line of the drawing. */
function refusalOf(doc: ArchDocument, format: 'mp4' | 'webm' | 'gif'): string | null {
  const film = filmOf(doc)
  if ('refused' in film) throw new Error(film.refused)
  return filmRefusal(film, filmTimesOf(doc, film), format)
}

describe('whether the film of a movie can be made in a format', () => {
  it('says nothing of a film that its format holds, of a story and of a run', () => {
    expect(refusalOf(holding([launch]), 'mp4')).toBeNull()
    expect(refusalOf(holding([movieOfRun(told.scenario, { id: 'mv_3', name: 'A day' })]), 'webm')).toBeNull()
  })

  it('refuses a film that is longer than its format holds in the sentence of a movie that is too long, with the stops that fit', () => {
    const doc = holding([launch])
    const film = filmOf(doc)
    if ('refused' in film) throw new Error(film.refused)
    const times = filmTimesOf(doc, film)
    const fits = stopsThatFit(times, STORY_LIMITS.gifSeconds)
    if (!fits) throw new Error('The film of the example fits a GIF.')
    expect(refusalOf(doc, 'gif')).toBe(filmTooLong('gif', fits, film, filmStops(times).stop))
    expect(refusalOf(doc, 'gif')).toMatch(/^This movie is longer than a GIF can be \(1 minute\)\. Steps 1 to \d+ fit\. Export it as MP4 or WebM, or make a shorter movie\.$/)
  })

  it('refuses a movie of a run in a drawing in which nothing runs: there is nothing to film', () => {
    const { doc } = nothingRuns('Run film')
    expect(refusalOf(doc, 'mp4')).toBe('Nothing of this drawing runs yet: there is nothing to film for the movie "Run film".')
    expect(refusalOf(doc, 'gif')).toBe(refusalOf(doc, 'mp4'))
  })

  it('refuses a movie of a story that has no step, and says its name with every mark that no person sees written out', () => {
    expect(refusalOf(storyOfNoStep(told.doc, 'Launch film').doc, 'mp4')).toBe('The story of the movie "Launch film" has no steps yet: there is nothing to film.')
    const hidden = `Pay${String.fromCodePoint(0x202e)}ments${String.fromCodePoint(0x200b)}`
    expect(refusalOf(storyOfNoStep(told.doc, hidden).doc, 'mp4')).toBe('The story of the movie "Pay\\u202ements\\u200b" has no steps yet: there is nothing to film.')
  })
})

describe('the stops of a film, as they are counted and called', () => {
  it('are the stops of the run where nobody told the scenario, and the film is as long as the time line of those stops with the words the stage shows at each', () => {
    const { doc, scenario } = untold()
    const run = movieOfRun(scenario, { id: 'mv_3', name: 'A day' })
    if (doc.factory) doc.factory.movies = [run]
    const film = filmOf(doc)
    if ('refused' in film) throw new Error(film.refused)
    const played = toldStory(doc, scenario.name)
    const times = filmTimesOf(doc, film)
    const graph = readFactory(flattenToRoot(doc))
    const record = simulate(graph, scenario, { part: 'lead' })
    expect(times).toEqual(filmTimes(stopsAsShown({ doc, graph, run: record, reader: readRun(record, graph), scenario }, played.beats), run, played.title))
    expect(times.seconds).not.toBe(filmTimes(played.beats, run, played.title).seconds)
    expect(played.beats.length).toBeGreaterThan(1)
    expect(filmStops(times)).toEqual({ count: played.beats.length, stop: { one: 'stop', many: 'stops' } })
  })

  it('are the steps that the film tells where the scenario is told, for a story and for a run of it alike', () => {
    const steps = { count: told.scenario.steps.length, stop: { one: 'step', many: 'steps' } }
    expect(filmStops(filmTimes(told.beats, launch, told.title))).toEqual(steps)
    expect(filmStops(filmTimes(told.beats, movieOfRun(told.scenario, { id: 'mv_3', name: 'A day' }), told.title))).toEqual(steps)
  })
})

describe('how long a film is before it is made', () => {
  it('is the time line of the story as the engine works it out, with the words a capture shows before step 1', () => {
    const doc = holding([launch])
    const film = filmOf(doc)
    if ('refused' in film) throw new Error(film.refused)
    expect(filmTimesOf(doc, film)).toEqual(filmTimes(told.beats, launch, told.title))
  })

  it('fits a story\'s limit whole, or names the stops that fit with the opening and the ending counted', () => {
    const times = filmTimes(told.beats, launch, told.title)
    expect(times.seconds).toBeLessThan(STORY_LIMITS.seconds)
    expect(stopsThatFit(times, STORY_LIMITS.seconds)).toBeNull()
    const fits = stopsThatFit(times, 30)
    expect(fits?.first).toBe(1)
    const last = times.beats.find((beat) => beat.index + 1 === fits?.last)
    const next = times.beats.find((beat) => beat.index === fits?.last)
    expect(last && last.ends + times.ending).toBeLessThanOrEqual(30)
    expect(next && next.ends + times.ending).toBeGreaterThan(30)
    // The ending is counted: without it one stop more would fit.
    expect(stopsThatFit({ ...times, seconds: times.seconds - times.ending, ending: 0 }, 30 - times.ending)).toEqual(fits)
  })
})

describe('the sizes a film is offered in', () => {
  it('offers the picture the movie is planned for first, then what is smaller; a GIF half that picture', () => {
    expect(filmSizes(undefined, 'mp4')).toEqual([{ width: 1920, height: 1080 }, { width: 1280, height: 720 }])
    expect(filmSizes('16:9', 'webm')).toEqual(filmSizes(undefined, 'mp4'))
    expect(filmSizes('16:9', 'gif')).toEqual([{ width: 960, height: 540 }])
    expect(filmSizes('1:1', 'mp4')).toEqual([{ width: 1080, height: 1080 }])
    expect(filmSizes('1:1', 'gif')).toEqual([{ width: 540, height: 540 }])
    expect(filmSizes('9:16', 'mp4')).toEqual([{ width: 1080, height: 1920 }])
  })

  it('never offers 3840 x 2160', () => {
    for (const shape of ['16:9', '1:1', '9:16'] as const) expect(filmSizes(shape, 'mp4').every((size) => size.width <= 1920 && size.height <= 1920)).toBe(true)
  })

  it('keeps the size chosen while the shape and the format offer it, else takes their first', () => {
    expect(filmSize('16:9', 'mp4', { width: 1280, height: 720 })).toEqual({ width: 1280, height: 720 })
    expect(filmSize('16:9', 'gif', { width: 1280, height: 720 })).toEqual({ width: 960, height: 540 })
    expect(filmSize('1:1', 'mp4', { width: 1280, height: 720 })).toEqual({ width: 1080, height: 1080 })
    expect(filmSize(undefined, 'mp4', null)).toEqual({ width: 1920, height: 1080 })
  })

  it('weighs a film by its time line and its pixels, within a third of the films that were made and weighed', () => {
    const full = { width: 1920, height: 1080 }
    const small = { width: 1280, height: 720 }
    const times = filmTimes(told.beats, launch, told.title)
    // "A chat message becomes a release", 83.7 s: 28.2 MB at 1920 x 1080, 13.9 MB at 1280 x 720, 25.7 MB as WebM.
    expect(Math.abs(filmWeight(times, full, 'mp4') - 28.2)).toBeLessThan(28.2 / 3)
    expect(Math.abs(filmWeight(times, small, 'mp4') - 13.9)).toBeLessThan(13.9 / 3)
    expect(Math.abs(filmWeight(times, full, 'webm') - 25.7)).toBeLessThan(25.7 / 3)
    // "A routine files its own task", 24.9 s: 13.7 MB at 1920 x 1080, 10.6 MB as a GIF of 960 x 540.
    const short = filmTimes(routine.beats, second, routine.title)
    expect(Math.abs(filmWeight(short, full, 'mp4') - 13.7)).toBeLessThan(13.7 / 3)
    expect(Math.abs(filmWeight(short, { width: 960, height: 540 }, 'gif') - 10.6)).toBeLessThan(10.6 / 3)
    expect(filmWeight({ before: 0, ending: 0, seconds: 0.1 }, { width: 16, height: 16 }, 'mp4')).toBe(1)
  })

  it('says of the film of a run a weight that no film that was weighed is over, and none is under half of', () => {
    // Four films of a run as MP4 at 1920 x 1080, the camera turning all through each, weighed on 16 December 2026: their seconds and their megabytes.
    const weighed = [[14.1, 7.02], [34.6, 26.3], [67.9, 51.7], [183.5, 139.7]]
    for (const [seconds, megabytes] of weighed) {
      const said = filmWeighsAtMost({ seconds }, { width: 1920, height: 1080 }, 'mp4')
      expect(megabytes).toBeLessThanOrEqual(said)
      expect(megabytes).toBeGreaterThanOrEqual(said / 2)
    }
    // A film in another format or of fewer pixels is weighed against the same film as `filmWeight` weighs it.
    expect(filmWeighsAtMost({ seconds: 34.6 }, { width: 1280, height: 720 }, 'webm')).toBe(filmWeight({ before: 34.6, ending: 0, seconds: 34.6 }, { width: 1280, height: 720 }, 'webm'))
  })
})

describe('"The movie" among what can be exported', () => {
  it('is exported as MP4, WebM or GIF and as nothing else', () => {
    expect(EXPORT_WHAT.movie).toEqual({ name: 'The movie', formats: ['mp4', 'webm', 'gif'] })
    expect(exportsAs('movie', 'mp4')).toBe(true)
    expect(exportsAs('movie', 'pptx')).toBe(false)
    expect(() => exportText('movie')).toThrow(/The movie can be exported as MP4, WebM or GIF, not as Markdown\./)
  })
})

describe('the parts of a film that are made at a pace of their own', () => {
  it('counts the opening and the ending in frames, and takes a flat movie\'s opening to be nearer its steps\' pace', () => {
    const film = filmOf(holding([launch]))
    if ('refused' in film) throw new Error(film.refused)
    expect(filmParts({ ...film, mode: '3d' }, { before: 8.8, ending: 3 }, 30)).toEqual({ opening: 264, ending: 90, openingBesideSteps: 3.2 })
    expect(filmParts({ ...film, mode: '2d' }, { before: 8.8, ending: 3 }, 15)).toEqual({ opening: 132, ending: 45, openingBesideSteps: 1.9 })
  })
})
