import { describe, expect, it } from 'vitest'
import { applyOps } from '../src/api'
import type { ArchDocument } from '../src/model/types'
import { filmOf, filmRefusal, filmTimesOf } from '../src/export/movie'
import { nothingRuns, storyOfNoStep } from '../src/factory/movie/testkit'
import { aiSoftwareFactory } from '../src/samples/softwareFactory'
import { Exporter, ExportError, EXPORT_WHATS } from './render'
import type { ExportRequestOptions } from './render'

/**
 * A movie's film by the server's export (`what: "movie"`): what is refused BEFORE a browser is started, in the
 * sentence the app's export dialog says, and what goes on to the page. No browser is started here: the exporter
 * is given no built app, so an ask that passes every check ends at "has not been built yet" (503).
 */

const STORY = 'A chat message becomes a release'
const filmed = (...ops: Record<string, unknown>[]): ArchDocument => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Launch film', story: STORY, make: 'auto' }, ...ops]).doc

/** The example with a movie of the run of its first scenario. */
const filmedRun = (): ArchDocument => applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Run film', run: STORY, make: 'auto' }]).doc

/** What the exporter answers an ask of a movie with: the refusal's status and sentence. */
async function refused(doc: ArchDocument, format: string, options: ExportRequestOptions): Promise<{ status: number; says: string }> {
  try {
    await new Exporter({ appUrl: () => null }).export(doc, format, { what: 'movie', ...options })
  } catch (error) {
    if (error instanceof ExportError) return { status: error.status, says: error.message }
    throw error
  }
  throw new Error('The export was not refused.')
}

