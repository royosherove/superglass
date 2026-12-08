import { openScenario, runBeats } from '../../../factory'
import { movieOfStory } from '../../../factory/movie/auto'
import { withMovie, withViewAt } from '../../../factory/movie/edit'
import { MOVIE_FULL_WORDS } from '../../../factory/movie/words'
import { newId } from '../../../model/ids'
import type { MovieAngle } from '../../../model/movie'
import { bridge } from '../../../scene/bridge'
import { poseForFilm } from '../../../scene/movie/views'
import { poseToView } from '../../../scene/stage/math'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { filmInHand, placeAt, secondNow } from './driver'
import { moviesOf, useMovie } from './store'
import { movieName, viewAddedWords } from './words'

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

/** THE ONE PRESS: a movie of the story in hand, in the view mode and from the angle the person has now; it is in hand at once. */
export function makeMovie(): void {
  const scenario = openScenario()
  const beats = runBeats()
  if (scenario.steps.length === 0 || beats.length === 0) return
  const { doc, setMovies } = useDoc.getState()
  const movie = movieOfStory(scenario, beats, { id: newId('movie'), name: movieName(scenario.name), mode: useUI.getState().viewMode, angle: angleNow() })
  const movies = withMovie(moviesOf(doc), movie)
  setMovies(movies)
  useMovie.getState().choose(doc.id, movie.id)
  useMovie.setState({ said: null, taken: false })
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
  useMovie.setState({ said: viewAddedWords(placeAt(film, second), next.replaced !== undefined) })
}
