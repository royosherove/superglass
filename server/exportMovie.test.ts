import { describe, expect, it } from 'vitest'
import { applyOps } from '../src/api'
import type { ArchDocument } from '../src/model/types'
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

  it('refuses, in the export dialog’s own sentence, a diagram with no movie, a movie that is not there and a movie of a run', async () => {
    expect(await refused(aiSoftwareFactory(), 'mp4', {})).toEqual({ status: 400, says: 'This diagram has no movie yet. Make one in the Movie view, then export it. To make one: { "op": "setMovie", "movie": <a name>, "story": <the name of a story>, "make": "auto" }.' })
    expect(await refused(filmed(), 'mp4', { movie: 'Lunch film' })).toEqual({ status: 400, says: 'There is no movie "Lunch film" in this diagram. Its movie is "Launch film".' })
    const ofARun = applyOps(aiSoftwareFactory(), [{ op: 'setMovie', movie: 'Run film', run: STORY, make: 'auto' }]).doc
    expect(await refused(ofARun, 'gif', {})).toEqual({ status: 400, says: 'The movie "Run film" plays a run. Only a movie of a story can be exported so far.' })
  })

  it('refuses a run’s option beside a movie: the film is of the movie’s own story, told whole', async () => {
    expect(await refused(filmed(), 'mp4', { scenario: STORY })).toEqual({ status: 400, says: 'A movie\'s film is of its own story, told whole: leave "options.scenario" out.' })
    expect((await refused(filmed(), 'mp4', { beat: 2 })).says).toContain('leave "options.beat" out')
  })

  it('takes a picture of ONE second of the film: a picture with no second, a second past the film’s end and a second beside a film are refused with the film’s length', async () => {
    const none = await refused(filmed(), 'png', {})
    expect(none.status).toBe(400)
    expect(none.says).toMatch(/^A picture of a movie is of one second of its film: say "options\.second", from 0 to (\d+(\.\d)?) \(the film of "Launch film" is \1 s long\)\. The film itself is exported as mp4, webm or gif\.$/)
    expect((await refused(filmed(), 'png', { second: 100_000 })).says).toBe(none.says)
    expect((await refused(filmed(), 'png', { second: -1 })).says).toBe(none.says)
    expect(await refused(filmed(), 'mp4', { second: 3 })).toEqual({ status: 400, says: '"options.second" goes with a picture of the film (png): an mp4 is the whole film.' })
  })

  it('says of every other format that the movie is not exported as it', async () => {
    expect(await refused(filmed(), 'md', {})).toEqual({ status: 400, says: 'The movie is exported as mp4, webm, gif or png, not as md.' })
  })
})
