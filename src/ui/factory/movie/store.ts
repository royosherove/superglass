import { create } from 'zustand'
import { openScenario } from '../../../factory'
import { factoryOf } from '../../../model/factory'
import type { Movie } from '../../../model/movie'
import type { ArchDocument, ID } from '../../../model/types'
import { browserKey, readItem, writeItem } from '../../../store/browserMemory'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'

/**
 * What the Movie view holds that is THIS BROWSER'S and never the document's (the view's brief, rule 10): which
 * movie is in hand for each document, and what the card says of the film that plays. A movie itself lives in
 * the document (`factory.movies`) and is changed by the document's one action `setMovies`.
 */

/** The browser's storage: the id of the movie in hand, for each document's id. */
export const MOVIE_KEY = browserKey('movie')
/** The browser's storage: a person who asked for less motion has answered the one question. */
export const MOTION_ASKED_KEY = browserKey('movie.motionAsked')

function keptChoices(): Record<ID, ID> {
  try {
    const read: unknown = JSON.parse(readItem(MOVIE_KEY) ?? '{}')
    if (typeof read !== 'object' || read === null || Array.isArray(read)) return {}
    return Object.fromEntries(Object.entries(read).filter((entry): entry is [ID, ID] => typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}

/** The movie the address names (`?movie=<name or id>`); null where it names none. */
function namedInAddress(): string | null {
  return typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('movie')
}

export interface MovieViewState {
  /** The id of the movie in hand, for each document's id. */
  chosen: Record<ID, ID>
  /** The movie the page's address asks for, by name or id. */
  named: string | null
  /** What the card says of the last thing done ("Step 5 now has your view."). */
  said: string | null
  /** The person took the camera off the path while the film was paused. */
  taken: boolean
  /** The card's Play is on: the interface is away and the page is the film. */
  filming: boolean
  /** The film moves by itself now (it plays, or it counts its opening or its ending): the camera takes no hand. */
  moving: boolean
  /** The question for a person who asked for less motion is open; `'film'` and `'place'` say which Play waits for the answer. */
  asking: 'film' | 'place' | null
  /** The pictures a second the page drew over the last Play; null before one. */
  drew: number | null
  choose: (doc: ID, movie: ID) => void
}

export const useMovie = create<MovieViewState>((set, get) => ({
  chosen: keptChoices(),
  named: namedInAddress(),
  said: null,
  taken: false,
  filming: false,
  moving: false,
  asking: null,
  drew: null,
  choose: (doc, movie) => {
    const chosen = { ...get().chosen, [doc]: movie }
    set({ chosen, named: null })
    // In a browser that keeps nothing the choice holds until the page is left.
    writeItem(MOVIE_KEY, JSON.stringify(chosen))
  },
}))

/** The movies of a document, in the order they were made. */
export function moviesOf(doc: ArchDocument): readonly Movie[] {
  return factoryOf(doc).movies ?? []
}

/** The scenario that a movie plays, as a story or as a run. */
export function scenarioOf(movie: Movie): ID {
  return 'story' in movie.plays ? movie.plays.story : movie.plays.run
}

/**
 * The movie this browser last chose for the document, whatever scenario is in hand: the chosen one, else the one
 * the address names, else the document's first. Entering the view puts ITS scenario in hand.
 */
export function movieLastChosen(doc: ArchDocument = useDoc.getState().doc): Movie | null {
  const movies = moviesOf(doc)
  const { chosen, named } = useMovie.getState()
  return movies.find((movie) => movie.id === chosen[doc.id]) ?? movies.find((movie) => movie.id === named || movie.name === named) ?? movies[0] ?? null
}

/**
 * THE MOVIE IN HAND for the document on the stage: the one this browser last chose where it plays the scenario
 * in hand, as a story or as a run, else the document's first movie that does. Null where the scenario has none.
 */
export function movieInHand(doc: ArchDocument = useDoc.getState().doc): Movie | null {
  const scenario = openScenario().id
  const plays = (movie: Movie): boolean => scenarioOf(movie) === scenario
  const last = movieLastChosen(doc)
  return last && plays(last) ? last : (moviesOf(doc).find(plays) ?? null)
}

/** The same for a component: it draws again when the document's movies, the choice or the scenario in hand change. */
export function useMovieInHand(): Movie | null {
  const doc = useDoc((s) => s.doc)
  useMovie((s) => s.chosen)
  useMovie((s) => s.named)
  useUI((s) => s.scenarioId)
  return movieInHand(doc)
}
