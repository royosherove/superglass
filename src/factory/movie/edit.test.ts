import { beforeEach, describe, expect, it } from 'vitest'
import { MOVIE_LIMITS } from '../../model/movie'
import type { CameraMark, Movie } from '../../model/movie'
import type { CameraPose } from '../../model/types'
import { aiSoftwareFactory } from '../../samples/softwareFactory'
import { useDoc } from '../../store/docStore'
import { movieOfStory } from './auto'
import { driveByMovie, movieDrives } from './driving'
import { freeMarkId, homeless, markOnStep, movedMark, playingInstead, renamed, withMark, withMarkAlone, withMovie, withoutMarks, withoutMovie, withViewAt } from './edit'
import { toldStory } from './testkit'
import { filmTimes, MIN_LEG, secondsOf } from './times'
import { homelessWords, MOVIE_FULL_WORDS } from './words'

const story = toldStory(aiSoftwareFactory(), 'A chat message becomes a release')
const movie = movieOfStory(story.scenario, story.beats, { id: 'mv_1', name: 'Launch film' })
const times = filmTimes(story.beats, movie, story.title)
const POSE: CameraPose = { position: [300, 400, 500], target: [0, 0, 0], projection: 'perspective', zoom: 1 }
const steps = story.beats.map((beat) => beat.step as string)

/** The scenarios of the story's document, as text: no edit of a movie may change a letter of them. */
const scenarios = (): string => JSON.stringify(story.doc.factory?.scenarios)

