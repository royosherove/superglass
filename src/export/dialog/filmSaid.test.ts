import { describe, expect, it } from 'vitest'
import { movieOfRun, movieOfStory } from '../../factory/movie/auto'
import { nothingRuns, storyOfNoStep, toldStory } from '../../factory/movie/testkit'
import { scenariosOf } from '../../model/factory'
import type { Movie } from '../../model/movie'
import type { ArchDocument } from '../../model/types'
import { ticketToPullRequest } from '../../samples/factory/ticketToPullRequest'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { filmSaid, filmsRefused } from './hooks'

/** What the export dialog says of a movie's film before it is made, for a movie of a story and for a movie of a run. */

const told = toldStory(aiSoftwareFactory(), 'A chat message becomes a release')
const launch = movieOfStory(told.scenario, told.beats, { id: 'mv_1', name: 'Launch film' })
const SAID = /^(\d+) (steps|stops), about .+, 1920 × 1080, (?:about|up to) \d+ MB$/

/** A drawing with these movies in it. */
function holding(doc: ArchDocument, movies: Movie[]): ArchDocument {
  const held = structuredClone(doc)
  if (held.factory) held.factory.movies = movies
  return held
}

/** The count and the word of the stops in what the dialog says. */
function stopsSaid(doc: ArchDocument, movie: Movie): string[] {
  const said = filmSaid(holding(doc, [movie]), movie.id, 'mp4', null)
  if (!said || 'refused' in said) throw new Error(said?.refused ?? 'No movie.')
  return (SAID.exec(said.made) ?? []).slice(1)
}

describe('what the export dialog says of a film before it is made', () => {
  it('counts a movie of a story in the steps that it tells', () => {
    expect(stopsSaid(told.doc, launch)).toEqual([String(told.scenario.steps.length), 'steps'])
  })

  it('counts a movie of a run in the stops of the run where nobody told the scenario, and in steps where it is told', () => {
    const untold = ticketToPullRequest()
    if (untold.factory) untold.factory.scenarios = []
    const scenario = scenariosOf(untold)[0]
    const stops = toldStory(untold, scenario.name).beats.length
    expect(stops).toBeGreaterThan(1)
    expect(stopsSaid(untold, movieOfRun(scenario, { id: 'mv_2', name: 'A day' }))).toEqual([String(stops), 'stops'])
    expect(stopsSaid(told.doc, movieOfRun(told.scenario, { id: 'mv_2', name: 'A day' }))).toEqual([String(told.scenario.steps.length), 'steps'])
  })

  it('says the megabytes of a movie of a run as the most that its film weighs, and those of a movie of a story as about what it weighs', () => {
    const run = movieOfRun(told.scenario, { id: 'mv_2', name: 'A day' })
    expect(filmSaid(holding(told.doc, [run]), run.id, 'mp4', null)).toEqual({ made: expect.stringMatching(/, up to \d+ MB$/) })
    expect(filmSaid(holding(told.doc, [launch]), launch.id, 'mp4', null)).toEqual({ made: expect.stringMatching(/, about \d+ MB$/) })
  })

  it('says of a movie of a run that is longer than a GIF may be the stops that fit and the formats that hold it, and of one whose scenario was removed that it is not played', () => {
    const run = movieOfRun(told.scenario, { id: 'mv_2', name: 'A day' })
    expect(filmSaid(holding(told.doc, [run]), run.id, 'gif', null)).toEqual({ refused: expect.stringMatching(/^This movie is longer than a GIF can be \(1 minute\)\. Steps 1 to \d+ fit\. Export it as MP4 or WebM\.$/) })
    const gone: Movie = { ...run, plays: { run: 'sc_no_longer_there' } }
    expect(filmSaid(holding(told.doc, [gone]), gone.id, 'mp4', null)).toEqual({ refused: 'The scenario of this movie was removed: the movie is kept and is not played.' })
  })

  it('names the formats that a movie cannot be made in, each with its reason: GIF alone for a movie longer than a minute, none in a drawing with no movie', () => {
    const run = movieOfRun(told.scenario, { id: 'mv_2', name: 'A day' })
    expect(filmsRefused(holding(told.doc, [run]), run.id)).toEqual({ gif: expect.stringMatching(/^This movie is longer than a GIF can be \(1 minute\)\. Steps 1 to \d+ fit\. Export it as MP4 or WebM\.$/) })
    expect(filmsRefused(holding(told.doc, []), null)).toEqual({})
  })

  it('refuses every format in the one sentence where a movie has nothing to film', () => {
    const { doc, movie } = nothingRuns('Run film')
    const nothing = 'Nothing of this drawing runs yet: there is nothing to film for the movie "Run film".'
    expect(filmsRefused(doc, movie.id)).toEqual({ mp4: nothing, webm: nothing, gif: nothing })
  })

  it('says of a movie of a run in a drawing in which nothing runs that there is nothing to film, where it would count no stop', () => {
    const { doc, movie } = nothingRuns('Run film')
    for (const format of ['mp4', 'webm', 'gif'] as const) {
      expect(filmSaid(doc, movie.id, format, null)).toEqual({ refused: 'Nothing of this drawing runs yet: there is nothing to film for the movie "Run film".' })
    }
  })

  it('says of a movie of a story that has no step that there is nothing to film', () => {
    const { doc, movie } = storyOfNoStep(told.doc, 'Launch film')
    expect(filmSaid(doc, movie.id, 'mp4', null)).toEqual({ refused: 'The story of the movie "Launch film" has no steps yet: there is nothing to film.' })
  })
})
