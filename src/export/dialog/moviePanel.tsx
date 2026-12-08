import { useDoc } from '../../store/docStore'
import { Field, Select } from '../../ui/kit'
import { isSlowFormat } from '../index'
import type { ExportFormat } from '../index'
import { filmSize, filmSizes, moviesOf, sizeWords } from '../movie'
import { VIDEO_DEFAULTS } from '../video'
import { useFilmSaid } from './hooks'
import { movieOnDialog, useMovieChosen } from './movieChosen'

/**
 * "The movie" in the export dialog (the film's brief, rule 4 and item 4): what will be made, said before it is
 * made; which movie, where the document has several; and its size, from the sizes the movie's shape is offered
 * in. The format is the list's. A film that cannot be made is said by the dialog (`useMovieRefused`).
 */
export function MoviePanel({ format }: { format: ExportFormat }) {
  const doc = useDoc((s) => s.doc)
  const movieId = useMovieChosen((s) => s.movieId)
  const chosenSize = useMovieChosen((s) => s.size)
  const choose = useMovieChosen((s) => s.choose)
  const setSize = useMovieChosen((s) => s.setSize)
  const said = useFilmSaid(format)
  const movie = movieOnDialog(doc, movieId)
  if (!movie || !said || !isSlowFormat(format)) return null
  const movies = moviesOf(doc)
  const sizes = filmSizes(movie.shape, format)
  const size = filmSize(movie.shape, format, chosenSize)
  return (
    <>
      {'made' in said && (
        <p className="xd__lead" data-movie-about>
          {said.made}
        </p>
      )}
      <div className="xd__fields">
        {movies.length > 1 && (
          <Field label="Movie">
            <Select value={movie.id} onChange={choose} options={movies.map((one) => ({ value: one.id, label: one.name }))} />
          </Field>
        )}
        <Field label="Size" hint={`${format === 'gif' ? VIDEO_DEFAULTS.gif.fps : VIDEO_DEFAULTS.video.fps} frames a second`}>
          <Select
            value={sizeWords(size)}
            onChange={(words) => setSize(sizes.find((one) => sizeWords(one) === words) ?? sizes[0])}
            options={sizes.map((one) => ({ value: sizeWords(one), label: sizeWords(one) }))}
          />
        </Field>
      </div>
    </>
  )
}