describe('the movies of a document, changed by pure functions', () => {
  it('adds a movie at the end, replaces the one that has its id, and gives a name another movie has a number', () => {
    const two = withMovie([movie], { ...movie, id: 'mv_2' })
    expect(two.map((one) => [one.id, one.name])).toEqual([['mv_1', 'Launch film'], ['mv_2', 'Launch film 2']])
    expect(withMovie(two, { ...movie, ending: 9 }).map((one) => one.ending)).toEqual([9, 3])
    expect(renamed(two, 'mv_2', '  Launch film ')[1].name).toBe('Launch film 2')
    expect(renamed(two, 'mv_2', 'Teaser')[1].name).toBe('Teaser')
    expect(renamed(two, 'mv_2', '   ')).toEqual(two)
    expect(withoutMovie(two, 'mv_1').map((one) => one.id)).toEqual(['mv_2'])
  })

  it('turns every movie of one scenario, of its story or of its run, to another scenario and changes nothing else of it; a movie of another scenario is the same object', () => {
    const ofRun: Movie = { ...movie, id: 'mv_2', name: 'A day', plays: { run: story.scenario.id } }
    const other: Movie = { ...movie, id: 'mv_3', name: 'Elsewhere', plays: { story: 'sc_other' } }
    const turned = playingInstead([movie, ofRun, other], story.scenario.id, 'sc_copy')
    expect(turned).toEqual([{ ...movie, plays: { ...movie.plays, story: 'sc_copy' } }, { ...ofRun, plays: { run: 'sc_copy' } }, other])
    expect(turned[2]).toBe(other)
  })

  it('is the same list where no movie plays the scenario', () => {
    const movies = [movie]
    expect(playingInstead(movies, 'sc_other', 'sc_copy')).toBe(movies)
  })

  it('takes no movie whose name is blank', () => {
    expect(withMovie([], { ...movie, name: '  ' })).toEqual([])
    expect(withMovie([movie], { ...movie, name: '' })).toEqual([movie])
  })

  it('takes no movie past the most a document holds', () => {
    const full = Array.from({ length: MOVIE_LIMITS.movies }, (_, index) => ({ ...movie, id: `mv_${index}`, name: `Film ${index}` }))
    expect(withMovie(full, { ...movie, id: 'one-more' })).toEqual(full)
  })

  it('keeps the camera marks in the film’s order when one is added or moved, and takes marks out by their ids', () => {
    const mark: CameraMark = { id: freeMarkId(movie.marks), at: { step: steps[2], part: 0.5 }, view: POSE }
    const added = withMark(movie, mark, times)
    expect(added.marks.map((one) => one.id).indexOf(mark.id)).toBe(4)
    const seconds = (of: Movie) => of.marks.map((one) => secondsOf(times, one.at) ?? Number.NaN)
    expect(seconds(added)).toEqual([...seconds(added)].sort((a, b) => a - b))
    const moved = movedMark(added, mark.id, { step: steps[5] }, times)
    expect(seconds(moved)).toEqual([...seconds(moved)].sort((a, b) => a - b))
    // At a moment that has a camera mark already, the moved one comes after it: the camera ends on the later.
    expect(moved.marks.filter((one) => secondsOf(times, one.at) === secondsOf(times, { step: steps[5] })).map((one) => one.id)).toEqual([markOnStep(movie, steps[5])?.id, mark.id])
    expect(withoutMarks(added, [mark.id])).toEqual(movie)
    expect(withMark(added, { ...mark, way: 'cut' }, times).marks).toHaveLength(added.marks.length)
  })

  it('lays a camera mark alone at its moment: the marks that stood there give it their place, and a mark elsewhere in the step is one more', () => {
    const own = markOnStep(movie, steps[3])?.id
    const mark: CameraMark = { id: freeMarkId(movie.marks), at: { step: steps[3] }, view: POSE }
    const alone = withMarkAlone(movie, mark, times)
    expect(alone.gave).toEqual([own])
    expect(alone.movie.marks.map((one) => one.id)).toEqual(movie.marks.map((one) => (one.id === own ? mark.id : one.id)))
    // The moment a step's rest ends is the moment the next step begins.
    expect(withMarkAlone(movie, { ...mark, at: { step: steps[2], part: 1 } }, times).gave).toEqual([own])
    expect(withMarkAlone(movie, { ...mark, at: 'end' }, times).gave).toEqual([movie.marks[movie.marks.length - 1].id])
    const beside = withMarkAlone(movie, { ...mark, at: { step: steps[3], part: 0.5 } }, times)
    expect(beside.gave).toEqual([])
    expect(beside.movie.marks).toHaveLength(movie.marks.length + 1)
    // The mark itself, laid again at its own moment, takes nobody's place.
    expect(withMarkAlone(alone.movie, { ...mark, way: 'cut' }, times)).toEqual({ movie: { ...alone.movie, marks: alone.movie.marks.map((one) => (one.id === mark.id ? { ...mark, way: 'cut' } : one)) }, gave: [] })
  })

  it('"Add this view" on a step that has only the app’s own mark changes that mark: the same count, its moment and its way in kept', () => {
    const beat = times.beats[3]
    const { movie: next, replaced, added } = withViewAt(movie, times, beat.arrives + 0.5, POSE)
    const own = markOnStep(movie, steps[3])
    expect([replaced, added]).toEqual([own?.id, undefined])
    expect(next.marks).toHaveLength(movie.marks.length)
    expect(markOnStep(next, steps[3])).toEqual({ ...own, view: POSE })
  })

  it('"Add this view" a second time, four seconds into the same step’s rest, adds one camera mark at that step and part', () => {
    const beat = times.beats.find((one) => one.ends - one.arrives > 5) ?? times.beats[0]
    const first = withViewAt(movie, times, beat.begins, POSE).movie
    const second = beat.arrives + 4
    const { movie: next, replaced, added } = withViewAt(first, times, second, { ...POSE, target: [10, 0, 0] })
    expect(replaced).toBeUndefined()
    expect(next.marks).toHaveLength(movie.marks.length + 1)
    const mark = next.marks.find((one) => one.id === added)
    expect(mark?.at).toMatchObject({ step: beat.steps[0] })
    expect(secondsOf(times, mark?.at ?? 'start')).toBeCloseTo(second, 2)
  })

  it('"Add this view" less than the least way in after a camera mark changes that mark, and in the opening the opening’s', () => {
    const beat = times.beats[2]
    const placed = withViewAt(withViewAt(movie, times, beat.begins, POSE).movie, times, beat.arrives + 4, POSE)
    const again = withViewAt(placed.movie, times, beat.arrives + 4 + MIN_LEG / 2, { ...POSE, zoom: 2 })
    expect(again.replaced).toBe(placed.added)
    expect(withViewAt(movie, times, 1, POSE).replaced).toBe('mark-1')
    expect(withViewAt(movie, times, times.seconds - 0.1, POSE).replaced).toBe(movie.marks[movie.marks.length - 1].id)
  })

  it('"Add this view" on the one press’s opening stands on the view: the mark no longer turns', () => {
    const opened = withViewAt(movie, times, 3, POSE).movie.marks[0]
    expect(movie.marks[0].then).toBe('orbit')
    expect(opened).toEqual({ id: 'mark-1', at: 'start', view: POSE })
  })

  it('"Add this view" a second time in the opening adds a camera mark at that second, after the first', () => {
    const first = withViewAt(movie, times, 3, POSE).movie
    const { movie: next, replaced, added } = withViewAt(first, times, 5, { ...POSE, zoom: 2 })
    expect(replaced).toBeUndefined()
    expect(next.marks.slice(0, 2).map((mark) => [mark.id, secondsOf(times, mark.at)])).toEqual([['mark-1', 0], [added, 5]])
    expect(next.marks[0].view).toEqual(POSE)
  })

  it('"Add this view" a second time in the ending takes the place of the first: the film has one last view', () => {
    const last = movie.marks[movie.marks.length - 1].id
    const first = withViewAt(movie, times, times.seconds - 1, POSE)
    const second = withViewAt(first.movie, times, times.seconds - 2.5, { ...POSE, zoom: 2 })
    expect([first.replaced, second.replaced, second.added]).toEqual([last, last, undefined])
    expect(second.movie.marks.filter((mark) => mark.at === 'end').map((mark) => mark.view)).toEqual([{ ...POSE, zoom: 2 }])
  })

  it('"Add this view" on a movie that is full adds nothing and says neither, and one sentence says why', () => {
    const marks = Array.from({ length: MOVIE_LIMITS.marks }, (_, index): CameraMark => ({ id: `k${index}`, at: { step: steps[0], part: index / 1000 }, view: POSE }))
    const full = { ...movie, marks }
    expect(withViewAt(full, times, times.beats[5].arrives + 3, POSE)).toEqual({ movie: full })
    expect(MOVIE_FULL_WORDS).toContain(`${MOVIE_LIMITS.marks} camera marks`)
  })

  it('never changes a scenario, a step or the movie it was given', () => {
    const before = scenarios()
    const given = JSON.stringify(movie)
    const mark: CameraMark = { id: 'm', at: { step: steps[1] }, view: 'whole' }
    withViewAt(withoutMarks(movedMark(withMark(movie, mark, times), 'm', 'end', times), ['mark-2']), times, 20, POSE)
    renamed(withoutMovie(withMovie([movie], { ...movie, id: 'b' }), 'mv_1'), 'b', 'Other')
    homeless(movie, story.doc)
    expect(scenarios()).toBe(before)
    expect(JSON.stringify(movie)).toBe(given)
  })
})

