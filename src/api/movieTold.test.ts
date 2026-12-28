import { describe, expect, it } from 'vitest'
import { filmOfDrawing, filmStops, filmTimes } from '../factory/movie/times'
import { startCaption } from '../factory/story/captions'
import { scenariosOf } from '../model/factory'
import type { ArchDocument } from '../model/types'
import { lineToFinish } from '../samples/factory/lineToFinish'
import { aiSoftwareFactory } from '../samples/softwareFactory'
import { readFactoryAsked } from './asked'
import { beatsOfScenario, factoryReport } from './factory'
import { moviesNamed, moviesTold } from './movieTold'
import { applyOps } from './ops'

const STORY = 'A chat message becomes a release'
const OTHER = 'A routine files its own task'
const MAKE = { op: 'setMovie', movie: 'Launch film', story: STORY, make: 'auto' }

/** The example with the one-press movie of its long story, and what an agent asked of that movie after. */
function filmed(...asked: Record<string, unknown>[]): ArchDocument {
  return applyOps(aiSoftwareFactory(), [MAKE, ...asked.map((one) => ({ op: 'setMovie', movie: 'Launch film', ...one }))]).doc
}

const told = (doc: ArchDocument) => moviesTold(doc)
/** An example with the one-press movie of the run of one of its scenarios. */
const runFilmed = (doc: ArchDocument, run: string): ArchDocument => applyOps(doc, [{ op: 'setMovie', movie: 'Run film', run, make: 'auto' }]).doc
const linesOf = (doc: ArchDocument): string[] => told(doc).text.split('\n')
/** The line of the camera mark with this id. */
const lineOf = (doc: ArchDocument, mark: string): string => linesOf(doc).find((line) => new RegExp(`^    \\d+\\. ${mark},`).test(line)) ?? ''

