import { describe, expect, it } from 'vitest'
import { RUN_SPEEDS } from '../factory/runStore'
import { at, clone, full } from '../persistence/testing/documents'
import { MOVIE_LIMITS, MOVIE_SPEEDS } from './movie'
import type { Movie } from './movie'
import { parseDocument, serializeDocument } from './validate'

/** The fixture's two movies, as a file holds them. */
function written(): Movie[] {
  return at(full(), 'factory').movies as Movie[]
}

/** The fixture with its movies changed, read: the document's movies, and what was said of movies and camera marks. */
function readWith(change: (movies: Movie[]) => unknown): { movies: Movie[] | undefined; said: string[] } {
  const input = full()
  const factory = at(input, 'factory')
  factory.movies = change(factory.movies as Movie[]) ?? factory.movies
  const { doc, warnings } = parseDocument(input)
  return { movies: doc.factory?.movies, said: warnings.filter((warning) => /movie|camera mark/i.test(warning)) }
}

describe('a movie in a document', () => {
  it('is read as it is written and written as it was read: the same movies, key for key and in the same order of keys', () => {
    const first = parseDocument(full())
    expect(first.doc.factory?.movies).toEqual(written())
    const text = serializeDocument(first.doc)
    expect(JSON.stringify(at(JSON.parse(text), 'factory').movies)).toBe(JSON.stringify(written()))
    const second = parseDocument(text)
    expect(second.doc.factory?.movies).toEqual(written())
    expect(serializeDocument(second.doc)).toBe(text)
    expect(first.doc.version).toBe(1)
  })

  it('says nothing where a document has no movie: no field is read and none is written', () => {
    const none = readWith(() => [])
    expect(none).toEqual({ movies: undefined, said: [] })
    const input = full()
    delete at(input, 'factory').movies
    const { doc } = parseDocument(input)
    expect(doc.factory).not.toHaveProperty('movies')
    expect(serializeDocument(doc)).not.toContain('"movies"')
  })

  it('keeps a camera mark whose step is not there, and a movie whose story is not there, and says nothing', () => {
    const { movies, said } = readWith((list) => {
      list[0].plays = { story: 's_gone' }
      list[0].marks[1].at = { step: 'st_gone', part: 0.25 }
    })
    expect(said).toEqual([])
    expect(movies?.[0].plays).toEqual({ story: 's_gone' })
    expect(movies?.[0].marks[1].at).toEqual({ step: 'st_gone', part: 0.25 })
  })

  it('leaves out a camera mark whose camera stands where it looks, in the words a saved view is refused with', () => {
    const { movies, said } = readWith((list) => {
      list[0].marks[1].view = { position: [1, 2, 3], target: [1, 2, 3], projection: 'perspective', zoom: 1 }
    })
    expect(said).toEqual(['Movie "mv_story", camera mark "mk_step" was removed: its camera position is not usable.'])
    expect(movies?.[0].marks.map((mark) => mark.id)).toEqual(['mk_start', 'mk_end'])
  })

  it('leaves out a camera mark that says no moment, and one that shows nothing, each with one warning', () => {
    const { movies, said } = readWith((list) => {
      const marks = list[0].marks as unknown as Record<string, unknown>[]
      marks[0].at = 'middle'
      marks[2].view = { frame: [] }
    })
    expect(said).toEqual([
      'Movie "mv_story", camera mark "mk_start" was removed: it does not say at which moment of the film it is.',
      'Movie "mv_story", camera mark "mk_end" was removed: it frames no shape.',
    ])
    expect(movies?.[0].marks.map((mark) => mark.id)).toEqual(['mk_step'])
  })

  it('leaves out a movie that plays nothing, with one warning, and keeps the others', () => {
    const { movies, said } = readWith((list) => {
      ;(list[0] as unknown as Record<string, unknown>).plays = {}
    })
    expect(said).toEqual(['Movie "mv_story" was removed: it does not say which story or which run it plays.'])
    expect(movies?.map((movie) => movie.id)).toEqual(['mv_run'])
  })

  it('keeps the first movies past the most a document holds, and says so once', () => {
    const many = MOVIE_LIMITS.movies + 10
    const { movies, said } = readWith((list) => Array.from({ length: many }, (_, index) => ({ ...clone(list[1]), id: `mv_${index}`, name: `Film ${index}` })))
    expect(movies?.map((movie) => movie.id)).toEqual(Array.from({ length: MOVIE_LIMITS.movies }, (_, index) => `mv_${index}`))
    expect(said).toHaveLength(1)
  })

  it('gives the second of two movies of one name a number, and says so once', () => {
    const { movies, said } = readWith((written) => written.map((movie) => ({ ...movie, name: 'Film' })))
    expect(movies?.map((movie) => movie.name)).toEqual(['Film', 'Film 2'])
    expect(said).toEqual(['Two movies shared the name "Film"; renamed the second one "Film 2".'])
  })

  it('plays a run at the speeds the runtime has', () => {
    expect([...MOVIE_SPEEDS]).toEqual(RUN_SPEEDS)
  })
})
