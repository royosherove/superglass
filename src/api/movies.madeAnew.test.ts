import { describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import type { Movie, PlaysRun, PlaysStory } from '../model/movie'
import type { ArchDocument } from '../model/types'
import { MOVIE_KEYS, PLAYS_RUN_KEYS, PLAYS_STORY_KEYS } from '../model/validate'
import { applyOps } from './ops'

/**
 * A movie that is there is made anew by "story" or "run" with "make": "auto": the one press lays its camera
 * marks again. How a person chose the film to be seen and framed is not the maker's: it stays, unless the
 * operation says it. The two pauses are the maker's, timed with the marks it lays: the answer says each that is
 * no longer what it was. Held by the model's own list of a movie's fields, so that a new field cannot be lost.
 */

/** What becomes of each field of a movie that is made anew where the operation does not name it. */
const ANEW: Record<(typeof MOVIE_KEYS)[number], 'kept' | 'what the operation names' | 'said in the answer'> = {
  id: 'kept',
  name: 'kept',
  mode: 'kept',
  angle: 'kept',
  shape: 'kept',
  captions: 'kept',
  plays: 'what the operation names',
  marks: 'said in the answer',
  opening: 'said in the answer',
  ending: 'said in the answer',
}

const film = (doc: ArchDocument): Movie => doc.factory!.movies!.find((movie) => movie.name === 'Film')!

/** A drawing with a story of two steps and a movie of it whose every field a person set: seen from above, tall, with no captions, at an angle and with pauses of its own. */
function drawn(): ArchDocument {
  const { doc } = applyOps(createDocument('Films'), [
    { op: 'addShape', id: 'a', label: 'A' },
    { op: 'addShape', id: 'b', label: 'B' },
    { op: 'connect', id: 'ab', from: 'a', to: 'b' },
    { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }, { hop: 'ab', say: 'two' }] },
    { op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto' },
    { op: 'setMovie', movie: 'Film', mode: '2d', shape: '9:16', opening: 2, ending: 4, captions: false },
  ])
  // No operation sets a movie's angle: the window does, and a file may hold one.
  film(doc).angle = { heading: 30, tilt: 20 }
  return doc
}

