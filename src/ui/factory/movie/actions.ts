import { openScenario, runBeats } from '../../../factory'
import { movieOfRun, movieOfStory } from '../../../factory/movie/auto'
import type { MovieGiven } from '../../../factory/movie/auto'
import { withMovie, withViewAt } from '../../../factory/movie/edit'
import { MOVIE_FULL_WORDS } from '../../../factory/movie/words'
import { stopWords } from '../../../factory/words/stops'
import { newId } from '../../../model/ids'
import type { Movie, MovieAngle } from '../../../model/movie'
import { bridge } from '../../../scene/bridge'
import { poseForFilm } from '../../../scene/movie/views'
import { poseToView } from '../../../scene/stage/math'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { filmInHand, placeAt, secondNow } from './driver'
import { moviesOf, useMovie } from './store'
import { movieName, runMovieName, viewAddedWords } from './words'

/**
 * What the card's buttons do to the document (the view's brief, rules 5 and 9): each is a pure function of the
 * movie's pure half laid by the document's one action `setMovies`, one undo each. Nothing here writes a
 * scenario, a step or a shape.
 */

const DEGREES = 180 / Math.PI

/** The angle the person sees the diagram from now, in a movie's terms; undefined in the flat view and with no stage. */
function angleNow(): MovieAngle | undefined {
  const camera = bridge.camera
  const size = bridge.root?.size
  if (!camera || !size || useUI.getState().viewMode !== '3d') return undefined
  const view = poseToView(camera.getPose(), size.height)
  return { heading: view.azimuth * DEGREES, tilt: view.polar * DEGREES }
}

/** What one press gives a new movie: an id, its name, and the view mode and the angle the person has now. */
function given(name: string): MovieGiven {
  return { id: newId('movie'), name, mode: useUI.getState().viewMode, angle: angleNow() }
}

/** A new movie is laid into the drawing in one step of undo and is in hand at once; the card forgets what it last said. */
function lay(movie: Movie): void {
  const { doc, setMovies } = useDoc.getState()
  setMovies(withMovie(moviesOf(doc), movie))
  useMovie.getState().choose(doc.id, movie.id)
  useMovie.setState({ said: null, taken: false })
}

/** Whether the view has a stop to play: with none there is nothing to film. */
export function somethingPlays(): boolean {
  return runBeats().length > 0
}

/** THE ONE PRESS: a movie of the story in hand, in the view mode and from the angle the person has now; it is in hand at once. */
export function makeMovie(): void {
  const scenario = openScenario()
  if (scenario.steps.length === 0 || !somethingPlays()) return
  lay(movieOfStory(scenario, runBeats(), given(movieName(scenario.name))))
}

/** THE SAME PRESS FOR A RUN: a movie of the run on the stage, of the scenario in hand as it is, also where nobody told a story. */
export function makeRunMovie(): void {
  if (!somethingPlays()) return
  const scenario = openScenario()
  lay(movieOfRun(scenario, given(runMovieName(scenario.name))))
}

/** "ADD THIS VIEW": the view on the stage becomes the camera's view at the film's second the playhead is at, and the card says what was done. */
export function addThisView(): void {
  const film = filmInHand()
  const camera = bridge.camera
  if (!film || !camera) return
  const second = secondNow(film)
  const next = withViewAt(film.movie, film.times, second, poseForFilm(camera.getPose(), film.framing))
  if (next.replaced === undefined && next.added === undefined) {
    useMovie.setState({ said: MOVIE_FULL_WORDS })
    return
  }
  const { doc, setMovies } = useDoc.getState()
  setMovies(withMovie(moviesOf(doc), next.movie))
  // The stage stays as the person set it: Play, a scrub or "Back to the path" puts the camera on the path again.
  useMovie.setState({ said: viewAddedWords(placeAt(film, second), next.replaced !== undefined, stopWords(openScenario())) })
}