describe('camera marks whose step is gone', () => {
  it('are named, and said in one sentence; a movie whose story is gone is said whole', () => {
    const lost = { ...movie, marks: [...movie.marks, { id: 'x', at: { step: 'st_gone' }, view: 'step' } as CameraMark, { id: 'y', at: { step: 'st_gone_too', part: 1 }, view: POSE }] }
    expect(homeless(movie, story.doc)).toEqual({ story: false, marks: [] })
    expect(homelessWords(homeless(movie, story.doc))).toBe('')
    expect(homeless(lost, story.doc)).toEqual({ story: false, marks: ['x', 'y'] })
    expect(homelessWords(homeless(lost, story.doc))).toBe('2 camera marks were on a step that was removed: they are not played.')
    expect(homelessWords({ story: false, marks: ['x'] })).toBe('1 camera mark was on a step that was removed: it is not played.')
    const orphan = homeless({ ...movie, plays: { story: 's_gone' } }, story.doc)
    expect(orphan).toEqual({ story: true, marks: [] })
    expect(homelessWords(orphan)).toBe('The story of this movie was removed: the movie is kept and is not played.')
    expect(homelessWords(orphan, true)).toBe('The scenario of this movie was removed: the movie is kept and is not played.')
  })
})

describe('the store’s one action for movies', () => {
  beforeEach(() => useDoc.getState().setDocument(aiSoftwareFactory()))
  const movies = (): Movie[] | undefined => useDoc.getState().doc.factory?.movies

  it('replaces the document’s movies in one undo step, and a document with none says nothing of movies', () => {
    expect(useDoc.getState().doc.factory).not.toHaveProperty('movies')
    useDoc.getState().setMovies(withMovie([], movie))
    expect(movies()).toEqual([movie])
    useDoc.getState().setMovies(renamed(movies() ?? [], 'mv_1', 'Teaser'))
    expect(movies()?.[0].name).toBe('Teaser')
    useDoc.getState().undo()
    expect(movies()).toEqual([movie])
    useDoc.getState().setMovies(withoutMovie(movies() ?? [], 'mv_1'))
    expect(useDoc.getState().doc.factory).not.toHaveProperty('movies')
    useDoc.getState().undo()
    expect(movies()).toEqual([movie])
  })
})

describe('"a movie drives the camera now"', () => {
  it('is said by the driver alone and read by whoever must stand down', () => {
    expect(movieDrives()).toBe(false)
    driveByMovie(true)
    expect(movieDrives()).toBe(true)
    driveByMovie(false)
    expect(movieDrives()).toBe(false)
  })
})