describe('a document’s movies read back in words', () => {
  it('tells a movie whole: what it plays, its steps, its length, how it is framed, and every camera mark by its number with its moment, its second and what it shows', () => {
    const doc = filmed()
    const lines = linesOf(doc)
    expect(lines[0]).toBe('Movies')
    expect(lines[1]).toMatch(/^ {2}"Launch film" \(\S+\) plays the story "A chat message becomes a release": \d+ steps, about 1 min \d+ s, \d+ camera marks; 3D, 16:9, opening 6 s, ending 3 s, captions on$/)
    const marks = doc.factory?.movies?.[0].marks ?? []
    expect(lines.slice(2, 2 + marks.length).map((line) => line.match(/^ {4}(\d+)\. (\S+), at /)?.slice(1))).toEqual(marks.map((mark, index) => [String(index + 1), mark.id]))
    expect(lines[2]).toBe('    1. mark-1, at the start (0 s): the whole diagram; then it turns round what it shows at 6 degrees a second')
    expect(lines[3]).toMatch(/^ {4}2\. mark-2, at step 1 \(\d+(\.\d)? s\): the step's own view/)
    expect(lines[lines.length - 2]).toMatch(/^ {2}To change a camera mark: \{ "op": "setMovie", "movie": <the movie's name>, "setMark": \{ "mark": <its number>, … \} \}; "addMark" and "removeMarks" add and remove\.$/)
  })

  it('gives the same as data an agent can act on: a camera mark by the number "setMark" takes, its moment as "addMark" takes it', () => {
    const [movie] = told(filmed()).movies
    expect(movie).toMatchObject({ name: 'Launch film', plays: 'story', scenario: STORY, mode: '3d', shape: '16:9', opening: 6, ending: 3, captions: true })
    expect(movie.steps).toBeGreaterThan(1)
    expect(movie.seconds).toBeGreaterThan(60)
    expect(movie.marks[0]).toEqual({ number: 1, id: 'mark-1', at: 'start', second: 0, arrives: 0, says: 'the whole diagram; then it turns round what it shows at 6 degrees a second', played: true, tooFast: false })
    expect(movie.marks[1]).toMatchObject({ number: 2, id: 'mark-2', at: { step: 1 }, played: true, tooFast: false })
    expect(movie.marks[movie.marks.length - 1]).toMatchObject({ at: 'end', second: movie.seconds })
  })

  it('says how the film is framed after an agent changed it: flat, upright, without captions', () => {
    expect(linesOf(filmed({ mode: '2d', shape: '9:16', captions: false, opening: 0, ending: 1 }))[1]).toMatch(/; flat, 9:16, opening 0 s, ending 1 s, captions off$/)
  })

  it('writes a character that nobody sees by its number in the names of a movie, a story and a shape', () => {
    const doc = structuredClone(filmed({ addMark: { at: { step: 4 }, view: { frame: ['Coding agent'], viewpoint: 'top' } } }))
    const turned = String.fromCodePoint(0x202e)
    doc.factory!.movies![0].name += turned
    doc.factory!.scenarios!.find((scenario) => scenario.name === STORY)!.name += turned
    Object.values(doc.nodes).find((node) => node.label === 'Coding agent')!.label += turned
    const { text } = told(doc)
    expect(text).not.toContain(turned)
    for (const name of ['Launch film', STORY, 'Coding agent']) expect(text).toContain(`"${name}\\u202e"`)
  })

  it('says what a camera mark frames, from where, how the camera comes to it and what it does there', () => {
    const doc = filmed(
      { addMark: { at: { step: 4, part: 0.5 }, view: { frame: ['Coding agent'], viewpoint: 'top' }, then: 'orbit', orbit: { about: 'Coding agent', degreesPerSecond: 12 } } },
      { addMark: { at: { step: 9 }, view: 'whole', way: 'cut', then: 'follow' } },
    )
    expect(lineOf(doc, 'mark-15')).toMatch(/, at step 4, 50 % through it \(\d+(\.\d)? s\): "Coding agent" from the top; the camera glides in over \d+(\.\d)? s; then it turns round "Coding agent" at 12 degrees a second/)
    expect(lineOf(doc, 'mark-16')).toMatch(/, at step 9 \(\d+(\.\d)? s\): the whole diagram; a cut; then it follows the work$/)
  })

  it('says of a camera of its own what it has in the picture NOW, and that it shows nothing once the shapes were moved from under it', () => {
    const doc = filmed({ addMark: { at: { step: 4 }, view: { position: [600, 500, 700], target: [300, 0, 60] } } })
    expect(lineOf(doc, 'mark-15')).toMatch(/: a camera at \(600, 500, 700\) looking at \(300, 0, 60\), which shows "[^"]+"(, "[^"]+")* and ("[^"]+"|\d+ more) now; /)
    // The shapes are arranged anew, far from where they stood: the camera keeps looking where it looked.
    const moved = structuredClone(doc)
    for (const node of Object.values(moved.nodes)) node.position = { x: node.position.x + 50_000, z: node.position.z + 50_000 }
    expect(lineOf(moved, 'mark-15')).toContain('looking at (300, 0, 60), which has no shape in its picture now (a camera keeps looking where it looked: say its view again if the shapes were moved)')
  })

  it('marks a way in that is too fast for the eye on its camera mark, and says after the camera marks what the eye meets and how it is cured', () => {
    const doc = filmed({ addMark: { at: { step: 6, part: 0.5 }, view: { frame: ['Coding agent'], viewpoint: 'top' }, seconds: 0.2 } })
    const line = lineOf(doc, 'mark-15')
    expect(line).toMatch(/the camera glides in over 0\.2 s and is on this view at [\d.]+ s \[too fast\]$/)
    const number = line.match(/^ {4}(\d+)\./)?.[1]
    expect(told(doc).text).toContain(`The way in to camera mark ${number} (mark-15) is too fast to follow: in its 0.2 s `)
    expect(told(doc).text).toMatch(/\n {4}The way in to camera mark \d+ .* To cure one: [^\n]*\n {2}To change a camera mark: /)
    expect(told(doc).movies[0].marks.filter((mark) => mark.tooFast).map((mark) => mark.id)).toContain('mark-15')
    expect(told(filmed()).text).not.toContain('too fast')
  })

  it('says when the camera is on a view it reaches after its camera mark’s second, in words and as data: a picture asked at the mark’s second would show the view before', () => {
    const doc = filmed({ addMark: { at: { step: 6, part: 0.5 }, view: { frame: ['Coding agent'], viewpoint: 'iso' } } })
    const [, at, on] = lineOf(doc, 'mark-15').match(/at step 6, 50 % through it \(([\d.]+) s\): "Coding agent"; the camera glides in over [\d.]+ s and is on this view at ([\d.]+) s$/) ?? []
    expect(Number(on)).toBeGreaterThan(Number(at))
    const marks = told(doc).movies[0].marks
    expect(marks.find((mark) => mark.id === 'mark-15')).toMatchObject({ second: Number(at), arrives: Number(on), tooFast: false })
    // A camera that is on its view at the mark's own second says no second time: the film's first view, and a step's view reached in time.
    expect(marks[0]).toMatchObject({ second: 0, arrives: 0 })
    const inTime = marks.filter((mark) => mark.arrives === mark.second)
    expect(inTime.length).toBeGreaterThan(marks.length / 2)
    inTime.forEach((mark) => expect(mark.says).not.toContain('is on this view at'))
    marks.filter((mark) => mark.arrives !== mark.second).forEach((mark) => expect(mark.says).toContain(`is on this view at ${mark.arrives} s`))
  })

  it('names the camera mark that follows at once as the one that hurries the way before it, and giving that one time cures the way it hurried', () => {
    const HURRIED = { at: { step: 6, part: 0.5 }, view: { frame: ['Coding agent'], viewpoint: 'top' }, seconds: 0.2 }
    expect(told(filmed({ addMark: HURRIED })).text).toMatch(/The way in to camera mark 7 \(mark-7\) is too fast to follow: [^;]*; camera mark 8 follows at once and hurries it: give that one time first\. /)
    const cured = told(filmed({ addMark: HURRIED }, { setMark: { mark: 'mark-15', seconds: 3 } }))
    expect(cured.movies[0].marks.filter((mark) => mark.tooFast).map((mark) => mark.id)).not.toContain('mark-7')
    expect(cured.text).not.toContain('camera mark 7 (mark-7) is too fast')
  })

  it('says which camera marks are not played and why: a step that was removed takes its camera mark out of the film, and keeps it', () => {
    const doc = applyOps(filmed(), [{ op: 'setScenario', scenario: STORY, removeSteps: [3] }]).doc
    expect(lineOf(doc, 'mark-4')).toBe("    4. mark-4, at a step that was removed: the step's own view [not played: its step was removed]")
    expect(told(doc).text).toContain('\n    1 camera mark was on a step that was removed: it is not played.\n')
    const gone = told(doc).movies[0].marks[3]
    expect(gone).toMatchObject({ number: 4, id: 'mark-4', played: false })
    expect(gone).not.toHaveProperty('second')
    expect(typeof (gone.at as { step: unknown }).step).toBe('string')
  })

  it('tells a movie of a run in the stops of its run: how many, how long the film is, and each camera mark with its second', () => {
    const doc = runFilmed(lineToFinish(), 'A working day')
    const lines = linesOf(doc)
    expect(lines[1]).toBe('  "Run film" (m1) plays a run of "A working day": 5 stops, about 35 s, 2 camera marks; 3D, 16:9, opening 0 s, ending 3 s, captions on')
    expect(lines[2]).toBe('    1. mark-1, at the start (0 s): the whole diagram; then it turns round what it shows at 6 degrees a second')
    expect(lines[3]).toBe('    2. mark-2, at the end (34.6 s): the whole diagram')
    expect(moviesNamed(doc)).toContain('\n  "Run film" (m1): 5 stops, about 35 s, 2 camera marks\n')
    const [movie] = told(doc).movies
    expect(movie).toMatchObject({ plays: 'run', scenario: 'A working day', stops: 5, seconds: 34.6 })
    expect(movie).not.toHaveProperty('steps')
    expect(movie.marks.map((mark) => mark.second)).toEqual([0, 34.6])
  })

  it('counts a movie of a run of a told scenario in the steps of that scenario', () => {
    const doc = runFilmed(aiSoftwareFactory(), STORY)
    expect(linesOf(doc)[1]).toBe('  "Run film" (m1) plays a run of "A chat message becomes a release": 16 steps, about 1 min 24 s, 2 camera marks; 3D, 16:9, opening 0 s, ending 3 s, captions on')
    expect(told(doc).movies[0]).toMatchObject({ plays: 'run', stops: 16 })
  })

  it('says the stops and the length of the time line that the film is laid out on, for a run that nobody told and for a run of a told scenario', () => {
    for (const doc of [runFilmed(lineToFinish(), 'A working day'), runFilmed(aiSoftwareFactory(), STORY)]) {
      const [movie] = doc.factory?.movies ?? []
      const { times } = filmOfDrawing(doc, movie)
      expect(told(doc).movies[0]).toMatchObject({ stops: filmStops(times).count, seconds: Math.round(times.seconds * 10) / 10 })
    }
  })

  it('names a camera mark of a run that stands on a step by the number of its step, with its second', () => {
    const doc = runFilmed(aiSoftwareFactory(), STORY)
    const [movie] = doc.factory?.movies ?? []
    const third = scenariosOf(doc).find((one) => one.name === STORY)?.steps[2].id ?? ''
    movie.marks.splice(1, 0, { ...movie.marks[0], id: 'mark-on-step', at: { step: third } })
    expect(lineOf(doc, 'mark-on-step')).toMatch(/^ {4}2\. mark-on-step, at step 3 \(\d+(\.\d)? s\): the whole diagram/)
    expect(told(doc).movies[0].marks[1]).toMatchObject({ at: { step: 3 }, played: true })
  })

  it('says of a movie of a run whose scenario was removed that its scenario was removed', () => {
    const doc = runFilmed(aiSoftwareFactory(), STORY)
    const [movie] = doc.factory?.movies ?? []
    movie.plays = { run: 'sc_no_longer_there' }
    const lines = linesOf(doc)
    expect(lines[1]).toMatch(/^ {2}"Run film" \(m1\) played a scenario that was removed: 2 camera marks; /)
    expect(lines).toContain('    The scenario of this movie was removed: the movie is kept and is not played.')
    expect(told(doc).movies[0]).not.toHaveProperty('seconds')
  })

  it('tells a story whose first step has no words of its own in the length that the Movie card says', () => {
    const doc = filmed()
    const story = doc.factory?.scenarios?.find((one) => one.name === STORY)
    if (!story) throw new Error('the example has lost its story')
    story.steps[0].say = ''
    const [movie] = doc.factory?.movies ?? []
    const record = beatsOfScenario(doc, story) ?? []
    const byTheRecord = filmTimes(record, movie, startCaption(story, record.length, true).text).seconds
    const onTheCard = filmOfDrawing(doc, movie).times.seconds
    expect(onTheCard).not.toBe(byTheRecord)
    expect(told(doc).movies[0].seconds).toBe(Math.round(onTheCard * 10) / 10)
  })

  it('says how a movie is made where the document has none', () => {
    expect(told(aiSoftwareFactory())).toEqual({ text: 'Movies\n  none. To make one: { "op": "setMovie", "movie": <a name>, "story": <the name of a story>, "make": "auto" }.\n', movies: [] })
  })
})

describe('the movies in the factory’s answer, as the three doors ask it', () => {
  it('"only": "movies" gives the movies told whole and nothing else, as text and as data', () => {
    const doc = filmed()
    expect(factoryReport(doc, readFactoryAsked({ only: 'movies' }))).toEqual({ problems: [], ...told(doc) })
  })

  it('with "scenario" it tells the movies that play that scenario alone', () => {
    const doc = filmed()
    expect(factoryReport(doc, readFactoryAsked({ only: 'movies', scenario: STORY })).text).toMatch(/^Movies of "A chat message becomes a release"\n {2}"Launch film" /)
    expect(factoryReport(doc, readFactoryAsked({ only: 'movies', scenario: OTHER })).text).toMatch(/^Movies of "A routine files its own task"\n {2}none\. To make one: /)
  })

  it('the whole answer names each movie in one line and says how it is read whole; a document with no movie says nothing of movies', () => {
    const doc = filmed()
    expect(factoryReport(doc).text).toMatch(/\nMovies\n {2}"Launch film" \(\S+\): \d+ steps, about 1 min \d+ s, \d+ camera marks\n {2}For each movie told whole \(its camera marks, what is too fast, what is not played\): "only": "movies"\.\n$/)
    expect(moviesNamed(aiSoftwareFactory())).toBe('')
  })

  it('the whole answer’s line of a movie says that it has ways in too fast or camera marks not played, so that an agent knows there is something to look for', () => {
    const hurried = filmed({ addMark: { at: { step: 6, part: 0.5 }, view: { frame: ['Coding agent'], viewpoint: 'top' }, seconds: 0.2 } })
    const fast = told(hurried).movies[0].marks.filter((mark) => mark.tooFast).length
    expect(fast).toBeGreaterThan(0)
    expect(moviesNamed(hurried)).toContain(` camera marks; ${fast} way${fast === 1 ? '' : 's'} in too fast\n`)
    const lost = applyOps(filmed(), [{ op: 'setScenario', scenario: STORY, removeSteps: [3] }]).doc
    expect(moviesNamed(lost)).toContain(' camera marks; 1 camera mark not played\n')
    expect(factoryReport(aiSoftwareFactory()).text).not.toContain('\nMovies\n')
  })

  it('refuses a part that is none with the three there are', () => {
    expect(() => readFactoryAsked({ only: 'movie' })).toThrow('The factory\'s "only" must be "findings", "scenarios" or "movies", not "movie". Leave it out for the whole answer.')
  })
})
