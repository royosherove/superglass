import { describe, expect, it } from 'vitest'
import { stopWords } from '../../../factory/words/stops'
import * as words from './words'
import { lessMotionAsks, movieLine, movieName, runMovieName, slowWords, viewAddedWords } from './words'

/** The words of the stops of a scenario that is told, and of one that nobody told. */
const STEPS = stopWords({ steps: ['one'] })
const STOPS = stopWords({})

describe('the sentences of the Movie view\'s card', () => {
  it('says the movie in hand by its name, its steps, its length and its camera marks', () => {
    const movie = { name: movieName('A chat message becomes a release'), marks: Array.from({ length: 18 }, (_, i) => ({ id: `k${i}`, at: 'start' as const, view: 'whole' as const })) }
    expect(movieLine(movie, 16, 100.2, STEPS)).toBe('A chat message becomes a release, movie: 16 steps, about 1 min 40 s, 18 camera marks')
    expect(movieLine({ name: 'Short, movie', marks: movie.marks.slice(0, 1) }, 1, 9, STEPS)).toBe('Short, movie: 1 step, about 9 s, 1 camera mark')
    expect(movieLine({ name: 'Short, movie', marks: movie.marks.slice(0, 1), captions: false }, 1, 9, STEPS)).toBe('Short, movie: 1 step, about 9 s, 1 camera mark, without captions')
  })

  it('says what "Add this view" did: a view replaced, or one camera mark more, at a step or at one of the film\'s ends', () => {
    expect(viewAddedWords({ step: 5 }, true, STEPS)).toBe('Step 5 now has your view.')
    expect(viewAddedWords({ step: 5 }, false, STEPS)).toBe('A camera mark was added at step 5.')
    expect(viewAddedWords('opening', true, STEPS)).toBe('The opening now has your view.')
    expect(viewAddedWords('ending', false, STEPS)).toBe('A camera mark was added at the ending.')
  })

  it('counts and names the stops of a run that nobody told as the playback bar does: stops', () => {
    const marks = [{ id: 'k1', at: 'start' as const, view: 'whole' as const }, { id: 'k2', at: 'end' as const, view: 'whole' as const }]
    expect(movieLine({ name: 'A working day, run', marks }, 7, 21, STOPS)).toBe('A working day, run: 7 stops, about 21 s, 2 camera marks')
    expect(movieLine({ name: 'A working day, run', marks }, 1, 9, STOPS)).toBe('A working day, run: 1 stop, about 9 s, 2 camera marks')
    expect(viewAddedWords({ step: 5 }, true, STOPS)).toBe('Stop 5 now has your view.')
    expect(viewAddedWords({ step: 5 }, false, STOPS)).toBe('A camera mark was added at stop 5.')
  })

  it('names a new movie after what it plays: a story, or a run', () => {
    expect([movieName('A working day'), runMovieName('A working day')]).toEqual(['A working day, movie', 'A working day, run movie'])
    expect([movieName('  '), runMovieName('  ')]).toEqual(['Story, movie', 'Scenario, run movie'])
  })

  it('asks a person who wants less motion with the film\'s length, and says the page\'s pictures a second whole', () => {
    expect(lessMotionAsks(100)).toBe('This movie moves the camera for about 1 min 40 s. Play it?')
    expect(slowWords(21.6)).toBe('This page drew 22 pictures a second. The file is smooth: every frame of it is drawn.')
  })

  it('never says pin, tab, keyframe, record or render', () => {
    const said = [...Object.values(words as Record<string, unknown>).filter((one) => typeof one === 'string'), movieLine({ name: movieName('S'), marks: [] }, 2, 70, STEPS), movieLine({ name: movieName('S'), marks: [] }, 2, 70, STOPS), viewAddedWords({ step: 1 }, true, STEPS), viewAddedWords({ step: 1 }, false, STOPS), viewAddedWords('ending', false, STEPS), lessMotionAsks(70), slowWords(20)]
    for (const sentence of said) expect(sentence).not.toMatch(/\b(pin|tab|keyframe|record|render)/i)
  })
})