describe('a movie that is made anew', () => {
  it('keeps each field of the model\'s list that the operation does not name, or says in its answer that it is set anew', () => {
    expect(Object.keys(ANEW).sort()).toEqual([...MOVIE_KEYS].sort())
    const before = film(drawn())
    for (const key of MOVIE_KEYS) expect(before[key], key).toBeDefined()

    const made = applyOps(drawn(), [{ op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto' }])
    const now = film(made.doc)
    for (const key of MOVIE_KEYS.filter((one) => ANEW[one] === 'kept')) expect(now[key], key).toEqual(before[key])
    expect(now.plays).toEqual(before.plays)
    expect(made.results[0].say).toMatch(/^Made the movie "Film" anew: .* camera marks\. The 4 camera marks it had were replaced\. Its opening is now 6 s \(it was 2 s\) and its ending is now 3 s \(it was 4 s\): a movie that is made anew is timed anew with its camera marks\.$/)
    expect([now.opening, now.ending]).toEqual([6, 3])
  })

  it('is seen, framed and timed as the operation says where it says so, and the answer then says nothing of its pauses', () => {
    const made = applyOps(drawn(), [{ op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto', mode: '3d', shape: '1:1', captions: true, opening: 2, ending: 5 }])
    expect(film(made.doc)).toMatchObject({ mode: '3d', shape: '1:1', opening: 2, ending: 5, angle: { heading: 30, tilt: 20 } })
    expect(film(made.doc).captions).toBeUndefined()
    expect(made.results[0].say).toMatch(/^Made the movie "Film" anew: .* camera marks\. The 4 camera marks it had were replaced\.$/)
  })

  it('says that it has no opening any more where it is made anew of a run, which has none', () => {
    const made = applyOps(drawn(), [{ op: 'setMovie', movie: 'Film', run: 'A day', make: 'auto' }])
    expect(film(made.doc)).toMatchObject({ mode: '2d', shape: '9:16', captions: false, angle: { heading: 30, tilt: 20 }, ending: 3 })
    expect(film(made.doc).opening).toBeUndefined()
    expect(made.results[0].say).toContain(' Its opening is now none (it was 2 s) and its ending is now 3 s (it was 4 s): a movie that is made anew is timed anew with its camera marks.')
  })

  it('says nothing of its pauses where they are what the one press gives', () => {
    const { doc } = applyOps(createDocument('Films'), [
      { op: 'addShape', id: 'a', label: 'A' },
      { op: 'addShape', id: 'b', label: 'B' },
      { op: 'connect', id: 'ab', from: 'a', to: 'b' },
      { op: 'setScenario', scenario: 'A day', steps: [{ hop: 'ab', say: 'one' }] },
      { op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto' },
    ])
    expect(applyOps(doc, [{ op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto' }]).results[0].say).toMatch(/^Made the movie "Film" anew: .* camera marks\. The 3 camera marks it had were replaced\.$/)
  })
})

/**
 * What a movie plays holds more than its scenario: of a run, the what-if, the luck and the speed that make it
 * the same run again; of a story, the stops that it tells. No operation names these, so a movie that is made
 * anew of the same scenario in the same way keeps them. Made of another scenario, or in the other way, it
 * cannot: the answer says what went. Held by the model's two lists of what a movie plays.
 */

/** What becomes of each field of what a movie plays, where it is made anew of the same scenario in the same way. */
const PLAYED_ANEW: Record<(typeof PLAYS_RUN_KEYS)[number] | (typeof PLAYS_STORY_KEYS)[number], 'what the operation names' | 'kept'> = {
  run: 'what the operation names',
  story: 'what the operation names',
  whatIf: 'kept',
  luck: 'kept',
  speed: 'kept',
  steps: 'kept',
}

/** The drawing with a second story, and its movie playing `plays`: as the window sets what a movie plays, and as a file may hold it. */
function playing(plays: (doc: ArchDocument) => Movie['plays']): ArchDocument {
  const { doc } = applyOps(drawn(), [
    { op: 'setScenario', scenario: 'A day', whatIfs: [{ name: 'Two at B', changes: [{ shape: 'b', set: { workers: 2 } }] }] },
    { op: 'setScenario', scenario: 'A night', steps: [{ hop: 'ab', say: 'late' }] },
  ])
  film(doc).plays = plays(doc)
  return doc
}

/** What the movie plays, read field by field of either list. */
const played = (doc: ArchDocument): Partial<PlaysRun & PlaysStory> => film(doc).plays
const day = (doc: ArchDocument) => doc.factory!.scenarios.find((scenario) => scenario.name === 'A day')!
const asRun = (doc: ArchDocument): Movie['plays'] => ({ run: day(doc).id, whatIf: day(doc).whatIfs![0].id, luck: 7, speed: 2 })
const asStory = (doc: ArchDocument): Movie['plays'] => ({ story: day(doc).id, steps: [2, 2] })

describe('what a movie that is made anew plays', () => {
  it('is what it was, field by field of the model\'s two lists, where the movie is made anew of the same scenario in the same way', () => {
    expect(Object.keys(PLAYED_ANEW).sort()).toEqual([...PLAYS_RUN_KEYS, ...PLAYS_STORY_KEYS].sort())

    const run = playing(asRun)
    for (const key of PLAYS_RUN_KEYS) expect(played(run)[key], key).toBeDefined()
    const again = applyOps(run, [{ op: 'setMovie', movie: 'Film', run: 'A day', make: 'auto' }])
    expect(film(again.doc).plays).toEqual(film(run).plays)
    expect(again.results[0].say).not.toContain('no longer has')

    const story = playing(asStory)
    for (const key of PLAYS_STORY_KEYS) expect(played(story)[key], key).toBeDefined()
    const told = applyOps(story, [{ op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto' }])
    expect(film(told.doc).plays).toEqual(film(story).plays)
    // The one press lays a camera mark for each stop that the movie tells, between the opening's and the ending's: one stop here.
    expect(film(told.doc).marks).toHaveLength(3)
    expect(told.results[0].say).not.toContain('no longer has')
  })

  it('is the scenario alone where the movie is made anew in the other way or of another scenario, and the answer says what went', () => {
    const other = applyOps(playing(asRun), [{ op: 'setMovie', movie: 'Film', story: 'A day', make: 'auto' }])
    expect(film(other.doc).plays).toEqual({ story: day(other.doc).id })
    expect(other.results[0].say).toContain(' It no longer has the what-if, the luck and the speed that it played with before: what it played then is not what it plays now.')

    const night = applyOps(playing(asStory), [{ op: 'setMovie', movie: 'Film', story: 'A night', make: 'auto' }])
    expect(Object.keys(film(night.doc).plays)).toEqual(['story'])
    expect(night.results[0].say).toContain(' It no longer has the stops that it played with before: what it played then is not what it plays now.')
  })
})
