import { useMemo } from 'react'
import { create } from 'zustand'
import type { Movie, MovieShape } from '../../model/movie'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import type { PixelSize } from '../capture'
import type { ExportWhat } from '../index'
import { moviesOf, playsRun } from '../movie'

/**
 * Which movie the export dialog is on, in this browser (the film's brief, item 4). The Movie view's card and its
 * command call `openMovieExport`; the dialog reads `movieOnDialog`. Nothing of it is in the document, and nothing
 * of the view's own store is read here: with no movie chosen the dialog is on the document's first.
 */
interface MovieChosen {
  /** The movie last chosen; null, or a movie the document no longer has: its first. */
  movieId: ID | null
  /** The size last chosen for a film; null, or a size the movie's shape does not offer: its first (`filmSize`). */
  size: PixelSize | null
  /** True while the dialog was asked for on "The movie", from whichever view: until it closes. */
  asked: boolean
  choose: (movieId: ID) => void
  setSize: (size: PixelSize) => void
}

export const useMovieChosen = create<MovieChosen>()((set) => ({
  movieId: null,
  size: null,
  asked: false,
  choose: (movieId) => set({ movieId }),
  setSize: (size) => set({ size }),
}))

// "Asked for" ends with the dialog, not with its first drawing: React may draw a dialog that opens twice.
useUI.subscribe((ui) => {
  if (ui.dialog !== 'export' && useMovieChosen.getState().asked) useMovieChosen.setState({ asked: false })
})

/** The movie the dialog is on: the one chosen while the document has it, else its first; null with no movie. Pure. */
export function movieOnDialog(doc: ArchDocument, movieId: ID | null): Movie | null {
  const movies = moviesOf(doc)
  return movies.find((movie) => movie.id === movieId) ?? movies[0] ?? null
}

/** The movie the dialog is on, as the dialog's pure rules are handed it (`FactoryContext.movie`). */
export interface MovieOnDialog {
  id: ID
  /** What the dialog is headed by, and what the file is named after. */
  name: string
  /** The movie's shape, where it says one: which sizes its film is offered in. */
  shape?: MovieShape
  /** False for a movie that leaves its captions out: the dialog says so of its file. */
  captions?: false
  /** True for a movie of a run: the dialog says of its file that the run plays. */
  run?: true
  /** The size chosen for the film; null: the shape's first. */
  size: PixelSize | null
}

/** A movie as the dialog's pure rules are handed it, with the size chosen for its film. Pure. */
export function movieForDialog(movie: Movie, size: PixelSize | null): MovieOnDialog {
  return { id: movie.id, name: movie.name, ...(movie.shape ? { shape: movie.shape } : {}), ...(movie.captions === false ? { captions: false as const } : {}), ...(playsRun(movie) ? { run: true as const } : {}), size }
}

/** The movie the dialog is on and the size chosen for its film; null in a document with no movie. */
export function useMovieOnDialog(): MovieOnDialog | null {
  const doc = useDoc((s) => s.doc)
  const movieId = useMovieChosen((s) => s.movieId)
  const size = useMovieChosen((s) => s.size)
  return useMemo(() => {
    const movie = movieOnDialog(doc, movieId)
    return movie ? movieForDialog(movie, size) : null
  }, [doc, movieId, size])
}

/** Whether the document that is open has a movie: "The movie" is under "What to export" only then. */
export function documentHasMovie(): boolean {
  return moviesOf(useDoc.getState().doc).length > 0
}

/** Opens the export dialog on "The movie" with that movie chosen, whichever view is open. */
export function openMovieExport(movieId: ID): void {
  useMovieChosen.setState({ movieId, asked: true })
  useUI.getState().openDialog('export')
}

/**
 * The entry the dialog opens on, given the open view's (`entryOnOpen`): "The movie" when it was asked for by
 * `openMovieExport`; and never "The movie" in a document that has none, where the switch does not list it.
 */
export function entryWithMovie(entry: ExportWhat): ExportWhat {
  const has = documentHasMovie()
  if (has && useMovieChosen.getState().asked) return 'movie'
  return entry === 'movie' && !has ? 'diagram' : entry
}