describe('a movie’s film by the server’s export', () => {
  it('has the film’s three formats, and a picture of the film at a second', () => {
    expect(EXPORT_WHATS.movie).toEqual({ name: 'The movie', formats: ['mp4', 'webm', 'gif', 'png'] })
  })

  it('goes on to the app’s own export where the movie can be filmed: the film, and one picture of it', async () => {
    const built = { status: 503, says: expect.stringContaining('is rendered by the web app, which has not been built yet') }
    expect(await refused(filmed(), 'mp4', {})).toEqual(built)
    expect(await refused(filmed(), 'webm', { movie: 'Launch film' })).toEqual(built)
    expect(await refused(filmed(), 'png', { movie: 'Launch film', second: 12.5 })).toEqual(built)
  })

  it('goes on to the app’s own export for a movie of a run as for a movie of a story: the film, and one picture of it', async () => {
    const built = { status: 503, says: expect.stringContaining('is rendered by the web app, which has not been built yet') }
    expect(await refused(filmedRun(), 'webm', {})).toEqual(built)
    expect(await refused(filmedRun(), 'mp4', { movie: 'Run film' })).toEqual(built)
    expect(await refused(filmedRun(), 'png', { movie: 'Run film', second: 12.5 })).toEqual(built)
  })

  it('refuses a movie of a run whose scenario was removed in a sentence that names no story', async () => {
    const doc = filmedRun()
    for (const movie of doc.factory?.movies ?? []) movie.plays = { run: 'sc_no_longer_there' }
    expect(await refused(doc, 'mp4', {})).toEqual({ status: 400, says: 'The scenario of this movie was removed: the movie is kept and is not played.' })
  })

  it('bounds a picture of the film of a run by the length of that film, the number that the export dialog says', async () => {
    const doc = filmedRun()
    const film = filmOf(doc)
    if ('refused' in film) throw new Error(film.refused)
    const times = filmTimesOf(doc, film)
    const seconds = Math.floor(times.seconds * 10) / 10
    expect(times.beats.length).toBeGreaterThan(1)
    expect((await refused(doc, 'png', { second: seconds + 0.1 })).says).toBe(`A picture of a movie is of one second of its film: say "options.second", from 0 to ${seconds} (the film of "Run film" is ${seconds} s long). The film itself is exported as mp4, webm or gif.`)
    expect((await refused(doc, 'png', { second: seconds })).status).toBe(503)
  })

  it('refuses, in the export dialog’s own sentence, a diagram with no movie and a movie that is not there', async () => {
    expect(await refused(aiSoftwareFactory(), 'mp4', {})).toEqual({ status: 400, says: 'This diagram has no movie yet. Make one in the Movie view, then export it. To make one: { "op": "setMovie", "movie": <a name>, "story": <the name of a story>, "make": "auto" }.' })
    expect(await refused(filmed(), 'mp4', { movie: 'Lunch film' })).toEqual({ status: 400, says: 'There is no movie "Lunch film" in this diagram. Its movie is "Launch film".' })
  })

  it('refuses a run’s option beside a movie: the film is of the movie’s own story, told whole', async () => {
    expect(await refused(filmed(), 'mp4', { scenario: STORY })).toEqual({ status: 400, says: 'A movie\'s film is of its own story, told whole: leave "options.scenario" out.' })
    expect((await refused(filmed(), 'mp4', { beat: 2 })).says).toContain('leave "options.beat" out')
    expect(await refused(filmed(), 'mp4', { movie: 'Lunch film', scenario: STORY })).toEqual({ status: 400, says: 'There is no movie "Lunch film" in this diagram. Its movie is "Launch film".' })
  })

  it('refuses a run’s option beside a movie of a run: the film is of the movie’s own scenario, played whole', async () => {
    expect(await refused(filmedRun(), 'mp4', { scenario: STORY })).toEqual({ status: 400, says: 'A movie\'s film is of its own scenario, played whole: leave "options.scenario" out.' })
    expect((await refused(filmedRun(), 'gif', { whatIf: 'x' })).says).toContain('leave "options.whatIf" out')
  })

  it('takes a picture of ONE second of the film: a picture with no second, a second past the film’s end and a second beside a film are refused with the film’s length', async () => {
    const none = await refused(filmed(), 'png', {})
    expect(none.status).toBe(400)
    expect(none.says).toMatch(/^A picture of a movie is of one second of its film: say "options\.second", from 0 to (\d+(\.\d)?) \(the film of "Launch film" is \1 s long\)\. The film itself is exported as mp4, webm or gif\.$/)
    expect((await refused(filmed(), 'png', { second: 100_000 })).says).toBe(none.says)
    expect((await refused(filmed(), 'png', { second: -1 })).says).toBe(none.says)
    expect(await refused(filmed(), 'mp4', { second: 3 })).toEqual({ status: 400, says: '"options.second" goes with a picture of the film (png): an mp4 is the whole film.' })
  })

  it('refuses a film that is longer than its format holds in the sentence that the export dialog says of it, and goes on with the same film in a format that holds it', async () => {
    const doc = filmed()
    const film = filmOf(doc)
    if ('refused' in film) throw new Error(film.refused)
    const tooLong = filmRefusal(film, filmTimesOf(doc, film), 'gif')
    expect(tooLong).toMatch(/^This movie is longer than a GIF can be \(1 minute\)\. Steps 1 to \d+ fit\. Export it as MP4 or WebM, or make a shorter movie\.$/)
    expect(await refused(doc, 'gif', {})).toEqual({ status: 400, says: tooLong })
    expect((await refused(doc, 'mp4', {})).status).toBe(503)
  })

  it('refuses a movie of a run in a drawing in which nothing runs, the film and a picture of it alike, and goes on where something runs', async () => {
    const nothing = { status: 400, says: 'Nothing of this drawing runs yet: there is nothing to film for the movie "Run film".' }
    const { doc } = nothingRuns('Run film')
    expect(await refused(doc, 'mp4', {})).toEqual(nothing)
    expect(await refused(doc, 'png', { second: 1 })).toEqual(nothing)
    expect(await refused(doc, 'png', {})).toEqual(nothing)
    expect((await refused(filmedRun(), 'mp4', {})).status).toBe(503)
  })

  it('refuses a movie of a story that has no step, and goes on where the story has steps', async () => {
    const { doc } = storyOfNoStep(aiSoftwareFactory(), 'Launch film')
    expect(await refused(doc, 'webm', {})).toEqual({ status: 400, says: 'The story of the movie "Launch film" has no steps yet: there is nothing to film.' })
    expect((await refused(filmed(), 'webm', {})).status).toBe(503)
  })

  it('says of every other format that the movie is not exported as it', async () => {
    expect(await refused(filmed(), 'md', {})).toEqual({ status: 400, says: 'The movie is exported as mp4, webm, gif or png, not as md.' })
  })
})
